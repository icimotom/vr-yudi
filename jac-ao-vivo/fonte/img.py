import bpy, sys, base64, json, io; sys.path.insert(0,"/home/claude/jac/m3d"); import numpy as np; from PIL import Image
bpy.ops.wm.open_mainfile(filepath="/home/claude/out/jac_corpo.blend")
for n in ("labio_pele","narina","forro","cavidade","unha","dente"):
    m = bpy.data.materials[n]; print("COR", n, [round(float(x),4) for x in next(tuple((q.inputs.get("Base Color") or q.inputs.get("Color")).default_value)[:3] for q in m.node_tree.nodes if q.type in ("BSDF_PRINCIPLED","BSDF_DIFFUSE"))])
import ceu; c = ceu.Ceu(1800,900,700,3,"A"); im = c.ceu.copy(); na = c.na[...,None]; im = im*(1-na)+c.nc*na
for m, cor in ((c.m1,ceu.h_("#b48bb0")),(c.m2,ceu.h_("#7f6fa6"))): q = m[...,None]*.96; im = im*(1-q)+cor*q
Image.fromarray((np.clip(im,0,1)*255).astype("uint8")).resize((2048,int(700*2048/2200)),Image.LANCZOS).save("tex/ceu.jpg",quality=86)
d = {}
for f, mt in (("pele.png","image/png"),("iris.png","image/png"),("branco.png","image/png"),("cabelo.png","image/png"),("brilho.png","image/png"),("ceu.jpg","image/jpeg")): d[f.split(".")[0]] = f"data:{mt};base64,"+base64.b64encode(open("tex/"+f,"rb").read()).decode()
open("jac-imagens.js","w").write("/* texturas pintadas, geradas por img.py */\nwindow.JAC_IMAGENS="+json.dumps(d)+";\n")
