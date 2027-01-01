/* JUNTAS: ate onde o corpo de gente vai. Vale para qualquer personagem com ombro, cotovelo e punho.
   Tudo nas coordenadas do lado: (fora, frente, cima), iguais para o braco esquerdo e o direito.
   Ombro: o braco de cima aponta para d1. Girando nele mesmo, o antebraco so consegue dobrar para dentro de um leque. O meio e a abertura do leque mudam com a direcao do braco
   (marcos de goniometria: braco caido, aberto, para a frente, para cima, cruzado, para tras); entre os marcos, mistura.
   Antebraco: vira a palma ate 80 graus para cada lado. Punho: dobra 75 para a palma, 68 para as costas, 22 para o polegar, 34 para o minimo. */
const Juntas = {
  marcos: [[0, 0, -1, -.26, .97, 0, 80], [1, 0, 0, 0, .97, .24, 88], [0, 1, 0, -.53, 0, .85, 82], [0, 0, 1, -.95, -.10, 0, 86], [-1, 0, 0, 0, -.53, .85, 68], [0, -1, 0, -.57, 0, -.82, 62]],
  virar: 80, palma: 75, costas: 68, polegar: 22, minimo: 34,
  /* quantos graus o braco passou do leque (0 = pode). d: braco de cima; f: para onde o antebraco dobra (os dois unitarios) */
  passou(d, f, folga = 0) { let x = 0, y = 0, z = 0, h = 0; for (const m of this.marcos) { const w = Math.max(0, m[0] * d.x + m[1] * d.y + m[2] * d.z) ** 2; if (w) { x += w * m[3]; y += w * m[4]; z += w * m[5]; h += w * m[6]; } } const p = x * d.x + y * d.y + z * d.z; x -= p * d.x; y -= p * d.y; z -= p * d.z; const l = Math.hypot(x, y, z) || 1e-6; return Math.acos(Math.max(-1, Math.min(1, (x * f.x + y * f.y + z * f.z) / l))) / G2R - h + folga; },
  /* monta o braco para a mao em dn (unitario), a uma fracao m do braco esticado, com o cotovelo para o lado e */
  arma(dn, m, e, l1, l2) { const T = l1 + l2, L = Math.max(Math.abs(l1 - l2) + .42 * Math.min(l1, l2), Math.min(m, .9975) * T), ca = (l1 * l1 + L * L - l2 * l2) / (2 * l1 * L), sa = Math.sqrt(Math.max(0, 1 - ca * ca)); return { ca, sa, d1: dn.clone().multiplyScalar(ca).addScaledVector(e, sa), f: dn.clone().multiplyScalar(sa).addScaledVector(e, -ca) }; },
  /* ao vivo: o cotovelo permitido mais perto do que foi lido */
  cotovelo(al, po, l1, l2) { const dn = V3(...al), m = dn.length() || 1e-6; dn.multiplyScalar(1 / m); const r = V3(...po); r.addScaledVector(dn, -r.dot(dn)); if (r.length() < .02) r.set(.7, -.6, -.3).addScaledVector(dn, -(.7 * dn.x - .6 * dn.y - .3 * dn.z)); nz(r); const u = dn.clone().cross(r); for (let i = 0; i <= 36; i++) for (const s of i ? [1, -1] : [1]) { const a = s * i * 5 * G2R, e = r.clone().multiplyScalar(Math.cos(a)).addScaledVector(u, Math.sin(a)), J = this.arma(dn, m, e, l1, l2); if (this.passou(J.d1, J.f) <= 0) return { po: [e.x, e.y, e.z], girou: i * 5 }; } return { po: [r.x, r.y, r.z], girou: 0 }; },
  macio(x, lim) { const a = Math.abs(x), j = .72 * lim; return a <= j ? x : Math.sign(x) * (j + (lim - j) * Math.tanh((a - j) / (lim - j))); },
  /* punho em tres numeros: quanto a palma virou, quanto dobrou (palma +), quanto foi para o polegar (+) */
  abre(q, k) { const ax = V3(.7193 * k, 0, -.6947), fr = V3(0, -1, 0), hz = ax.clone().cross(fr); let v = 2 * Math.atan2(q.x * ax.x + q.y * ax.y + q.z * ax.z, q.w); v -= 2 * Math.PI * Math.round(v / (2 * Math.PI)); const w = new THREE.Quaternion().setFromAxisAngle(ax, -v).multiply(q); if (w.w < 0) w.set(-w.x, -w.y, -w.z, -w.w); const s = Math.hypot(w.x, w.y, w.z), g = s < 1e-6 ? 2 : 2 * Math.atan2(s, w.w) / s, r = V3(w.x, w.y, w.z).multiplyScalar(g / G2R); return [v / G2R, -r.dot(fr) * k, r.dot(hz)]; },
  fecha([v, p, d], k) { const ax = V3(.7193 * k, 0, -.6947), fr = V3(0, -1, 0), hz = ax.clone().cross(fr), r = fr.multiplyScalar(-p * k).addScaledVector(hz, d), g = r.length(); const q = new THREE.Quaternion().setFromAxisAngle(ax, v * G2R); return g < 1e-4 ? q : q.multiply(new THREE.Quaternion().setFromAxisAngle(r.multiplyScalar(1 / g), g * G2R)); },
  prende([v, p, d]) { return [this.macio(v, this.virar), this.macio(p, p > 0 ? this.palma : this.costas), this.macio(d, d > 0 ? this.polegar : this.minimo)]; },
  punho(q, k) { return this.fecha(this.prende(this.abre(q, k)), k); }
};
