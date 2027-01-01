/* PANO: qualquer tecido: saia, blusa, vestido, bandeira, canga no varal. Feito para danca: passos curtos e baratos.
   E uma grade de pontos (colunas x linhas). Em cada passo curto:
     ESTICA  vizinhos nao passam do comprimento (podem chegar mais perto: o pano franze, nao amassa)
     DOBRA   pares a dois de distancia guardam a prega, de leve
     PRESO   ninguem fica mais longe de quem o segura do que o pano no meio permite
     ANCORA  ninguem foge demais de onde os ossos levariam (o desenho de anime se mantem; nunca vira espinho)
     BRACO   e o teto do pano: tudo que cobriria o braco vai para baixo dele, na direcao do corpo, e fica entre o braco e a pele
     PELE    fica do lado de fora da pele como ela esta agora; a pele para e carrega o pano, sem dar tranco
   Estrutura inspirada no openClothSim (Apache 2.0); codigo nosso.
   { cols, lins, fecha, p, preso(c,l), pele, peso, vento, dobra, alcance, atrito, passos } */
class Pano {
  constructor(o) {
    this.o = Object.assign({ fecha: false, peso: 20, vento: .9, arrasto: .5, dobra: .12, vies: .45, passos: 2, folga: .03, atrito: .3, alcance: .6, franze: .8, calma: .6 }, o); const { cols: C, lins: R, p } = this.o, N = this.N = C * R, pele = this.pele = this.o.pele || null; this.C = C; this.R = R;
    this.P = Float64Array.from(p); for (const k of ['V', 'X0', 'Nn', 'A0', 'A1', 'Wd']) this[k] = new Float64Array(N * 3); this.X = Float64Array.from(p); this.w = new Float64Array(N).fill(1); this.desl = { x: 0, y: 0, z: 0 }; this._w = { x: 0, y: 0, z: 0 }; this.toc = new Uint8Array(N); this.pl = new Int32Array(N).fill(-1);
    const I = [], J = [], L = [], K = [], liga = (a, b, k) => { I.push(a); J.push(b); K.push(k); L.push(Math.hypot(p[a * 3] - p[b * 3], p[a * 3 + 1] - p[b * 3 + 1], p[a * 3 + 2] - p[b * 3 + 2])); }, id = (c, l) => l * C + (this.o.fecha ? (c + C) % C : c), tem = (c, l) => l < R && (this.o.fecha || c < C), Q = []; this.id = id;
    for (let l = 0; l < R; l++) for (let c = 0; c < C; c++) { if (tem(c + 1, l)) liga(id(c, l), id(c + 1, l), 1); if (tem(c, l + 1)) liga(id(c, l), id(c, l + 1), 1); if (tem(c + 1, l + 1)) { liga(id(c, l), id(c + 1, l + 1), this.o.vies); liga(id(c + 1, l), id(c, l + 1), this.o.vies); Q.push(id(c, l), id(c + 1, l), id(c + 1, l + 1), id(c, l + 1)); } if (tem(c, l + 2)) liga(id(c, l), id(c, l + 2), -1); if (tem(c + 2, l)) liga(id(c, l), id(c + 2, l), -2); }
    this.I = Int32Array.from(I); this.J = Int32Array.from(J); this.L = Float64Array.from(L); this.K = Float64Array.from(K); this.Q = Int32Array.from(Q); this.plq = new Int32Array(Q.length / 4).fill(-1); this.pr = []; for (let i = 0; i < N; i++) if (this.o.preso(i % C, i / C | 0)) { this.w[i] = 0; this.pr.push(i); }
    this.lc = new Float64Array(N); for (let c = 0; c < C; c++) for (let l = 1; l < R; l++) { const a = id(c, l), b = id(c, l - 1), d = Math.hypot(p[a * 3] - p[b * 3], p[a * 3 + 1] - p[b * 3 + 1], p[a * 3 + 2] - p[b * 3 + 2]); this.lc[a] = this.w[b] === 0 && this.w[a] ? d : this.lc[b] + d; }
    if (pele) { this.bo = new Uint8Array(N * 4); this.bw = new Float32Array(N * 4); for (let i = 0; i < N; i++) pele.pesos(p[i * 3], p[i * 3 + 1], p[i * 3 + 2], this.bo, this.bw, i * 4, this.o.liso || .035); if (this.o.fecha) this.miolo(p); }
    this.novo = true; const idx = [], cd = this.o.fecha ? C + 1 : C; this.cd = cd; this.pos = new Float32Array(cd * R * 3); this.nor = new Float32Array(cd * R * 3); const uv2 = new Float32Array(cd * R * 2); for (let l = 0; l < R; l++) for (let c = 0; c < cd; c++) { uv2[(l * cd + c) * 2] = c / (cd - 1); uv2[(l * cd + c) * 2 + 1] = l / (R - 1); if (l < R - 1 && c < cd - 1) { const a = l * cd + c; idx.push(a, a + cd, a + 1, a + 1, a + cd, a + cd + 1); } }
    const g = this.geo = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('normal', new THREE.BufferAttribute(this.nor, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('uv', new THREE.BufferAttribute(uv2, 2)); g.setIndex(idx); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
  }
  /* cada ponto de um pano que da a volta no corpo sabe, parado: para que lado e "fora" (D0) e onde esta a pele embaixo dele (B0). Os ossos levam os dois junto */
  miolo(p) {
    const { N, C, R, pele } = this, D0 = this.D0 = new Float64Array(N * 3), B0 = this.B0 = new Float64Array(N * 3); for (const k of ['D1', 'B1', 'B2']) this[k] = new Float64Array(N * 3); this.som = new Uint8Array(N);
    for (let l = 0; l < R; l++) { let cx = 0, cy = 0; for (let c = 0; c < C; c++) { cx += p[(l * C + c) * 3] / C; cy += p[(l * C + c) * 3 + 1] / C; }
      for (let c = 0; c < C; c++) { const k = (l * C + c) * 3, x = p[k] - cx, y = p[k + 1] - cy, d = Math.hypot(x, y) || 1, a = x / d, b = y / d; let m = 0; for (let i = 0; i < pele.n; i++) { const u = pele.p[i * 3] - cx, v = pele.p[i * 3 + 1] - cy, z = pele.p[i * 3 + 2] - p[k + 2], s = u * a + v * b, r = u * b - v * a; if (s > m && s < d + .02 && r * r + z * z < .012) m = s; } D0[k] = a; D0[k + 1] = b; B0[k] = cx + a * m; B0[k + 1] = cy + b * m; B0[k + 2] = p[k + 2]; } }
  }
  /* o braco como teto. Olhando de fora para o corpo, ao longo de D1, o ponto que esta na sombra da capsula nao pode ficar acima da face de baixo dela; o chao e a pele (B1) */
  teto(col, quais, tt) {
    const { N, X, w, o, D1, B1, B2, som } = this, D = col.d, E2 = 1 - .09, fo = o.folga, mg = o.margem ?? .05; som.fill(0);
    if (!this.cx) this.cx = new Float64Array(6); const bx = this.cx; bx[0] = bx[1] = bx[2] = 1e9; bx[3] = bx[4] = bx[5] = -1e9; for (let i = 0; i < N; i++) for (let j = 0; j < 3; j++) { const v = X[i * 3 + j]; if (v < bx[j]) bx[j] = v; if (v > bx[j + 3]) bx[j + 3] = v; }
    for (let c = 0; c < col.n; c++) {
      if (quais && quais[c] === false) continue; const cc = col.l[c]; if (cc.t !== 1) continue; const k = c * 14, ax = D[k], ay = D[k + 1], az = D[k + 2], ex = D[k + 3] - ax, ey = D[k + 4] - ay, ez = D[k + 5] - az, r0 = cc.r[0] + mg, dr = cc.r[1] - cc.r[0], ro = Math.max(cc.r[0], cc.r[1]) + mg, ini = cc.ini || 0;   /* ini: o comeco do braco, dentro do ombro, nao empurra a roupa */
      if (Math.max(ax, ax + ex) < bx[0] - ro || Math.min(ax, ax + ex) > bx[3] + ro || Math.max(ay, ay + ey) < bx[1] - ro || Math.min(ay, ay + ey) > bx[4] + ro || Math.max(az, az + ez) < bx[2] - ro || Math.min(az, az + ez) > bx[5] + ro) continue; const L2 = ex * ex + ey * ey + ez * ez;
      for (let i = 0; i < N; i++) {
        if (!w[i]) continue; const p = i * 3, x = X[p] - ax, y = X[p + 1] - ay, z = X[p + 2] - az, a = D1[p], b = D1[p + 1], d = D1[p + 2], xd = x * a + y * b + z * d, ed = ex * a + ey * b + ez * d; let t = (x * ex + y * ey + z * ez - E2 * xd * ed) / (L2 - E2 * ed * ed); t = t < ini ? ini : t > 1 ? 1 : t;
        const vx = x - ex * t, vy = y - ey * t, vz = z - ez * t, vd = xd - ed * t, q = vx * vx + vy * vy + vz * vz - vd * vd, Rr = r0 + dr * t; if (q >= Rr * Rr || vd > .6) continue; const sai = Math.sqrt(Rr * Rr - q); if (vd <= -sai - .03) continue;
        const mx = B2[p] + (B1[p] - B2[p]) * tt, my = B2[p + 1] + (B1[p + 1] - B2[p + 1]) * tt, mz = B2[p + 2] + (B1[p + 2] - B2[p + 2]) * tt, eixo = (ax + ex * t - mx) * a + (ay + ey * t - my) * b + (az + ez * t - mz) * d; if (eixo < -.05) continue;      // o braco esta do outro lado do corpo
        som[i] = 1; const s = Math.min(vd + sai, (X[p] - mx) * a + (X[p + 1] - my) * b + (X[p + 2] - mz) * d - fo, .08); if (s <= 0) continue; X[p] -= a * s; X[p + 1] -= b * s; X[p + 2] -= d * s;
      }
    }
  }
  /* uma vez por quadro: para onde os ossos levam cada ponto (ou onde estao os presos), e que pele esta embaixo */
  prende(f) {
    const { N, P, A1, X, pele } = this; this.A0.set(A1); if (pele) for (let i = 0; i < N; i++) pele.leva(this.bo, this.bw, i * 4, P[i * 3], P[i * 3 + 1], P[i * 3 + 2], A1, i * 3); else for (const i of this.pr) f(i, A1);
    if (this.D0) { const { D0, D1, B0, B1, B2 } = this; B2.set(B1); for (let i = 0; i < N; i++) { const k = i * 3; pele.giraDir(this.bo, this.bw, i * 4, D0[k], D0[k + 1], D0[k + 2], D1, k); pele.leva(this.bo, this.bw, i * 4, B0[k], B0[k + 1], B0[k + 2], B1, k); } if (this.novo) B2.set(B1); }
    if (this.novo) { this.novo = false; if (!pele) { const t = new Float64Array(N * 3); for (let i = 0; i < N; i++) f(i, t); X.set(t); } else X.set(A1); this.A0.set(A1); this.V.fill(0); this.normais(); }
    if (pele) { const { pl, plq, Q, w } = this; for (let i = 0; i < N; i++) pl[i] = w[i] ? pele.perto(X[i * 3], X[i * 3 + 1], X[i * 3 + 2]) : -1; for (let q = 0; q < plq.length; q++) { const a = Q[q * 4] * 3, b = Q[q * 4 + 1] * 3, c = Q[q * 4 + 2] * 3, d = Q[q * 4 + 3] * 3; plq[q] = pele.perto((X[a] + X[b] + X[c] + X[d]) / 4, (X[a + 1] + X[b + 1] + X[c + 1] + X[d + 1]) / 4, (X[a + 2] + X[b + 2] + X[c + 2] + X[d + 2]) / 4); } }
  }
  /* dt: tempo deste pedaco; t: em que ponto do quadro ele termina (0..1); frac: que fatia do quadro ele e */
  passo(dt, t, vento, corre, col, quais, pele, frac = 0) {
    const { N, X, X0, V, w, I, J, L, K, Nn, o, A0, A1, C, Wd, toc, pl, plq, Q, lc } = this, W = this._w, D = this.desl, m = o.passos, h = dt / m, g = -o.peso * h, ih = 1 / h, fz = o.franze, fo = o.folga, am = Math.exp(-o.calma * h);
    for (let i = 0; i < N; i++) if (w[i]) { const k = i * 3; vento.em(X[k] + D.x, X[k + 1] + D.y, X[k + 2] + D.z, W); Wd[k] = W.x + corre.x; Wd[k + 1] = W.y + corre.y; Wd[k + 2] = W.z + corre.z; }
    for (let s = 1; s <= m; s++) {
      const tt = t - frac * (1 - s / m); X0.set(X); toc.fill(0);
      for (let i = 0; i < N; i++) { const k = i * 3; if (!w[i]) { X[k] = A0[k] + (A1[k] - A0[k]) * tt; X[k + 1] = A0[k + 1] + (A1[k + 1] - A0[k + 1]) * tt; X[k + 2] = A0[k + 2] + (A1[k + 2] - A0[k + 2]) * tt; continue; } const rx = Wd[k] - V[k], ry = Wd[k + 1] - V[k + 1], rz = Wd[k + 2] - V[k + 2], n = (rx * Nn[k] + ry * Nn[k + 1] + rz * Nn[k + 2]) * o.vento * h * 2.2, a = o.arrasto * h; V[k] += Nn[k] * n + rx * a; V[k + 1] += Nn[k + 1] * n + ry * a; V[k + 2] += Nn[k + 2] * n + rz * a + g; X[k] += V[k] * h; X[k + 1] += V[k + 1] * h; X[k + 2] += V[k + 2] * h; }
      for (let c = 0; c < I.length; c++) { const a = I[c], b = J[c], sw = w[a] + w[b]; if (!sw) continue; const i = a * 3, j = b * 3, x = X[i] - X[j], y = X[i + 1] - X[j + 1], z = X[i + 2] - X[j + 2], d = Math.sqrt(x * x + y * y + z * z) || 1e-9, l = L[c]; let k = K[c], al = l; if (k > 0) { if (d < l) { if (d > l * fz) continue; al = l * fz; k *= .5; } } else { if (k === -1 && d > l) continue; k = o.dobra * (k === -1 ? 1 : .8); } const f = (al - d) / d * k / sw, fa = f * w[a], fb = f * w[b]; X[i] += x * fa; X[i + 1] += y * fa; X[i + 2] += z * fa; X[j] -= x * fb; X[j + 1] -= y * fb; X[j + 2] -= z * fb; }
      if (o.fixaTopo !== false) for (let i = C; i < N; i++) if (w[i]) { const k = i * 3, b = (i % C) * 3, x = X[k] - X[b], y = X[k + 1] - X[b + 1], z = X[k + 2] - X[b + 2], d = Math.sqrt(x * x + y * y + z * z), q = lc[i] * 1.03; if (d > q) { const e = q / d; X[k] = X[b] + x * e; X[k + 1] = X[b + 1] + y * e; X[k + 2] = X[b + 2] + z * e; } }
      // bracos e maos: vem antes da pele, porque se a mao aperta o pano contra o corpo quem ganha e a pele
      const som = this.som; if (som) { if (col) this.teto(col, quais, tt); else som.fill(0); }
      if (pele) {
        const al = o.alcance, S = pele.X, Sp = pele.Xp, Sn = pele.N;
        for (let i = 0; i < N; i++) if (w[i]) { const k = i * 3, ax = A0[k] + (A1[k] - A0[k]) * tt, ay = A0[k + 1] + (A1[k + 1] - A0[k + 1]) * tt, az = A0[k + 2] + (A1[k + 2] - A0[k + 2]) * tt, x = X[k] - ax, y = X[k + 1] - ay, z = X[k + 2] - az, d = Math.sqrt(x * x + y * y + z * z), q = al * lc[i] + .03; if (d > q && !som[i]) { const e = q / d; X[k] = ax + x * e; X[k + 1] = ay + y * e; X[k + 2] = az + z * e; }
          const j = pl[i]; if (j < 0) continue; const u = j * 3, e = (X[k] - Sp[u] - (S[u] - Sp[u]) * tt) * Sn[u] + (X[k + 1] - Sp[u + 1] - (S[u + 1] - Sp[u + 1]) * tt) * Sn[u + 1] + (X[k + 2] - Sp[u + 2] - (S[u + 2] - Sp[u + 2]) * tt) * Sn[u + 2]; if (e >= fo || e < -.4) continue; const p = Math.min(fo - e, .09); X[k] += Sn[u] * p; X[k + 1] += Sn[u + 1] * p; X[k + 2] += Sn[u + 2] * p; toc[i] = 1; }
        const fq = fo * .55; for (let q = 0; q < plq.length; q++) { const j = plq[q]; if (j < 0) continue; const a = Q[q * 4], b = Q[q * 4 + 1], c = Q[q * 4 + 2], d = Q[q * 4 + 3], u = j * 3, sw = w[a] + w[b] + w[c] + w[d]; if (!sw) continue; const e = ((X[a * 3] + X[b * 3] + X[c * 3] + X[d * 3]) * .25 - Sp[u] - (S[u] - Sp[u]) * tt) * Sn[u] + ((X[a * 3 + 1] + X[b * 3 + 1] + X[c * 3 + 1] + X[d * 3 + 1]) * .25 - Sp[u + 1] - (S[u + 1] - Sp[u + 1]) * tt) * Sn[u + 1] + ((X[a * 3 + 2] + X[b * 3 + 2] + X[c * 3 + 2] + X[d * 3 + 2]) * .25 - Sp[u + 2] - (S[u + 2] - Sp[u + 2]) * tt) * Sn[u + 2]; if (e >= fq || e < -.4) continue; const p = Math.min(fq - e, .07) * 4 / sw; for (const i of [a, b, c, d]) if (w[i]) { X[i * 3] += Sn[u] * p; X[i * 3 + 1] += Sn[u + 1] * p; X[i * 3 + 2] += Sn[u + 2] * p; toc[i] = 1; } }
      }
      for (let i = 0; i < N; i++) { const k = i * 3; let a = (X[k] - X0[k]) * ih * am, b = (X[k + 1] - X0[k + 1]) * ih * am, c = (X[k + 2] - X0[k + 2]) * ih * am;
        if (toc[i] && pele && pl[i] >= 0) { const u = pl[i] * 3, S = pele.X, Sp = pele.Xp, f = pele.idt, sx = (S[u] - Sp[u]) * f, sy = (S[u + 1] - Sp[u + 1]) * f, sz = (S[u + 2] - Sp[u + 2]) * f, nx = pele.N[u], ny = pele.N[u + 1], nz = pele.N[u + 2], vn = (a - sx) * nx + (b - sy) * ny + (c - sz) * nz, at = o.atrito; a -= nx * vn; b -= ny * vn; c -= nz * vn; a += (sx - a) * at; b += (sy - b) * at; c += (sz - c) * at; if (vn > 0) { const e = Math.min(vn, 1.5) * .0; a += nx * e; b += ny * e; c += nz * e; } }
        if (som && som[i]) { a *= .5; b *= .5; c *= .5; } const l = Math.hypot(a, b, c); if (l > 24) { const e = 24 / l; a *= e; b *= e; c *= e; } V[k] = a; V[k + 1] = b; V[k + 2] = c; }
    }
  }
  /* para que lado e "fora" neste pano: +1 se a normal aponta para longe do meio de cada fileira */
  lado() { const { C, R, X, Nn } = this; let t = 0; for (let l = 0; l < R; l++) { let cx = 0, cy = 0, cz = 0; for (let c = 0; c < C; c++) { const j = (l * C + c) * 3; cx += X[j]; cy += X[j + 1]; cz += X[j + 2]; } cx /= C; cy /= C; cz /= C; for (let c = 0; c < C; c++) { const j = (l * C + c) * 3; t += (X[j] - cx) * Nn[j] + (X[j + 1] - cy) * Nn[j + 1] + (X[j + 2] - cz) * Nn[j + 2]; } } this.fora = t >= 0 ? 1 : -1; }
  normais() { const { C, R, X, Nn, o, id } = this; for (let l = 0; l < R; l++) for (let c = 0; c < C; c++) { const a = id(o.fecha ? c - 1 : Math.max(0, c - 1), l) * 3, b = id(o.fecha ? c + 1 : Math.min(C - 1, c + 1), l) * 3, u = id(c, Math.max(0, l - 1)) * 3, d = id(c, Math.min(R - 1, l + 1)) * 3, k = id(c, l) * 3, x = X[b] - X[a], y = X[b + 1] - X[a + 1], z = X[b + 2] - X[a + 2], p = X[d] - X[u], q = X[d + 1] - X[u + 1], r = X[d + 2] - X[u + 2]; let nx = q * z - r * y, ny = r * x - p * z, nz = p * y - q * x; const m = Math.hypot(nx, ny, nz) || 1e-9; Nn[k] = nx / m; Nn[k + 1] = ny / m; Nn[k + 2] = nz / m; } }
  grava() { this.normais(); const { C, R, cd, X, Nn, pos, nor } = this; for (let l = 0; l < R; l++) for (let c = 0; c < cd; c++) { const a = (l * C + c % C) * 3, b = (l * cd + c) * 3; pos[b] = X[a]; pos[b + 1] = X[a + 1]; pos[b + 2] = X[a + 2]; nor[b] = Nn[a]; nor[b + 1] = Nn[a + 1]; nor[b + 2] = Nn[a + 2]; } this.geo.attributes.position.needsUpdate = this.geo.attributes.normal.needsUpdate = true; }
}
