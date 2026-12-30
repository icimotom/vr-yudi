"""Roda o Estudio de verdade (mesmo codigo da pagina) sobre os quadros ja extraidos; guarda leituras cruas. Uso: ler.py pasta n saida.json"""
import sys, json, time; from playwright.sync_api import sync_playwright
pasta,n,saida=sys.argv[1],int(sys.argv[2]),sys.argv[3]; ini=int(sys.argv[4]) if len(sys.argv)>4 else 1
with sync_playwright() as p:
    b=p.chromium.launch(args=["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist","--allow-file-access-from-files"]); g=b.new_page(viewport={"width":300,"height":300}); g.on("pageerror",lambda e:print("ERRO",str(e)[:300],flush=True))
    g.route("**/three.min.js",lambda r:r.fulfill(path="/home/claude/jac/vivo/node_modules/three/build/three.min.js",content_type="application/javascript")); g.route("**/fonts.googleapis.com/**",lambda r:r.abort()); g.add_init_script("window.SEM_LACO=1")
    g.goto("file:///home/claude/jac/vivo/index.html"); g.wait_for_selector("#doca:not([hidden])"); g.evaluate("async()=>{Leitor.modos=['CPU'];await ESTUDIO.carrega(()=>{});window.CC=document.createElement('canvas');window.MM=Object.assign(document.createElement('canvas'),{width:16,height:16});}")
    R=[]; t0=time.time()
    for k in range(ini,ini+n):
        R.append(g.evaluate("async([pasta,k])=>{const im=new Image();im.src='file://'+pasta+'/'+String(k).padStart(4,'0')+'.jpg';await im.decode();CC.width=im.width;CC.height=im.height;CC.getContext('2d').drawImage(im,0,0);const r=ESTUDIO.quadro(CC,im.width,im.height),m=MM.getContext('2d');m.drawImage(CC,0,0,16,16);const x=m.getImageData(0,0,16,16).data;let l=0;for(let i=0;i<1024;i+=4)l+=x[i]*.3+x[i+1]*.59+x[i+2]*.11;r.luz=l/256;return r;}",[pasta,k]))
        if (k-ini)%100==99: print(k-ini+1,round(time.time()-t0),flush=True); json.dump(R,open(saida,"w"))
    json.dump(R,open(saida,"w")); print("corpo",sum(1 for r in R if r["c"]),"mao E",sum(1 for r in R if r["maos"][0]),"mao D",sum(1 for r in R if r["maos"][1]),"rosto",sum(1 for r in R if r["rosto"]),"de",len(R),"em",round(time.time()-t0),"s",flush=True); b.close()
