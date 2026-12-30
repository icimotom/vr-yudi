"""Solavancos: toca a danca a 60 quadros por segundo e mede a aceleracao de cada junta (e a da propria leitura limpa). Uso: sol.py crus.json aspecto saida.json [js antes]"""
import sys, json, numpy as np; from playwright.sync_api import sync_playwright
crus,A,saida=sys.argv[1],eval(sys.argv[2]),sys.argv[3]; antes=sys.argv[4] if len(sys.argv)>4 else ""
Q=json.load(open(crus)); n=len(Q)
with sync_playwright() as p:
    b=p.chromium.launch(args=["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist","--allow-file-access-from-files"]); g=b.new_page(viewport={"width":200,"height":200}); g.on("pageerror",lambda e:print("ERRO",str(e)[:400]))
    g.route("**/three.min.js",lambda r:r.fulfill(path="/home/claude/jac/vivo/node_modules/three/build/three.min.js",content_type="application/javascript")); g.route("**/fonts.googleapis.com/**",lambda r:r.abort()); g.add_init_script("window.SEM_LACO=1")
    g.goto("file:///home/claude/jac/vivo/index.html"); g.wait_for_selector("#doca:not([hidden])")
    R=g.evaluate("""async([t,A,m])=>{window.T=ESTUDIO.limpa(t,A);document.getElementById('camera').click();const J=JAC,cp=J.copia;cp.espelho=false;VENTO.forca=0;"""+antes+""";JAC.copia.corpo(JAC.col,[JAC.panos.saia,JAC.panos.blusa]);const LM=window.LM=new Limpo(cp);const t0=performance.now();await LM.grava(T);const tg=performance.now()-t0,t1=performance.now();LM.alisa();const ta=performance.now()-t1;const nomes=['quadril','peito','cabeca','antebraco.L','antebraco.R','mao.L','mao.R','canela.L','canela.R','pe.L','pe.R'],P=[],In=[],G=[];const poe=J.b.aplica;for(let i=0;i<m;i++){LM.pose(i/60*LM.fps);J.b.aplica();const g=J.b.G;P.push(nomes.map(k=>[g[k].p.x,g[k].p.y,g[k].p.z,g[k].q.x,g[k].q.y,g[k].q.z,g[k].q.w].map(v=>+v.toFixed(5))));In.push(['pulso.L','pulso.R','cotovelo.L','cotovelo.R','joelho.L','joelho.R','tornoz.L','tornoz.R'].map(k=>{const q=cp.Q[k];return [q.x,q.y,q.z].map(v=>+v.toFixed(5))}));G.push({cw:+cp.cw.toFixed(2),wB:[+cp.wB['.L'].toFixed(2),+cp.wB['.R'].toFixed(2)],ap:[cp.apoio['.L']?1:0,cp.apoio['.R']?1:0],fora:[+cp.fora['.L'].length().toFixed(2),+cp.fora['.R'].length().toFixed(2)],corr:[+cp.corr['.L'].length().toFixed(2),+cp.corr['.R'].length().toFixed(2)],sal:+(cp.salto||0).toFixed(2),mao:[+(cp.agora-(cp.mao['.L']?cp.mao['.L'].t:-9)).toFixed(2),+(cp.agora-(cp.mao['.R']?cp.mao['.R'].t:-9)).toFixed(2)],wP:+cp.wP.toFixed(2)});}return {nomes,P,In,G,tg,ta,n:LM.F.n};}""",[Q,A,int(n*2-20)]); b.close()
json.dump(R,open(saida,"w")); print("gravar %.1f s, alisar %.1f s, %d quadros"%(R["tg"]/1000,R["ta"]/1000,R["n"])); P=np.array(R["P"]); N=R["nomes"]; m=len(P)
ac=np.linalg.norm(np.diff(P[:,:,:3],2,axis=0),axis=2)*3600*.27; q=P[:,:,3:]; dot=np.abs((q[1:]*q[:-1]).sum(2)).clip(0,1); w=np.degrees(2*np.arccos(dot))*60; aw=np.abs(np.diff(w,axis=0))*60
In=np.array(R["In"]); aci=np.linalg.norm(np.diff(In,2,axis=0),axis=2)*3600
print("aceleracao (m/s2): mediana | p99 | maior      giro: p99 graus/s2")
for i,k in enumerate(N): print(f"{k:12s} {np.median(ac[:,i]):6.1f} | {np.percentile(ac[:,i],99):6.0f} | {ac[:,i].max():6.0f}      {np.percentile(aw[:,i],99):8.0f}")
print("leitura limpa pulso E/D p99 %.0f %.0f maior %.0f %.0f"%(*np.percentile(aci[:,:2],99,axis=0),*aci[:,:2].max(0)))
lim=dict(quadril=60,peito=60,cabeca=80); s=[]
for i,k in enumerate(N):
    L=lim.get(k,160); j=0
    while j<len(ac):
        if ac[j,i]>L: e=j; 
        else: j+=1; continue
        while e+1<len(ac) and ac[e+1,i]>L*.6: e+=1
        s.append((ac[j:e+1,i].max()/L,round((j+1)/60,2),k,int(ac[j:e+1,i].max()))); j=e+3
s.sort(reverse=True); print("solavancos acima do limite:",len(s),"em %.0f s"%(m/60))
for x in s[:16]: t=int(x[1]*60); g=R["G"][min(t,m-1)]; ga=R["G"][max(0,t-3)]; print(x[1],x[2],x[3],"| antes",{k:ga[k] for k in ("cw","wB","ap","fora","corr","mao")},"depois",{k:g[k] for k in ("cw","wB","ap","fora","corr","mao")})
