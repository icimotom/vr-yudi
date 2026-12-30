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
  constructor(parado = 1.0, solto = 1.8) { this.p = parado; this.s = solto; this.x = null; }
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
    this.b = b; this.espelho = true; this.F = {}; this.Z = {}; this.A = {}; this.Q = {}; this.V = {}; this.wP = 0; this.wB = { '.L': 0, '.R': 0 }; this.wM = { '.L': 0, '.R': 0 }; this.mao = {}; this.dq = { '.L': {}, '.R': {} }; this.rosto = null; this.cab = null; this.fix = {}; this.apoio = { '.L': true, '.R': true }; this.t = 0; this.tc = -9; this.tr = -9; this.nivel = new THREE.Quaternion(); this.prumo = null; this.fora = { '.L': V3(0, 0, 0), '.R': V3(0, 0, 0) }; this.col = null; this.foraC = { '.L': V3(0, 0, 0), '.R': V3(0, 0, 0) }; this.anda = true; this.andando = false; this.chaoA = null; this.tch = -9; this.emAnt = {}; this.vp = {}; this.area = [-2.6, 5, -7, 7];
    const H = b.H, X = V3(1, 0, 0), m = (a, c) => H[a].clone().add(H[c]).multiplyScalar(.5), ang = (a, c) => a.angleTo(c) / G2R;
    this.U = V3(H.quadril.x, H.quadril.y, 0);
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
    this.parada();
  }
  /* o corpo como obstaculo para a mao: tronco, coxas, cabeca (a cabeca com menos folga, para a mao chegar perto do rosto) */
  corpo(col, panos) { this.col = col; this.quaisBraco = col.l.map(c => /peito|cintura|barriga|quadril/.test(c.o) ? 0 : false); this.panos = panos || []; const H = this.b.H; this.maoPts = {}; for (const [sd] of LADOS) { const tip = H['m3' + sd].clone().multiplyScalar(1.9).addScaledVector(H['m2' + sd], -.9).sub(H['mao' + sd]); this.maoPts[sd] = [.15, .55, 1].map(f => tip.clone().multiplyScalar(f)); } this.quaisMao = col.l.map(c => c.o === 'peito' ? .06 : /cintura|barriga|quadril|coxa|pescoco/.test(c.o) ? 0 : c.o === 'cabeca' ? -.08 : false); }
  /* pontos de espera: a propria Jac, de pe, bracos soltos */
  parada() {
    const H = this.b.H, A = this.A, de = { ombro: 'braco', quadril: 'coxa', joelho: 'canela', tornoz: 'pe' }, c = H.cabeca.clone().add(V3(0, 0, .45));
    for (const [sd, k] of LADOS) {
      for (const n in de) A[n + sd] = H[de[n] + sd].clone();
      A['cotovelo' + sd] = A['ombro' + sd].clone().addScaledVector(nz(V3(.40 * k, .05, -1)), .86); A['pulso' + sd] = A['cotovelo' + sd].clone().addScaledVector(nz(V3(.22 * k, -.25, -1)), .74);
      A['indic' + sd] = A['pulso' + sd].clone().add(V3(.02 * k, -.06, -.2)); A['mind' + sd] = A['pulso' + sd].clone().add(V3(.02 * k, .06, -.2));
      A['calc' + sd] = A['tornoz' + sd].clone().addScaledVector(this.pe0[sd], -.2); A['ponta' + sd] = A['tornoz' + sd].clone().addScaledVector(this.pe0[sd], .6); A['orelha' + sd] = c.clone().add(V3(.4 * k, 0, 0));
    }
    A.nariz = c.clone().addScaledVector(this.frente0, .6); for (const n in A) { this.Q[n] = A[n].clone(); this.V[n] = 0; }
  }
  /* chega uma leitura nova. r = { corpo: 33 pontos no espaco, corpoImg: os mesmos na imagem, maos: [{ mundo, img }], rosto: { bs, m } } */
  recebe(r, t) {
    const s = this.espelho ? -1 : 1, lado = i => (i === 0) !== this.espelho ? '.L' : '.R', J0 = p => V3(s * p.x, p.z, -p.y), J = p => J0(p).applyQuaternion(this.nivel);
    if (r.corpo) {
      const c = r.corpo, poe = (n, p) => { const v = (this.F[n] || (this.F[n] = new Euro())).passa(J(p), t), a = this.Z[n] || (this.Z[n] = v.clone()), d = v.clone().sub(a), l = d.length(); if (l > .012) a.addScaledVector(d, (l - .012) / l); this.A[n] = a; this.V[n] = p.visibility ?? 1; };   // zona morta de 1,2 cm: ponto que so treme fica parado; ponto que anda e seguido
      // prumo: a camera quase nunca esta reta. Quem esta de pe tem o quadril, na media, em cima dos pes; essa linha vira o "para cima"
      const sobe = J0(c[23]).add(J0(c[24])).sub(J0(c[27])).sub(J0(c[28])); if (Math.min(...[23, 24, 27, 28].map(i => c[i].visibility ?? 1)) > .6 && sobe.z > 0) { nz(sobe); this.prumo = this.prumo ? this.prumo.lerp(sobe, 1 - Math.exp(-preso01(t - this.tc, 0, .2) / 4)) : sobe; this.nivel = Copia.limita(new THREE.Quaternion().setFromUnitVectors(nz(this.prumo.clone()), V3(0, 0, 1)), 35); }
      if (this.tc < 0 || t - this.tc > 1) { this.F = {}; this.Z = {}; }                                       // voltou depois de sumir: nao arrasta o passado
      // onde a pessoa esta no chao: o tamanho dela na imagem diz a distancia da camera; a posicao do quadril na imagem diz o lado.
      // O tamanho e medido comparando os mesmos ossos no espaco (metros) e na imagem, entao agachar ou virar de lado nao engana a conta
      if (r.corpoImg) { const im = r.corpoImg, asp = r.aspecto || .75, seg = [[11, 23], [12, 24], [23, 25], [24, 26], [25, 27], [26, 28], [11, 12], [23, 24]].filter(([a, d]) => Math.min(c[a].visibility ?? 1, c[d].visibility ?? 1) > .5); let m = 0, u = 0; for (const [a, d] of seg) { m += Math.hypot(c[a].x - c[d].x, c[a].y - c[d].y); u += Math.hypot((im[a].x - im[d].x) * asp, im[a].y - im[d].y); }
        if (seg.length >= 4 && u > .05) { const mpu = m / u, tg = asp < 1 ? .70 : .435; if (this.tch < 0 || t - this.tch > 1) this.Fc = null; const F = this.Fc || (this.Fc = [new Euro(1, 1.5), new Euro(.35, .6)]); this.chaoA = V3(F[0].passa(V3(s * ((im[23].x + im[24].x) / 2 - .5) * asp * mpu, 0, 0), t).x, F[1].passa(V3(0, mpu / (2 * tg), 0), t).y, 0); this.tch = t; } }
      for (const n in MP_CORPO) { const v = MP_CORPO[n]; if (v.length) v.forEach((ix, i) => poe(n + lado(i), c[ix])); else poe(n, c[v]); } this.tc = t;
    }
    // cada mao lida vai para o lado do pulso mais proximo dela na imagem (o nome "esquerda/direita" do leitor nao e confiavel)
    if (r.maos && r.corpoImg) {
      const usado = {}; for (const h of r.maos) {
        const d = i => Math.hypot(h.img[0].x - r.corpoImg[i].x, h.img[0].y - r.corpoImg[i].y), i = d(15) < d(16) ? 0 : 1, sd = lado(i), dist = Math.min(d(15), d(16)); if (dist > .25 || (usado[sd] !== undefined && usado[sd] < dist)) continue; usado[sd] = dist;
        const p = h.mundo.map(J), ang = (a, c) => a.angleTo(c) / G2R, v = (a, c) => p[c].clone().sub(p[a]), g = {};
        for (const dd of 'imrp') { const [a, c, e, f] = MP_DEDOS[dd]; g[dd + 1] = Math.max(0, ang(v(0, a), v(a, c)) - this.dedo0[dd]); g[dd + 2] = ang(v(a, c), v(c, e)); g[dd + 3] = ang(v(c, e), v(e, f)); }
        g.t1 = preso01((this.dedo0.t - ang(v(1, 2), v(0, 5))) * 1.2, -15, 50); g.t2 = ang(v(1, 2), v(2, 3)); g.t3 = ang(v(2, 3), v(3, 4));
        this.mao[sd] = { q: Copia.eixos(v(0, 9), v(0, 5).cross(v(0, 17))).multiply(this.maoRef[sd].fina), g, t };
      }
    }
    if (r.rosto) {
      const bs = r.rosto.bs, g = n => bs[n] || 0, md = (a, c) => (g(a) + g(c)) / 2, r01 = (x, a, c) => preso01((x - a) / (c - a));
      const sor = r01(md('mouthSmileLeft', 'mouthSmileRight'), .12, .65), boca = r01(g('jawOpen'), .04, .5), pis = r01(md('eyeBlinkLeft', 'eyeBlinkRight'), .3, .62);
      this.rosto = { sorriso: 1.25 * sor, abrir: Math.min(1, boca * (1 - sor) + .4 * r01(g('mouthFunnel'), .2, .7)), abrir_sorrindo: boca * sor, piscar: sor > .55 ? 0 : pis, fechar_sorrindo: sor > .55 ? pis : 0, erguer: r01(g('browInnerUp') * .5 + md('browOuterUpLeft', 'browOuterUpRight') * .7, .12, .6), franzir: r01(md('browDownLeft', 'browDownRight'), .2, .7) }; this.tr = t;
      if (r.rosto.m) { const C = new THREE.Matrix4().set(s, 0, 0, 0, 0, 0, -1, 0, 0, 1, 0, 0, 0, 0, 0, 1), R = C.clone().multiply(new THREE.Matrix4().extractRotation(new THREE.Matrix4().fromArray(r.rosto.m))).multiply(C.clone().transpose()); this.cab = { q: this.nivel.clone().multiply(new THREE.Quaternion().setFromRotationMatrix(R)), t }; }
    }
    this.agora = t;
  }
  /* o que o leitor esta vendo, para avisar a pessoa */
  estado() { const t = this.agora || 0; return t - this.tc > .7 || this.tc < 0 ? 'ninguem' : this.wP > .5 ? 'inteiro' : 'meio'; }
  /* a cada quadro de desenho: anda ate a ultima leitura e resolve o corpo */
  passo(dt) {
    const b = this.b, H = b.H, L = b.loc, Q = this.Q, A = this.A, V = this.V, k1 = 1 - Math.exp(-26 * dt), lento = 1 - Math.exp(-5 * dt), Z = V3(0, 0, 1), I = new THREE.Quaternion(); this.t += dt; if (this.agora !== undefined) this.agora += dt;
    for (const n in A) Q[n].lerp(A[n], k1);
    const ve = (lim, ...n) => Math.min(...n.map(x => V[x] ?? 0)) > lim ? 1 : 0, meio = (a, c) => Q[a].clone().add(Q[c]).multiplyScalar(.5), viu = this.estado() !== 'ninguem';
    this.wP += ((viu ? ve(.5, 'joelho.L', 'joelho.R', 'tornoz.L', 'tornoz.R') : 0) - this.wP) * lento;
    // 1. tronco: a bacia segue a linha dos quadris, o peito a linha dos ombros; a coluna reparte a diferenca
    const qc = meio('quadril.L', 'quadril.R'), sobe = nz(meio('ombro.L', 'ombro.R').sub(qc)), Rp0 = Copia.eixos(Q['quadril.L'].clone().sub(Q['quadril.R']), Z.clone().lerp(sobe, .45)).multiply(this.rp0), Rc0 = Copia.eixos(Q['ombro.L'].clone().sub(Q['ombro.R']), sobe).multiply(this.rc0), kf = 1 - Math.exp(-20 * dt), Rp = this.sRp = dt > 1 ? Rp0 : Copia.firma(this.sRp, Rp0, kf, 1.2 * G2R), Rc = this.sRc = dt > 1 ? Rc0 : Copia.firma(this.sRc, Rc0, kf, 1.2 * G2R);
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
    if (anda) { const base = V3(H.quadril.x, H.quadril.y, 0); if (!this.andando) { this.chao0 = this.chaoA.clone().sub(this.U.clone().sub(base).multiplyScalar(1 / esc)); this.chao = this.chaoA.clone(); } { const d = this.chaoA.clone().sub(this.chao), zona = [.03, .10]; ['x', 'y'].forEach((e, i) => { const v = d[e], a = Math.abs(v) - zona[i]; if (a > 0) this.chao[e] += Math.sign(v) * a * k1; }); }   // parada, a pessoa nao e arrastada pelo tremor da leitura
      const al = this.chao.clone().sub(this.chao0).multiplyScalar(esc).add(base); this.U.set(preso01(al.x, this.area[0], this.area[1]), preso01(al.y, base.y + this.area[2], base.y + this.area[3]), 0); } this.andando = anda;
    // pe apoiado: baixo e, andando, tambem quase parado no chao (o pe que vai para a frente passa baixo, mas rapido)
    pes.forEach((p, i) => { let ok = this.wP < .5 || zs[i] - zmin < (this.apoio[p.sd] ? .26 : .10); const em = this.U.clone().add(d2(p)); if (anda) { const a = this.emAnt[p.sd], v = this.vp[p.sd] = a && dt > 0 ? (this.vp[p.sd] || 0) * .6 + .4 * em.distanceTo(a) / dt : 0; ok = ok && v < (this.apoio[p.sd] ? 2.6 : 1.4); } this.emAnt[p.sd] = em; this.apoio[p.sd] = ok; if (ok && this.fix[p.sd] && !anda) { soma.add(this.fix[p.sd]).sub(d2(p)); n++; } });
    if (n) this.U.copy(soma.multiplyScalar(1 / n));
    const longe = V3(this.U.x - H.quadril.x, this.U.y - H.quadril.y, 0), volta = !anda && longe.length() > 1.6 ? longe.multiplyScalar(1 - Math.exp(-.8 * dt)) : null; if (volta) this.U.sub(volta);   // andou para fora da cena: volta devagar
    this.rz = this.rz === undefined || dt > 1 ? tz - zmin : this.rz + (tz - zmin - this.rz) * (1 - Math.exp(-14 * dt)); b.raiz.set(this.U.x, this.U.y, this.rz);
    for (const p of pes) {
      const sd = p.sd, em = this.U.clone().add(d2(p)); if (!this.apoio[sd]) this.fix[sd] = null; else if (!this.fix[sd]) this.fix[sd] = em.clone(); else { if (volta) this.fix[sd].sub(volta); this.fix[sd].lerp(em, 1 - Math.exp(-2.5 * dt)); }
      if (this.apoio[sd]) em.lerp(this.fix[sd], .85); const hip = p.off.clone().add(b.raiz), an = V3(em.x, em.y, Math.max(tz, b.raiz.z + p.off.z + p.rel.z));
      // pe: aponta do calcanhar para a ponta; perto do chao deita, e a ponta nunca entra no chao
      const pv = ve(.5, 'calc' + sd, 'ponta' + sd) * this.wP, fr = V3(0, -1, 0).applyQuaternion(Rp), f0 = this.pe0[sd].clone().applyAxisAngle(Z, Math.atan2(fr.x, -fr.y));
      const f = nz(f0.lerp(nz(Q['ponta' + sd].clone().sub(Q['calc' + sd])), pv)); f.z = preso01(f.z, -.85, .45) * (1 - .8 * (1 - suave((an.z - tz) / .25))); nz(f);
      const lat = nz(Z.clone().cross(f)), Rf = Copia.eixos(lat, lat.clone().cross(f).negate()).multiply(this.rf0[sd]), osso = H['dedos' + sd].clone().sub(H['pe' + sd]), falta = b.chao + b.zb + .045 - (an.z + osso.clone().applyQuaternion(Rf).z);
      if (falta > 0) Rf.premultiply(new THREE.Quaternion().setFromAxisAngle(lat, -Math.asin(Math.min(1, falta / osso.length()))));
      const [R1, R2] = b.perna(Rp, hip, an, p.polo, sd), cai = Math.asin(preso01(-this.pe0[sd].clone().applyQuaternion(Rf).z, -1, 1)) / G2R;
      L['coxa' + sd].copy(Rp).invert().multiply(R1); L['canela' + sd].copy(R1).invert().multiply(R2); L['pe' + sd].copy(R2).invert().multiply(Rf); L['dedos' + sd].copy(gira(QX, -Math.max(0, cai) * (1 - suave((an.z - tz - .3) / .3))));
    }
    // 3. cabeca: pelo rosto quando ele esta sendo lido; senao por nariz e orelhas
    let Rh; if (this.cab && this.agora - this.cab.t < .5) Rh = this.cab.q; else { const xe = Q['orelha.L'].clone().sub(Q['orelha.R']), fr = Q.nariz.clone().sub(meio('orelha.L', 'orelha.R')); Rh = Copia.eixos(xe, fr.cross(xe)).multiply(this.rh0); }
    this.Rh = dt > 1 ? Rh.clone() : Copia.firma(this.Rh, Rh, 1 - Math.exp(-11 * dt), (this.cab && this.agora - this.cab.t < .5 ? 1 : 3) * G2R); const dh = Copia.limita(Rci.clone().multiply(this.Rh), 72); L.pescoco.identity().slerp(dh, .38); L.cabeca.copy(L.pescoco).invert().multiply(dh);
    // 4. bracos: mao em relacao ao ombro, em fracoes do braco da pessoa; o cotovelo aponta para onde o dela aponta
    const bracos = dtb => { for (const [sd, k] of LADOS) {
      const o = Q['ombro' + sd], c = Q['cotovelo' + sd], p = Q['pulso' + sd], ea = (c.distanceTo(o) + p.distanceTo(c)) || 1, wb = this.wB[sd] += ((viu ? ve(.35, 'cotovelo' + sd, 'pulso' + sd) : 0) - this.wB[sd]) * (dtb ? lento : 0);
      const a = p.clone().sub(o).applyQuaternion(Rci).multiplyScalar(1 / ea), e = c.clone().sub(o).applyQuaternion(Rci).multiplyScalar(2 / ea), mix = (m, d) => m.map((x, i) => d[i] + (x - d[i]) * wb);
      const fo = this.fora[sd];
      const [O, Zb, E] = b.braco(k, mix([a.x * k, -a.y, a.z], [.22, .06, -.90]).map((x, i) => x + [fo.x * k, -fo.y, fo.z][i]), mix([e.x * k, -e.y, e.z], [.7, -.6, -.3]).map((x, i) => x + [this.foraC[sd].x * k, -this.foraC[sd].y, this.foraC[sd].z][i]), [0, 0, 0]); L['ombro' + sd].copy(O); L['braco' + sd].copy(Zb); L['antebraco' + sd].copy(E);
      // mao: pelo leitor de maos quando ha; senao, mais grosseiro, pelos tres pontos de mao que o leitor de corpo da
      const Ra = qmul(Rcw, O, Zb, E).invert(), M = this.mao[sd], viva = !!M && this.agora - M.t < .6, wm = this.wM[sd] += ((viva ? 1 : 0) - this.wM[sd]) * (1 - Math.exp(-9 * dtb)); let loc = I.clone();
      if (viva) loc = Copia.limita(Ra.clone().multiply(M.q), 88); else if (wb > .5 && ve(.5, 'indic' + sd, 'mind' + sd)) { const vi = Q['indic' + sd].clone().sub(p), vm = Q['mind' + sd].clone().sub(p); loc = I.clone().slerp(Copia.limita(Ra.clone().multiply(Copia.eixos(vi.clone().add(vm), vi.cross(vm)).multiply(this.maoRef[sd].grossa)), 55), .6); }
      L['mao' + sd].slerp(loc, 1 - Math.exp(-(viva ? 22 : 8) * dtb));
      // dedos: cada junta dobra o quanto a leitura mediu
      const dq = this.dq[sd], kd = 1 - Math.exp(-24 * dtb); for (const d of 'imrpt') for (const j of [1, 2, 3]) {
        const nm = d + j; if (viva) dq[nm] = (dq[nm] ?? 0) + (M.g[nm] - (dq[nm] ?? 0)) * kd; const medido = new THREE.Quaternion().setFromAxisAngle(d === 't' ? this.eixoT[j - 1] : QYeixo, (dq[nm] ?? 0) * G2R), q = b.maoS[nm].clone().slerp(medido, wm); L[nm + sd].copy(k > 0 ? q : espQ(q));
      }
    } }; bracos(dt); b.aplica();
    // corpo e roupa como obstaculo para o braco inteiro, no mesmo quadro: com a pose pronta, confere mao, antebraco, cotovelo e braco.
    // Quem entrou no corpo ou ficou atras da roupa empurra para fora o alvo da mao e a direcao do cotovelo; ai so os bracos sao refeitos
    if (this.col && !this.semDesvio) {
      const X = [0, 0, 0], fora = (w, raio, quais) => {       // quanto, e para onde, o ponto w (com esse raio) precisa sair
        const s = V3(0, 0, 0); X[0] = w.x; X[1] = w.y; X[2] = w.z; if (this.col.tira(X, 0, raio + (quais === this.quaisBraco ? .05 : 0), quais)) s.set(X[0] - w.x, X[1] - w.y, X[2] - w.z);
        let fundo = 0, nx = 0, ny = 0, nz2 = 0; for (const P of this.panos) { if (!P.liga) continue; const B = P.A1 || P.X, Nn = P.Nn, f = P.fora || 1; let md = .16, bj = -1; for (let j = 0; j < P.N; j++) { const dx = w.x - B[j * 3], dy = w.y - B[j * 3 + 1], dz = w.z - B[j * 3 + 2], d = dx * dx + dy * dy + dz * dz; if (d < md) { md = d; bj = j; } } if (bj < 0) continue;
          const u = bj * 3, er = ((w.x - B[u]) * Nn[u] + (w.y - B[u + 1]) * Nn[u + 1] + (w.z - B[u + 2]) * Nn[u + 2]) * f, e = er - raio - .06; if (md - er * er > .0625 || (bj >= P.N - P.C && w.z < B[u + 2] - .05) || (bj < P.C && w.z > B[u + 2] + .05)) continue;   // longe para o lado, abaixo da barra ou acima da borda de cima: nao e atravessar
          if (e < -fundo && e > -.45) { fundo = -e; nx = Nn[u] * f; ny = Nn[u + 1] * f; nz2 = Nn[u + 2] * f; } }
        if (fundo > 0) s.add(V3(nx, ny, nz2).multiplyScalar(Math.min(fundo, .12))); return s; };
      let mexeu = false; for (const [sd] of LADOS) {
        const fo = this.fora[sd], fc = this.foraC[sd], Gb = b.G['braco' + sd].p, Ge = b.G['antebraco' + sd].p, g = b.G['mao' + sd], em = V3(0, 0, 0), ec = V3(0, 0, 0);
        for (const lp of this.maoPts[sd]) { const d = fora(lp.clone().applyQuaternion(g.q).add(g.p), .06, this.quaisMao); if (d.lengthSq() > em.lengthSq()) em.copy(d); }
        // braco, cotovelo e antebraco: [ponto, raio, a que fracao do braco fica]. Mexer a mao 1/fracao move esse ponto o que falta
        for (const [w, raio, fr] of [[Gb.clone().lerp(Ge, .55), .125, .3], [Ge, .10, .54], [Ge.clone().lerp(g.p, .5), .09, .77]]) { const d = fora(w, raio, this.quaisBraco); if (d.lengthSq() < 1e-8) continue; if (d.lengthSq() > ec.lengthSq()) ec.copy(d); const dm = d.clone().multiplyScalar(Math.min(2, 1 / fr) * .5); if (dm.lengthSq() > em.lengthSq()) em.copy(dm); }
        if (em.lengthSq() > 1e-8) { fo.add(em.applyQuaternion(Rci).multiplyScalar(.9 / 1.6)); mexeu = true; } else fo.multiplyScalar(Math.exp(-4 * dt));
        if (ec.lengthSq() > 1e-8) { fc.add(ec.applyQuaternion(Rci).multiplyScalar(1.2)); mexeu = true; } else fc.multiplyScalar(Math.exp(-4 * dt));
        if (fo.length() > .5) fo.setLength(.5); if (fc.length() > 1.2) fc.setLength(1.2);
      }
      if (mexeu) { bracos(0); b.aplica(); }
    } else for (const [sd] of LADOS) { this.fora[sd].set(0, 0, 0); this.foraC[sd].set(0, 0, 0); }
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
    const v = this.v; if (!this.pronto || !this.fonte || v.readyState < 2 || !v.videoWidth || v.currentTime === this.tv) return null; this.tv = v.currentTime; const t0 = performance.now(), r = {}; this.i++;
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
