"""Toca a toma guardada e mede/fotografa. Uso: toca.py saida.png [js antes]"""
import sys, json; from playwright.sync_api import sync_playwright; from PIL import Image
saida=sys.argv[1]; antes=sys.argv[2] if len(sys.argv)>2 else ""; fotos=[int(x*30)+1 for x in (0.5,1.5,2.4,3.0,4.2,6.1,7.0,8.2,9.2,10.2,11.6,12.5,14.0,15.2)]
with sync_playwright() as p:
    b=p.chromium.launch(args=["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist","--allow-file-access-from-files"]); g=b.new_page(viewport={"width":356,"height":626}); g.on("pageerror",lambda e:print("ERRO",str(e)[:400]))
    g.route("**/three.min.js",lambda r:r.fulfill(path="/home/claude/jac/vivo/node_modules/three/build/three.min.js",content_type="application/javascript")); g.route("**/fonts.googleapis.com/**",lambda r:r.abort()); g.add_init_script("window.SEM_LACO=1")
    g.goto("file:///home/claude/jac/vivo/index.html"); g.wait_for_selector("#doca:not([hidden])"); g.evaluate("(t)=>{window.T=ESTUDIO.limpa(t,356/626);document.getElementById('doca').style.display='none';const J=JAC;J.troca('camera');J.copia.espelho=false;VENTO.forca=0;CAM.az=CAM.azA=0;window.JX=[];window.EX={salto:0,pe:0};"+antes+"}",json.load(open("/tmp/rec/crus.json")))
    W=[]
    for k in range(1,486):
        g.evaluate(r"""(k)=>{const J=JAC,cp=J.copia;for(const h of [.5,1]){cp.toca(T,(k-1+h)/30,1/60);PASSO(1/60,1);} const G=J.b.G,X=Array.from({length:33},()=>[0,0]);[['.L',0],['.R',1]].forEach(([s,q])=>{[['braco',11],['antebraco',13],['mao',15],['coxa',23],['canela',25],['pe',27]].forEach(([n,i])=>{const v=G[n+s].p;X[i+q]=[v.x,v.z];});});JX.push(X);EX.salto=Math.max(EX.salto,cp.salto);}""",k)
        if k in fotos: g.evaluate("PASSO(0.0001,0)"); g.screenshot(path="/tmp/v.png"); W.append((k,Image.open("/tmp/v.png").convert("RGB")))
    json.dump(g.evaluate("JX"),open(saida.replace(".png","_jac.json"),"w")); print("palmas",g.evaluate("T.palmas"),"salto max m",round(g.evaluate("EX.salto"),2)); b.close()
w,h=230,404; o=Image.new("RGB",(w*7,h*4),"white")
for i,(k,im) in enumerate(W): x,y=(i%7)*w,(i//7)*2*h; o.paste(Image.open(f"/tmp/rec/q/{k:04d}.jpg").resize((w,h)),(x,y)); o.paste(im.resize((w,h)),(x,y+h))
o.save(saida)
