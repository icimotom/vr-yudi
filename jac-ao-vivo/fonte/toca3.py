"""Toca uma toma crua e mede/fotografa. Uso: toca2.py pasta crus.json saida.png t1,t2,... [js antes] [az] [zoom]"""
import sys, json, numpy as np; from playwright.sync_api import sync_playwright; from PIL import Image
pasta,crus,saida=sys.argv[1:4]; ts=[float(x) for x in sys.argv[4].split(",")]; antes=sys.argv[5] if len(sys.argv)>5 else ""; zoom=float(sys.argv[6]) if len(sys.argv)>6 else .9
Q=json.load(open(crus)); n=len(Q); im0=Image.open(f"{pasta}/0001.jpg"); A=im0.width/im0.height; fotos={int(x*30)+1 for x in ts}
W_,H_=(360,round(360/A))
with sync_playwright() as p:
    b=p.chromium.launch(args=["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist","--allow-file-access-from-files"]); g=b.new_page(viewport={"width":W_,"height":H_}); g.on("pageerror",lambda e:print("ERRO",str(e)[:400]))
    g.route("**/three.min.js",lambda r:r.fulfill(path="/home/claude/jac/vivo/node_modules/three/build/three.min.js",content_type="application/javascript")); g.route("**/fonts.googleapis.com/**",lambda r:r.abort()); g.add_init_script("window.SEM_LACO=1")
    g.goto("file:///home/claude/jac/vivo/index.html"); g.wait_for_selector("#doca:not([hidden])")
    print(g.evaluate("async([t,A,z])=>{window.T=ESTUDIO.limpa(t,A);document.getElementById('camera').click();document.getElementById('doca').style.display='none';JAC.copia.espelho=false;CAM.azA=CAM.az=0;CAM.zA=CAM.zoom=z;window.JX=[];const cp=JAC.copia;cp.corpo(JAC.col,[JAC.panos.saia,JAC.panos.blusa]);window.LM=new Limpo(cp);"+antes+";await LM.grava(T);JAC.limpo=LM;return JSON.stringify({viu:T.viu,palmas:T.palmas.map(x=>+x.toFixed(1)),rosto:!!T.rosto})}",[Q,A,zoom]))
    W=[]
    for k in range(1,n+1):
        g.evaluate(r"""(k)=>{const J=JAC,cp=J.copia;for(const h of [.5,1]){LM.t=(k-1+h)/30;PASSO(1/60,1);} const G=J.b.G,X=Array.from({length:33},()=>[0,0]);[['.L',0],['.R',1]].forEach(([s,q])=>{[['braco',11],['antebraco',13],['mao',15],['coxa',23],['canela',25],['pe',27]].forEach(([n,i])=>{const v=G[n+s].p;X[i+q]=[v.x,v.z];});});JX.push(X);}""",k)
        if k in fotos: g.evaluate("PASSO(0.0001,0)"); g.screenshot(path="/tmp/v.png"); W.append((k,Image.open("/tmp/v.png").convert("RGB")))
    JX=np.array(g.evaluate("JX")); b.close()
# erro de direcao dos membros na imagem, contra a leitura (suavizada sem atraso)
seg=dict(bracoE=(11,13),anteE=(13,15),bracoD=(12,14),anteD=(14,16),coxaE=(23,25),canelaE=(25,27),coxaD=(24,26),canelaD=(26,28)); P=np.full((n,33,2),np.nan); V=np.zeros((n,33))
for i,r in enumerate(Q):
    if r["c"]: P[i]=[[c["ix"]*A,-c["iy"]] for c in r["c"]]; V[i]=[c["v"] for c in r["c"]]
gk=np.array([1,4,6,4,1.])/16; PS=P.copy()
for i in range(2,n-2): PS[i]=np.nansum(P[i-2:i+3]*gk[:,None,None],0)/np.maximum(1e-9,np.nansum((~np.isnan(P[i-2:i+3]))*gk[:,None,None],0))
tr=np.nanmedian(np.hypot(*(PS[:,11]-PS[:,23]).T)); tudo=[]; pior=np.zeros((n,)); o=[]
for nm,(a,b_) in seg.items():
    d=PS[:,b_]-PS[:,a]; x=JX[:,b_]-JX[:,a]; e=np.degrees(np.abs((np.arctan2(x[:,1],x[:,0])-np.arctan2(d[:,1],d[:,0])+np.pi)%(2*np.pi)-np.pi)); m=(np.hypot(d[:,0],d[:,1])>tr*.3)&(V[:,[a,b_]].min(1)>.5)&~np.isnan(e); tudo.append(e[m]); o.append(f"{nm} {e[m].mean():.1f}"); pior+=np.where(m,e,0)
print("erro medio %.1f graus, 1 em 10 acima de %.0f |"%(np.concatenate(tudo).mean(),np.percentile(np.concatenate(tudo),90))," ".join(o)); w=[pior[i:i+15].mean() for i in range(0,n,15)]; print("piores instantes",[(float(j*.5),round(w[j]/8)) for j in np.argsort(w)[::-1][:10]])
c=7; w,h=240,round(240/A); L=(len(W)+c-1)//c; S=Image.new("RGB",(w*c,h*2*L),"white")
for i,(k,im) in enumerate(W): x,y=(i%c)*w,(i//c)*2*h; S.paste(Image.open(f"{pasta}/{k:04d}.jpg").resize((w,h)),(x,y)); S.paste(im.resize((w,h)),(x,y+h))
S.save(saida)
