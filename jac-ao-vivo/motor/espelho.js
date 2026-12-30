/* ESPELHO: a Jac copia uma pessoa, na hora. Duas pecas separadas, para a fonte poder mudar:
   Leitor  abre a camera (ou um video gravado) e le cada imagem com o MediaPipe: corpo (33 pontos), maos (21 cada), rosto (52 medidas e o giro da cabeca)
   Copia   transforma esses pontos em pose: tronco pelos ombros e quadris, pernas e bracos pelo alvo, dedos junta por junta, rosto pelas medidas
   A Copia nao sabe de onde os pontos vieram. Qualquer leitor que entregue pontos no mesmo formato serve (outra camera, um arquivo gravado, outro programa).
   Espacos: o MediaPipe usa x para a direita da imagem, y para baixo, z para longe da camera, em metros. A Jac usa x para a esquerda dela, -y para a frente, z para cima. */
const MP_CORPO = { nariz: 0, orelha: [7, 8], ombro: [11, 12], cotovelo: [13, 14], pulso: [15, 16], mind: [17, 18], indic: [19, 20], quadril: [23, 24], joelho: [25, 26], tornoz: [27, 28], calc: [29, 30], ponta: [31, 32] };
const MP_DEDOS = { t: [1, 2, 3, 4], i: [5, 6, 7, 8], m: [9, 10, 11, 12], r: [13, 14, 15, 16], p: [17, 18, 19, 20] };
const LADOS = [['.L', 1], ['.R', -1]], suave = x => { x = preso01(x); return x * x * (3 - 2 * x); };

/* filtro "um euro": com o ponto parado segura o tremor da leitura; com o ponto rapido quase nao atrasa */
class Euro {
  constructor(parado = 1.1, solto = 2.8) { this.p = parado; this.s = solto; this.x = null; }
  passa(v, t) {
    if (!this.x) { this.x = v.clone(); this.b = v.clone(); this.d = V3(0, 0, 0); this.t = t; return this.x; }
    const dt = Math.max(.004, t - this.t), al = (fc) => { const r = 2 * Math.PI * fc * dt; return r / (r + 1); }; this.t = t;
    this.d.lerp(v.clone().sub(this.b).divideScalar(dt), al(1)); this.b.copy(v); this.x.lerp(v, al(this.p + this.s * this.d.length())); return this.x;
  }
}

class Copia {
  /* giro que leva os eixos parados ate (lateral, cima) */
  static eixos(x, cima) { x = nz(x.clone()); cima = nz(cima.clone().addScaledVector(x, -cima.dot(x))); return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, cima.clone().cross(x), cima)); }
  /* giro firme: so anda quando o alvo se afasta mais que a zona; segura o tremor de quem esta parado sem atrasar o movimento de verdade */
  static firma(atual, alvo, k, zona) { if (!atual) return alvo.clone(); const a = atual.angleTo(alvo); if (a > zona) atual.slerp(alvo, (1 - zona / a) * k); return atual; }
  static limita(q, graus) { if (q.w < 0) q.set(-q.x, -q.y, -q.z, -q.w); const a = 2 * Math.acos(preso01(q.w, -1, 1)), m = graus * G2R; if (a > m) q.slerp(new THREE.Quaternion(), 1 - m / a); return q; }
  constructor(b) {
    this.b = b; this.espelho = true; this.F = {}; this.Z = {}; this.A = {}; this.Q = {}; this.V = {}; this.wP = 0; this.wB = { '.L': 0, '.R': 0 }; this.wM = { '.L': 0, '.R': 0 }; this.mao = {}; this.dq = { '.L': {}, '.R': {} }; this.rosto = null; this.cab = null; this.fix = {}; this.apoio = { '.L': true, '.R': true }; this.t = 0; this.tc = -9; this.tr = -9; this.nivel = new THREE.Quaternion(); this.prumo = null; this.fora = { '.L': V3(0, 0, 0), '.R': V3(0, 0, 0) }; this.col = null; this.foraC = { '.L': V3(0, 0, 0), '.R': V3(0, 0, 0) }; this.poloC = {};
    this.nota = {}; this.poAnt = {}; this.balanca = { '.L': 0, '.R': 0 }; this.pAnt = {}; this.salto = 0; this.med = null; this.junta = 0; this.cw = 0; this.palmaT = -9; this.dj = []; this.corr = { '.L': V3(0, 0, 0), '.R': V3(0, 0, 0) }; this.qJunta = null; this.anda = true; this.andando = false; this.chaoA = null; this.tch = -9; this.emAnt = {}; this.vp = {}; this.area = [-2.6, 5, -7, 7];
    const H = b.H, X = V3(1, 0, 0), m = (a, c) => H[a].clone().add(H[c]).multiplyScalar(.5), ang = (a, c) => a.angleTo(c) / G2R;
    this.U = V3(H.quadril.x, H.quadril.y, 0);
    // medidas da Jac que importam para as maos: meio ombro, ombro ate quadril, ombro ate nariz
    this.jac = { sp: Math.abs(H['braco.L'].x), T: H['braco.L'].z - H['coxa.L'].z, N: .58 };
    // a Jac parada, para comparar: direcao da coluna, inclinacao do nariz, pe, mao
    this.sobe0 = nz(m('braco.L', 'braco.R').sub(m('coxa.L', 'coxa.R'))); this.rp0 = Copia.eixos(X, V3(0, 0, 1).lerp(this.sobe0, .45)).invert(); this.rc0 = Copia.eixos(X, this.sobe0).invert();
    this.frente0 = V3(0, -Math.cos(10 * G2R), -Math.sin(10 * G2R)); this.rh0 = Copia.eixos(X, this.frente0.clone().cross(X)).invert();
    this.pe0 = {}; this.rf0 = {}; this.maoRef = {};
    for (const [sd] of LADOS) {
      const f = this.pe0[sd] = nz(V3(H['dedos' + sd].x - H['pe' + sd].x, H['dedos' + sd].y - H['pe' + sd].y, 0)); this.rf0[sd] = Copia.eixos(V3(0, 0, 1).cross(f), V3(0, 0, 1)).invert();
      const w = H['mao' + sd], n = H['i1' + sd].clone().sub(w).cross(H['p1' + sd].clone().sub(w)); this.maoRef[sd] = { fina: Copia.eixos(H['m1' + sd].clone().sub(w), n).invert(), grossa: Copia.eixos(m('i1' + sd, 'p1' + sd).sub(w), n).invert() };
    }
    // dobra que cada dedo ja tem com a mao aberta, para descontar da leitura
    this.dedo0 = {}; for (const d of 'imrp') this.dedo0[d] = ang(H[d + '1.L'].clone().sub(H['mao.L']), H[d + '2.L'].clone().sub(H[d + '1.L'])); this.dedo0.t = ang(H['t2.L'].clone().sub(H['t1.L']), H['i1.L'].clone().sub(H['mao.L']));
    this.eixoT = [1, 2, 3].map(j => { const g = b.maoG['t' + j]; return nz(V3(g.x, g.y, g.z).multiplyScalar(g.w < 0 ? -1 : 1)); });
    this.maoPts = {}; for (const [sd] of LADOS) { const tip = H['m3' + sd].clone().multiplyScalar(1.9).addScaledVector(H['m2' + sd], -.9).sub(H['mao' + sd]); this.maoPts[sd] = [.15, .55, 1].map(f => tip.clone().multiplyScalar(f)); }
    this.parada();
  }
  /* o corpo como obstaculo para a mao: tronco, coxas, cabeca (a cabeca com menos folga, para a mao chegar perto do rosto) */
  corpo(col, panos) { this.col = col; this.quaisBraco = col.l.map(c => /peito|cintura|barriga|quadril/.test(c.o) ? 0 : false); this.panos = panos || []; const H = this.b.H; this.maoPts = {}; for (const [sd] of LADOS) { const tip = H['m3' + sd].clone().multiplyScalar(1.9).addScaledVector(H['m2' + sd], -.9).sub(H['mao' + sd]); this.maoPts[sd] = [.15, .55, 1].map(f => tip.clone().multiplyScalar(f)); } this.quaisMao = col.l.map(c => c.o === 'peito' ? .06 : /cintura|barriga|quadril|coxa|pescoco/.test(c.o) ? 0 : c.o === 'cabeca' ? -.08 : false); }
  /* tira o braco de dentro do corpo com o menor movimento possivel: ombro fixo, ossos com tamanho fixo */
  livra(sd) {
        const b = this.b, X = [0, 0, 0], sai = (w, raio, quais) => { X[0] = w.x; X[1] = w.y; X[2] = w.z; return this.col.tira(X, 0, raio, quais) ? V3(X[0] - w.x, X[1] - w.y, X[2] - w.z) : null; }, FO = .01;
        const S = b.G['braco' + sd].p, E0 = b.G['antebraco' + sd].p, g = b.G['mao' + sd], W0 = g.p, E = E0.clone(), W = W0.clone(), l1 = E.distanceTo(S), l2 = W.distanceTo(E), hp = this.maoPts[sd].map(lp => lp.clone().applyQuaternion(g.q)); let n = 0;
        for (let it = 0; it < 10; it++) {
          let t = 0, d; if (d = sai(S.clone().lerp(E, .6), .08, this.quaisBraco)) { E.addScaledVector(d, 1 / .6); t++; } if (d = sai(E, .09 + FO, this.quaisBraco)) { E.add(d); t++; }
          for (const f of [.35, .7]) if (d = sai(E.clone().lerp(W, f), .093 + FO, this.quaisBraco)) { const q = (1 - f) ** 2 + f * f; E.addScaledVector(d, (1 - f) / q); W.addScaledVector(d, f / q); t++; }
          let m = null; for (const h of hp) if ((d = sai(W.clone().add(h), .075 + FO, this.quaisMao)) && (!m || d.lengthSq() > m.lengthSq())) m = d; if (m) { W.add(m); t++; }
          for (let j = 0; j < 3; j++) { E.sub(S).setLength(l1).add(S); const v = W.clone().sub(E), e = (v.length() - l2) / 2; v.normalize(); E.addScaledVector(v, e); W.addScaledVector(v, -e); } E.sub(S).setLength(l1).add(S); W.sub(E).setLength(l2).add(E);
          if (!t) break; n++;
        }
        return { S, E0, W0, E, W, l1, l2, n };
  }
  /* pontos de espera: a propria Jac, de pe, bracos soltos */
  parada() {
    const H = this.b.H, A = this.A, de = { ombro: 'braco', quadril: 'coxa', joelho: 'canela', tornoz: 'pe' }, c = H.cabeca.clone().add(V3(0, 0, .45));
    for (const [sd, k] of LADOS) {
      for (const n in de) A[n + sd] = H[de[n] + sd].clone();
      A['cotovelo' + sd] = A['ombro' + sd].clone().addScaledVector(nz(V3(.40 * k, .05, -1)), .86); A['pulso' + sd] = A['cotovelo' + sd].clone().addScaledVector(nz(V3(.22 * k, -.25, -1)), .74);
      A['indic' + sd] = A['pulso' + sd].clone().add(V3(.02 * k, -.06, -.2)); A['mind' + sd] = A['pulso' + sd].clone().add(V3(.02 * k, .06, -.2));
      A['calc' + sd] = A['tornoz' + sd].clone().addScaledVector(this.pe0[sd], -.2); A['ponta' + sd] = A['tornoz' + sd].clone().addScaledVector(this.pe0[sd], .6); A['orelha' + sd] = c.clone().add(V3(.4 * k, 0, 0));
    }
    this.palmaT = -9; this.dj = []; this.junta = this.cw = 0; A.nariz = c.clone().addScaledVector(this.frente0, .6); for (const n in A) { this.Q[n] = A[n].clone(); this.V[n] = 0; }
  }
  /* chega uma leitura nova. r = { corpo: 33 pontos no espaco, corpoImg: os mesmos na imagem, maos: [{ mundo, img }], rosto: { bs, m } } */
  recebe(r, t) {
    if (this.direto) { this.direto = false; this.toma = null; this.salto = 0; this.F = {}; this.Z = {}; this.med = null; this.prumo = null; this.nivel.identity(); this.tch = -9; this.andando = false; }
    const s = this.espelho ? -1 : 1, lado = i => (i === 0) !== this.espelho ? '.L' : '.R', J0 = p => V3(s * p.x, p.z, -p.y), J = p => J0(p).applyQuaternion(this.nivel);
    if (r.corpo) {
      const c = r.corpo, poe = (n, p) => { const v = (this.F[n] || (this.F[n] = new Euro())).passa(J(p), t), a = this.Z[n] || (this.Z[n] = v.clone()), d = v.clone().sub(a), l = d.length(); if (l > .012) a.addScaledVector(d, (l - .012) / l); this.A[n] = a; this.V[n] = p.visibility ?? 1; };   // zona morta de 1,2 cm: ponto que so treme fica parado; ponto que anda e seguido
      // prumo: a camera quase nunca esta reta. Quem esta de pe tem o quadril, na media, em cima dos pes; essa linha vira o "para cima"
      const sobe = J0(c[23]).add(J0(c[24])).sub(J0(c[27])).sub(J0(c[28])); if (Math.min(...[23, 24, 27, 28].map(i => c[i].visibility ?? 1)) > .6 && sobe.z > 0) { nz(sobe); this.prumo = this.prumo ? this.prumo.lerp(sobe, 1 - Math.exp(-preso01(t - this.tc, 0, .2) / 4)) : sobe; this.nivel = Copia.limita(new THREE.Quaternion().setFromUnitVectors(nz(this.prumo.clone()), V3(0, 0, 1)), 35); }
      if (this.tc < 0 || t - this.tc > 1) { this.F = {}; this.Z = {}; this.med = null; this.dj = []; }                                       // voltou depois de sumir: nao arrasta o passado
      // onde a pessoa esta no chao: o tamanho dela na imagem diz a distancia da camera; a posicao do quadril na imagem diz o lado.
      // O tamanho e medido comparando os mesmos ossos no espaco (metros) e na imagem, entao agachar ou virar de lado nao engana a conta
      if (r.corpoImg) { const im = r.corpoImg, asp = r.aspecto || .75, seg = [[11, 23], [12, 24], [23, 25], [24, 26], [25, 27], [26, 28], [11, 12], [23, 24]].filter(([a, d]) => Math.min(c[a].visibility ?? 1, c[d].visibility ?? 1) > .5); let m = 0, u = 0; for (const [a, d] of seg) { m += Math.hypot(c[a].x - c[d].x, c[a].y - c[d].y); u += Math.hypot((im[a].x - im[d].x) * asp, im[a].y - im[d].y); }
        if (seg.length >= 4 && u > .05) { const mpu = m / u, tg = asp < 1 ? .70 : .435; if (this.tch < 0 || t - this.tch > 1) this.Fc = null; const F = this.Fc || (this.Fc = [new Euro(1, 1.5), new Euro(.35, .6)]); this.chaoA = V3(F[0].passa(V3(s * ((im[23].x + im[24].x) / 2 - .5) * asp * mpu, 0, 0), t).x, F[1].passa(V3(0, mpu / (2 * tg), 0), t).y, 0); this.tch = t; } }
      for (const n in MP_CORPO) { const v = MP_CORPO[n]; if (v.length) v.forEach((ix, i) => poe(n + lado(i), c[ix])); else poe(n, c[v]); } this.tc = t;
      // maos juntas: distancia entre elas em fracoes do braco, sem filtro (a palma e rapida demais para o filtro). A profundidade vale menos, porque uma mao tapa a outra
      if (Math.min(c[15].visibility ?? 1, c[16].visibility ?? 1) > .3) {
        const P = [11, 12, 13, 14, 15, 16, 17, 18, 19, 20].reduce((o, i) => (o[i] = J(c[i]), o), {}), ea = (P[11].distanceTo(P[13]) + P[13].distanceTo(P[15]) + P[12].distanceTo(P[14]) + P[14].distanceTo(P[16])) / 2 || 1, dist = v => Math.hypot(v.x, v.z, .9 * v.y) / ea, mL = P[15].clone().add(P[17]).add(P[19]).divideScalar(3), mR = P[16].clone().add(P[18]).add(P[20]).divideScalar(3), d = Math.min(dist(P[15].clone().sub(P[16])), dist(mL.sub(mR)));
        const cruz = suave((-(s * (this.espelho ? -1 : 1)) * (c[15].x - c[16].x) / ea - .02) / .08), eixo = Math.abs(nz(P[15].clone().sub(P[13])).x - nz(P[16].clone().sub(P[14])).x) / 2, rola = suave((eixo - .82) / .12);   // antebracos deitados um contra o outro: e o rolinho de maos, nao palma
        const [a1, a2] = this.dj, abriu = Math.max(...this.dj.filter(q => t - q.t < .4).map(q => q.d), 0); this.junta = suave((.20 - Math.max(d, a1 ? a1.d : 9)) / .07) * (1 - rola) * (1 - cruz);   /* duas leituras seguidas juntas: maos paradas juntas */ if (a1 && a2 && t - a2.t < .4 && a1.d < .21 && abriu > a1.d + .20 && d > a1.d + .01 && a2.d > a1.d - .02 && rola < .5) this.palmaT = t;   // chegou depressa e ja voltou: a palma aconteceu entre as leituras
        this.dj = [{ d, t }, ...this.dj].slice(0, 20); } else this.junta = 0;
    }
    // cada mao lida vai para o lado do pulso mais proximo dela na imagem (o nome "esquerda/direita" do leitor nao e confiavel)
    if (r.maos && r.corpoImg) {
      const usado = {}; for (const h of r.maos) {
        const d = i => Math.hypot(h.img[0].x - r.corpoImg[i].x, h.img[0].y - r.corpoImg[i].y), i = d(15) < d(16) ? 0 : 1, sd = lado(i), dist = Math.min(d(15), d(16)); if (dist > .25 || (usado[sd] !== undefined && usado[sd] < dist)) continue; usado[sd] = dist;
        this.mao[sd] = { ...this.leMao(h.mundo.map(J), sd), t }; } }
    if (r.rosto) this.leRosto(r.rosto, t);
    this.agora = t;
  }
  /* 21 pontos da mao -> giro da mao e dobra de cada junta */
  leMao(p, sd) {
        const ang = (a, c) => a.angleTo(c) / G2R, v = (a, c) => p[c].clone().sub(p[a]), g = {};
        for (const dd of 'imrp') { const [a, c, e, f] = MP_DEDOS[dd]; g[dd + 1] = Math.max(0, ang(v(0, a), v(a, c)) - this.dedo0[dd]); g[dd + 2] = ang(v(a, c), v(c, e)); g[dd + 3] = ang(v(c, e), v(e, f)); }
        g.t1 = preso01((this.dedo0.t - ang(v(1, 2), v(0, 5))) * 1.2, -15, 50); g.t2 = ang(v(1, 2), v(2, 3)); g.t3 = ang(v(2, 3), v(3, 4));
        return { q: Copia.eixos(v(0, 9), v(0, 5).cross(v(0, 17))).multiply(this.maoRef[sd].fina), g };
  }
  leRosto(R0, t) {
      if (R0.calc) { const c = this.espelho ? { ...R0.calc, dif_piscar: -R0.calc.dif_piscar, dif_sorriso: -R0.calc.dif_sorriso, olhar_x: -R0.calc.olhar_x } : R0.calc; this.rosto = c; this.tr = t; this.cab = null; return; }
      const s = this.espelho ? -1 : 1, bs = R0.bs, g = n => bs[n] || 0, md = (a, c) => (g(a) + g(c)) / 2, r01 = (x, a, c) => preso01((x - a) / (c - a));
      const sor = r01(md('mouthSmileLeft', 'mouthSmileRight'), .12, .65), boca = r01(g('jawOpen'), .04, .5), pv = md('eyeBlinkLeft', 'eyeBlinkRight'), pb = this.olhoBase = this.olhoBase === undefined ? Math.min(pv, .5) : this.olhoBase + (pv - this.olhoBase) * (pv < this.olhoBase + .15 ? .06 : .006), pis = pv > .93 ? 1 : r01(pv - pb, .16, .36);   // palpebra baixa nao e olho fechado: mede contra o normal da pessoa
      this.rosto = { sorriso: 1.25 * sor, abrir: Math.min(1, boca * (1 - sor) + .4 * r01(g('mouthFunnel'), .2, .7)), abrir_sorrindo: boca * sor, piscar: sor > .55 ? 0 : pis, fechar_sorrindo: sor > .55 ? pis : 0, erguer: r01(g('browInnerUp') * .5 + md('browOuterUpLeft', 'browOuterUpRight') * .7, .12, .6), franzir: r01(md('browDownLeft', 'browDownRight'), .2, .7) }; this.tr = t;
      if (R0.m) { const C = new THREE.Matrix4().set(s, 0, 0, 0, 0, 0, -1, 0, 0, 1, 0, 0, 0, 0, 0, 1), R = C.clone().multiply(new THREE.Matrix4().extractRotation(new THREE.Matrix4().fromArray(R0.m))).multiply(C.clone().transpose()); this.cab = { q: this.nivel.clone().multiply(new THREE.Quaternion().setFromRotationMatrix(R)), t }; }
  }
  /* TOMA: uma danca ja lida e limpa pelo Estudio. Poe a Copia exatamente no instante t, sem filtro (a limpeza ja foi feita, entao nao ha atraso) */
  toca(T, t, dt) {
    const s = this.espelho ? -1 : 1, lado = i => (i === 0) !== this.espelho ? '.L' : '.R', f = preso01(t * T.fps - .5, 0, T.n - 1.001), k = Math.floor(f), u = f - k, k0 = Math.max(0, k - 1), k2 = Math.min(T.n - 1, k + 1), k3 = Math.min(T.n - 1, k + 2), cr = a => { const p = a[k0], q = a[k], r = a[k2], w = a[k3]; return q + .5 * u * (r - p + u * (2 * p - 5 * q + 4 * r - w + u * (3 * (q - r) + w - p))); };
    if (this.toma !== T || this.esAnt !== this.espelho) { this.toma = T; this.esAnt = this.espelho; const P = nz(V3(s * T.prumo[0], T.prumo[2], -T.prumo[1])); this.nivel = Copia.limita(new THREE.Quaternion().setFromUnitVectors(P, V3(0, 0, 1)), 35); this.med = null; this.tAnt = -9; }
    const pulou = t < this.tAnt - .05 || t > this.tAnt + .5; if (pulou) { this.de = {}; for (const n in this.Q) this.de[n] = this.Q[n].clone(); this.emenda = 0; this.andando = false; this.palmaT = -9; } this.emenda = Math.min(1, (this.emenda ?? 1) + dt / .35); const e = suave(this.emenda);
    const poe = (n, i) => { const v = V3(s * cr(T.X[i]), cr(T.Z[i]), -cr(T.Y[i])).applyQuaternion(this.nivel); if (e < 1 && this.de && this.de[n]) v.lerpVectors(this.de[n], v.clone(), e); (this.A[n] = this.A[n] || V3()).copy(v); (this.Q[n] = this.Q[n] || V3()).copy(v); this.V[n] = i >= 13 && i <= 16 ? T.V[i][k] : Math.max(.6, T.V[i][k]); };   // braco escondido atras do corpo: descansa solto em vez de seguir um palpite
    for (const n in MP_CORPO) { const v = MP_CORPO[n]; if (v.length) v.forEach((ix, i) => poe(n + lado(i), ix)); else poe(n, v); }
    this.agora = (this.agora || 0); this.tc = this.tch = this.agora; this.chaoA = V3(s * cr(T.cx), cr(T.cd), 0); this.salto = cr(T.salto); this.junta = T.junta[k]; for (const p of T.palmas) if (t > p - .05 && this.tAnt <= p - .05 && !pulou) this.palmaT = this.agora;
    const J = p => V3(s * p.x, p.z, -p.y).applyQuaternion(this.nivel); [0, 1].forEach(m => { const h = T.maos[m][k]; if (h) this.mao[lado(m)] = { ...this.leMao(h.map(J), lado(m)), t: this.agora }; }); if (T.rosto && T.rosto[k]) this.leRosto(T.rosto[k], this.agora); this.confCab = T.cab[k]; this.tAnt = t; this.direto = true;
  }
  /* o que o leitor esta vendo, para avisar a pessoa */
  estado() { const t = this.agora || 0; return t - this.tc > .7 || this.tc < 0 ? 'ninguem' : this.wP > .5 ? 'inteiro' : 'meio'; }
  /* a cada quadro de desenho: anda ate a ultima leitura e resolve o corpo */
  passo(dt) {
    const b = this.b, H = b.H, L = b.loc, Q = this.Q, A = this.A, V = this.V, k1 = 1 - Math.exp(-40 * dt), lento = 1 - Math.exp(-5 * dt), Z = V3(0, 0, 1), I = new THREE.Quaternion(); this.t += dt; if (this.agora !== undefined) this.agora += dt;
    const dir = this.direto; if (!dir) for (const n in A) Q[n].lerp(A[n], k1);
    const ve = (lim, ...n) => Math.min(...n.map(x => V[x] ?? 0)) > lim ? 1 : 0, meio = (a, c) => Q[a].clone().add(Q[c]).multiplyScalar(.5), viu = this.estado() !== 'ninguem';
    this.wP += ((viu ? ve(.5, 'joelho.L', 'joelho.R', 'tornoz.L', 'tornoz.R') : 0) - this.wP) * lento;
    // 1. tronco: a bacia segue a linha dos quadris, o peito a linha dos ombros; a coluna reparte a diferenca
    const qc = meio('quadril.L', 'quadril.R'), sobe = nz(meio('ombro.L', 'ombro.R').sub(qc)), Rp0 = Copia.eixos(Q['quadril.L'].clone().sub(Q['quadril.R']), Z.clone().lerp(sobe, .45)).multiply(this.rp0), Rc0 = Copia.eixos(Q['ombro.L'].clone().sub(Q['ombro.R']), sobe).multiply(this.rc0), kf = 1 - Math.exp(-34 * dt), Rp = this.sRp = dt > 1 || dir ? Rp0 : Copia.firma(this.sRp, Rp0, kf, 1.2 * G2R), Rc = this.sRc = dt > 1 || dir ? Rc0 : Copia.firma(this.sRc, Rc0, kf, 1.2 * G2R);
    const t3 = I.clone().slerp(Copia.limita(Rp.clone().invert().multiply(Rc), 80), 1 / 3), Rcw = qmul(Rp, t3, t3, t3), Rci = Rcw.clone().invert(); L.quadril.copy(Rp); for (const n of ['barriga', 'cintura', 'peito']) L[n].copy(t3);
    // 2. pernas: o pe mais baixo esta no chao; pe apoiado fica travado onde pisou, e o quadril anda em relacao a ele
    const Lj = b.lp[0] + b.lp[1], tz = H['pe.L'].z + .045, pes = LADOS.map(([sd, k]) => {
      const q = Q['quadril' + sd], jo = Q['joelho' + sd], to = Q['tornoz' + sd], ep = (jo.distanceTo(q) + to.distanceTo(jo)) || 1, rel0 = H['pe' + sd].clone().sub(H['coxa' + sd]); rel0.z *= .992;
      const rel = rel0.lerp(to.clone().sub(q).multiplyScalar(Lj / ep), this.wP), dn = nz(rel.clone()), jd = jo.clone().sub(q).multiplyScalar(Lj / ep); jd.addScaledVector(dn, -jd.dot(dn));
      return { sd, k, rel, ep, off: H['coxa' + sd].clone().sub(H.quadril).applyQuaternion(Rp), polo: nz(V3(.12 * k, -1, .05).applyQuaternion(Rp).multiplyScalar(.25).addScaledVector(jd, 3 * this.wP)) };
    });
    const zs = pes.map(p => p.off.z + p.rel.z), zmin = Math.min(...zs), d2 = p => V3(p.off.x + p.rel.x, p.off.y + p.rel.y, 0), soma = V3(0, 0, 0), esc = 2 * Lj / (pes[0].ep + pes[1].ep); let n = 0;
    // andar: com o corpo inteiro a vista, o lugar da pessoa no chao leva a Jac pela cena. O centro da area e onde ela estava ao comecar; a area tem borda (this.area)
    const anda = this.anda && !!this.chaoA && this.agora - this.tch < .5 && this.wP > .5;
    if (anda) { const base = V3(H.quadril.x, H.quadril.y, 0); if (!this.andando) { this.chao0 = this.chaoA.clone().sub(this.U.clone().sub(base).multiplyScalar(1 / esc)); this.chao = this.chaoA.clone(); } { const d = this.chaoA.clone().sub(this.chao), zona = dir ? [0, 0] : [.03, .10]; ['x', 'y'].forEach((e, i) => { const v = d[e], a = Math.abs(v) - zona[i]; if (a > 0) this.chao[e] += Math.sign(v) * a * (dir ? 1 : k1); }); }   // parada, a pessoa nao e arrastada pelo tremor da leitura
      const al = this.chao.clone().sub(this.chao0).multiplyScalar(esc).add(base); this.U.set(preso01(al.x, this.area[0], this.area[1]), preso01(al.y, base.y + this.area[2], base.y + this.area[3]), 0); } this.andando = anda;
    // pe apoiado: baixo e, andando, tambem quase parado no chao (o pe que vai para a frente passa baixo, mas rapido)
    pes.forEach((p, i) => { let ok = this.wP < .5 || !(dir && this.salto > .02) && zs[i] - zmin < (this.apoio[p.sd] ? .26 : .10); const em = this.U.clone().add(d2(p)); if (anda) { const a = this.emAnt[p.sd], v = this.vp[p.sd] = a && dt > 0 ? (this.vp[p.sd] || 0) * .6 + .4 * em.distanceTo(a) / dt : 0; ok = ok && v < (this.apoio[p.sd] ? 2.6 : 1.4); } this.emAnt[p.sd] = em; this.apoio[p.sd] = ok; if (ok && this.fix[p.sd] && !anda) { soma.add(this.fix[p.sd]).sub(d2(p)); n++; } });
    if (n) this.U.copy(soma.multiplyScalar(1 / n));
    const longe = V3(this.U.x - H.quadril.x, this.U.y - H.quadril.y, 0), volta = !anda && longe.length() > 1.6 ? longe.multiplyScalar(1 - Math.exp(-.8 * dt)) : null; if (volta) this.U.sub(volta);   // andou para fora da cena: volta devagar
    this.rz = this.rz === undefined || dt > 1 ? tz - zmin : this.rz + (tz - zmin - this.rz) * (1 - Math.exp(-(dir ? 60 : 14) * dt)); const sal = dir ? (this.salto || 0) * esc : 0; b.raiz.set(this.U.x, this.U.y, this.rz + sal);
    for (const p of pes) {
      const sd = p.sd, em = this.U.clone().add(d2(p)); if (!this.apoio[sd]) this.fix[sd] = null; else if (!this.fix[sd]) this.fix[sd] = em.clone(); else { if (volta) this.fix[sd].sub(volta); this.fix[sd].lerp(em, 1 - Math.exp(-2.5 * dt)); }
      if (this.apoio[sd]) em.lerp(this.fix[sd], .85); const hip = p.off.clone().add(b.raiz), an = V3(em.x, em.y, Math.max(tz, b.raiz.z + p.off.z + p.rel.z));   // no pulo os dois pes sobem junto com a raiz
      // pe: aponta do calcanhar para a ponta; perto do chao deita, e a ponta nunca entra no chao
      const pv = ve(.5, 'calc' + sd, 'ponta' + sd) * this.wP, fr = V3(0, -1, 0).applyQuaternion(Rp), f0 = this.pe0[sd].clone().applyAxisAngle(Z, Math.atan2(fr.x, -fr.y));
      const f = nz(f0.lerp(nz(Q['ponta' + sd].clone().sub(Q['calc' + sd])), pv)); f.z = preso01(f.z, -.85, .45) * (1 - .8 * (1 - suave((an.z - tz) / .25))); nz(f);
      const lat = nz(Z.clone().cross(f)), Rf = Copia.eixos(lat, lat.clone().cross(f).negate()).multiply(this.rf0[sd]), osso = H['dedos' + sd].clone().sub(H['pe' + sd]), falta = b.chao + b.zb + .045 - (an.z + osso.clone().applyQuaternion(Rf).z);
      if (falta > 0) Rf.premultiply(new THREE.Quaternion().setFromAxisAngle(lat, -Math.asin(Math.min(1, falta / osso.length()))));
      this.nota['pe' + sd] = { an: an.clone(), Rf: Rf.clone(), polo: p.polo.clone(), apoio: this.apoio[sd] && !(dir && this.salto > .02) }; const [R1, R2] = b.perna(Rp, hip, an, p.polo, sd), cai = Math.asin(preso01(-this.pe0[sd].clone().applyQuaternion(Rf).z, -1, 1)) / G2R;
      L['coxa' + sd].copy(Rp).invert().multiply(R1); L['canela' + sd].copy(R1).invert().multiply(R2); L['pe' + sd].copy(R2).invert().multiply(Rf); L['dedos' + sd].copy(gira(QX, -Math.max(0, cai) * (1 - suave((an.z - tz - .3) / .3))));
    }
    // 3. cabeca: pelo rosto quando ele esta sendo lido; senao por nariz e orelhas
    let Rh; if (this.cab && this.agora - this.cab.t < .5) Rh = this.cab.q; else { const xe = Q['orelha.L'].clone().sub(Q['orelha.R']), fr = Q.nariz.clone().sub(meio('orelha.L', 'orelha.R')); Rh = Copia.eixos(xe, fr.cross(xe)).multiply(this.rh0); }
    if (dir) Rh.slerp(Rcw, 1 - suave(((this.confCab ?? 1) - .3) / .35));   // de costas o leitor nao ve o rosto: a cabeca acompanha o peito
    this.Rh = dt > 1 ? Rh.clone() : Copia.firma(this.Rh, Rh, 1 - Math.exp(-(dir ? 30 : 11) * dt), (dir ? .3 : this.cab && this.agora - this.cab.t < .5 ? 1 : 3) * G2R); const dh = Copia.limita(Rci.clone().multiply(this.Rh), 72); L.pescoco.identity().slerp(dh, .38); L.cabeca.copy(L.pescoco).invert().multiply(dh);
    // 4. bracos. PROPORCAO: a pessoa e a Jac tem corpos diferentes, entao a mao nao e copiada em centimetros nem so em relacao ao ombro.
    //    De lado, o meio do corpo da pessoa e o meio do corpo da Jac: maos que se encontram na pessoa se encontram nela.
    //    Perto do corpo, a altura vai por marcos (nariz, ombro, quadril): mao na cintura cai na cintura, mao no queixo cai no queixo.
    //    Longe do corpo vale a fracao do braco: braco esticado continua esticado.
    const ct = meio('ombro.L', 'ombro.R'), LJ = b.lb[0] + b.lb[1], JM = this.jac, bra = sd => Q['cotovelo' + sd].distanceTo(Q['ombro' + sd]) + Q['pulso' + sd].distanceTo(Q['cotovelo' + sd]) || 1, eaM = (bra('.L') + bra('.R')) / 2;
    { const m = { sp: Q['ombro.L'].distanceTo(Q['ombro.R']) / 2, T: ct.distanceTo(qc), N: Math.max(.05, Q.nariz.clone().sub(ct).dot(sobe)) }, q = this.med && dt < 1 ? 1 - Math.exp(-dt / 1.5) : 1; this.med = this.med || { ...m }; for (const n in m) this.med[n] += (m[n] - this.med[n]) * q; }
    const PM = this.med, hh = 1 - suave((Q['pulso.L'].distanceTo(Q['pulso.R']) / eaM - .3) / .5), rel = {}; for (const [sd] of LADOS) { const p = Q['pulso' + sd], ea = bra(sd), rc = p.clone().sub(ct).applyQuaternion(Rci), ro = p.clone().sub(Q['ombro' + sd]).applyQuaternion(Rci), longe = Math.max(0, -ro.y / ea - .28, ro.y / ea - .15, (Math.abs(rc.x) - PM.sp) / ea - .15); rel[sd] = { ea, rc, ro, nb: (1 - suave(longe / .22)) * (1 - suave((ro.length() / ea - .82) / .13)) * (1 - suave((rc.z / PM.N - .95) / .3)), fk: Q['cotovelo' + sd].clone().sub(Q['ombro' + sd]).applyQuaternion(Rci).setLength(b.lb[0]).add(p.clone().sub(Q['cotovelo' + sd]).applyQuaternion(Rci).setLength(b.lb[1])) }; }   // mao acima dos olhos: ja nao e mao no rosto, vale o braco
    const nbM = (rel['.L'].nb + rel['.R'].nb) / 2, alvoMao = (sd, k) => { const { ea, rc, ro, nb } = rel[sd], s = LJ / (ea + (eaM - ea) * hh), n = nb + (nbM - nb) * hh, ax = Math.abs(rc.x), x = ax <= PM.sp ? rc.x * JM.sp / PM.sp : Math.sign(rc.x) * (JM.sp + (ax - PM.sp) * s), y = (ro.y + (rc.y - ro.y) * hh) * s, z0 = ro.z + (rc.z - ro.z) * hh, zb = z0 < 0 ? Math.max(z0, -PM.T) * JM.T / PM.T + Math.min(0, z0 + PM.T) * s : Math.min(z0, PM.N) * JM.N / PM.N + Math.max(0, z0 - PM.N) * s; // solta no ar, a mao segue os ANGULOS do braco da pessoa (o desenho da pose); a posicao so manda quando ela encosta: outra mao, rosto, cintura
      const toca = Math.max(1 - suave((Q['pulso.L'].distanceTo(Q['pulso.R']) / eaM - .3) / .3), n * .75); return V3((x - JM.sp * k) / LJ, y / LJ, (z0 * s + (zb - z0 * s) * n) / LJ).lerp(rel[sd].fk.clone().divideScalar(LJ), 1 - toca); };
    for (const [sd] of LADOS) this.corr[sd].set(0, 0, 0); this.qJunta = null;
    // mao que nao foi lida nao fica dura: os dedos atrasam um pouco em relacao ao pulso, como dedos soltos
    if (dt > 0) for (const [sd, k] of LADOS) { const g = b.G['mao' + sd], a = this.pAnt[sd], w = H['mao' + sd], n = H['i1' + sd].clone().sub(w).cross(H['p1' + sd].clone().sub(w)).normalize().multiplyScalar(k).applyQuaternion(g.q), v = a ? preso01(g.p.clone().sub(a).dot(n) / Math.max(dt, .008) * 5, -14, 34) : 0; this.balanca[sd] += (v - this.balanca[sd]) * (1 - Math.exp(-10 * dt)); this.pAnt[sd] = g.p.clone(); }
    const bracos = dtb => { for (const [sd, k] of LADOS) {
      const o = Q['ombro' + sd], c = Q['cotovelo' + sd], p = Q['pulso' + sd], ea = (c.distanceTo(o) + p.distanceTo(c)) || 1, wb = this.wB[sd] += ((viu ? ve(dir ? .22 : .35, 'cotovelo' + sd, 'pulso' + sd) : 0) - this.wB[sd]) * (dtb ? lento : 0);
      const a = alvoMao(sd, k).add(this.corr[sd]), e = c.clone().sub(o).applyQuaternion(Rci).multiplyScalar(2 / ea), mix = (m, d) => m.map((x, i) => d[i] + (x - d[i]) * wb);
      const fo = this.comDesvio ? this.fora[sd] : V3(0, 0, 0), pc = this.comDesvio && this.poloC[sd];
      const alB = mix([a.x * k, -a.y, a.z], [.22, .06, -.90]).map((x, i) => x + [fo.x * k, -fo.y, fo.z][i]); let poB = pc ? [pc.x * k, -pc.y, pc.z] : mix([e.x * k, -e.y, e.z], [.7, -.6, -.3]);
      // braco quase esticado nao diz para que lado o cotovelo aponta: quanto mais esticado, mais ele guarda a direcao que tinha
      const la = Math.hypot(...alB) || 1, pr = alB.reduce((s, x, i) => s + x * poB[i], 0) / la, per = poB.map((x, i) => x - alB[i] / la * pr), cf0 = Math.hypot(...per) / (Math.hypot(...poB) || 1); let cf = cf0; if (!dir && !pc && this.juntas !== false) { const c = Juntas.cotovelo(alB, poB, ...b.lb); if (c.girou) { poB = c.po; cf = Math.max(cf, .4); } } if (!dir && dtb) { const an = this.poAnt[sd] || poB, u = 1 - Math.exp(-dtb * 60 * Math.min(1, cf * 2) ** 2); poB = this.poAnt[sd] = an.map((x, i) => x + (poB[i] - x) * u); } else if (!dir && this.poAnt[sd] && !pc) poB = this.poAnt[sd];
      this.nota['br' + sd] = { al: alB, po: poB, cf }; const [O, Zb, E] = b.braco(k, alB, poB, [0, 0, 0]); L['ombro' + sd].copy(O); L['braco' + sd].copy(Zb); L['antebraco' + sd].copy(E);
      // mao: pelo leitor de maos quando ha; senao, mais grosseiro, pelos tres pontos de mao que o leitor de corpo da
      const Ra = qmul(Rcw, O, Zb, E).invert(), M = this.mao[sd], viva = !!M && this.agora - M.t < .6, wm = this.wM[sd] += ((viva ? 1 : 0) - this.wM[sd]) * (1 - Math.exp(-9 * dtb)); let loc = I.clone();
      if (viva) loc = dir ? Ra.clone().multiply(M.q) : Juntas.punho(Ra.clone().multiply(M.q), k); else if (wb > .5 && ve(.5, 'indic' + sd, 'mind' + sd)) { const vi = Q['indic' + sd].clone().sub(p), vm = Q['mind' + sd].clone().sub(p); loc = I.clone().slerp(Copia.limita(Ra.clone().multiply(Copia.eixos(vi.clone().add(vm), vi.cross(vm)).multiply(this.maoRef[sd].grossa)), 55), .6); }
      L['mao' + sd].slerp(loc, 1 - Math.exp(-(viva ? dir ? 34 : 22 : dir ? 20 : 8) * dtb)); if (this.qJunta) L['mao' + sd].slerp(Copia.limita(Ra.clone().multiply(this.qJunta[sd]), 85), this.cw);
      // dedos: cada junta dobra o quanto a leitura mediu
      const dq = this.dq[sd], kd = 1 - Math.exp(-24 * dtb); for (const d of 'imrpt') for (const j of [1, 2, 3]) {
        const nm = d + j; if (viva) dq[nm] = (dq[nm] ?? 0) + (M.g[nm] - (dq[nm] ?? 0)) * kd; const medido = new THREE.Quaternion().setFromAxisAngle(d === 't' ? this.eixoT[j - 1] : QYeixo, (dq[nm] ?? 0) * G2R), q = b.maoS[nm].clone(); if (wm < .99 && d !== 't') q.multiply(new THREE.Quaternion().setFromAxisAngle(QYeixo, (this.balanca[sd] * (1 + .12 * 'imrp'.indexOf(d)) + 5 * 'imrp'.indexOf(d)) * G2R)); q.slerp(medido, wm); if (this.qJunta) q.slerp(I, .85 * this.cw); L[nm + sd].copy(k > 0 ? q : espQ(q));
      }
    } }; bracos(dt); b.aplica();
    // CONTATO: com as maos juntas, a leitura nao serve mais (uma tapa a outra). A regra passa a ser o contato: palma com palma, no meio do caminho entre as duas
    { const alvo = viu ? Math.max(this.junta, this.agora >= this.palmaT && this.agora - this.palmaT < .10 ? 1 : 0) : 0; this.cw += (alvo - this.cw) * (1 - Math.exp(-(alvo > this.cw ? 45 : 16) * dt)); }
    if (this.cw > .02 && !this.semJunta) {
      const W = sd => b.G['mao' + sd].p, fa = sd => nz(W(sd).clone().sub(b.G['antebraco' + sd].p)), M = W('.L').clone().add(W('.R')).multiplyScalar(.5), f = nz(fa('.L').add(fa('.R'))), u = V3(1, 0, 0).applyQuaternion(Rcw); u.addScaledVector(f, -u.dot(f)); nz(u); const T = {}, tomba = .10; this.qJunta = {};
      for (const [sd, k] of LADOS) { T[sd] = W(sd).clone().lerp(M.clone().addScaledVector(u, k * .066), this.cw); const fi = nz(f.clone().addScaledVector(u, -k * tomba)); this.qJunta[sd] = Copia.eixos(fi, u).multiply(this.maoRef[sd].fina); }
      for (let it = 0; it < 3; it++) { for (const [sd] of LADOS) this.corr[sd].add(T[sd].clone().sub(W(sd)).applyQuaternion(Rci).multiplyScalar(1 / LJ)); bracos(0); b.aplica(); }
    }
    // MAO NO ROSTO: a cabeca da Jac e maior que a de uma pessoa. Perto do rosto a mao e medida a partir do rosto, no tamanho do rosto dela: boca com boca, queixo com queixo
    if (viu && this.cw < .5 && !this.semJunta) {
      const ce = meio('orelha.L', 'orelha.R'), ft = Q.nariz.distanceTo(ce) || .1, Rq = this.Rh, Gc = b.G.cabeca, cj = V3(0, .50, -.66).sub(H.cabeca).applyQuaternion(Gc.q).add(Gc.p), pega = {}; let algum = false;
      for (const [sd] of LADOS) { const c = Q['pulso' + sd].clone().add(Q['indic' + sd]).add(Q['mind' + sd]).divideScalar(3), v = c.sub(ce), d = Math.hypot(v.x, v.z, v.y > 0 ? .45 * v.y : .3 * v.y + Math.min(0, v.y + 1.8 * ft)) / ft, w = 1 - suave((d - 1.5) / 1.1); { const vista = Q.nariz.y < ce.y + .02 ? 1 : 0, y0 = -Math.sqrt(Math.max(0, (1.3 * ft) ** 2 - v.x * v.x - v.z * v.z)); v.y = preso01(v.y, -1.5 * ft, 1.5 * ft); if (vista) v.y += (y0 - v.y) * .85; }   /* de lado o que se ve e exato; a profundidade e palpite. Mao vista na frente de um rosto visto esta encostada nele, do lado da camera */ pega[sd] = 0; if (w < .02) continue; const g = b.G['mao' + sd], cm = this.maoPts[sd][1].clone().applyQuaternion(g.q).add(g.p), alvo = cj.clone().add(v.multiplyScalar(.50 / ft)); pega[sd] = w; algum = true; this.corr[sd].add(alvo.sub(cm).applyQuaternion(Rci).multiplyScalar(w / LJ)); }
      if (algum) { bracos(0); b.aplica(); }
    }
    // o braco fica onde a pessoa pos; quem cede e a roupa (pano.js). So o corpo barra: se a leitura pos o braco dentro do tronco ou da coxa, ele sai o minimo.
    // Conta direta, sem memoria: ombro fixo, cotovelo e pulso como pontos com distancia fixa entre si; cada ponto do braco que entrou no corpo e posto na superficie
    if (this.col && !this.semDesvio) {
      let mexeu = false;
      for (const [sd, k] of LADOS) {
        const { S, E0, W0, E, W, l1, l2, n } = this.livra(sd);
        // suaviza so o desvio (nunca o movimento da pessoa): entra depressa, sai devagar
        const fo = this.fora[sd], fc = this.foraC[sd], alvo = n ? W.clone().sub(W0).applyQuaternion(Rci).multiplyScalar(1 / (l1 + l2)) : V3(0, 0, 0), alvoC = n ? E.clone().sub(E0).applyQuaternion(Rci).multiplyScalar(1 / l1) : V3(0, 0, 0), kk = (a, c) => 1 - Math.exp(-(c.lengthSq() > a.lengthSq() ? 45 : 14) * dt);
        // W0 ja esta no lugar da pessoa (o desvio e somado depois, em cima da pose crua)
        fo.lerp(alvo, kk(fo, alvo)); fc.lerp(alvoC, kk(fc, alvoC)); if (fo.lengthSq() + fc.lengthSq() > 1e-6) { mexeu = true; this.poloC[sd] = E0.clone().sub(S).applyQuaternion(Rci).multiplyScalar(1 / l1).add(fc); } else this.poloC[sd] = null;
      }
      if (mexeu) { this.comDesvio = true; bracos(0); this.comDesvio = false; b.aplica(); }
    } else for (const [sd] of LADOS) { this.fora[sd].set(0, 0, 0); this.foraC[sd].set(0, 0, 0); }
    Object.assign(this.nota, { raiz: b.raiz.clone(), Rp: Rp.clone(), t3: t3.clone(), Rh: this.Rh.clone(), Rcw: Rcw.clone() });
  }
}
const QYeixo = new THREE.Vector3(0, 1, 0);

/* LEITOR: camera ou video gravado, lido pelo MediaPipe. Tudo fica dentro da pasta mp/, guardado como texto, para abrir ate sem servidor. */
class Leitor {
  constructor(video) { this.v = video; this.usa = { maos: true, rosto: true }; this.pronto = false; this.tv = -1; this.ms = 0; this.i = 0; this.porSeg = 0; this.cont = 0; this.t1 = 0; this.fonte = null; }
  static poe(src) { return new Promise((ok, erro) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => erro(new Error('Não consegui carregar ' + src)); document.head.appendChild(s); }); }
  static async tem() { if (!window.MPVisao) await Leitor.poe(Leitor.base + 'visao.js'); }
  static bytes(nome) { const bin = atob(window.MP_B64[nome]); delete window.MP_B64[nome]; const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; }
  async carrega(diz = () => { }) {
    if (this.pronto) return; if (this.carga) return this.carga;
    return this.carga = (async () => {
      const base = Leitor.base, pede = async (n, i) => { diz(`Carregando o leitor de movimento (${i} de 5)…`); if (!(window.MP_B64 || {})[n]) await Leitor.poe(base + n + '.js'); return Leitor.bytes(n); };
      diz('Carregando o leitor de movimento (1 de 5)…'); if (!window.MPVisao) await Leitor.poe(base + 'visao.js'); const V = window.MPVisao, wasm = await pede('wasm', 2), f0 = window.fetch;
      // o MediaPipe pede o arquivo .wasm pela rede; aqui ele ja esta na memoria, entao a resposta e montada na hora
      window.fetch = (u, o) => /vision_wasm_internal\.wasm/.test(String((u && u.url) || u)) ? Promise.resolve(new Response(wasm, { headers: { 'Content-Type': 'application/wasm' } })) : f0.call(window, u, o);
      const arq = { wasmLoaderPath: base + 'vision_wasm_internal.js', wasmBinaryPath: base + 'vision_wasm_internal.wasm' };
      const cria = async (Classe, modelo, mais) => { let erro; for (const delegate of Leitor.modos) try { return await Classe.createFromOptions(arq, { baseOptions: { modelAssetBuffer: modelo, delegate }, runningMode: 'VIDEO', ...mais }); } catch (e) { erro = e; } throw erro; };
      try {
        this.pose = await cria(V.PoseLandmarker, await pede('pose', 3), { numPoses: 1 });
        this.maos = await cria(V.HandLandmarker, await pede('maos', 4), { numHands: 2 });
        this.rosto = await cria(V.FaceLandmarker, await pede('rosto', 5), { numFaces: 1, outputFaceBlendshapes: true, outputFacialTransformationMatrixes: true });
      } finally { window.fetch = f0; }
      this.pronto = true;
    })().catch(e => { this.carga = null; throw e; });
  }
  async camera() { this.fecha(); const st = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } } }); this.st = st; const v = this.v; v.srcObject = st; v.muted = true; v.loop = false; await v.play(); this.fonte = 'camera'; }
  async arquivo(f) { this.fecha(); const v = this.v; this.url = URL.createObjectURL(f); v.src = this.url; v.loop = true; v.muted = false; try { await v.play(); } catch (e) { v.muted = true; await v.play(); } this.fonte = 'video'; }
  fecha() { const v = this.v; if (this.st) { this.st.getTracks().forEach(t => t.stop()); this.st = null; } try { v.pause(); } catch (e) { } v.srcObject = null; if (this.url) { URL.revokeObjectURL(this.url); this.url = null; v.removeAttribute('src'); v.load(); } this.fonte = null; this.tv = -1; }
  /* devolve uma leitura quando ha imagem nova; senao, nada */
  le() {
    const v = this.v; if (this.fonte === 'toma' || !this.pronto || !this.fonte || v.readyState < 2 || !v.videoWidth || v.currentTime === this.tv) return null; this.tv = v.currentTime; const t0 = performance.now(), r = {}; this.i++;
    try {
      const p = this.pose.detectForVideo(v, t0); if (p.worldLandmarks && p.worldLandmarks[0]) { r.corpo = p.worldLandmarks[0]; r.corpoImg = p.landmarks[0]; r.aspecto = v.videoWidth / v.videoHeight; }
      const reveza = this.ms > 26 && this.usa.maos && this.usa.rosto;                       // aparelho apertado: maos num quadro, rosto no outro
      if (this.usa.maos && (!reveza || this.i % 2 === 0)) { const h = this.maos.detectForVideo(v, t0); r.maos = (h.worldLandmarks || []).map((m, i) => ({ mundo: m, img: h.landmarks[i] })); }
      if (this.usa.rosto && (!reveza || this.i % 2 === 1)) { const f = this.rosto.detectForVideo(v, t0); if (f.faceBlendshapes && f.faceBlendshapes[0]) { const bs = {}; for (const c of f.faceBlendshapes[0].categories) bs[c.categoryName] = c.score; const m = f.facialTransformationMatrixes && f.facialTransformationMatrixes[0]; r.rosto = { bs, m: m && m.data }; } }
    } catch (e) { this.erro = e; return null; }
    const ag = performance.now(); this.ms += (ag - t0 - this.ms) * .12; this.cont++; if (ag - this.t1 > 1000) { this.porSeg = Math.round(this.cont * 1000 / (ag - this.t1)); this.cont = 0; this.t1 = ag; } return r;
  }
}
Leitor.base = 'mp/'; Leitor.modos = ['GPU', 'CPU'];
