/* BONECO: esqueleto, dobras que se corrigem sozinhas, pernas e bracos que se resolvem pelo alvo (cinematica inversa).
   Serve para qualquer personagem exportado por exporta.py. Todos os ossos comecam sem giro, entao a conta e curta. */
const G2R = Math.PI / 180, V3 = (x, y, z) => new THREE.Vector3(x, y, z), QX = V3(1, 0, 0), QYf = V3(0, -1, 0), QZ = V3(0, 0, 1);
const gira = (eixo, g) => new THREE.Quaternion().setFromAxisAngle(eixo, g * G2R), qmul = (...q) => q.reduce((a, b) => a.multiply(b), new THREE.Quaternion()), nz = v => v.normalize(), preso01 = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
const espQ = q => new THREE.Quaternion(q.x, -q.y, -q.z, q.w);                 // espelho esquerda-direita
const _b = new THREE.Matrix4(); function base(d, b) { const x = d.clone().normalize(), z = b.clone().addScaledVector(x, -b.dot(x)).normalize(), y = x.clone().cross(z); _b.makeBasis(x, z, y); return new THREE.Quaternion().setFromRotationMatrix(_b); }
const leva = (d1, b1, d0, b0) => base(d1, b1).multiply(base(d0, b0).invert());
class Boneco {
  constructor(I) {
    this.I = I; this.H = {}; this.pai = {}; this.ordem = I.ossos.map(o => o.n); I.ossos.forEach(o => { this.H[o.n] = V3(...o.h); this.pai[o.n] = o.p; }); this.G = {}; this.loc = {}; this.ordem.forEach(n => { this.G[n] = { q: new THREE.Quaternion(), p: this.H[n].clone() }; this.loc[n] = new THREE.Quaternion(); }); this.raiz = this.H.quadril.clone();
    this.osso = {}; this.ordem.forEach(n => { const b = this.osso[n] = new THREE.Bone(); b.name = n; b.position.copy(this.H[n]); if (this.pai[n]) { b.position.sub(this.H[this.pai[n]]); this.osso[this.pai[n]].add(b); } });
    const L = I.ordem_pele.map(n => this.osso[n]), inv = I.ordem_pele.map(n => new THREE.Matrix4().makeTranslation(-this.H[n].x, -this.H[n].y, -this.H[n].z)); this.esq = new THREE.Skeleton(L, inv);
    const d = (a, b) => this.H[a].distanceTo(this.H[b]); this.lp = [d('coxa.L', 'canela.L'), d('canela.L', 'pe.L')]; this.lb = [.86, .74]; this.zb = this.H['dedos.L'].z - I.chao; this.chao = I.chao;
    this.dobras = Object.entries(I.dobras).map(([o, D]) => ({ o, nomes: D.nomes, q: D.q.map(q => new THREE.Quaternion(...q)), A: D.A })); this.maoG = {}; this.maoS = {}; for (const k in I.garra) this.maoG[k] = new THREE.Quaternion(...I.garra[k]); for (const k in I.solta) this.maoS[k] = new THREE.Quaternion(...I.solta[k]);
  }
  /* espalha os giros pela arvore de ossos */
  aplica() {
    const a = V3(.7193, 0, -.6947); for (const s of ['.L', '.R']) { const m = this.loc['mao' + s], k = s === '.L' ? 1 : -1, ax = V3(.7193 * k, 0, -.6947), t = 2 * Math.atan2(m.x * ax.x + m.y * ax.y + m.z * ax.z, m.w); let tt = t; if (tt > Math.PI) tt -= 2 * Math.PI; if (tt < -Math.PI) tt += 2 * Math.PI; this.loc['antebraco_giro' + s].setFromAxisAngle(ax, tt / 2); }
    for (const n of this.ordem) { const p = this.pai[n], g = this.G[n]; if (p) { const P = this.G[p]; g.p.copy(this.H[n]).sub(this.H[p]).applyQuaternion(P.q).add(P.p); g.q.copy(P.q).multiply(this.loc[n]); } else { g.p.copy(this.raiz); g.q.copy(this.loc[n]); } const b = this.osso[n]; b.quaternion.copy(this.loc[n]); if (!p) b.position.copy(this.raiz); }
  }
  /* quanto de cada correcao treinada usar: depende so do angulo do osso */
  correcoes(saida) { const q = new THREE.Quaternion(); for (const D of this.dobras) for (const s of ['.L', '.R']) { q.copy(this.loc[D.o + s]); if (s === '.R') q.set(q.x, -q.y, -q.z, q.w); const d = D.q.map(p => 2 * Math.acos(Math.min(1, Math.abs(p.dot(q))))); for (let i = 1; i < d.length; i++) { let w = 0; for (let j = 0; j < d.length; j++) w += D.A[i][j] * d[j]; saida[`dobra_${D.o}_${D.nomes[i]}${s}`] = preso01(w, 0, 1.6); } } }
  perna(Rp, hip, alvo, polo, s) {
    const [l1, l2] = this.lp, D = alvo.clone().sub(hip), L = Math.min(D.length(), (l1 + l2) * .9985), dn = nz(D), an = hip.clone().addScaledVector(dn, L), ca = (l1 * l1 + L * L - l2 * l2) / (2 * l1 * L), f = nz(polo.clone().addScaledVector(dn, -polo.dot(dn))), kn = hip.clone().addScaledVector(dn, l1 * ca).addScaledVector(f, l1 * Math.sqrt(Math.max(0, 1 - ca * ca)));
    const h = dn.clone().cross(f), d1 = nz(kn.clone().sub(hip)), d2 = nz(an.clone().sub(kn)), v1 = this.H['canela' + s].clone().sub(this.H['coxa' + s]), v2 = this.H['pe' + s].clone().sub(this.H['canela' + s]), hr = V3(-1, 0, 0);
    const R1 = leva(d1, h.clone().cross(d1), v1, hr.clone().cross(nz(v1.clone()))), R2 = leva(d2, h.clone().cross(d2), v2, hr.clone().cross(nz(v2.clone()))); return [R1, R2, an];
  }
  /* braco pelo alvo da mao. alvo e polo no tronco: (fora, frente, cima), alvo em fracoes do braco esticado */
  braco(k, alvo, polo, mao) {
    const [l1, l2] = this.lb, S = (a, b, c) => V3(a * k, -b, c), al = S(...alvo).multiplyScalar(l1 + l2), po = nz(S(...polo)); let L = Math.min(al.length(), (l1 + l2) * .9975); L = Math.max(L, Math.abs(l1 - l2) + .42 * Math.min(l1, l2)); const dn = nz(al), e0 = nz(po.clone().addScaledVector(dn, -po.dot(dn))), ca = (l1 * l1 + L * L - l2 * l2) / (2 * l1 * L), sa = Math.sqrt(Math.max(0, 1 - ca * ca)), d1 = dn.clone().multiplyScalar(ca).addScaledVector(e0, sa), d2 = nz(dn.clone().multiplyScalar(L).addScaledVector(d1, -l1)), ax = V3(.7193 * k, 0, -.6947), fr = V3(0, -1, 0);
    const el = Math.asin(preso01(d1.z, -1, 1)) / G2R, g = Math.max(0, el + 12) * .30, cr = preso01(-d1.y * 18 - (d1.x * k - .3) * -10, -10, 20), O = gira(QYf, g * k).multiply(gira(QZ, -cr * k * .6)), b1 = sa > .02 ? e0.clone().negate() : po.clone().negate(), Rb = leva(d1, b1, ax, fr), fx = Math.acos(preso01(d1.dot(d2), -1, 1)) / G2R, hz = nz(ax.clone().cross(fr));
    return [O, O.clone().invert().multiply(Rb), gira(hz, fx), qmul(gira(QYf, (mao[2] || 0) * k), gira(ax, (mao[1] || 0) * k), gira(QYf, (mao[0] || 0) * k))];
  }
}
/* PEDALADA: tudo sai do angulo do pedal. Os outros numeros (em pe, maos soltas) misturam as poses na hora. */
class Ciclista {
  constructor(b, I) { this.b = b; const B = I.bike; this.R = B.R; this.CR = B.CR; this.BB = V3(...B.BB); this.CF = I.CF; this.CP = I.CP; this.th = .6; this.dist = 0; this.rpm = 42; this.vel = 0; this.pe = 1; this.solto = 0; this.t = 0; this.giro = 0; this.incl = 0; this.peA = 1; this.soA = 0; this.lean = 0; this.pit = [0, 0]; }
  passo(dt) {
    this.t += dt; const s = (a, b, k) => a + (b - a) * (1 - Math.exp(-k * dt)); this.peA = s(this.peA, this.pe, 3.2); this.soA = s(this.soA, this.solto, 3); const alvoV = this.rpm / 60 * 2 * Math.PI, emp = 1 + .16 * Math.cos(2 * (this.th - 80 * G2R)) * this.peA; let w = alvoV * emp;
    if (this.solto > .5) { let d = (92 * G2R - this.th) % (2 * Math.PI); if (d < 0) d += 2 * Math.PI; w = Math.min(w, d * 2.6 + (d > 6 ? 0 : 0)); if (d > 6.1) w = 0; } this.th += w * dt; const v = alvoV * (this.solto > .5 ? 1.1 : emp) * 1.9 * this.R; this.vel = s(this.vel, v, 4); this.dist += this.vel * dt; return this.vel;
  }
  pose(cab) {
    const b = this.b, H = b.H, L = b.loc, th = this.th, t = this.t, cos = Math.cos, sin = Math.sin, so = this.soA * this.soA * (3 - 2 * this.soA), pe = this.peA * (1 - so), se = 1 - pe, m3 = (a, c, d) => a * pe + (c * (1 - so) + d * so) * se, alto = Math.sqrt(cos(th - .3) ** 2 + .02), ab = so * (1 + .05 * sin(2 * Math.PI * t / 2.9)), le = 2.2 * sin(2 * Math.PI * t / 2.4);
    const lean = this.lean = m3(5.5 * sin(th - .35), 1.6 * sin(th - .35), le), B = gira(QYf, lean), ch = V3(0, 0, b.chao), W = v => v.applyQuaternion(B).add(ch);
    const quad = V3(m3(-.17 * sin(th - .2), .03 * sin(th), .03 * sin(2 * Math.PI * t / 2.4)), m3(-.12 - .10 * cos(2 * th), .60, .62), m3(3.80 + .15 * alto, 3.75 + .02 * cos(2 * th), 3.80 + .02 * sin(2 * Math.PI * t / .7))).add(ch), f = m3(24 - 3 * alto, 13, 2), lq = m3(4 * sin(th - .2), 2.5 * sin(th - .2), -.6 * le), tq = m3(7 * sin(th - .1), 3 * sin(th - .1), 2 * sin(2 * Math.PI * t / 2.4)), Rp = qmul(gira(QZ, tq), gira(QYf, -lq), gira(QX, f)); L.quadril.copy(Rp); b.raiz.copy(quad); this.pit = [];
    [['.L', 1, 0], ['.R', -1, Math.PI]].forEach(([s, k, fa]) => { const a = th + fa, pit = 21 - 13 * cos(a - .5); this.pit.push(pit); const ped = W(V3(.43 * k, this.BB.y - this.CR * sin(a), this.BB.z + this.CR * cos(a) + .05)), Rf = qmul(B, gira(QZ, 5 * k), gira(QX, pit)), an = H['pe' + s].clone().sub(H['dedos' + s]).applyQuaternion(Rf).add(ped); an.z += b.zb + .04; const hip = H['coxa' + s].clone().sub(H.quadril).applyQuaternion(Rp).add(quad), [R1, R2] = b.perna(Rp, hip, an, nz(V3(.10 * k, -1, .25)), s); L['coxa' + s].copy(Rp).invert().multiply(R1); L['canela' + s].copy(R1).invert().multiply(R2); L['pe' + s].copy(R2).invert().multiply(Rf); L['dedos' + s].copy(gira(QX, -pit * .55)); });
    const tf = m3(24 + 5 * (1 - alto), 25, 16 - 26 * ab), tl = m3(-5 * sin(th - .3), -2.5 * sin(th - .3), -1.2 * le), tt = m3(-11 * sin(th - .2), -5 * sin(th - .2), 3 * sin(2 * Math.PI * t / 2.4 + .5)); for (const [n, c] of [['barriga', .36], ['cintura', .34], ['peito', .30]]) L[n].copy(qmul(gira(QZ, tt * c), gira(QYf, -tl * c), gira(QX, tf * c)));
    const Rc = qmul(Rp, L.barriga, L.cintura, L.peito); let pc = quad.clone(), qc = Rp.clone(), an = 'quadril'; for (const n of ['barriga', 'cintura', 'peito']) { pc.add(H[n].clone().sub(H[an]).applyQuaternion(qc)); qc.multiply(L[n]); an = n; }
    b.cabeca(Rc, cab.f + 2.5 * cos(2 * th + .4) * pe, cab.l + 3 * sin(th - .2) * pe, cab.t);
    const wm = 1 - so, bate = 2 * Math.PI * t / 1.15;
    [['.L', 1], ['.R', -1]].forEach(([s, k]) => {
      const GR = W(V3(.90 * k, -1.28, 3.74)), g = nz(V3(.85 * k, .50, -.04)).applyQuaternion(B), T = g.negate(), f0 = V3(.7193 * k, 0, -.6947), t0 = V3(0, -1, 0), p0 = V3(-.6947 * k, 0, -.7193), sg = Math.sign(f0.clone().cross(t0).dot(p0)); let F = nz(V3(.42 * k, -.80, -.42)); F = nz(F.addScaledVector(T, -F.dot(T))); let PD, Rm, pul;
      const acha = () => { PD = F.clone().cross(T).multiplyScalar(sg); Rm = leva(F, T, f0, t0); pul = GR.clone().addScaledVector(F, -this.CF).addScaledVector(PD, -this.CP); }; acha(); const Lt = .86 + .74, iR = Rc.clone().invert(), local = v => { v.applyQuaternion(iR); return [v.x * k / Lt, -v.y / Lt, v.z / Lt]; };
      const ombro = H['braco' + s].clone().sub(H.peito).applyQuaternion(Rc).add(pc), livre = [.60 + .36 * ab, .34 - .28 * ab, -.22 + .42 * ab + .07 * sin(bate)]; let al = local(pul.clone().sub(ombro)); al = al.map((v, i) => v * wm + livre[i] * so); const po = [.75 * wm + .05 * so, -.35 * wm - so, -.55 * wm - .25 * so], mao = [so * (-12 * ab + 10 * sin(bate - .9)), 0, 0]; let O, Bz, E, M, qa;
      for (let it = 0; it < 7; it++) { [O, Bz, E, M] = b.braco(k, al, po, mao); const qo = Rc.clone().multiply(O), po1 = H['ombro' + s].clone().sub(H.peito).applyQuaternion(Rc).add(pc), pb = H['braco' + s].clone().sub(H['ombro' + s]).applyQuaternion(qo).add(po1), qb = qo.multiply(Bz), pa = H['antebraco' + s].clone().sub(H['braco' + s]).applyQuaternion(qb).add(pb); qa = qb.clone().multiply(E); const wr = H['mao' + s].clone().sub(H['antebraco' + s]).applyQuaternion(qa).add(pa); if (wm < .02 || it === 6) break; if (it < 4) { const fa = f0.clone().applyQuaternion(qa); fa.addScaledVector(T, -fa.dot(T)).normalize(); F = nz(F.multiplyScalar(.45).addScaledVector(fa, .55)); acha(); } const e = local(pul.clone().sub(wr)); al = al.map((v, i) => v + e[i] * .95 * (wm > .98 ? 1 : wm)); if (wm < .98) { const base_ = local(pul.clone().sub(ombro)); al = base_.map((v, i) => v * wm + livre[i] * so); break; } }
      if (wm > .02) { const Mg = qa.clone().invert().multiply(Rm); M.slerp(Mg, wm); } L['ombro' + s].copy(O); L['braco' + s].copy(Bz); L['antebraco' + s].copy(E); L['mao' + s].copy(M); b.dedos(s, wm > .5 ? 1 : 0, wm);
    });
    b.aplica(); this.B = B;
  }
}
Boneco.prototype.cabeca = function (Rc, f, l, t) { const Rh = qmul(gira(QZ, t), gira(QYf, -l), gira(QX, f)), d = Rc.clone().invert().multiply(Rh); if (d.w < 0) d.set(-d.x, -d.y, -d.z, -d.w); const a = 2 * Math.acos(preso01(d.w, -1, 1)); if (a > 1.25) d.slerp(new THREE.Quaternion(), 1 - 1.25 / a); this.loc.pescoco.identity().slerp(d, .38); this.loc.cabeca.copy(this.loc.pescoco).invert().multiply(d); };
Boneco.prototype.dedos = function (s, g, w) { for (const k in this.maoG) { const q = this.maoS[k].clone().slerp(this.maoG[k], preso01(w)); this.loc[k + s].copy(s === '.L' ? q : espQ(q)); } };
/* CLIPE: movimento gravado (capoeira hoje; amanha, o que vier de uma filmagem) */
class Clipe {
  constructor(b, C, le) { this.b = b; this.C = C; this.q = le(C.q); this.t = 0; this.fim = C.dt.reduce((a, c) => a + c, 0); this.ac = [0]; C.dt.forEach(d => this.ac.push(this.ac[this.ac.length - 1] + d)); this.i = 0; this.ritmo = 1; }
  passo(dt) { this.t = (this.t + dt * this.ritmo) % this.fim; let i = 0; while (this.ac[i + 1] < this.t) i++; const f = (this.t - this.ac[i]) / this.C.dt[i], j = (i + 1) % this.C.n, n = this.C.nomes.length, b = this.b, a = Clipe.a, c = Clipe.c; for (let k = 0; k < n; k++) { const nm = this.C.nomes[k], u = (i * n + k) * 4, v = (j * n + k) * 4; a.set(this.q[u] / 32767, this.q[u + 1] / 32767, this.q[u + 2] / 32767, this.q[u + 3] / 32767); c.set(this.q[v] / 32767, this.q[v + 1] / 32767, this.q[v + 2] / 32767, this.q[v + 3] / 32767); b.loc[nm].copy(a.slerp(c, f)).normalize(); } const p = this.C.pos[i], r = this.C.pos[j]; b.raiz.set(p[0] + (r[0] - p[0]) * f, p[1] + (r[1] - p[1]) * f, p[2] + (r[2] - p[2]) * f); b.dedos('.L', 0, .12); b.dedos('.R', 0, .12); this.rosto = this.C.rosto[i].map((x, k) => x + (this.C.rosto[j][k] - x) * f); b.aplica(); }
}
Clipe.a = new THREE.Quaternion(); Clipe.c = new THREE.Quaternion();
