"""Perto e sem cabelo: perto3.py crus aspecto saida t1,t2 [pasta quadros] -> original, Jac de frente, Jac de lado"""
import sys, json; from playwright.sync_api import sync_playwright; from PIL import Image
crus,A,saida=sys.argv[1],eval(sys.argv[2]),sys.argv[3]; ts=[float(x) for x in sys.argv[4].split(",")]; pq=sys.argv[5]; Q=json.load(open(crus))
with sync_playwright() as p:
    b=p.chromium.launch(args=["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist","--allow-file-access-from-files"]); g=b.new_page(viewport={"width":300,"height":340}); g.on("pageerror",lambda e:print("ERRO",str(e)[:400]))
    g.route("**/three.min.js",lambda r:r.fulfill(path="/home/claude/jac/vivo/node_modules/three/build/three.min.js",content_type="application/javascript")); g.route("**/fonts.googleapis.com/**",lambda r:r.abort()); g.add_init_script("window.SEM_LACO=1")
    g.goto("file:///home/claude/jac/vivo/index.html"); g.wait_for_selector("#doca:not([hidden])")
    g.evaluate("async([t,A])=>{window.LADO=0;window.T=ESTUDIO.limpa(t,A);document.getElementById('camera').click();document.getElementById('doca').style.display='none';document.getElementById('versao').style.display='none';JAC.copia.espelho=false;JAC.copia.corpo(JAC.col,[JAC.panos.saia,JAC.panos.blusa]);const L=new Limpo(JAC.copia);await L.grava(T);JAC.limpo=L;const la=THREE.Object3D.prototype.lookAt;THREE.Object3D.prototype.lookAt=function(x,y,z){if(this.isCamera){const p=JAC.b.G.peito.p;if(LADO)this.position.set(p.x+8.5*LADO,p.y-1.5,p.z+.5);else this.position.set(p.x,p.y-8.6,p.z+.5);return la.call(this,p.x,p.y,p.z+.3);}return la.call(this,x,y,z);};}",[Q,A]); W=[]
    for t in ts:
        r=[]
        for l in (0,1): g.evaluate("([t,l])=>{LADO=l;for(let i=45;i>=0;i--){JAC.limpo.t=Math.max(0,t-i/60);PASSO(1/60,i>0);}}",[t,l]); g.screenshot(path="/tmp/v.png"); r.append(Image.open("/tmp/v.png").convert("RGB"))
        W.append(r)
    b.close()
n=len(ts); S=Image.new("RGB",(210*n,3*238))
for i,t in enumerate(ts):
    k=int(t*30)+1; im=Image.open(f"{pq}/{k:04d}.jpg"); r=Q[k-1]["c"]; cx=(r[11]["ix"]+r[12]["ix"])/2*im.width; cy=(r[11]["iy"]+r[12]["iy"])/2*im.height; l=im.height*.5
    S.paste(im.crop((int(cx-l*.44),int(cy-l*.45),int(cx+l*.44),int(cy+l*.55))).resize((210,238)),(210*i,0)); S.paste(W[i][0].resize((210,238)),(210*i,238)); S.paste(W[i][1].resize((210,238)),(210*i,476))
S.save(saida)
