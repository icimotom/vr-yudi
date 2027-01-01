/* VENTO: um so para a cena inteira. Cabelo, roupa, folhas, capim e mar perguntam a mesma coisa: "que vento passa aqui agora?"
   A rajada e uma onda que atravessa a cena, por isso tudo balanca no mesmo ritmo, cada coisa na sua hora.
   Espaco: x = lado, y = para tras da bike, z = para cima. Unidade: 1 = uma cabeca da Jac (cerca de 27 cm). */
class Vento {
  constructor() { this.forca = 7; this.rajada = .6; this.angulo = 200; this.t = 0; this.u = { uVento: { value: new THREE.Vector4() }, uTempo: { value: 0 } }; this.atualiza(0); }
  atualiza(dt) { this.t += dt; const a = this.angulo * Math.PI / 180; this.dx = Math.cos(a); this.dy = Math.sin(a); this.u.uVento.value.set(this.dx, this.dy, this.forca, this.rajada); this.u.uTempo.value = this.t; }
  /* intensidade da rajada em um ponto (a mesma conta existe em GLSL logo abaixo) */
  onda(x, y, z) { const f = 2.4 * this.t - .34 * (x * this.dx + y * this.dy), l = x * this.dy - y * this.dx; return 1 + this.rajada * (.62 * Math.sin(f) + .34 * Math.sin(2.17 * f + .5 * l + 1.3) + .16 * Math.sin(4.9 * f + .9 * l + z)); }
  em(x, y, z, o) { const g = this.forca * this.onda(x, y, z), k = this.forca * this.rajada * .16, f = 3.1 * this.t; o.x = g * this.dx + k * Math.sin(f + y * 1.3 + z); o.y = g * this.dy + k * Math.sin(f * 1.27 + x * 1.1 - z); o.z = g * .10 + k * 1.1 * Math.sin(f * .9 - y * 1.6 + x); return o; }
}
Vento.GLSL = `uniform vec4 uVento; uniform float uTempo;
float ventoOnda(vec3 p){ float f=2.4*uTempo-.34*dot(p.xy,uVento.xy), l=p.x*uVento.y-p.y*uVento.x; return 1.+uVento.w*(.62*sin(f)+.34*sin(2.17*f+.5*l+1.3)+.16*sin(4.9*f+.9*l+p.z)); }`;

/* COLISORES: elipsoides e capsulas presos nos ossos. Fios e panos perguntam se um ponto entrou no corpo e saem pela superficie. */
class Colisores {
  constructor(lista, repouso) { this.l = lista.map(c => { const h = repouso[c.o]; return c.t === 'm' ? { t: 2, o: c.o, h: h, z0: c.z[0], z1: c.z[1], cy: c.cy, nl: c.cy.length, na: c.r[0].length, r: Float64Array.from(c.r.flat()) } : c.t === 'e' ? { t: 0, o: c.o, c: new THREE.Vector3(...c.c).sub(h), r: c.r } : { t: 1, o: c.o, a: new THREE.Vector3(...c.a).sub(h), b: new THREE.Vector3(...c.b).sub(h), r: c.r, ini: c.o.startsWith('braco') ? .5 : 0 }; }); this.n = this.l.length; this.d = new Float64Array(this.n * 14); this.ant = new Float64Array(this.n * 14); this.cur = new Float64Array(this.n * 14); this.novo = true; }
  /* le a pose do corpo uma vez por quadro; dentro do quadro a posicao e interpolada */
  pose(G) {
    this.ant.set(this.cur); const v = new THREE.Vector3(), e = new THREE.Matrix4();
    this.l.forEach((c, i) => { const g = G[c.o], k = i * 14, D = this.cur; if (c.t !== 1) { v.copy(c.t === 2 ? Colisores.o.copy(c.h).negate() : c.c).applyQuaternion(g.q).add(g.p); D[k] = v.x; D[k + 1] = v.y; D[k + 2] = v.z; const m = e.makeRotationFromQuaternion(g.q).elements; for (let j = 0; j < 9; j++) D[k + 3 + j] = m[(j / 3 | 0) * 4 + j % 3]; } else { v.copy(c.a).applyQuaternion(g.q).add(g.p); D[k] = v.x; D[k + 1] = v.y; D[k + 2] = v.z; v.copy(c.b).applyQuaternion(g.q).add(g.p); D[k + 3] = v.x; D[k + 4] = v.y; D[k + 5] = v.z; } });
    if (this.novo) { this.ant.set(this.cur); this.novo = false; }
  }
  meio(t) { for (let i = 0; i < this.d.length; i++) this.d[i] = this.ant[i] + (this.cur[i] - this.ant[i]) * t; }
  /* empurra o ponto X[o..o+2] para fora com a folga m; devolve true se tocou */
  tira(X, o, m0, quais) {
    let toque = false, m = m0; const D = this.d;
    for (let i = 0; i < this.n; i++) {
      if (quais) { if (quais[i] === false) continue; m = m0 + quais[i]; } const c = this.l[i], k = i * 14; let x = X[o] - D[k], y = X[o + 1] - D[k + 1], z = X[o + 2] - D[k + 2];
      if (c.t === 0) {
        const rx = c.r[0] + m, ry = c.r[1] + m, rz = c.r[2] + m, R = Math.max(rx, ry, rz); if (x * x + y * y + z * z > R * R) continue;
        const a = (x * D[k + 3] + y * D[k + 4] + z * D[k + 5]), b = (x * D[k + 6] + y * D[k + 7] + z * D[k + 8]), d = (x * D[k + 9] + y * D[k + 10] + z * D[k + 11]), ax = a / rx, by = b / ry, dz = d / rz, q = ax * ax + by * by + dz * dz; if (q >= 1 || q < 1e-6) continue;
        const l = Math.sqrt(q), gx = ax / rx, gy = by / ry, gz = dz / rz, gl = Math.hypot(gx, gy, gz), s = (1 - l) * l / gl, nx = gx / gl * s, ny = gy / gl * s, nz = gz / gl * s;
        X[o] += nx * D[k + 3] + ny * D[k + 6] + nz * D[k + 9]; X[o + 1] += nx * D[k + 4] + ny * D[k + 7] + nz * D[k + 10]; X[o + 2] += nx * D[k + 5] + ny * D[k + 8] + nz * D[k + 11]; toque = true;
      } else if (c.t === 2) {                 // molde do corpo: altura e angulo dizem o raio da pele ali
        const lx = x * D[k + 3] + y * D[k + 4] + z * D[k + 5], ly = x * D[k + 6] + y * D[k + 7] + z * D[k + 8], lz = x * D[k + 9] + y * D[k + 10] + z * D[k + 11], f = (lz - c.z0) / (c.z1 - c.z0) * (c.nl - 1); if (f < 0 || f > c.nl - 1) continue;
        const l = Math.min(c.nl - 2, f | 0), u = f - l, py = ly - (c.cy[l] * (1 - u) + c.cy[l + 1] * u), ro = Math.hypot(lx, py); if (ro > .9 || ro < 1e-6) continue; let a = Math.atan2(lx, -py) / (2 * Math.PI) * c.na; if (a < 0) a += c.na; const j = a | 0, w = a - j, j0 = j % c.na, j1 = (j + 1) % c.na, A = l * c.na, R = ((c.r[A + j0] * (1 - w) + c.r[A + j1] * w) * (1 - u) + (c.r[A + c.na + j0] * (1 - w) + c.r[A + c.na + j1] * w) * u) + m, longe = this.longe ? R + this.longe : 1e9; if (ro >= R && ro <= longe) continue;
        const s = ((ro < R ? R : longe) - ro) / ro * (ro < R ? 1 : .35), dx = lx * s, dy = py * s; X[o] += dx * D[k + 3] + dy * D[k + 6]; X[o + 1] += dx * D[k + 4] + dy * D[k + 7]; X[o + 2] += dx * D[k + 5] + dy * D[k + 8]; if (ro < R) toque = true;
      } else {
        const ex = D[k + 3] - D[k], ey = D[k + 4] - D[k + 1], ez = D[k + 5] - D[k + 2], L = ex * ex + ey * ey + ez * ez; let t = (x * ex + y * ey + z * ez) / L; t = t < 0 ? 0 : t > 1 ? 1 : t; x -= ex * t; y -= ey * t; z -= ez * t; const r = c.r[0] + (c.r[1] - c.r[0]) * t + m, q = x * x + y * y + z * z; if (q >= r * r || q < 1e-9) continue;
        const l = Math.sqrt(q), s = (r - l) / l; X[o] += x * s; X[o + 1] += y * s; X[o + 2] += z * s; toque = true;
      }
    }
    return toque;
  }
}

Colisores.o = new THREE.Vector3();

/* PELE: pontos da pele de verdade, dobrados com os ossos a cada quadro.
   Ideias adaptadas do openClothSim (Apache 2.0), reescritas para o nosso motor:
   - a roupa conhece a pele que esta embaixo dela e fica do lado de fora, com a pele como ela esta agora;
   - a pele e procurada uma vez por quadro; nos passos curtos so se pergunta a um plano que anda com ela;
   - a roupa tambem sabe para onde os ossos a levariam (leva), e nunca se afasta demais disso. */
class Pele {
  constructor(d, le, ordem, H) { this.n = d.n; this.p = le(d.pos); this.nr = le(d.nor); this.o = le(d.osso); this.w = le(d.peso); this.H = ordem.map(n => H[n]); this.ordem = ordem; for (const k of ['X', 'N', 'Xp']) this[k] = new Float32Array(this.n * 3); this.c = .2; this.M = ordem.map(() => new Float32Array(12)); this.cel = new Int32Array(this.n); this.it = new Int32Array(this.n); this.ini = new Int32Array(2); this.novo = true; this.idt = 60; this.g = [0, 0, 0, 1, 1, 1]; }
  pose(G, dt) {
    const e = Pele.e, { p, nr, o, w, X, N, M, n } = this; this.Xp.set(X); this.idt = 1 / Math.max(dt, 1e-4); this.ordem.forEach((nm, i) => { const g = G[nm], m = e.makeRotationFromQuaternion(g.q).elements, h = this.H[i], a = M[i]; a[0] = m[0]; a[1] = m[4]; a[2] = m[8]; a[3] = m[1]; a[4] = m[5]; a[5] = m[9]; a[6] = m[2]; a[7] = m[6]; a[8] = m[10]; a[9] = g.p.x - (a[0] * h.x + a[1] * h.y + a[2] * h.z); a[10] = g.p.y - (a[3] * h.x + a[4] * h.y + a[5] * h.z); a[11] = g.p.z - (a[6] * h.x + a[7] * h.y + a[8] * h.z); });
    let x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = -1e9;
    for (let i = 0; i < n; i++) { const k = i * 3, x = p[k], y = p[k + 1], z = p[k + 2], a = nr[k], b = nr[k + 1], c = nr[k + 2]; let X0 = 0, X1 = 0, X2 = 0, N0 = 0, N1 = 0, N2 = 0; for (let j = 0; j < 4; j++) { const f = w[i * 4 + j]; if (f < .01) continue; const m = M[o[i * 4 + j]]; X0 += f * (m[0] * x + m[1] * y + m[2] * z + m[9]); X1 += f * (m[3] * x + m[4] * y + m[5] * z + m[10]); X2 += f * (m[6] * x + m[7] * y + m[8] * z + m[11]); N0 += f * (m[0] * a + m[1] * b + m[2] * c); N1 += f * (m[3] * a + m[4] * b + m[5] * c); N2 += f * (m[6] * a + m[7] * b + m[8] * c); } X[k] = X0; X[k + 1] = X1; X[k + 2] = X2; const l = Math.hypot(N0, N1, N2) || 1; N[k] = N0 / l; N[k + 1] = N1 / l; N[k + 2] = N2 / l; if (X0 < x0) x0 = X0; if (X0 > x1) x1 = X0; if (X1 < y0) y0 = X1; if (X1 > y1) y1 = X1; if (X2 < z0) z0 = X2; if (X2 > z1) z1 = X2; }
    if (this.novo) { this.Xp.set(X); this.novo = false; }
    /* grade para achar a pele mais perto sem procurar em tudo */
    const ic = 1 / this.c, nx = ((x1 - x0) * ic | 0) + 1, ny = ((y1 - y0) * ic | 0) + 1, nz = ((z1 - z0) * ic | 0) + 1, T = nx * ny * nz, g = this.g; g[0] = x0; g[1] = y0; g[2] = z0; g[3] = nx; g[4] = ny; g[5] = nz; if (this.ini.length < T + 1) this.ini = new Int32Array(T + 1); const ini = this.ini, cel = this.cel; ini.fill(0, 0, T + 1);
    for (let i = 0; i < n; i++) { const q = (((X[i * 3] - x0) * ic | 0) * ny + ((X[i * 3 + 1] - y0) * ic | 0)) * nz + ((X[i * 3 + 2] - z0) * ic | 0); cel[i] = q; ini[q + 1]++; } for (let q = 0; q < T; q++) ini[q + 1] += ini[q]; const pos = Pele.tmp.length < T ? (Pele.tmp = new Int32Array(T)) : Pele.tmp; pos.set(ini.subarray(0, T)); for (let i = 0; i < n; i++) this.it[pos[cel[i]]++] = i;
  }
  /* indice do ponto de pele que esta embaixo de (x,y,z), ou -1. Pele do outro lado de um membro conta menos. */
  perto(x, y, z) {
    const { X, N, g, ini, it } = this, ic = 1 / this.c, nx = g[3], ny = g[4], nz = g[5], cx = Math.floor((x - g[0]) * ic), cy = Math.floor((y - g[1]) * ic), cz = Math.floor((z - g[2]) * ic); let m = -1, md = .09;
    for (let a = cx - 1; a <= cx + 1; a++) { if (a < 0 || a >= nx) continue; for (let b = cy - 1; b <= cy + 1; b++) { if (b < 0 || b >= ny) continue; for (let c = cz - 1; c <= cz + 1; c++) { if (c < 0 || c >= nz) continue; const q = (a * ny + b) * nz + c; for (let j = ini[q], f = ini[q + 1]; j < f; j++) { const i = it[j], k = i * 3, dx = x - X[k], dy = y - X[k + 1], dz = z - X[k + 2]; let d = dx * dx + dy * dy + dz * dz; if (d >= md) continue; const h = dx * N[k] + dy * N[k + 1] + dz * N[k + 2]; if (h < -.05) d += 6 * h * h; if (d < md) { md = d; m = i; } } } } }
    return m;
  }
  /* pesos dos ossos para um ponto de roupa em repouso: media da pele em volta, para a roupa nao rasgar entre duas pernas */
  pesos(x, y, z, B, Wt, o, sig = .035) { const { p, n } = this, s = new Float64Array(this.ordem.length); let t = 0; for (let i = 0; i < n; i++) { const dx = x - p[i * 3], dy = y - p[i * 3 + 1], dz = z - p[i * 3 + 2], d = dx * dx + dy * dy + dz * dz; if (d > 9 * sig) continue; const g = Math.exp(-d / sig); for (let j = 0; j < 4; j++) s[this.o[i * 4 + j]] += g * this.w[i * 4 + j]; t += g; } if (t < 1e-12) { let b = 0, md = 1e9; for (let i = 0; i < n; i++) { const d = (x - p[i * 3]) ** 2 + (y - p[i * 3 + 1]) ** 2 + (z - p[i * 3 + 2]) ** 2; if (d < md) { md = d; b = i; } } for (let j = 0; j < 4; j++) s[this.o[b * 4 + j]] += this.w[b * 4 + j]; } const ord = [...s.keys()].sort((a, b) => s[b] - s[a]).slice(0, 4), q = ord.reduce((a, b) => a + s[b], 0); ord.forEach((b, j) => { B[o + j] = b; Wt[o + j] = s[b] / q; }); }
  /* so o giro dos ossos, sem o deslocamento: leva uma direcao */
  giraDir(B, Wt, o, x, y, z, S, k) { let a = 0, b = 0, c = 0; for (let j = 0; j < 4; j++) { const f = Wt[o + j]; if (f < .003) continue; const m = this.M[B[o + j]]; a += f * (m[0] * x + m[1] * y + m[2] * z); b += f * (m[3] * x + m[4] * y + m[5] * z); c += f * (m[6] * x + m[7] * y + m[8] * z); } const l = Math.hypot(a, b, c) || 1; S[k] = a / l; S[k + 1] = b / l; S[k + 2] = c / l; }
  leva(B, Wt, o, x, y, z, S, k) { let a = 0, b = 0, c = 0; for (let j = 0; j < 4; j++) { const f = Wt[o + j]; if (f < .003) continue; const m = this.M[B[o + j]]; a += f * (m[0] * x + m[1] * y + m[2] * z + m[9]); b += f * (m[3] * x + m[4] * y + m[5] * z + m[10]); c += f * (m[6] * x + m[7] * y + m[8] * z + m[11]); } S[k] = a; S[k + 1] = b; S[k + 2] = c; }
}
Pele.e = new THREE.Matrix4(); Pele.tmp = new Int32Array(1);
