/* LIMPO: passa a danca a limpo. A captura e materia-prima; o que se ve e a versao limpa.
   1. grava   resolve a danca inteira na Jac, quadro a quadro, e anota o resultado (raiz, tronco, cabeca, alvos dos pes e das maos, cotovelos, dedos)
   2. alisa   cada curva vira a curva mais fluida que ainda passa perto do que a pessoa fez. Olha o antes e o depois, entao nao atrasa. Ponto que destoa dos vizinhos quase nao conta
   3. anima   o que um animador faria: pe que pisa fica parado, joelho nunca estala, quadril ginga, a coluna ondula em cadeia (quadril puxa, peito segue)
   4. poe     toca o resultado em qualquer instante, sem regra ligando e desligando no meio */
class Limpo {
  constructor(copia) { this.c = copia; this.b = copia.b; this.fps = 60; this.fluidez = .5; this.ginga = 1; }
  /* alisador de Whittaker: minimiza (distancia ao dado) + lam * (variacao da aceleracao). Uma fatoracao serve para todos os canais com o mesmo peso */
  static alisador(w, lam) {
    const n = w.length, B = [new Float64Array(n), new Float64Array(n), new Float64Array(n), new Float64Array(n)], c = [-1, 3, -3, 1]; for (let k = 0; k < n; k++) B[0][k] = w[k] + 1e-9; for (let j = 0; j + 3 < n; j++) for (let a = 0; a < 4; a++) for (let b = 0; b <= a; b++) B[a - b][j + a] += lam * c[a] * c[b];
    const D = new Float64Array(n), L = [null, new Float64Array(n), new Float64Array(n), new Float64Array(n)]; for (let k = 0; k < n; k++) { for (let q = 3; q >= 1; q--) { if (k < q) continue; let s = B[q][k]; for (let r = q + 1; r <= 3; r++) if (k >= r) s -= L[r][k] * L[r - q][k - q] * D[k - r]; L[q][k] = s / D[k - q]; } let s = B[0][k]; for (let r = 1; r <= 3; r++) if (k >= r) s -= L[r][k] ** 2 * D[k - r]; D[k] = s; }
    return y => { const x = new Float64Array(n); for (let k = 0; k < n; k++) { let s = w[k] * y[k]; for (let r = 1; r <= 3; r++) if (k >= r) s -= L[r][k] * x[k - r]; x[k] = s; } for (let k = 0; k < n; k++) x[k] /= D[k]; for (let k = n - 1; k >= 0; k--) for (let r = 1; r <= 3; r++) if (k + r < n) x[k] -= L[r][k + r] * x[k + r]; return x; };
  }
  lam(hz) { return 1 / (2 * Math.sin(Math.PI * hz / this.fps)) ** 6; }
  /* alisa um grupo de canais juntos (as 3 coordenadas de um ponto, as 4 de um giro). hz: movimentos mais rapidos que isso somem. giro: normaliza no fim */
  grupo(Y, hz, o = {}) {
    const n = Y[0].length, g = 1.9 ** (1 - 2 * this.fluidez), lam = this.lam(Math.min(24, hz * g)), base = o.peso || new Float64Array(n).fill(1); if (o.giro) for (let k = 1; k < n; k++) { let d = 0; for (const y of Y) d += y[k] * y[k - 1]; if (d < 0) for (const y of Y) y[k] = -y[k]; }
    let w = base, S; for (let it = 0; it < 3; it++) { const f = Limpo.alisador(w, lam); S = Y.map(f); if (it === 2) break; const r = new Float64Array(n); for (let k = 0; k < n; k++) { let s = 0; for (let c = 0; c < Y.length; c++) s += (Y[c][k] - S[c][k]) ** 2; r[k] = Math.sqrt(s); } const m = Array.from(r).sort((a, b) => a - b), c = Math.max(o.piso || .01, 3.5 * m[n >> 1]); w = base.map((b, k) => b / (1 + (r[k] / c) ** 4)); }
    if (o.giro) for (let k = 0; k < n; k++) { let s = 0; for (const y of S) s += y[k] * y[k]; s = Math.sqrt(s) || 1; for (const y of S) y[k] /= s; } return S;
  }
  /* 1. GRAVA */
  async grava(T, diz = () => { }) {
    this.T = T; const c = this.c, b = this.b, n = Math.max(8, Math.floor(T.n / T.fps * this.fps)), novo = q => Array.from({ length: q }, () => new Float64Array(n)), D = this.D = { n, raiz: novo(3), Rp: novo(4), t3: novo(4), Rh: novo(4), cw: new Float64Array(n), lado: {} }, dedos = [...'imrpt'].flatMap(d => [1, 2, 3].map(j => d + j)); this.dedos = dedos;
    for (const [sd] of LADOS) D.lado[sd] = { an: novo(3), Rf: novo(4), polo: novo(3), ap: new Uint8Array(n), al: novo(3), po: novo(3), cf: new Float64Array(n), wm: new Float64Array(n), mao: novo(4), rosto: new Float64Array(n), dedo: dedos.map(() => novo(4)) }; const p3 = (A, v, k) => { A[0][k] = v.x; A[1][k] = v.y; A[2][k] = v.z; }, p4 = (A, q, k) => { A[0][k] = q.x; A[1][k] = q.y; A[2][k] = q.z; A[3][k] = q.w; };
    c.tAnt = -9; c.toma = null; for (let i = 0; i < 40; i++) { c.toca(T, 0, 1 / 60); c.passo(1 / 60); }   // entra em pose antes de comecar
    for (let k = 0; k < n; k++) {
      c.toca(T, k / this.fps, 1 / 60); c.passo(1 / 60); const N = c.nota, Rci = N.Rcw.clone().invert(); p3(D.raiz, N.raiz, k); p4(D.Rp, N.Rp, k); p4(D.t3, N.t3, k); p4(D.Rh, N.Rh, k); D.cw[k] = c.cw;
      for (const [sd] of LADOS) { const L = D.lado[sd], P = N['pe' + sd], B = N['br' + sd]; p3(L.an, P.an, k); p4(L.Rf, P.Rf, k); p3(L.polo, P.polo, k); L.ap[k] = P.apoio ? 1 : 0; for (let j = 0; j < 3; j++) { L.al[j][k] = B.al[j]; L.po[j][k] = B.po[j]; } L.cf[k] = B.cf; L.wm[k] = c.wM[sd]; L.rosto[k] = Math.min(1, c.corr[sd].length() * 3); p4(L.mao, Rci.clone().multiply(b.G['mao' + sd].q), k); dedos.forEach((d, i) => p4(L.dedo[i], b.loc[d + sd], k)); }
      if (k % 240 === 239) { diz(`Passando a limpo: ${Math.round(100 * k / n)}%`); await new Promise(r => setTimeout(r)); }
    } return this.alisa();
  }
  /* 2 e 3. ALISA e ANIMA (rapido: pode refazer quando a pessoa mexe no controle) */
  alisa() {
    const D = this.D, n = D.n, F = this.F = { n, lado: {} }, b = this.b, cop = A => A.map(a => a.slice()), v3 = (A, k) => V3(A[0][k], A[1][k], A[2][k]), q4 = (A, k) => new THREE.Quaternion(A[0][k], A[1][k], A[2][k], A[3][k]), Lj = b.lp[0] + b.lp[1], H = b.H;
    F.raiz = [...this.grupo(cop(D.raiz).slice(0, 2), 2.6, { piso: .02 }), ...this.grupo([D.raiz[2].slice()], 4.2, { piso: .02 })]; F.Rp = this.grupo(cop(D.Rp), 3.6, { giro: 1 }); F.t3 = this.grupo(cop(D.t3), 3.2, { giro: 1 }); F.Rh = this.grupo(cop(D.Rh), 2.6, { giro: 1 });
    for (const [sd] of LADOS) {
      const L = D.lado[sd], O = F.lado[sd] = {}, pc = L.al[0].map((_, k) => 1 + 3 * Math.max(D.cw[k], .5 * L.rosto[k])); O.al = this.grupo(cop(L.al), 4, { peso: pc, piso: .02 }); this.contorna(O.al); this.estica(O.al); O.po = this.cotovelo(O.al, L.po, L.cf, this.vista(sd)); O.dedo = L.dedo.map(d => this.grupo(cop(d), 4, { giro: 1, piso: .05 }));
      O.an = this.grupo(cop(L.an), 5.5, { piso: .02 }); O.Rf = this.grupo(cop(L.Rf), 4.5, { giro: 1, piso: .04 }); O.polo = this.grupo(cop(L.polo), 3, { piso: .05 });
      this.pes(sd);
    }
    this.segue();
    // GINGA. O leitor so ve ombros e quadris. O resto o corpo conta: quadril para um lado do eixo pes-ombros = peso naquela perna, bacia sobe daquele lado; quadril para tras = bacia empina
    const lado = new Float64Array(n), tras = new Float64Array(n), G = [new Float64Array(n), new Float64Array(n), new Float64Array(n)]; for (let k = 0; k < n; k++) { const Rp = q4(F.Rp, k), t = q4(F.t3, k), Rc = qmul(Rp, t, t, t), raiz = v3(F.raiz, k), pes = v3(F.lado['.L'].an, k).add(v3(F.lado['.R'].an, k)).multiplyScalar(.5), omb = H.peito.clone().sub(H.quadril).applyQuaternion(Rp.clone().multiply(t)).add(raiz).add(V3(0, 0, .5).applyQuaternion(Rc)), f = preso01((raiz.z - pes.z) / Math.max(.5, omb.z - pes.z)), d = raiz.clone().sub(pes.lerp(omb, f)).applyQuaternion(new THREE.Quaternion().setFromAxisAngle(V3(0, 0, 1), -Math.atan2(V3(1, 0, 0).applyQuaternion(Rp).y, V3(1, 0, 0).applyQuaternion(Rp).x))); lado[k] = d.x; tras[k] = d.y; }
    const med = a => Array.from(a).sort((x, y) => x - y)[n >> 1], ml = med(lado), mt = med(tras), L1 = this.grupo([lado.map(v => v - ml)], 3.2)[0], T1 = this.grupo([tras.map(v => v - mt)], 3.2)[0], g = this.ginga; for (let k = 0; k < n; k++) { G[0][k] = 13 * Math.tanh(L1[k] * 2.6) * g; G[1][k] = 13 * Math.tanh(T1[k] * 2.0) * g; } F.G = G;
    // joelho nunca estala: se a perna fosse esticar ate o fim, o corpo desce um pouco antes
    const cai = new Float64Array(n); for (let k = 0; k < n; k++) { const Rp = this.bacia(k), raiz = v3(F.raiz, k); for (const [sd] of LADOS) { const h = H['coxa' + sd].clone().sub(H.quadril).applyQuaternion(Rp).add(raiz), a = v3(F.lado[sd].an, k), hz = Math.hypot(h.x - a.x, h.y - a.y), mx = .988 * Lj, zm = Math.sqrt(Math.max(.01, mx * mx - hz * hz)); if (h.z - a.z > zm) cai[k] = Math.max(cai[k], Math.min(.5, h.z - a.z - zm)); } }
    const topo = cai.map((_, k) => { let m = 0; for (let j = -5; j <= 5; j++) m = Math.max(m, cai[Math.min(n - 1, Math.max(0, k + j))]); return m; }), q = this.suaviza(topo, 3); for (let k = 0; k < n; k++) F.raiz[2][k] -= q[k];
    // depois de alisar, algum braco pode ter encostado dentro do corpo: tira o minimo e alisa esse desvio tambem
    if (this.c.col) { const c = this.c, dA = {}, dP = {}; for (const [sd] of LADOS) { dA[sd] = [0, 1, 2].map(() => new Float64Array(n)); } for (let k = 0; k < n; k += 2) { this.pose(k); b.aplica(); c.col.novo = true; c.col.pose(b.G); c.col.meio(1); const Rci = b.G.peito.q.clone().invert(); for (const [sd, s] of LADOS) { const r = c.livra(sd); if (r.n) { const d = r.W.clone().sub(r.W0).applyQuaternion(Rci).multiplyScalar(1 / (r.l1 + r.l2)), v = [d.x * s, -d.y, d.z]; for (const j of [k, Math.min(n - 1, k + 1)]) for (let e = 0; e < 3; e++) dA[sd][e][j] = v[e]; } } } for (const [sd] of LADOS) dA[sd].forEach((a, e) => { const s = this.suaviza(a, 5); for (let k = 0; k < n; k++) F.lado[sd].al[e][k] += s[k]; }); for (const [sd] of LADOS) { this.contorna(F.lado[sd].al); F.lado[sd].po = this.cotovelo(F.lado[sd].al, D.lado[sd].po, D.lado[sd].cf, this.vista(sd)); } c.col.novo = true; }
    for (const [sd, k] of LADOS) this.punho(sd, k);
    return this;
  }
  /* PE QUE PISA FICA PARADO. Trava a ponta do pe (o calcanhar pode girar e levantar) no lugar medio daquele apoio; entre um apoio e outro o pe viaja, levando a diferenca aos poucos */
  pes(sd) {
    const D = this.D, F = this.F, n = D.n, O = F.lado[sd], b = this.b, T = this.T, osso = b.H['dedos' + sd].clone().sub(b.H['pe' + sd]), lado = (sd === '.L') !== this.c.espelho ? 0 : 1, chao = b.chao + b.zb + .045, B = [0, 1, 2].map(() => new Float64Array(n)), rot = k => osso.clone().applyQuaternion(new THREE.Quaternion(O.Rf[0][k], O.Rf[1][k], O.Rf[2][k], O.Rf[3][k])); for (let k = 0; k < n; k++) { const o = rot(k); for (const [e, c] of [[0, 'x'], [1, 'y'], [2, 'z']]) B[e][k] = O.an[e][k] + o[c]; }
    const p = k => T.pisa ? T.pisa[lado][Math.min(T.n - 1, Math.floor(k / this.fps * T.fps))] : D.lado[sd].ap[k], tr = []; for (let k = 0; k < n;) { if (!p(k)) { k++; continue; } let f = k, fim = k; while (f < n && f - fim <= 8) { if (p(f)) fim = f; f++; } if (fim - k >= 9) tr.push([k, fim]); k = fim + 1; }
    const ap = []; for (const [a, z] of tr) { let i = a; while (i <= z) { let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, j = i; for (; j <= z; j++) { x0 = Math.min(x0, B[0][j]); x1 = Math.max(x1, B[0][j]); y0 = Math.min(y0, B[1][j]); y1 = Math.max(y1, B[1][j]); if (Math.hypot(x1 - x0, (y1 - y0) * .5) > .42) break; } if (j - i >= 9) { let sx = 0, sy = 0; for (let k = i; k < j; k++) { sx += B[0][k]; sy += B[1][k]; } ap.push({ a: i, z: j - 1, x: sx / (j - i), y: sy / (j - i) }); } i = Math.max(j, i + 1) + (j <= z ? 6 : 0); } }
    const N = B.map(v => v.slice()), dif = (k, q) => [q.x - B[0][k], q.y - B[1][k], chao - B[2][k]]; for (let i = -1; i < ap.length; i++) { const A = ap[i], Z = ap[i + 1], a = A ? A.z : -1, z = Z ? Z.a : n, dA = A ? dif(A.z, A) : Z ? dif(Z.a, Z) : [0, 0, 0], dZ = Z ? dif(Z.a, Z) : dA, L = z - a; if (A) for (let k = A.a; k <= A.z; k++) { N[0][k] = A.x; N[1][k] = A.y; N[2][k] = chao; } const passo = A && Z ? Math.hypot(Z.x - A.x, Z.y - A.y) : 0; for (let k = a + 1; k < z; k++) { const t = (k - a) / L, u = suave(t); for (let e = 0; e < 3; e++) N[e][k] = B[e][k] + dA[e] + (dZ[e] - dA[e]) * u; const arco = Math.min(.16, .30 * passo) * Math.sin(Math.PI * t); N[2][k] = Math.max(chao + arco, N[2][k]); } }
    const S = N.map((v, e) => this.suaviza(v, e === 2 ? 2.2 : 1.8)); O.desvio = [S[0].map((v, k) => v - B[0][k]), S[1].map((v, k) => v - B[1][k])]; O.preso = new Float64Array(n); for (const q of ap) for (let k = q.a; k <= q.z; k++) O.preso[k] = 1; for (let k = 0; k < n; k++) { const o = rot(k); O.an[0][k] = S[0][k] - o.x; O.an[1][k] = S[1][k] - o.y; O.an[2][k] = S[2][k] - o.z; } O.apoios = ap;
  }
  /* o corpo segue o pe: se o apoio foi corrigido para um lado, o tronco vai junto, devagar */
  segue() { const F = this.F, n = F.n, E = F.lado['.L'], R = F.lado['.R']; for (const e of [0, 1]) { let u = 0; const d = new Float64Array(n); for (let k = 0; k < n; k++) { const w = E.preso[k] + R.preso[k]; if (w) u = (E.desvio[e][k] * E.preso[k] + R.desvio[e][k] * R.preso[k]) / w; d[k] = u; } const s = this.suaviza(d, 11); for (let k = 0; k < n; k++) F.raiz[e][k] += .85 * s[k]; } }
  /* a mao nunca passa por dentro do proprio ombro: quando a curva chega perto demais, ela da a volta pela frente */
  contorna(al) { const n = al[0].length, R = .40, f = new Float64Array(n); for (let k = 0; k < n; k++) { const h = R * R - al[0][k] ** 2 - al[2][k] ** 2; if (h > 0) f[k] = Math.max(0, Math.sqrt(h) - al[1][k]); } const m = f.map((_, k) => { let v = 0; for (let j = -7; j <= 7; j++) v = Math.max(v, f[Math.min(n - 1, Math.max(0, k + j))]); return v; }), s = this.suaviza(m, 4); for (let k = 0; k < n; k++) al[1][k] += Math.min(1.1, s[k]); }
  /* cotovelo: guardado como angulo em volta da linha ombro-mao. A referencia do angulo e levada junto com o braco, entao nao existe posicao em que o cotovelo "nao sabe" para onde ir */
  /* ESTICAR MACIO: braco e perna de gente freiam antes de travar reto. Sem isto a articulacao estala ao chegar em 100% */
  estica(al) { const n = al[0].length, m0 = .90, teto = .982, m = new Float64Array(n), R = Float64Array.from({ length: n }, (_, k) => Math.hypot(al[0][k], al[1][k], al[2][k]) || 1e-6), dobra = v => Math.sqrt(Math.max(0, 1 - v * v)); for (let k = 0; k < n; k++) m[k] = R[k] <= m0 ? R[k] : m0 + (teto - m0) * (1 - Math.exp(-(R[k] - m0) / (teto - m0)));
    const d = this.suaviza(Float64Array.from(m, dobra), 4.5); for (let k = 0; k < n; k++) { const e = m[k] > .80 ? suave(Math.min(1, (m[k] - .80) / .08)) : 0, v = Math.min(teto, Math.sqrt(Math.max(0, 1 - d[k] * d[k]))), f = (m[k] + (v - m[k]) * e) / R[k]; for (const c of al) c[k] *= f; } }
  /* para onde a camera olha, visto do peito: nessa direcao a leitura e palpite, nas outras duas e medida */
  vista(sd) { const F = this.F, n = F.n, k = sd === '.L' ? 1 : -1, o = []; for (let i = 0; i < n; i++) { const t = this.q(F.t3, i), v = V3(0, 1, 0).applyQuaternion(qmul(this.q(F.Rp, i), t, t, t).invert()); o.push(V3(v.x * k, -v.y, v.z)); } return o; }
  /* COTOVELO. Para a mao num lugar, o cotovelo pode rodar numa roda em volta da linha ombro-mao. Aqui se escolhe, para a danca inteira de uma vez, o caminho nessa roda que
     (1) um ombro de gente consegue fazer, (2) aparece no lugar certo na imagem, (3) nao entra no tronco e (4) nao pula de um lado para o outro. O que a camera nao ve (profundidade) pesa pouco */
  cotovelo(al, po, cf, vista) {
    const n = cf.length, [l1, l2] = this.b.lb, T = l1 + l2, R = [], U = [], D = [], me = new Float64Array(n), ob = []; let r = null, d0 = null;
    for (let k = 0; k < n; k++) { const d = V3(al[0][k], al[1][k], al[2][k]); me[k] = d.length() || 1e-6; d.multiplyScalar(1 / me[k]); if (!r) r = V3(.7, -.6, -.3); else r.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(d0, d)); r.addScaledVector(d, -r.dot(d)); if (r.length() < .05) r = V3(1, .01, .02).addScaledVector(d, -d.x); nz(r); d0 = d; R.push(r.clone()); U.push(d.clone().cross(r)); D.push(d); const p = V3(po[0][k], po[1][k], po[2][k]); nz(p); p.addScaledVector(d, -p.dot(d)); ob.push(p.length() > .05 ? nz(p) : r.clone()); }
    const lado = (k, a) => R[k].clone().multiplyScalar(Math.cos(a)).addScaledVector(U[k], Math.sin(a)), passo = 2, N = 60, dg = 2 * Math.PI / N, K = Math.ceil(n / passo), J = [], xo = this.b.H['braco.L'].x;
    const custo = (k, a) => { const e = lado(k, a), A = Juntas.arma(D[k], me[k], e, l1, l2), x = Math.max(0, Juntas.passou(A.d1, A.f, 6)), q = e.sub(ob[k]).multiplyScalar(A.sa * l1 / T), v = q.dot(vista[k]), p2 = Math.max(0, q.lengthSq() - v * v), o = p2 / .0036 + v * v / .05, cx = (xo + l1 * A.d1.x) / .40, cy = l1 * A.d1.y / .30, dentro = Math.max(0, 1 - cx * cx - cy * cy), tras = Math.max(0, -A.d1.y - .72); return 5 * (x / 12) ** 2 + 24 * (1 - Math.exp(-o / 24)) + 6 * dentro * dentro + 60 * tras * tras + .25 * A.sa * A.d1.z; };
    let C = new Float64Array(N); for (let i = 0; i < K; i++) { const k = Math.min(n - 1, i * passo), v = new Int8Array(N), B = new Float64Array(N); for (let a = 0; a < N; a++) { let m = 1e18, q = 0; if (i) for (let s = -7; s <= 7; s++) { const c = C[(a - s + N) % N] + .8 * s * s * .36; if (c < m) { m = c; q = s; } } else m = 0; B[a] = m + custo(k, a * dg); v[a] = q; } C = B; J.push(v); }
    let a = 0; for (let j = 1; j < N; j++) if (C[j] < C[a]) a = j; const G = new Float64Array(K); let g = a; G[K - 1] = g; for (let i = K - 1; i > 0; i--) { const s = J[i][((g % N) + N) % N]; g -= s; G[i - 1] = g; }
    const fi = new Float64Array(n), w = new Float64Array(n); for (let k = 0; k < n; k++) { const t = Math.min(K - 1, k / passo), i = Math.floor(t), j = Math.min(K - 1, i + 1); fi[k] = (G[i] + (G[j] - G[i]) * (t - i)) * dg; const A = Juntas.arma(D[k], me[k], R[k], l1, l2); w[k] = .08 + A.sa * A.sa; }
    let S = this.grupo([fi], 2.2, { peso: w, piso: .12 })[0];
    // a curva alisada pode ter saido um pouco do leque: volta para a borda, tambem de um jeito liso
    const fora = (k, a) => { const A = Juntas.arma(D[k], me[k], lado(k, a), l1, l2); return Juntas.passou(A.d1, A.f); };
    const borda = () => { for (let v = 0; v < 4; v++) { const c = new Float64Array(n); let ha = false; for (let k = 0; k < n; k++) if (fora(k, S[k]) > 0) for (let i = 1; i <= 40; i++) { const x = i * 3 * G2R, p = fora(k, S[k] + x) <= 0, m = fora(k, S[k] - x) <= 0; if (p || m) { c[k] = p ? x : -x; ha = true; break; } } if (!ha) break; const s = this.suaviza(c, 5), m = this.suaviza(Float64Array.from(c, x => x ? 1 : 0), 5); for (let k = 0; k < n; k++) S[k] += m[k] > .02 ? s[k] / Math.max(.45, m[k]) * Math.min(1, m[k] * 2) : 0; } }; borda();
    // braco quase reto que a imagem "dobrou" para o lado impossivel: nao estava dobrado, estava esticado. Estica
    const es = new Float64Array(n); for (let k = 0; k < n; k++) { const c = lado(k, S[k]).dot(ob[k]); es[k] = suave(preso01((.35 - c) / .7)) * suave(preso01((me[k] - .78) / .12)); } const E = this.suaviza(es, 6); for (let k = 0; k < n; k++) if (me[k] < .975) { const f = 1 + (.975 / me[k] - 1) * E[k]; for (const c of al) c[k] *= f; me[k] *= f; }
    borda();
    const o = [0, 1, 2].map(() => new Float64Array(n)); for (let k = 0; k < n; k++) { const v = lado(k, S[k]); o[0][k] = v.x; o[1][k] = v.y; o[2][k] = v.z; } return o;
  }
  /* PUNHO: palma virada, dobra e desvio, cada um no seu limite. Leitura que pede o impossivel vale menos que as vizinhas */
  punho(sd, k) {
    const F = this.F, n = F.n, D = this.D.lado[sd], O = F.lado[sd], P = [0, 1, 2].map(() => new Float64Array(n)), w = new Float64Array(n); let ant = 0; for (let i = 0; i < n; i++) { const [o, z, e] = this.b.braco(k, this.le(O.al, i), this.le(O.po, i), [0, 0, 0]), q = new THREE.Quaternion(D.mao[0][i], D.mao[1][i], D.mao[2][i], D.mao[3][i]), a = Juntas.abre(qmul(o, z, e).invert().multiply(q), k); let v = a[0] - 360 * Math.round((a[0] - ant) / 360); if (Math.abs(v) > 215) v = a[0]; const c = Juntas.prende([v, a[1], a[2]]); ant += (c[0] - ant) * .25; const x = Math.max(0, Math.abs(v) - 80) / 30 + Math.max(0, a[2] > 0 ? a[2] - 26 : -a[2] - 40) / 25 + Math.max(0, Math.abs(a[1]) - 80) / 25; for (let j = 0; j < 3; j++) P[j][i] = c[j]; w[i] = (.12 + .88 * D.wm[i]) / (1 + x * x); }
    O.pu = [...this.grupo([P[0]], 2.6, { peso: w, piso: 6 }), ...this.grupo([P[1], P[2]], 3.4, { peso: w, piso: 5 })]; for (let i = 0; i < n; i++) { const c = Juntas.prende(O.pu.map(y => y[i])); O.pu.forEach((y, j) => { y[i] = c[j]; }); }
  }
  suaviza(a, s) { const n = a.length, r = Math.ceil(s * 3), o = new Float64Array(n), w = []; let t = 0; for (let j = -r; j <= r; j++) { const f = Math.exp(-j * j / (2 * s * s)); w.push(f); t += f; } for (let k = 0; k < n; k++) { let v = 0; for (let j = -r; j <= r; j++) v += w[j + r] * a[Math.min(n - 1, Math.max(0, k + j))]; o[k] = v / t; } return o; }
  le(A, f) { const n = this.F.n, k = Math.floor(f), u = f - k, j = Math.min(n - 1, k + 1); return A.map(a => a[k] + (a[j] - a[k]) * u); }
  v(A, f) { const r = this.le(A, f); return V3(r[0], r[1], r[2]); }
  q(A, f) { const r = this.le(A, f); return new THREE.Quaternion(r[0], r[1], r[2], r[3]).normalize(); }
  bacia(f) { const g = this.le(this.F.G, f); return this.q(this.F.Rp, f).multiply(gira(QYf, g[0])).multiply(gira(QX, g[1])); }
  /* o rosto segue a toma (ja calibrado); so escolhe o instante */
  rosto() { const T = this.T, c = this.c; if (!T || !T.rosto) return; const r = T.rosto[Math.min(T.n - 1, Math.max(0, Math.floor(this.t * T.fps)))]; if (r) c.leRosto(r, c.agora); }
  /* toca no instante t; quando a danca volta ao comeco (ou a pessoa pula para outro ponto), passa de uma pose para a outra em meio segundo, sem salto */
  toca(t, dt) {
    const b = this.b; if (this.tA !== undefined && Math.abs(t - this.tA) > .3) { this.de = { raiz: b.raiz.clone(), q: {} }; for (const n in b.loc) this.de.q[n] = b.loc[n].clone(); this.em = 0; } this.tA = t; this.pose(t * this.fps);
    if (this.de) { this.em += dt / .55; if (this.em >= 1) this.de = null; else { const u = suave(this.em); b.raiz.lerpVectors(this.de.raiz, b.raiz.clone(), u); for (const n in this.de.q) { const q = b.loc[n].clone(); b.loc[n].copy(this.de.q[n]).slerp(q, u); } } }
  }
  /* 4. POE a Jac no quadro f (pode ser fracao) */
  pose(f) {
    const F = this.F, n = F.n, b = this.b, H = b.H, L = b.loc, cl = x => Math.min(n - 1.001, Math.max(0, x)); f = cl(f); const Rp0 = this.q(F.Rp, f), Rp = this.bacia(f), t = this.q(F.t3, f), Rc = qmul(Rp0, t, t, t), raiz = this.v(F.raiz, f); b.raiz.copy(raiz); L.quadril.copy(Rp);
    // coluna em cadeia: a barriga responde primeiro, o peito por ultimo (uns 70 ms), e o conjunto chega no peito que a pessoa fez
    const I = new THREE.Quaternion(), rel = Rp.clone().invert().multiply(Rc), a = f => { const p = cl(f), t = this.q(F.t3, p); return this.bacia(p).invert().multiply(qmul(this.q(F.Rp, p), t, t, t)); }, at = 2.2 * Math.min(1.5, this.ginga), t1 = I.clone().slerp(a(f + at), 1 / 3), t2 = I.clone().slerp(rel, 1 / 3), Rch = I.clone().slerp(a(f - at), 1 / 3); L.barriga.copy(t1); L.cintura.copy(t2); L.peito.copy(Rch); const Rcw = qmul(Rp, t1, t2, Rch), Rci = Rcw.clone().invert();
    const dh = Copia.limita(Rci.clone().multiply(this.q(F.Rh, f)), 72); L.pescoco.identity().slerp(dh, .38); L.cabeca.copy(L.pescoco).invert().multiply(dh);
    for (const [sd, k] of LADOS) {
      const D = F.lado[sd], an = this.v(D.an, f), Rf = this.q(D.Rf, f), hip = H['coxa' + sd].clone().sub(H.quadril).applyQuaternion(Rp).add(raiz), [R1, R2] = b.perna(Rp, hip, an, nz(this.v(D.polo, f)), sd), cai = Math.asin(preso01(-this.c.pe0[sd].clone().applyQuaternion(Rf).z, -1, 1)) / G2R, tz = H['pe.L'].z + .045;
      L['coxa' + sd].copy(Rp).invert().multiply(R1); L['canela' + sd].copy(R1).invert().multiply(R2); L['pe' + sd].copy(R2).invert().multiply(Rf); L['dedos' + sd].copy(gira(QX, -Math.max(0, cai) * (1 - suave((an.z - tz - .3) / .3))));
      const [O, Zb, E] = b.braco(k, this.le(D.al, f), this.le(D.po, f), [0, 0, 0]); L['ombro' + sd].copy(O); L['braco' + sd].copy(Zb); L['antebraco' + sd].copy(E); if (D.pu) L['mao' + sd].copy(Juntas.fecha(this.le(D.pu, f), k)); else L['mao' + sd].identity(); this.dedos.forEach((d, i) => L[d + sd].copy(this.q(D.dedo[i], f)));
    }
  }
}
