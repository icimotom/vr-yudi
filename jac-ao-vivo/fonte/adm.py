"""Amplitude das juntas do braco, quadro a quadro, contra o limite de gente. Uso: adm.py crus.json aspecto saida.json"""
import sys, json, numpy as np; from playwright.sync_api import sync_playwright
crus,A,saida=sys.argv[1],eval(sys.argv[2]),sys.argv[3]; antes=sys.argv[4] if len(sys.argv)>4 else ""
JS=r"""async([t,A])=>{window.T=t.toma?t.toma:ESTUDIO.limpa(t,A);if(!T.bracos)Estudio.bracos(T.X,T.Y,T.Z,T.V,T.n);document.getElementById('camera').click();const J=JAC,cp=J.copia,b=J.b,H=b.H;cp.espelho=false;VENTO.forca=0;ANTES;cp.corpo(J.col,[J.panos.saia,J.panos.blusa]);const L=new Limpo(cp);await L.grava(T);const o=[];const V=(x,y,z)=>new THREE.Vector3(x,y,z);
 for(let i=0;i<L.F.n;i++){L.pose(i);b.aplica();const g=b.G,q=g.peito.q.clone().invert(),r=[];for(const [s,k] of [['.L',1],['.R',-1]]){const f=v=>{v.applyQuaternion(q);return [v.x*k,-v.y,v.z]},S=g['braco'+s].p,E=g['antebraco'+s].p,M=g['mao'+s].p,ru=f(E.clone().sub(S).normalize()),rf=f(M.clone().sub(E).normalize());
   const l=b.loc['mao'+s],ax=V(.7193*k,0,-.6947),d=l.x*ax.x+l.y*ax.y+l.z*ax.z;let tw=2*Math.atan2(d,l.w)*57.2958;tw=((tw+540)%360)-180;const qt=new THREE.Quaternion().setFromAxisAngle(ax,tw/57.2958),sw=qt.invert().multiply(l),mv=V(1.68489,.54794,-2.58127).sub(V(1.53594,.56,-2.45145)).normalize();mv.x*=k;
   const ne=ax,fr=V(0,-1,0),la=ax.clone().cross(fr),v=ax.clone().applyQuaternion(sw); r.push([...ru,...rf,tw*k,Math.asin(Math.max(-1,Math.min(1,v.dot(fr))))*57.2958,Math.asin(Math.max(-1,Math.min(1,v.dot(la)*k)))*57.2958,2*Math.acos(Math.min(1,Math.abs(l.w)))*57.2958].map(x=>+x.toFixed(4)));} o.push(r);} return o;}"""
with sync_playwright() as p:
    b=p.chromium.launch(args=["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist","--allow-file-access-from-files"]); g=b.new_page(viewport={"width":200,"height":200}); g.on("pageerror",lambda e:print("ERRO",str(e)[:400]))
    g.route("**/three.min.js",lambda r:r.fulfill(path="/home/claude/jac/vivo/node_modules/three/build/three.min.js",content_type="application/javascript")); g.route("**/fonts.googleapis.com/**",lambda r:r.abort()); g.add_init_script("window.SEM_LACO=1")
    g.goto("file:///home/claude/jac/vivo/index.html"); g.wait_for_selector("#doca:not([hidden])"); R=np.array(g.evaluate(JS.replace("ANTES",antes or "0"),[json.load(open(crus)),A])); b.close()
json.dump(R.tolist(),open(saida,"w"))
def ref(d):
    """d: braco de cima (fora, frente, cima). Devolve para onde o antebraco dobra no meio da faixa, e meia faixa em graus. Marcos de goniometria"""
    M=np.array([[0,0,-1],[1,0,0],[0,1,0],[0,0,1],[-1,0,0],[0,-1,0]],float); N=np.array([[-.26,.97,0],[0,.97,.24],[-.53,0,.85],[-.95,-.1,0],[0,-.53,.85],[-.57,0,-.82]]); F=np.array([80,88,82,86,68,62])
    w=np.clip(M@d,0,1)**2; w=w/w.sum(); n=w@N; n-=d*(n@d); return n/np.linalg.norm(n),w@F
for i,sd in enumerate("LR"):
    X=R[:,i]; u=X[:,:3]; f=X[:,3:6]; flex=np.degrees(np.arccos((u*f).sum(1).clip(-1,1))); ex=[]
    for a,c in zip(u,f):
        n,h=ref(a); p=c-a*(a@c); m=np.linalg.norm(p); ang=np.degrees(np.arccos(np.clip(p@n/max(m,1e-6),-1,1))); ex.append((ang-h)*min(1,m/.3))
    ex=np.array(ex); t=np.arange(len(X))/60
    def tr(m):
        o=[];k=0
        while k<len(m):
            if m[k]:
                j=k
                while j<len(m) and m[j:j+6].any(): j+=1
                if j-k>=3: o.append("%.1f-%.1f"%(k/60,j/60))
                k=j
            k+=1
        return o
    print(sd,"cotovelo dobra max %.0f | umero torcido alem do limite em %.1f%% (pior +%.0f graus)"%(flex.max(),100*(ex>3).mean(),ex.max()),tr(ex>3))
    ext=np.degrees(np.arctan2(-u[:,1],-u[:,2])); atras=(u[:,1]<-.75); print("   braco de cima muito para tras %.1f%%"%(100*atras.mean()),tr(atras),"| cruzado demais %.1f%%"%(100*(u[:,0]<-.72).mean()),tr(u[:,0]<-.72))
    print("   punho: palma vira %.0f/%.0f, polegar-minimo %.0f/%.0f, dobra %.0f/%.0f"%(*np.percentile(X[:,6],[1,99]),*np.percentile(X[:,7],[1,99]),*np.percentile(X[:,8],[1,99])),"| desvio de lado >36: %.1f%%"%(100*(abs(X[:,7])>36).mean()))
