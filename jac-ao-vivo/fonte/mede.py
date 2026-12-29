"""Mede a roupa em cada movimento: quanto fura a pele, quanto estica, e quanto custa."""
import sys, json; from playwright.sync_api import sync_playwright
JS = r"""
(()=>{ const J=JAC, S=J.pelePts, out={};
 const fura=(P)=>{ let n=0,f=0,pior=0; const X=P.X,N=P.N; for(let i=0;i<N;i++){ if(!P.w[i]) continue; let md=1e9,b=-1; const x=X[i*3],y=X[i*3+1],z=X[i*3+2]; for(let k=0;k<S.n;k++){ const dx=x-S.X[k*3],dy=y-S.X[k*3+1],dz=z-S.X[k*3+2],d=dx*dx+dy*dy+dz*dz; if(d<md){md=d;b=k} } if(md>.09) continue; n++; const h=(x-S.X[b*3])*S.N[b*3]+(y-S.X[b*3+1])*S.N[b*3+1]+(z-S.X[b*3+2])*S.N[b*3+2]; if(h<.004){f++; pior=Math.min(pior,h)} } return [f,n,pior] };
 const furaQ=(P)=>{ let f=0,n=0; for(let q=0;q<P.Q.length;q+=4){ let x=0,y=0,z=0; for(let e=0;e<4;e++){x+=P.X[P.Q[q+e]*3]/4;y+=P.X[P.Q[q+e]*3+1]/4;z+=P.X[P.Q[q+e]*3+2]/4} let md=1e9,b=-1; for(let k=0;k<S.n;k++){ const dx=x-S.X[k*3],dy=y-S.X[k*3+1],dz=z-S.X[k*3+2],d=dx*dx+dy*dy+dz*dz; if(d<md){md=d;b=k} } if(md>.09) continue; n++; if((x-S.X[b*3])*S.N[b*3]+(y-S.X[b*3+1])*S.N[b*3+1]+(z-S.X[b*3+2])*S.N[b*3+2]<.002) f++ } return [f,n] };
 const estica=(P)=>{ const v=[]; for(let c=0;c<P.I.length;c++){ if(P.K[c]!==1) continue; const a=P.I[c]*3,b=P.J[c]*3; v.push(Math.hypot(P.X[a]-P.X[b],P.X[a+1]-P.X[b+1],P.X[a+2]-P.X[b+2])/P.L[c]) } v.sort((a,b)=>a-b); return v[Math.floor(v.length*.99)] };
 const roda=(nome,prep,nq)=>{ prep(); for(let i=0;i<60;i++)PASSO(1/60,1); let f=0,n=0,pior=0,es=0,ms=0,mf=0,nan=0,fq=0,nq2=0; for(let i=0;i<nq;i++){ PASSO(1/60,1); ms+=J.ms; mf+=J.msF; for(const k of ['saia','blusa']){ const P=J.panos[k]; const [a,b,c]=fura(P); f+=a;n+=b;pior=Math.min(pior,c); es=Math.max(es,estica(P)); const [qa,qb]=furaQ(P); fq+=qa; nq2+=qb; if(!isFinite(P.X[30])) nan++ } } out[nome]={fura:(100*f/n).toFixed(2)+'%',meio:(100*fq/nq2).toFixed(2)+'%',pior:(pior*27).toFixed(1)+'cm',estica:es.toFixed(2),ms:(ms/nq).toFixed(1),fis:(mf/nq).toFixed(1),nan} };
 const b=id=>document.getElementById(id).click();
 roda('sentada',()=>{},150); roda('em pe',()=>b('posicao'),150); roda('sem maos',()=>{b('posicao');b('maos')},120); roda('rapida',()=>{b('maos');J.cic.rpm=95},120); roda('capoeira',()=>{J.cic.rpm=44;b('capo')},216); roda('capoeira 2x',()=>{J.clipe.ritmo=2},216); J.clipe.ritmo=1; b('capo'); return out })()
"""
with sync_playwright() as p:
    b = p.chromium.launch(args=["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist","--allow-file-access-from-files"]); pg = b.new_page(viewport={"width":390,"height":700}); pg.on("pageerror", lambda e: print("ERRO", str(e)[:500]))
    pg.route("**/three.min.js", lambda r: r.fulfill(path="/home/claude/jac/vivo/node_modules/three/build/three.min.js", content_type="application/javascript")); pg.route("**/fonts.googleapis.com/**", lambda r: r.abort()); pg.add_init_script("window.SEM_LACO=1"); pg.goto("file:///home/claude/jac/vivo/index.html"); pg.wait_for_timeout(2500)
    for k, v in pg.evaluate(JS).items(): print(f"{k:12s}", v)
    b.close()
