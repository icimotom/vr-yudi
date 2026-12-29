/* FIOS: qualquer coisa comprida presa por uma ponta: mecha de cabelo, folha de coqueiro, fita, corda.
   Cada fio e uma linha de pontos com comprimento fixo. O que muda de um objeto para outro sao so os numeros:
   { presos, mola:[[forca, alcance],...], firme, peso, sustenta, ar, dobra, vizinhos }
   O desenho (placa, folha...) fica na placa de video: cada vertice sabe em que fio e em que altura do fio ele esta. */
class Fios {
  constructor(linhas, o) {
    this.o = Object.assign({ mola: [[900, .12], [60, .4]], firme: 2.5, peso: 21, sustenta: .55, ar: 2.4, dobra: 21, volta: .05, vizinhos: 0, elo: .35, visco: .06, sobe: 0, solto: null, colide: true, folga: [.012, .13] }, o);
    const S = this.S = linhas.length, M = this.M = Math.max(...linhas.map(l => l.length)), N = S * M; this.n = linhas.map(l => l.length);
    for (const k of ['P', 'X', 'V', 'Q', 'T', 'C']) this[k] = new Float64Array(N * 3); this.L = new Float64Array(N); this.K = new Float64Array(N); this.E = new Float64Array(N); this.preso = new Uint8Array(N); this.G = new Float64Array(N); this.s = new Float64Array(N);
    linhas.forEach((l, i) => { let c = 0; for (let r = 0; r < M; r++) { const p = l[Math.min(r, l.length - 1)], k = (i * M + r) * 3; this.P[k] = p[0]; this.P[k + 1] = p[1]; this.P[k + 2] = p[2]; if (r) { const a = k - 3, d = Math.hypot(this.P[k] - this.P[a], this.P[k + 1] - this.P[a + 1], this.P[k + 2] - this.P[a + 2]); this.L[i * M + r] = d; if (this.o.solto ? this.o.solto(p, r) : r >= (this.o.presos || 1)) c += d; else c = 0; } this.s[i * M + r] = c; this.preso[i * M + r] = c <= 1e-6 ? 1 : 0; } });
    this.X.set(this.P); this.reajusta(); this.desl = new Float64Array(S * 3); this.q0 = new THREE.Quaternion(); this.q1 = new THREE.Quaternion(); this.p0 = new THREE.Vector3(); this.p1 = new THREE.Vector3(); this.novo = true;
    this.dados = new Float32Array(M * 2 * S * 4); this.tex = new THREE.DataTexture(this.dados, M * 2, S, THREE.RGBAFormat, THREE.FloatType); this.tex.needsUpdate = true; this.G.fill(this.o.folga[0]); this._w = { x: 0, y: 0, z: 0 };
    if (this.o.vizinhos) this.acha(this.o.vizinhos);
  }
  reajusta(o) { Object.assign(this.o, o || {}); for (let i = 0; i < this.K.length; i++) { const s = this.s[i]; let k = this.o.firme; for (const [f, l] of this.o.mola) k += f * Math.exp(-s / l); this.K[i] = this.preso[i] ? 0 : k; this.E[i] = this.o.sustenta * (this.o.sustenta >= 1 ? 1 : Math.exp(-s / .6)); } }
  acha(q) { const I = [], J = [], D = [], { S, M, P } = this; for (let a = 0; a < S * M; a++) { if (this.preso[a] || a % M >= this.n[a / M | 0]) continue; const c = []; for (let b = 0; b < S * M; b++) { if ((b / M | 0) === (a / M | 0) || this.preso[b] || b % M >= this.n[b / M | 0]) continue; const d = Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]); if (d < .3) c.push([d, b]); } c.sort((x, y) => x[0] - y[0]); for (const [d, b] of c.slice(0, q)) { I.push(a); J.push(b); D.push(d); } } this.vi = Int32Array.from(I); this.vj = Int32Array.from(J); this.vl = Float64Array.from(D); this.gr = new Float64Array(S * M); I.forEach((a, k) => { this.gr[a]++; this.gr[J[k]]++; }); }
  /* folga de cada ponto ate o corpo no repouso: a camada de fora do cabelo nao gruda na pele */
  /* panos por perto: uma vez por quadro, cada ponto solto do fio acha o ponto de pano mais proximo. So olha os fios que estao dentro da caixa de cada pano */
  achaPano(panos) {
    const { S, M, X, preso } = this, N = S * M, R = .3; if (!this.pp) { this.pp = new Int32Array(N); this.pq = new Int8Array(N); this.pd = new Float32Array(N); } this.pp.fill(-1); this.panosRef = panos;
    panos.forEach((P, q) => {
      const B = P.X, n = P.N; let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9; for (let j = 0; j < n; j++) { const x = B[j * 3], y = B[j * 3 + 1], z = B[j * 3 + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z; }
      if (P.fora === undefined) { let t = 0; for (let l = 0; l < P.R; l++) { let cx = 0, cy = 0, cz = 0; for (let c = 0; c < P.C; c++) { const j = (l * P.C + c) * 3; cx += B[j]; cy += B[j + 1]; cz += B[j + 2]; } cx /= P.C; cy /= P.C; cz /= P.C; for (let c = 0; c < P.C; c++) { const j = (l * P.C + c) * 3; t += (B[j] - cx) * P.Nn[j] + (B[j + 1] - cy) * P.Nn[j + 1] + (B[j + 2] - cz) * P.Nn[j + 2]; } } P.fora = t >= 0 ? 1 : -1; }   // para que lado e "fora" neste pano
      for (let s = 0; s < S; s++) for (let r = 1; r < this.n[s]; r++) { const i = s * M + r; if (preso[i]) continue; const x = X[i * 3], y = X[i * 3 + 1], z = X[i * 3 + 2]; if (x < x0 - R || x > x1 + R || y < y0 - R || y > y1 + R || z < z0 - R || z > z1 + R) continue; let md = this.pp[i] >= 0 ? this.pd[i] : R * R, b = -1; for (let j = 0; j < n; j++) { const dx = x - B[j * 3], dy = y - B[j * 3 + 1], dz = z - B[j * 3 + 2], d = dx * dx + dy * dy + dz * dz; if (d < md) { md = d; b = j; } } if (b >= 0) { this.pp[i] = b; this.pq[i] = q; this.pd[i] = md; } }
    });
  }
  medeFolga(col) { const [a, b] = this.o.folga, X = new Float64Array(3); for (let i = 0; i < this.S * this.M; i++) { let lo = a, hi = b; for (let k = 0; k < 6; k++) { const m = (lo + hi) / 2; X[0] = this.X[i * 3]; X[1] = this.X[i * 3 + 1]; X[2] = this.X[i * 3 + 2]; if (col.tira(X, 0, m / .75)) hi = m; else lo = m; } this.G[i] = lo; } }
  raiz(p, q) { this.p0.copy(this.p1); this.q0.copy(this.q1); this.p1.copy(p); this.q1.copy(q); if (this.novo) { this.p0.copy(p); this.q0.copy(q); this.novo = false; this.alvo(1); this.X.set(this.T); this.V.fill(0); } }
  alvo(t) { const q = Fios.q.slerpQuaternions(this.q0, this.q1, t), m = Fios.m.makeRotationFromQuaternion(q).elements, px = this.p0.x + (this.p1.x - this.p0.x) * t, py = this.p0.y + (this.p1.y - this.p0.y) * t, pz = this.p0.z + (this.p1.z - this.p0.z) * t, P = this.P, T = this.T; for (let i = 0; i < P.length; i += 3) { const x = P[i], y = P[i + 1], z = P[i + 2]; T[i] = m[0] * x + m[4] * y + m[8] * z + px; T[i + 1] = m[1] * x + m[5] * y + m[9] * z + py; T[i + 2] = m[2] * x + m[6] * y + m[10] * z + pz; } return m; }
  passo(dt, t, vento, corre, col, quais) {
    const { S, M, P, X, V, Q, T, C, K, L, E, preso, o } = this, m = this.alvo(t), kv = 1 - Math.exp(-o.ar * dt), g = -o.peso, gx = m[8] * g, gy = m[9] * g, gz = m[10] * g, w = this._w, co = Math.cos(o.dobra * Math.PI / 180), se = Math.sin(o.dobra * Math.PI / 180), v0 = o.volta;
    for (let s = 0; s < S; s++) {
      const n = this.n[s], b = s * M, ox = this.desl[s * 3], oy = this.desl[s * 3 + 1], oz = this.desl[s * 3 + 2];
      for (let r = 0; r < n; r++) {
        const i = b + r, k = i * 3; if (preso[i]) { Q[k] = T[k]; Q[k + 1] = T[k + 1]; Q[k + 2] = T[k + 2]; continue; }
        vento.em(X[k] + ox, X[k + 1] + oy, X[k + 2] + oz, w); const wx = w.x + corre.x, wy = w.y + corre.y, wz = w.z + corre.z + o.sobe * Math.hypot(w.x + corre.x, w.y + corre.y), f = K[i], e = E[i];
        let a = V[k] + dt * (f * (T[k] - X[k]) - e * gx), c = V[k + 1] + dt * (f * (T[k + 1] - X[k + 1]) - e * gy), d = V[k + 2] + dt * (f * (T[k + 2] - X[k + 2]) + g - e * gz); a += (wx - a) * kv; c += (wy - c) * kv; d += (wz - d) * kv; V[k] = a; V[k + 1] = c; V[k + 2] = d; Q[k] = X[k] + a * dt; Q[k + 1] = X[k + 1] + c * dt; Q[k + 2] = X[k + 2] + d * dt;
      }
      for (let r = 1; r < n; r++) {          // comprimento fixo da raiz para a ponta; a curva continua a de repouso e dobra pouco por segmento
        const i = b + r, k = i * 3; if (preso[i]) { C[k] = C[k + 1] = C[k + 2] = 0; continue; } let x = Q[k] - Q[k - 3], y = Q[k + 1] - Q[k - 2], z = Q[k + 2] - Q[k - 1], l = Math.hypot(x, y, z) || 1e-9; x /= l; y /= l; z /= l;
        if (r > 1) {
          const ax0 = P[k - 3] - P[k - 6], ay0 = P[k - 2] - P[k - 5], az0 = P[k - 1] - P[k - 4], cx0 = P[k] - P[k - 3], cy0 = P[k + 1] - P[k - 2], cz0 = P[k + 2] - P[k - 1]; let ax = m[0] * ax0 + m[4] * ay0 + m[8] * az0, ay = m[1] * ax0 + m[5] * ay0 + m[9] * az0, az = m[2] * ax0 + m[6] * ay0 + m[10] * az0, bx = Q[k - 3] - Q[k - 6], by = Q[k - 2] - Q[k - 5], bz = Q[k - 1] - Q[k - 4]; const cx = m[0] * cx0 + m[4] * cy0 + m[8] * cz0, cy = m[1] * cx0 + m[5] * cy0 + m[9] * cz0, cz = m[2] * cx0 + m[6] * cy0 + m[10] * cz0;
          l = Math.hypot(ax, ay, az) || 1e-9; ax /= l; ay /= l; az /= l; l = Math.hypot(bx, by, bz) || 1e-9; bx /= l; by /= l; bz /= l;
          const vx = ay * bz - az * by, vy = az * bx - ax * bz, vz = ax * by - ay * bx, h = 1 / Math.max(1 + ax * bx + ay * by + az * bz, .08), ux = vy * cz - vz * cy, uy = vz * cx - vx * cz, uz = vx * cy - vy * cx; let ex = cx + ux + (vy * uz - vz * uy) * h, ey = cy + uy + (vz * ux - vx * uz) * h, ez = cz + uz + (vx * uy - vy * ux) * h; l = Math.hypot(ex, ey, ez) || 1e-9; ex /= l; ey /= l; ez /= l;
          x += (ex - x) * v0; y += (ey - y) * v0; z += (ez - z) * v0; l = Math.hypot(x, y, z) || 1e-9; x /= l; y /= l; z /= l; const q = x * ex + y * ey + z * ez; if (q < co) { let px = x - q * ex, py = y - q * ey, pz = z - q * ez; l = Math.hypot(px, py, pz) || 1e-9; x = ex * co + px / l * se; y = ey * co + py / l * se; z = ez * co + pz / l * se; }
        }
        const d = L[i], nx = Q[k - 3] + x * d, ny = Q[k - 2] + y * d, nz = Q[k - 1] + z * d; C[k] = nx - Q[k]; C[k + 1] = ny - Q[k + 1]; C[k + 2] = nz - Q[k + 2]; Q[k] = nx; Q[k + 1] = ny; Q[k + 2] = nz;
      }
    }
    if (this.vi) { const { vi, vj, vl, gr } = this, e = o.elo; for (let c = 0; c < vi.length; c++) { const a = vi[c] * 3, b = vj[c] * 3, x = Q[a] - Q[b], y = Q[a + 1] - Q[b + 1], z = Q[a + 2] - Q[b + 2], d = Math.sqrt(x * x + y * y + z * z) || 1e-9, l0 = .55 * vl[c], l1 = 1.45 * vl[c] + .02; if (d > l0 && d < l1) continue; const f = ((d < l0 ? l0 : l1) - d) / d * 1.1 * e, fa = f / gr[vi[c]], fb = f / gr[vj[c]]; Q[a] += x * fa; Q[a + 1] += y * fa; Q[a + 2] += z * fa; Q[b] -= x * fb; Q[b + 1] -= y * fb; Q[b + 2] -= z * fb; } }
    if (col && o.colide) for (let s = 0; s < S; s++) for (let r = 1; r < this.n[s]; r++) { const i = s * M + r; if (!preso[i]) col.tira(Q, i * 3, this.G[i], quais); }
    // roupa: o fio fica do lado de fora do pano mais proximo (achado uma vez por quadro em achaPano)
    if (this.panosRef) { const pp = this.pp, pq = this.pq; for (let s = 0; s < S; s++) for (let r = 1; r < this.n[s]; r++) { const i = s * M + r, j = pp[i]; if (j < 0 || preso[i]) continue; const Pn = this.panosRef[pq[i]], B = Pn.X, Nn = Pn.Nn, f = Pn.fora, k = i * 3, u = j * 3, dx = Q[k] - B[u], dy = Q[k + 1] - B[u + 1], dz = Q[k + 2] - B[u + 2], er = (dx * Nn[u] + dy * Nn[u + 1] + dz * Nn[u + 2]) * f; if (dx * dx + dy * dy + dz * dz - er * er > .0081) continue;   /* so vale se o fio esta em cima do pano, nao para la da barra */ const e = er - .10; if (e >= 0 || e < -.3) continue; const p = Math.min(-e, .03) * f; Q[k] += Nn[u] * p; Q[k + 1] += Nn[u + 1] * p; Q[k + 2] += Nn[u + 2] * p; } }
    const id = 1 / dt; for (let s = 0; s < S; s++) for (let r = 0, n = this.n[s]; r < n; r++) { const i = s * M + r, k = i * 3, u = r < n - 1 ? .85 : 0; let a = (Q[k] - X[k] - (u ? u * C[k + 3] : 0)) * id, c = (Q[k + 1] - X[k + 1] - (u ? u * C[k + 4] : 0)) * id, d = (Q[k + 2] - X[k + 2] - (u ? u * C[k + 5] : 0)) * id; if (preso[i]) a = c = d = 0; const l = Math.hypot(a, c, d); if (l > 26) { const h = 26 / l; a *= h; c *= h; d *= h; } V[k] = a; V[k + 1] = c; V[k + 2] = d; X[k] = Q[k]; X[k + 1] = Q[k + 1]; X[k + 2] = Q[k + 2]; }
    if (this.vi) { const { vi, vj, gr } = this, e = o.visco; for (let c = 0; c < vi.length; c++) { const a = vi[c] * 3, b = vj[c] * 3, fa = e / gr[vi[c]], fb = e / gr[vj[c]]; for (let j = 0; j < 3; j++) { const d = V[b + j] - V[a + j]; V[a + j] += d * fa; V[b + j] -= d * fb; } } }
  }
  /* escreve posicao e giro de cada ponto na textura que a placa de video le */
  grava() {
    const { S, M, X, P, dados: D } = this, m = this.alvo(1), qm = this.q1, a = Fios.a, b = Fios.b, q = Fios.q;
    for (let s = 0; s < S; s++) { const n = this.n[s]; for (let r = 0; r < M; r++) { const e = Math.min(r, n - 1), i = (s * M + e) * 3, u = (s * M + Math.max(0, e - 1)) * 3, d = (s * M + Math.min(n - 1, e + 1)) * 3, o = (s * M * 2 + r * 2) * 4, x = P[d] - P[u], y = P[d + 1] - P[u + 1], z = P[d + 2] - P[u + 2]; a.set(m[0] * x + m[4] * y + m[8] * z, m[1] * x + m[5] * y + m[9] * z, m[2] * x + m[6] * y + m[10] * z).normalize(); b.set(X[d] - X[u], X[d + 1] - X[u + 1], X[d + 2] - X[u + 2]).normalize(); q.setFromUnitVectors(a, b).multiply(qm); if (r && q.x * D[o - 4] + q.y * D[o - 3] + q.z * D[o - 2] + q.w * D[o - 1] < 0) q.set(-q.x, -q.y, -q.z, -q.w); D[o] = X[i]; D[o + 1] = X[i + 1]; D[o + 2] = X[i + 2]; D[o + 3] = 1; D[o + 4] = q.x; D[o + 5] = q.y; D[o + 6] = q.z; D[o + 7] = q.w; } }
    this.tex.needsUpdate = true;
  }
}
Fios.q = new THREE.Quaternion(); Fios.m = new THREE.Matrix4(); Fios.a = new THREE.Vector3(); Fios.b = new THREE.Vector3();
Fios.GLSL = `uniform highp sampler2D uFios; attribute float fio; attribute float rho; vec3 gFioC; vec4 gFioQ;
vec3 giraQ(vec4 q, vec3 v){ vec3 t=2.*cross(q.xyz,v); return v+q.w*t+cross(q.xyz,t); }
void leFio(){ float r=floor(rho), f=rho-r; ivec2 a=ivec2(int(r)*2,int(fio+.5)); int mx=textureSize(uFios,0).x-2; ivec2 b=ivec2(min(a.x+2,mx),a.y); vec4 p=texelFetch(uFios,a,0), q=texelFetch(uFios,a+ivec2(1,0),0), p1=texelFetch(uFios,b,0), q1=texelFetch(uFios,b+ivec2(1,0),0); if(dot(q,q1)<0.) q1=-q1; gFioC=mix(p.xyz,p1.xyz,f); gFioQ=normalize(mix(q,q1,f)); }`;
