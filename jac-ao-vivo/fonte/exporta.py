"""Jac do Blender para tempo real: escreve pacote.json (indice) + blocos binarios em base64 dentro de dados.js"""
exec(open("/home/claude/jac/m3d/treino.py").read().split('if __name__ == "__main__":\n    t0')[0])
import json, base64, pickle, sys, os; sys.path.insert(0,"/home/claude/jac/m3d"); from pega import garra, solta, CF, CP; from PIL import Image
OUTB, IDX, off = [], {"malhas":{}}, 0
def bloco(a):
    global off
    b = np.ascontiguousarray(a).tobytes(); p = (-len(b))%4; OUTB.append(b+b"\0"*p); r = [off, int(np.size(a)), {"f4":"f4","i2":"i2","u2":"u2","u1":"u1","i1":"i1","u4":"u4"}[a.dtype.str[1:]]]; off += len(b)+p; return r
QP = 4096.                                  # posicoes em int16: 1/4096 de cabeca (0,06 mm)
qpos = lambda P: bloco(np.clip(np.round(np.asarray(P)*QP),-32767,32767).astype("i2"))
qnor = lambda N: bloco(np.round(np.clip(np.asarray(N),-1,1)*127).astype("i1"))
def tria(F):
    o = []
    for f in F: o += [(f[0],f[k],f[k+1]) for k in range(1,len(f)-1)]
    return np.array(o)
def normais(V, T): n = np.zeros_like(V); f = np.cross(V[T[:,1]]-V[T[:,0]], V[T[:,2]]-V[T[:,0]]); [np.add.at(n, T[:,k], f) for k in range(3)]; return n/np.maximum(np.linalg.norm(n,axis=1,keepdims=True),1e-12)
bpy.ops.wm.open_mainfile(filepath="/home/claude/out/jac_corpo.blend"); sc = bpy.context.scene; jac = bpy.data.objects["Jac"]; ao = bpy.data.objects["ESQUELETO"]
KB = jac.data.shape_keys
for d in list(KB.animation_data.drivers): KB.driver_remove(d.data_path)
for o in sc.objects:
    if o.type == "MESH" and o.data.shape_keys and o.data.shape_keys.animation_data and o != jac:
        for d in list(o.data.shape_keys.animation_data.drivers): o.data.shape_keys.driver_remove(d.data_path)
def sorriso(o, forca=1.):
    K = o.data.shape_keys.key_blocks; b = np.array([k.co[:] for k in K["Basis"].data]); q = b.copy()
    for c, r, d in (((.066,.095,-.855),(.050,.10,.050),(.036,.016,.040)),((.17,.13,-.73),(.10,.16,.07),(.004,-.012,.016)),((0,.06,-.90),(.055,.10,.045),(0,.0,.006))):
        for s in (1,-1): w = np.exp(-(((b-np.array([c[0]*s,c[1],c[2]]))/np.array(r))**2).sum(1)); w[b[:,2] < -1.05] = 0; q += w[:,None]*np.array([d[0]*s,d[1],d[2]])*forca*(1 if c[0] else .5)
    kb = o.shape_key_add(name="sorriso", from_mix=False); kb.data.foreach_set("co", q.ravel())
sorriso(jac); sorriso(bpy.data.objects["dentes"],.55); sorriso(bpy.data.objects["lingua"],.3)
sb_ = bpy.data.objects["sobrancelha"]; bs = np.array([k.co[:] for k in sb_.data.shape_keys.key_blocks["Basis"].data]); xx = np.abs(bs[:,0]); u_ = (xx-xx.min())/np.ptp(xx)
for nm, dz, dx in (("franzir", -.030*(1-u_)**1.3+.004*u_, -.012*(1-u_)),("erguer", .030-.010*u_+.010*np.sin(np.pi*u_), 0*u_)): kb = sb_.shape_key_add(name=nm, from_mix=False); q = bs.copy(); q[:,2] += dz; q[:,0] += dx; q[:,1] -= .004; kb.data.foreach_set("co", q.ravel())
def pose_formas(o, nome=None):
    if o.data.shape_keys:
        for k in o.data.shape_keys.key_blocks: k.mute = False; k.slider_max = 2; k.value = 1. if k.name == nome else 0.
def aval(o):
    bpy.context.view_layer.update(); dg = bpy.context.evaluated_depsgraph_get(); return o.evaluated_get(dg).to_mesh(preserve_all_data_layers=True, depsgraph=dg)
co = lambda m: (lambda a: (m.vertices.foreach_get("co",a), a.reshape(-1,3))[1])(np.empty(len(m.vertices)*3))
# ================= 1. pele (suavizada uma vez), separada em cabeca e corpo
jac.modifiers["ossos"].show_viewport = False; su = jac.modifiers["suavizar"]; su.show_viewport = True; su.levels = 1; pose_formas(jac); m = aval(jac); B = co(m).copy(); FQ = [tuple(p.vertices) for p in m.polygons]; MI = np.array([p.material_index for p in m.polygons]); mats = [x.name if x else "" for x in jac.data.materials]
uvl = m.uv_layers["pele"]; UV = [[tuple(uvl.data[l].uv) for l in p.loop_indices] for p in m.polygons]; AT = {k: np.array([d.value for d in m.attributes[k].data]) for k in ("r_top","r_y","rosado","sombra")}
gn = [g.name for g in jac.vertex_groups]; OS = list(ALL); W = np.zeros((len(B),len(OS)))
for v in m.vertices:
    for g in v.groups:
        if gn[g.group] in OS: W[v.index, OS.index(gn[g.group])] += g.weight
W /= np.maximum(W.sum(1,keepdims=True),1e-9); T_all = tria(FQ); NB = normais(B, T_all); FORM = {}
for k in [k.name for k in jac.data.shape_keys.key_blocks][1:]: pose_formas(jac, k); FORM[k] = co(aval(jac))-B
pose_formas(jac); print("pele suavizada", len(B), "tri", len(T_all), "formas", len(FORM))
cabm = np.array([mats[i].startswith(("pele","labio","narina","forro","cavidade")) and not mats[i].startswith("pele_corpo") for i in MI])
def pele(nome, sel, uv):
    key, V, idx, UVs = {}, [], [], []
    for fi in np.where(sel)[0]:
        f = FQ[fi]; r = []
        for j, v in enumerate(f):
            q = (v, round(UV[fi][j][0],4), round(UV[fi][j][1],4)) if uv else (v,)
            if q not in key: key[q] = len(V); V.append(v); UVs.append(UV[fi][j])
            r.append(key[q])
        idx += [(r[0],r[k],r[k+1]) for k in range(1,len(r)-1)]
    V = np.array(V); w4 = np.argsort(-W[V],1)[:,:4]; ww = np.take_along_axis(W[V],w4,1); ww /= ww.sum(1,keepdims=True); wi = np.round(ww*255).astype(int); wi[:,0] += 255-wi.sum(1)
    d = {"pos":qpos(B[V]), "nor":qnor(NB[V]), "idx":bloco(np.array(idx).ravel().astype("u2")), "osso":bloco(w4.ravel().astype("u1")), "peso":bloco(wi.ravel().astype("u1")), "formas":{}}
    y = -B[V][:,2]*100; hw = sum(W[V][:,i] for i, n in enumerate(OS) if n[:3] == "mao" or (n[0] in "imrpt" and n[1:2] in "123")); lin = np.where(y < 108,.30,1.); lin = np.minimum(lin, 1-.88*np.minimum(1,hw)**.8); d["linha"] = bloco(np.round(lin*255).astype("u1"))
    if uv: d["uv"] = bloco(np.round(np.array(UVs)*65535).clip(0,65535).astype("u2"))
    mv = np.zeros(len(V)); 
    for fi in np.where(sel)[0]:
        n = mats[MI[fi]]; c = {"labio_pele":1,"narina":2,"forro":3,"cavidade":3,"unha":4}.get(n.split(".")[0],0)
        if c:
            for j, v in enumerate(FQ[fi]): q = (v, round(UV[fi][j][0],4), round(UV[fi][j][1],4)) if uv else (v,); mv[key[q]] = c
    d["tipo"] = bloco(mv.astype("u1"))
    if not uv: d["tinta"] = bloco(np.stack([AT["r_top"][V],AT["r_y"][V],AT["rosado"][V],AT["sombra"][V]],1).ravel().astype("f4"))
    for k, D in FORM.items():
        q = np.round(D[V]*QP).astype(int); nz_ = np.where(np.abs(q).max(1) > 2)[0]
        if len(nz_) and (uv != k.startswith("dobra")): d["formas"][k] = [bloco(nz_.astype("u2")), bloco(q[nz_].ravel().astype("i2"))]
    IDX["malhas"][nome] = d; print(nome, "pontos", len(V), "tri", len(idx), "formas", len(d["formas"]))
pele("cabeca", cabm, True); pele("corpo", ~cabm, False)
# ================= 2. olhos, cilios, sobrancelha, dentes, lingua: presos na cabeca
os.makedirs("tex", exist_ok=True)
def imagem(mat, nome, tam, idx=0):
    ns = [n for n in bpy.data.materials[mat].node_tree.nodes if n.type == "TEX_IMAGE"]; im = ns[idx].image; w, h = im.size; a = np.empty(w*h*4,"f4"); im.pixels.foreach_get(a); a = a.reshape(h,w,4)[::-1,:,:3]; p = Image.fromarray((np.clip(a,0,1)*255).astype("uint8")); p = p.resize(tam, Image.LANCZOS) if tam else p; p.save(f"tex/{nome}"); print("textura", nome, (w,h), im.colorspace_settings.name)
imagem("pele","pele.png",(1024,1024)); imagem("iris_pintada","iris.png",(256,256)); imagem("branco_pintado","branco.png",(256,256))
corde = lambda mt: [round(float(c),4) for c in next(tuple(n.inputs["Color"].default_value)[:3] for n in bpy.data.materials[mt].node_tree.nodes if n.type in ("BSDF_DIFFUSE","EMISSION"))]
for on in ("olho_branco","olho_iris","brilho","cilio_pontas","cilio_cima","cilio_baixo","sobrancelha","vinco","dentes","lingua"):
    o = bpy.data.objects[on]; pose_formas(o); m = aval(o); Mw = np.array(o.matrix_world); P = co(m)@Mw[:3,:3].T+Mw[:3,3]; F = [tuple(p.vertices) for p in m.polygons]; T = tria(F); d = {"formas":{}}; mt_ = o.data.materials[0].name
    if on in ("olho_branco","olho_iris"):
        ul = m.uv_layers[0]; key, V, U, idx = {}, [], [], []
        for p in m.polygons:
            r = []
            for l, v in zip(p.loop_indices, p.vertices):
                u = tuple(ul.data[l].uv); q = (v,round(u[0],4),round(u[1],4))
                if q not in key: key[q] = len(V); V.append(v); U.append(u)
                r.append(key[q])
            idx += [(r[0],r[k],r[k+1]) for k in range(1,len(r)-1)]
        V = np.array(V); T = np.array(idx); d["uv"] = bloco(np.round(np.array(U)*65535).clip(0,65535).astype("u2")); d["tex"] = "iris" if on == "olho_iris" else "branco"
    else: V = np.arange(len(P)); d["cor"] = corde(mt_)
    d["pos"] = qpos(P[V]); d["idx"] = bloco(T.ravel().astype("u2"))
    if o.data.shape_keys:
        for k in [k.name for k in o.data.shape_keys.key_blocks][1:]:
            pose_formas(o,k); q = np.round((co(aval(o))@Mw[:3,:3].T+Mw[:3,3]-P)[V]*QP).astype(int); nz_ = np.where(np.abs(q).max(1) > 0)[0]
            if len(nz_): d["formas"][k] = [bloco(nz_.astype("u2")), bloco(q[nz_].ravel().astype("i2"))]
        pose_formas(o)
    IDX["malhas"][on] = d; print(on, len(V), list(d["formas"]))
# ================= 3. cabelo: fios (linha do meio de cada placa) + placas suavizadas com (fio, posicao no fio)
CAB = [o for o in bpy.data.collections["CABELO"].objects if o.type == "MESH"]; exec(open("/home/claude/jac/m3d/anima_lib.py").read().split("def cartas(o):")[1].join(["def cartas(o):",""]).split("def mundo")[0])
FIO, ns, HV = [], 0, {k:[] for k in ("pos","nor","fio","rho","uv","uvb","tom","idx","mat")}; nv = 0
SOL = ["cabelo_nuca","cabelo_meio","cabelo_alto","cabelo_frente","cabelo_fios","cabelo_costeleta","cabelo_franja"]; CM = {"cabelo_nuca":2,"cabelo_meio":1}; BR = {"cabelo_alto":.85,"cabelo_frente":.85,"cabelo_franja":.55}
for on in SOL:
    o = bpy.data.objects[on]; Mw = np.array(o.matrix_world); P = np.array([v.co[:] for v in o.data.vertices])@Mw[:3,:3].T+Mw[:3,3]; idc = np.zeros(len(P)); rh = np.zeros(len(P))
    for a, R, C in cartas(o): G = P[a:a+R*C].reshape(R,C,3); FIO.append(G[:,C//2]); idc[a:a+R*C] = len(FIO)-1; rh[a:a+R*C] = np.repeat(np.arange(R),C)
    for nm, vals in (("idc",idc),("rho",rh)): at = o.data.attributes.new(nm,"FLOAT","POINT"); at.data.foreach_set("value", vals.astype("f4"))
    for md in o.modifiers: md.levels = 1
    m = aval(o); Q = co(m)@Mw[:3,:3].T+Mw[:3,3]; ic = np.array([d.value for d in m.attributes["idc"].data]); rr = np.array([d.value for d in m.attributes["rho"].data]); tm = np.array([d.color[0] for d in m.color_attributes["tom"].data]); u1, u2 = m.uv_layers["mecha"], m.uv_layers["brilho"]; F = [tuple(p.vertices) for p in m.polygons]; N = normais(Q, tria(F)); U1, U2 = np.zeros((len(Q),2)), np.zeros((len(Q),2))
    for p in m.polygons:
        for l, v in zip(p.loop_indices, p.vertices): U1[v] = u1.data[l].uv; U2[v] = u2.data[l].uv
    HV["pos"].append(Q); HV["nor"].append(N); HV["fio"].append(np.round(ic)); HV["rho"].append(rr); HV["uv"].append(np.c_[(U1[:,0]*.96+.02+CM.get(on,0))/3, U1[:,1]]); HV["uvb"].append(U2); HV["tom"].append(tm); HV["mat"].append(np.full(len(Q),BR.get(on,0))); HV["idx"].append(tria(F)+nv); nv += len(Q)
H_ = {k: np.concatenate(v) for k, v in HV.items()}; RM = max(len(f) for f in FIO); print("cabelo pontos", nv, "tri", len(H_["idx"]), "fios", len(FIO), "linhas", RM)
IDX["cabelo"] = {"pos":qpos(H_["pos"]),"nor":qnor(H_["nor"]),"idx":bloco(H_["idx"].ravel().astype("u2")),"fio":bloco(H_["fio"].astype("u1")),"rho":bloco(np.round(H_["rho"]*1024).astype("u2")),"uv":bloco(np.round(H_["uv"].clip(0,1)*65535).astype("u2")),"uvb":bloco(np.round(H_["uvb"].clip(0,1)*65535).astype("u2")),"tom":bloco(np.round(np.c_[H_["tom"]/1.2*255,H_["mat"]*255]).clip(0,255).ravel().astype("u1")),"fios":[np.round(f,4).tolist() for f in FIO]}
at = Image.new("RGB",(384,512)); D3 = "/home/claude/jac/m3d/"
for k in range(3): at.paste(Image.open(D3+f"cabelo_cor_{k+1}.png").convert("RGB").resize((128,512),Image.LANCZOS),(128*k,0))
at.save("tex/cabelo.png"); Image.open(D3+"cabelo_brilho.png").convert("L").resize((2048,512),Image.LANCZOS).save("tex/brilho.png")
def desvira(V, T):                         # cada pedaco solto da malha tem de olhar para fora (volume positivo)
    T = np.array(T); n = len(V); p = np.arange(n)
    from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components
    u, inv = np.unique(np.round(V,5), axis=0, return_inverse=True); inv = inv.ravel(); a = inv[np.r_[T[:,0],T[:,1]]]; b = inv[np.r_[T[:,1],T[:,2]]]; _, c = connected_components(coo_matrix((np.ones(len(a)),(a,b)),shape=(len(u),len(u))), directed=False); ct = c[inv[T[:,0]]]
    for k in np.unique(ct):
        q = np.where(ct == k)[0]; A = V[T[q]]; o = A.reshape(-1,3).mean(0); A = A-o; vol = np.einsum("ij,ij->i", A[:,0], np.cross(A[:,1],A[:,2])).sum()
        if vol < 0: T[q] = T[q][:,::-1]
    return T
def colorida(nome, L, ref=None):           # varias pecas numa malha so, com cor por ponto
    P, N, C, T, n = [], [], [], [], 0
    for V, F, cor_ in L: V = np.array(V,float); t = desvira(V, tria(F)); P.append(V); N.append(normais(V,t)); C.append(np.tile(np.array(cor_)[:3],(len(V),1)) if np.ndim(cor_) == 1 else cor_); T.append(t+n); n += len(V)
    P, N, C, T = map(np.concatenate,(P,N,C,T)); IDX["malhas"][nome] = {"pos":qpos(P),"nor":qnor(N),"cor":bloco(np.round(np.where(C <= .0031308,C*12.92,1.055*np.maximum(C,1e-9)**(1/2.4)-.055).clip(0,1)*255).ravel().astype("u1")),"idx":bloco(T.ravel().astype("u2" if n < 65536 else "u4"))}; print(nome, "pontos", n, "tri", len(T))
def geo(o, M=None):
    m = aval(o); Mw = np.array(o.matrix_world if M is None else M@o.matrix_world); return co(m)@Mw[:3,:3].T+Mw[:3,3], [tuple(p.vertices) for p in m.polygons]
from bici_obj import cor as corh
touca = bpy.data.objects["touca"]; touca.modifiers[0].levels = 1; L = [(*geo(touca), corh("#2f2040"))]
for n, c in (("flor","#ff5f8f"),("flor_miolo","#ffc93c")): o = bpy.data.objects[n]; [setattr(md,"levels",1) for md in o.modifiers]; L.append((*geo(o), corh(c)))
colorida("cabeca_fixa", L)
# ================= 4. bicicleta, tenis
import bici_obj as BO_; BO_.bicicleta(); bpy.context.view_layer.update(); PT = {"bike":[], "roda":[], "direcao":[], "pedivela":[], "pedal":[]}; ORG = {}
for o in sc.objects:
    if o.type != "MESH" or o.name in ("Jac",): continue
    p, q = o.parent, o
    if p is None or p.name not in ("BIKE","roda_tras","roda_frente","DIRECAO","PEDIVELA","PEDAL.L","PEDAL.R"): continue
    g = {"BIKE":"bike","roda_tras":"roda","DIRECAO":"direcao","PEDIVELA":"pedivela","PEDAL.L":"pedal"}.get(p.name)
    if not g: continue
    P = np.array([v.co[:] for v in o.data.vertices]); c = o.data.materials[0].node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value[:3]; PT[g].append((P, [tuple(f.vertices) for f in o.data.polygons], c))
for k, L in PT.items(): colorida(k, L)
IDX["bike"] = {"R":BO_.R,"CR":BO_.CR,"BB":BO_.BB,"TR":BO_.TR,"DI":BO_.DI,"DIR":[0,-1.60,2.8]}
Q = np.load("/home/claude/jac/m3d/tenis.npz", allow_pickle=True); QO = [str(x) for x in Q["ossos"]]; zc, ymin = float(Q["zc"]), float(Q["ymin"])
def reduz(V, F, W_, alvo):
    me = bpy.data.meshes.new("t"); me.from_pydata(V.tolist(),[],[tuple(map(int,f)) for f in F]); o = bpy.data.objects.new("t",me); sc.collection.objects.link(o); md = o.modifiers.new("d","DECIMATE"); md.ratio = alvo/len(F); m = aval(o); P = co(m).copy(); F2 = [tuple(p.vertices) for p in m.polygons]; from scipy.spatial import cKDTree; _, i = cKDTree(V).query(P); bpy.data.objects.remove(o); return P, F2, W_[i]
tv, tf, tw, tc, tn, n = [], [], [], [], [], 0; bcor, cor_ = np.array(corh("#ffffff")[:3]), np.array(corh("#ff7a6b")[:3])
Vu, Fu, Wu = reduz(Q["Vu"],Q["Fu"],Q["Wu"],2200); Vs, Fs, Ws = reduz(Q["Vs"],Q["Fs"],Q["Ws"],1200); cu = np.where(((Vu[:,1] < ymin+.13+.10*(Vu[:,2]-zc))|((Vu[:,1] > .80)&(Vu[:,2] > zc+.22)))[:,None], bcor, cor_); pecas = [(Vu,Fu,Wu,cu),(Vs,Fs,Ws,np.tile(bcor,(len(Vs),1)))]
v, f = BO_.tubo(Q["B"],.021,6,True); pecas.append((np.array(v),f,np.repeat(Q["Wb"],6,0),np.tile(bcor,(len(v),1))))
for l, w in zip(Q["LC"],Q["Wl"]): l = np.array(l,float); v, f = BO_.tubo(l,.0135,5); pecas.append((np.array(v),f,np.repeat(np.array(w,float),5,0),np.tile(bcor,(len(v),1))))
P, N, WW, C, T = [], [], [], [], []
for k in (1,-1):
    for V, F, w, c in pecas:
        V = V*[k,1,1]; t = desvira(V, tria(F)); w2 = w if k > 0 else np.stack([w[:,QO.index(b[:-2]+".L")] if b.endswith(".R") else (w[:,QO.index(b[:-2]+".R")] if b.endswith(".L") else w[:,QO.index(b)]) for b in QO],1); P.append(V); N.append(normais(V,t)); WW.append(w2); C.append(c); T.append(t+n); n += len(V)
P, N, WW, C, T = map(np.concatenate,(P,N,WW,C,T)); w4 = np.argsort(-WW,1)[:,:4]; ww = np.take_along_axis(WW,w4,1); ww /= ww.sum(1,keepdims=True); wi = np.round(ww*255).astype(int); wi[:,0] += 255-wi.sum(1)
IDX["malhas"]["tenis"] = {"pos":qpos(P),"nor":qnor(N),"cor":bloco(np.round(np.where(C <= .0031308,C*12.92,1.055*np.maximum(C,1e-9)**(1/2.4)-.055)*255).clip(0,255).ravel().astype("u1")),"idx":bloco(T.ravel().astype("u2")),"osso":bloco(np.array([OS.index(b) for b in QO])[w4].ravel().astype("u1")),"peso":bloco(wi.ravel().astype("u1"))}; print("tenis", n, len(T))
# ================= 5. ossos, dobras treinadas, maos, capoeira
IDX["ossos"] = [{"n":b,"p":PAI[b],"h":np.round(HEAD[b],5).tolist()} for b in ORDEM]; IDX["ordem_pele"] = OS
quat = lambda R: [round(float(x),5) for x in (lambda q: (q.x,q.y,q.z,q.w))(Matrix(np.asarray(R).tolist()).to_quaternion())]
ang = lambda A, B_: math.acos(max(-1,min(1,(np.trace(A.T@B_)-1)/2))); IDX["dobras"] = {}
for o_, Lp in POSES.items():
    RR = [np.eye(3)]+[r for _, r in Lp]; Dm = np.array([[ang(a,b) for b in RR] for a in RR]); IDX["dobras"][o_] = {"nomes":["parado"]+[n for n,_ in Lp],"q":[quat(r) for r in RR],"A":np.round(np.linalg.inv(Dm),4).tolist()}
GAR, _ = garra(); SOL_ = solta(); IDX["garra"] = {k:quat(v) for k, v in GAR.items()}; IDX["solta"] = {k:quat(v) for k, v in SOL_.items()}; IDX["CF"], IDX["CP"] = CF, CP
mv = np.load("/home/claude/jac/m3d/movimento.npz"); nm = [str(x) for x in mv["nomes"]]; qs = np.array([[quat(mv["rot"][t,i]) for i in range(len(nm))] for t in range(len(mv["pos"]))])
for t in range(1,len(qs)): s = np.sign((qs[t]*qs[t-1]).sum(1)); s[s == 0] = 1; qs[t] *= s[:,None]
IDX["capoeira"] = {"nomes":nm,"n":len(qs),"q":bloco(np.round(qs*32767).ravel().astype("i2")),"pos":np.round(mv["pos"],4).tolist(),"dt":np.round(mv["dt"],5).tolist(),"rosto":np.round(mv["rosto"][:,:3],3).tolist()}
IDX["chao"] = float(VT[:,2].min())
# ================= 6. colisores: elipsoides do tronco e capsulas dos membros, medidos na propria pele
dom = W.argmax(1); COL = []
def capsula(b, fim, q=88):
    h0, h1 = HEAD[b], HEAD[fim] if isinstance(fim,str) else fim; i = np.where((W[:,OS.index(b)] > .55))[0]; d = h1-h0; L_ = np.linalg.norm(d); d = d/L_; t = (B[i]-h0)@d/L_; r = np.linalg.norm(B[i]-h0-np.outer((B[i]-h0)@d,d),axis=1); r0 = np.percentile(r[t < .4],q) if (t < .4).sum() > 5 else r.max(); r1 = np.percentile(r[t > .6],q) if (t > .6).sum() > 5 else r0; COL.append({"t":"c","o":b,"a":np.round(h0,4).tolist(),"b":np.round(h1,4).tolist(),"r":[round(float(r0),4),round(float(r1),4)]})
for s in (".L",".R"):
    capsula("coxa"+s,"canela"+s,80); capsula("canela"+s,"pe"+s,80); capsula("braco"+s,"antebraco"+s); capsula("antebraco"+s,"mao"+s)
def elipse(b, y0, y1, arm=False):
    y = -B[:,2]*100; ax_ = sum(W[:,i] for i, n in enumerate(OS) if n[:-2] in ("braco","antebraco","mao","ombro") or n[0] in "imrpt" and n[1:2] in "123"); s = (y > y0)&(y < y1)&(ax_ < .3); q = B[s]; c = (q.max(0)+q.min(0))/2; r = np.ptp(q,axis=0)/2; COL.append({"t":"e","o":b,"c":np.round(c,4).tolist(),"r":np.round([r[0]*1.02,r[1]*1.02,r[2]*1.35],4).tolist()})
def molde(b, y0, y1, nl):
    """molde radial: raio do corpo em cada altura e em cada angulo, medido na pele"""
    y = -B[:,2]*100; ax_ = sum(W[:,i] for i, n in enumerate(OS) if n[:-2] in ("braco","antebraco","mao") or n[0] in "imrpt" and n[1:2] in "123"); T_, CY = [], []; NA = 36
    for l in range(nl):
        yl = y0+(y1-y0)*l/(nl-1); q = B[(np.abs(y-yl) < 3.4)&(ax_ < .30)&(np.abs(B[:,0]) < .75)]   # |x| < .75: a mao, na pose aberta, fica na altura do quadril e nao pode entrar no molde
        cy = (q[:,1].max()+q[:,1].min())/2; a = np.arctan2(q[:,0],-(q[:,1]-cy)); rr = np.hypot(q[:,0],q[:,1]-cy); o = []
        for k in range(NA): d = np.abs((a-2*np.pi*k/NA+np.pi)%(2*np.pi)-np.pi); m = d < .20; o.append(float(np.percentile(rr[m],85)) if m.sum() > 1 else float(rr[np.argmin(d)]))
        o = np.array(o); o = .25*np.roll(o,1)+.5*o+.25*np.roll(o,-1); T_.append(np.round(o,4).tolist()); CY.append(round(float(cy),4))
    COL.append({"t":"m","o":b,"z":[-y0/100,-y1/100],"cy":CY,"r":T_})
molde("peito",122,184,12); molde("cintura",178,210,6); molde("barriga",202,236,6); molde("quadril",226,290,11)
bu = {s: B[(dom == OS.index("peito"))&(np.abs(-B[:,2]*100-157) < 13)&(B[:,0]*k > .06)&(B[:,1] < .30)] for s, k in ((".L",1),(".R",-1))}
hc = B[(-B[:,2]*100 < 92)]; COL.append({"t":"e","o":"cabeca","c":[0,.46,-.46],"r":[.395,.46,.47]}); COL.append({"t":"c","o":"pescoco","a":np.round(HEAD["pescoco"],4).tolist(),"b":np.round(HEAD["cabeca"],4).tolist(),"r":[.125,.115]}); IDX["colisores"] = COL
# aneis do corpo para prender roupa: contorno medido na pele em varias alturas
def anel(y, folga, n=64):
    yy_ = -B[:,2]*100; ax_ = sum(W[:,i] for i, nn in enumerate(OS) if nn[:-2] in ("braco","antebraco","mao") or nn[0] in "imrpt" and nn[1:2] in "123"); q = B[(np.abs(yy_-y) < 2.6)&(ax_ < .25)]; c = np.array([0,(q[:,1].max()+q[:,1].min())/2]); a = np.arctan2(q[:,0],-(q[:,1]-c[1])); r = np.hypot(q[:,0],q[:,1]-c[1]); o = []
    for k in range(n): t = 2*np.pi*k/n; dd = np.abs((a-t+np.pi)%(2*np.pi)-np.pi); j = np.argsort(dd)[:8]; o.append(float(np.max(r[j])))
    o = np.array(o); o = np.convolve(np.r_[o[-3:],o,o[:3]],np.ones(7)/7,"valid")+folga; return {"y":-y/100,"cy":round(float(c[1]),4),"r":np.round(o,4).tolist()}
IDX["aneis"] = {"cintura":anel(212,.022),"quadril":anel(255,.03),"peito":anel(146,.02),"busto":anel(158,.02),"coxa_alta":anel(280,.03)}
# pontos da pele para a roupa encostar (ideia do openClothSim): do peito ao joelho, um a cada ~2 cm, com os pesos dos ossos
yy_ = -B[:,2]*100; arm_ = sum(W[:,i] for i, n in enumerate(OS) if n[:-2] in ("braco","antebraco","mao") or n[0] in "imrpt" and n[1:2] in "123"); cand = np.where((yy_ > 126)&(yy_ < 455)&(arm_ < .35)&(np.abs(B[:,0]) < .75))[0]; cel = {}
for i in cand: cel.setdefault(tuple(np.floor(B[i]/.07).astype(int)), i)
pp = np.array(sorted(cel.values())); w4 = np.argsort(-W[pp],1)[:,:4]; ww = np.take_along_axis(W[pp],w4,1); ww /= ww.sum(1,keepdims=True)
IDX["pele_pontos"] = {"n":len(pp),"pos":bloco(B[pp].ravel().astype("f4")),"nor":bloco(NB[pp].ravel().astype("f4")),"osso":bloco(w4.ravel().astype("u1")),"peso":bloco(ww.ravel().astype("f4"))}; print("pontos de pele", len(pp))
raw = b"".join(OUTB); js = "/* gerado por exporta.py: Jac em dados leves */\nwindow.JAC_INDICE="+json.dumps(IDX,separators=(",",":"))+";\nwindow.JAC_DADOS=\""+base64.b64encode(raw).decode()+"\";\n"; open("jac-dados.js","w").write(js); print("TOTAL bin", len(raw), "js", len(js))
