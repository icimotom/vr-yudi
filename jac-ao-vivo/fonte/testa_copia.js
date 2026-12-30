/* TESTE DE IDA E VOLTA: a Jac danca, as juntas dela viram "pontos de camera", a Copia le esses pontos e refaz a pose.
   Se a conta esta certa, a pose refeita cai em cima da original. Uso (no navegador, com a pagina aberta): TESTA_COPIA(espelho) */
window.PONTOS_DA_JAC = function (b, copia) {
  const G = b.G, H = b.H, P = [], W = (n, loc) => (loc ? loc.clone().applyQuaternion(G[n].q) : V3(0, 0, 0)).add(G[n].p), poe = (i, v) => { P[i] = { x: v.x, y: -v.z, z: v.y, visibility: 1 }; };
  const c = V3(0, 0, .45); poe(0, W('cabeca', c.clone().addScaledVector(copia.frente0, .6))); [7, 8].forEach((i, s) => poe(i, W('cabeca', c.clone().add(V3(s ? -.4 : .4, 0, 0)))));
  [['.L', 0], ['.R', 1]].forEach(([sd, s]) => { poe(11 + s, W('braco' + sd)); poe(13 + s, W('antebraco' + sd)); poe(15 + s, W('mao' + sd)); poe(17 + s, W('p1' + sd)); poe(19 + s, W('i1' + sd)); poe(23 + s, W('coxa' + sd)); poe(25 + s, W('canela' + sd)); poe(27 + s, W('pe' + sd)); poe(29 + s, W('pe' + sd, copia.pe0[sd].clone().multiplyScalar(-.2).add(V3(0, 0, -.2)))); poe(31 + s, W('pe' + sd, copia.pe0[sd].clone().multiplyScalar(.6).add(V3(0, 0, -.2)))); });
  for (let i = 0; i < 33; i++) if (!P[i]) P[i] = { x: 0, y: 0, z: 0, visibility: 0 };
  const maos = ['.L', '.R'].map(sd => { const M = [], pm = (i, v) => { M[i] = { x: v.x, y: -v.z, z: v.y }; }; pm(0, W('mao' + sd)); for (const d in MP_DEDOS) { const ix = MP_DEDOS[d]; [1, 2, 3].forEach((j, q) => pm(ix[q], W(d + j + sd))); pm(ix[3], W(d + 3 + sd, H[d + 3 + sd].clone().sub(H[d + 2 + sd]).multiplyScalar(.8))); } return { mundo: M, img: [{ x: sd === '.L' ? 1 : 0, y: 0 }] }; });
  const img = P.map(() => ({ x: .5, y: .5 })); img[15] = { x: 1, y: 0 }; img[16] = { x: 0, y: 0 };
  return { corpo: P, corpoImg: img, maos };
};
window.TESTA_COPIA = function (esp) {
  const J = window.JAC, b = J.b, cp = new Copia(b), nomes = ['mao', 'antebraco', 'canela', 'pe', 'dedos', 'i3', 'p3', 't3'], erro = {}, pior = {}; cp.espelho = !!esp; cp.jac.N = cp.A.nariz.z - b.H['braco.L'].z; cp.semJunta = true; let n = 0; J.troca('danca'); J.danca.toca = null;
  const dist = (a, c) => a.distanceTo(c);
  for (let q = 0; q < 640; q++) {
    J.danca.passo(1 / 20, { f: 0, l: 0, t: 0 }); const ori = {}, raiz = b.raiz.clone(); for (const nm of b.ordem) ori[nm] = { p: b.G[nm].p.clone(), q: b.G[nm].q.clone() };
    const r = PONTOS_DA_JAC(b, cp); cp.F = {}; cp.Z = {}; cp.recebe(r, q / 20); for (const k in cp.A) cp.Q[k].copy(cp.A[k]); cp.wP = 1; cp.wB = { '.L': 1, '.R': 1 }; cp.wM = { '.L': 1, '.R': 1 }; for (const sd of ['.L', '.R']) { cp.dq[sd] = { ...cp.mao[sd].g }; b.loc['mao' + sd].identity(); } cp.Rh = null; cp.fix = {}; cp.U.set(raiz.x, raiz.y, 0);
    cp.agora = q / 20 - 10; cp.passo(10);                                             // tempo longo: tira o amortecimento da conta
    const d0 = b.G['pe.L'].p.clone().add(b.G['pe.R'].p).sub(ori['pe.L'].p.clone().add(ori['pe.R'].p).multiply(V3(esp ? -1 : 1, 1, 1))).multiplyScalar(.5);   // a copia nao sabe onde a pessoa esta no chao: desconta
    for (const nm of nomes) for (const sd of ['.L', '.R']) { const o = esp ? ori[nm + (sd === '.L' ? '.R' : '.L')].p.clone().multiply(V3(-1, 1, 1)) : ori[nm + sd].p, e = dist(b.G[nm + sd].p.clone().sub(d0), o); erro[nm] = (erro[nm] || 0) + e; pior[nm] = Math.max(pior[nm] || 0, e); }
    const ac = 2 * Math.acos(Math.min(1, Math.abs(b.G.cabeca.q.dot(esp ? espQ(ori.cabeca.q) : ori.cabeca.q)))) / G2R, ap = 2 * Math.acos(Math.min(1, Math.abs(b.G.peito.q.dot(esp ? espQ(ori.peito.q) : ori.peito.q)))) / G2R; erro.cabeca_graus = (erro.cabeca_graus || 0) + ac * 2; pior.cabeca_graus = Math.max(pior.cabeca_graus || 0, ac); erro.peito_graus = (erro.peito_graus || 0) + ap * 2; pior.peito_graus = Math.max(pior.peito_graus || 0, ap); n += 2;
  }
  return Object.keys(erro).map(k => `${k}: media ${(erro[k] / n * (k.endsWith('graus') ? 1 : 27)).toFixed(2)} pior ${(pior[k] * (k.endsWith('graus') ? 1 : 27)).toFixed(2)} ${k.endsWith('graus') ? 'graus' : 'cm'}`).join(' | ');
};

/* TESTE COM O LEITOR DE VERDADE: quadros gravados da Jac dancando passam pelo MediaPipe e pela Copia; a pose refeita e comparada com a pose que gerou o quadro.
   quadros = numeros dos arquivos em /tmp/dq (gravados por grava.py: 1 s de aquecimento e 4 passos de 1/60 s por quadro) */
window.TESTA_LEITOR = async function (quadros, nivela = true) {
  Leitor.modos = ['CPU']; await LEITOR.carrega(); const J = window.JAC, b = J.b, cp = new Copia(b), nomes = ['mao', 'antebraco', 'canela', 'pe'], E = {}; cp.espelho = false; J.troca('danca'); J.danca.toca = null; let lidos = 0;
  const le = async k => { const im = new Image(); im.src = 'file:///tmp/dq/' + String(k).padStart(4, '0') + '.png'; await im.decode(); const p = LEITOR.pose.detectForVideo(im, performance.now()); return p.worldLandmarks && p.worldLandmarks[0] ? { corpo: p.worldLandmarks[0], corpoImg: p.landmarks[0] } : null; };
  const L = []; for (const k of quadros) { const r = await le(k); L.push(r); if (r && nivela) cp.recebe(r, k / 15); }                 // primeira volta: acha o prumo
  quadros.forEach((k, i) => {
    const r = L[i]; if (!r) return; lidos++; cp.F = {}; cp.Z = {}; if (!nivela) { cp.prumo = null; cp.nivel.identity(); const c = r.corpo; [23, 24, 27, 28].forEach(j => c[j] = { ...c[j], visibility: 0 }); } cp.recebe(r, 100 + k / 15);
    for (const q in cp.A) cp.Q[q].copy(cp.A[q]); cp.V['joelho.L'] = cp.V['joelho.R'] = cp.V['tornoz.L'] = cp.V['tornoz.R'] = 1; cp.wP = 1; cp.wB = { '.L': 1, '.R': 1 }; cp.Rh = null; cp.fix = {}; cp.agora -= 10; cp.passo(10);
    const copia = {}; for (const nm of nomes) for (const sd of ['.L', '.R']) copia[nm + sd] = b.G[nm + sd].p.clone(); const cq = b.G['quadril'].p.clone();
    J.danca.t = (64 + 4 * k) / 60 * J.danca.bpm / 60; J.danca.passo(0, { f: 0, l: 0, t: 0 }); const d0 = cq.sub(b.G['quadril'].p);            // compara com os quadris alinhados
    for (const nm of nomes) for (const sd of ['.L', '.R']) (E[nm] = E[nm] || []).push(copia[nm + sd].sub(d0).distanceTo(b.G[nm + sd].p) * 27);
  });
  return `lidos ${lidos} de ${quadros.length}; ` + nomes.map(nm => { const v = E[nm].sort((a, c) => a - c); return `${nm}: media ${(v.reduce((a, c) => a + c, 0) / v.length).toFixed(1)} cm, 9 em cada 10 abaixo de ${v[Math.floor(v.length * .9)].toFixed(1)} cm`; }).join('; ');
};

/* TESTE DE ANDAR: a Jac (numa pose da danca) e posta diante de uma camera de mentira, que a projeta em perspectiva; a "pessoa" anda por um caminho e a Copia tem de levar a Jac pelo mesmo caminho */
window.TESTA_ANDAR = function () {
  const J = window.JAC, b = J.b, cp = new Copia(b), tg = .70, asp = .75, dist = 11, out = []; cp.espelho = false; cp.area = [-99, 99, -99, 99]; J.troca('danca'); J.danca.toca = null; let pior = 0, soma = 0, n = 0, t = 0; const U0 = cp.U.clone();
  for (let q = 0; q < 300; q++) {
    t += 1 / 30; J.danca.t = 2.3 + .2 * Math.sin(t); J.danca.passo(0, { f: 0, l: 0, t: 0 }); const r = PONTOS_DA_JAC(b, cp), cam = b.G.quadril.p.clone(), anda = new THREE.Vector3(2.2 * Math.sin(t * .9), 1.8 * (1 - Math.cos(t * .6)), 0);   // lado, fundo
    // camera de mentira na frente dela, a "dist" de distancia, olhando para +y; a pessoa esta deslocada de "anda"
    const P = i => { const c = r.corpo[i], w = new THREE.Vector3(c.x, c.z, -c.y).add(anda), z = w.y - (cam.y - dist), x = w.x - cam.x, y = -(w.z - cam.z); return { x: .5 + x / z / (2 * tg * asp), y: .5 + y / z / (2 * tg) }; };
    r.corpoImg = r.corpo.map((c, i) => P(i)); r.aspecto = asp; r.maos = []; cp.recebe(r, t); cp.agora = t; cp.passo(1 / 30);
    if (q > 40) { const e = Math.hypot(cp.U.x - U0.x - (anda.x - a0.x), cp.U.y - U0.y - (anda.y - a0.y)); pior = Math.max(pior, e); soma += e; n++; } else var a0 = anda.clone().sub(cp.U.clone().sub(U0));
  }
  return `andou ate ${(2.2 * 27).toFixed(0)} cm para os lados e ${(3.6 * 27).toFixed(0)} cm para o fundo; erro do lugar: media ${(soma / n * 27).toFixed(1)} cm, pior ${(pior * 27).toFixed(1)} cm`;
};
