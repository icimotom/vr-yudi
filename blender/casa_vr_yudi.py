"""
Casa do Laboratório VR (VR Yudi), versão 4.
Gera a casa inteira no Blender por código e pré-calcula a luz (lightmap).

Como usar no Mac:
  Blender > aba Scripting > Abrir este arquivo > Run Script (▶)
  ou, no Terminal:  blender -b -P casa_vr_yudi.py -- <pasta_de_saida>

Saída: casa.glb (geometria, 2 mapas UV: textura e luz) + casa_luz.png (luz pré-calculada).
Coordenadas: o jogo usa Y para cima; aqui o Blender usa Z para cima.
Um ponto do jogo (x, y, z) fica no Blender em (x, -z, y). Tudo em metros, escala 1:1.
"""
import bpy, bmesh, math, sys, os, time
from mathutils import Vector, Matrix

OUT = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else os.path.join(os.path.dirname(bpy.data.filepath or "."), "saida")
os.makedirs(OUT, exist_ok=True)
LIGHTMAP_RES = int(os.environ.get("LM_RES", "2048"))
SAMPLES = int(os.environ.get("LM_SAMPLES", "64"))

def G(x, y, z):
    """ponto do jogo -> ponto do Blender"""
    return Vector((x, -z, y))

# ------------------------------------------------------------------ cena limpa
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

# ------------------------------------------------------------------ materiais
# nome: (cor para a luz rebatida, modo de UV, tamanho do azulejo em m)
MATS = {
    "reboco":        ((0.93, 0.90, 0.84), "tile", 2.0),
    "pedra":         ((0.55, 0.53, 0.49), "tile", 1.0),
    "moldura":       ((0.29, 0.21, 0.15), "tile", 1.0),
    "piso":          ((0.66, 0.47, 0.30), "tile", 2.2),
    "teto":          ((0.94, 0.91, 0.85), "tile", 2.0),
    "viga":          ((0.36, 0.25, 0.16), "tile", 1.0),
    "telha":         ((0.62, 0.27, 0.19), "tile", 2.0),
    "tapete":        ((0.48, 0.20, 0.22), "full", 1.0),
    "livros":        ((0.45, 0.33, 0.25), "full", 1.0),
    "quadro1":       ((0.80, 0.45, 0.35), "full", 1.0),
    "quadro2":       ((0.75, 0.75, 0.68), "full", 1.0),
    "madeira":       ((0.48, 0.35, 0.23), "tile", 1.0),
    "madeira_esc":   ((0.36, 0.25, 0.16), "tile", 1.0),
    "sofa":          ((0.31, 0.43, 0.54), "tile", 1.0),
    "sofa2":         ((0.26, 0.36, 0.47), "tile", 1.0),
    "almofada1":     ((0.90, 0.85, 0.72), "tile", 1.0),
    "almofada2":     ((0.85, 0.55, 0.37), "tile", 1.0),
    "bancada":       ((0.91, 0.89, 0.85), "tile", 1.0),
    "tampo":         ((0.23, 0.24, 0.26), "tile", 1.0),
    "vaso":          ((0.79, 0.41, 0.18), "tile", 1.0),
    "planta":        ((0.25, 0.54, 0.29), "tile", 1.0),
    "colcha":        ((0.29, 0.49, 0.42), "tile", 1.0),
    "lencol":        ((0.95, 0.93, 0.89), "tile", 1.0),
    "branco":        ((0.97, 0.97, 0.97), "tile", 1.0),
    "preto":         ((0.08, 0.09, 0.11), "tile", 1.0),
    "cadeira":       ((0.20, 0.22, 0.24), "tile", 1.0),
    "metal":         ((0.13, 0.13, 0.13), "tile", 1.0),
    "cupula":        ((0.18, 0.23, 0.25), "tile", 1.0),
    "lampada":       ((1.00, 0.95, 0.77), "tile", 1.0),
    "chapeu":        ((0.36, 0.35, 0.31), "tile", 1.0),
    "toldo":         ((0.54, 0.23, 0.16), "tile", 1.0),
    "calcada":       ((0.67, 0.66, 0.62), "tile", 1.1),
    "rodape":        ((0.42, 0.30, 0.20), "tile", 1.0),
    "luminaria":     ((0.95, 0.94, 0.90), "tile", 1.0),
}
MAT_NAMES = list(MATS)
for name, (col, _, _) in MATS.items():
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*col, 1)
    bsdf.inputs["Roughness"].default_value = 0.85
    if name == "lampada":
        bsdf.inputs["Emission Color"].default_value = (1, 0.92, 0.7, 1)
        bsdf.inputs["Emission Strength"].default_value = 6.0

# ------------------------------------------------------------------ construção
bm = bmesh.new()
uv0 = bm.loops.layers.uv.new("UVMap")
bm.faces.ensure_lookup_table()

def assign_uv(faces, mat):
    """UV de textura: projeção pela face, em metros / tamanho do azulejo (ou 0..1 inteiro)"""
    _, mode, tile = MATS[mat]
    for f in faces:
        f.material_index = MAT_NAMES.index(mat)
        n = f.normal
        ax = max(range(3), key=lambda i: abs(n[i]))
        a, b = [(1, 2), (0, 2), (0, 1)][ax]
        pts = [(l.vert.co[a], l.vert.co[b]) for l in f.loops]
        if mode == "full":
            a0 = min(p[0] for p in pts); a1 = max(p[0] for p in pts)
            b0 = min(p[1] for p in pts); b1 = max(p[1] for p in pts)
            flip = (ax == 0 and n[0] < 0) or (ax == 1 and n[1] > 0)
            for l, (pa, pb) in zip(f.loops, pts):
                u = (pa - a0) / max(1e-6, a1 - a0); v = (pb - b0) / max(1e-6, b1 - b0)
                l[uv0].uv = (1 - u if flip else u, v)
        else:
            for l, (pa, pb) in zip(f.loops, pts):
                l[uv0].uv = (pa / tile, pb / tile)

def box(w, h, d, x, y, z, mat, rot_y=0.0):
    """caixa em coordenadas do jogo: largura (x), altura (y), profundidade (z), centro (x,y,z)"""
    ret = bmesh.ops.create_cube(bm, size=1.0)
    vs = ret["verts"]
    M = Matrix.Translation(G(x, y, z)) @ Matrix.Rotation(rot_y, 4, "Z") @ Matrix.Diagonal((w, d, h, 1))
    bmesh.ops.transform(bm, matrix=M, verts=vs)
    faces = list({f for v in vs for f in v.link_faces})
    bm.normal_update()
    assign_uv(faces, mat)
    return faces

def plane_xz(w, d, x, y, z, mat, up=True):
    """plano horizontal (piso/tapete) em coordenadas do jogo"""
    c = G(x, y, z)
    vs = [bm.verts.new(c + Vector(p)) for p in ((-w/2, -d/2, 0), (w/2, -d/2, 0), (w/2, d/2, 0), (-w/2, d/2, 0))]
    f = bm.faces.new(vs if up else list(reversed(vs)))
    bm.normal_update(); assign_uv([f], mat); return f

def solid(ret_verts, mat):
    faces = list({f for v in ret_verts for f in v.link_faces})
    bm.normal_update(); assign_uv(faces, mat)

def cone(r1, r2, h, x, y, z, mat, seg=16):
    ret = bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r1, radius2=r2, depth=h)
    bmesh.ops.translate(bm, vec=G(x, y, z), verts=ret["verts"]); solid(ret["verts"], mat)

def sphere(r, x, y, z, mat, sy=1.0, sub=2):
    ret = bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=r)
    bmesh.ops.transform(bm, matrix=Matrix.Translation(G(x, y, z)) @ Matrix.Diagonal((1, 1, sy, 1)), verts=ret["verts"])
    solid(ret["verts"], mat)

# --- medidas (iguais ao jogo)
HZ0, HZ1, HWd, WH, WT = 33.0, 45.0, 7.0, 5.5, 0.25

def wall(dir_, c, a0, a1, ops):
    """parede com aberturas. dir_='x': ao longo de x em z=c; 'z': ao longo de z em x=c"""
    def put(u0, u1, y0, y1, mat, th=WT):
        if u1 - u0 < 0.01 or y1 - y0 < 0.01: return
        L, mid = u1 - u0, (u0 + u1) / 2
        if dir_ == "x": box(L, y1 - y0, th, mid, (y0 + y1) / 2, c, mat)
        else:           box(th, y1 - y0, L, c, (y0 + y1) / 2, mid, mat)
    def seg(u0, u1, y0, y1):
        if y0 < 0.6:
            put(u0, u1, y0, min(0.6, y1), "pedra", WT + 0.07)
            put(u0, u1, max(0.6, y0), y1, "reboco")
        else:
            put(u0, u1, y0, y1, "reboco")
    cur = a0
    for o in sorted(ops, key=lambda o: o["a"]):
        seg(cur, o["a"], 0, WH); seg(o["a"], o["b"], o["y1"], WH)
        if o["y0"] > 0: seg(o["a"], o["b"], 0, o["y0"])
        f = 0.09
        if o.get("glass"):
            put(o["a"], o["b"], o["y0"] - f/2, o["y0"] + f/2, "moldura", WT + 0.1)
            put(o["a"], o["b"], o["y1"] - f/2, o["y1"] + f/2, "moldura", WT + 0.1)
            put(o["a"] - f/2, o["a"] + f/2, o["y0"], o["y1"], "moldura", WT + 0.1)
            put(o["b"] - f/2, o["b"] + f/2, o["y0"], o["y1"], "moldura", WT + 0.1)
            m = (o["a"] + o["b"]) / 2
            put(m - 0.03, m + 0.03, o["y0"], o["y1"], "moldura", 0.08)
            ym = (o["y0"] + o["y1"]) / 2
            put(o["a"], o["b"], ym - 0.03, ym + 0.03, "moldura", 0.08)
            GLASS.append((dir_, c, o["a"], o["b"], o["y0"], o["y1"]))
            # peitoril interno e externo
            put(o["a"] - 0.12, o["b"] + 0.12, o["y0"] - 0.11, o["y0"] - 0.04, "branco", WT + 0.22)
        else:
            put(o["a"] - 0.08, o["a"], 0, o["y1"] + 0.08, "moldura", WT + 0.1)
            put(o["b"], o["b"] + 0.08, 0, o["y1"] + 0.08, "moldura", WT + 0.1)
            put(o["a"], o["b"], o["y1"], o["y1"] + 0.08, "moldura", WT + 0.1)
        cur = o["b"]
    seg(cur, a1, 0, WH)

GLASS = []
win = lambda a, b, y0=0.9, y1=4.3: dict(a=a, b=b, y0=y0, y1=y1, glass=True)
wall("x", HZ0, -HWd, HWd, [win(-5.4, -2.4), dict(a=-0.6, b=0.6, y0=0, y1=2.3), win(2.4, 5.4)])
wall("x", HZ1, -HWd, HWd, [win(-4.5, -1.5, 1.0, 3.6), win(1.5, 4.5, 1.0, 3.6)])
wall("z", -HWd, HZ0, HZ1, [win(34.5, 37.5), win(42, 44, 1.0, 3.2)])
wall("z",  HWd, HZ0, HZ1, [win(37.8, 40.2), win(42, 44, 1.0, 3.2)])
wall("x", 41, -HWd + WT/2, HWd - WT/2, [dict(a=3, b=4.4, y0=0, y1=2.4)])

# rodapé interno (10 cm) em volta da sala e do quarto
for (x0, x1, z) in ((-HWd + 0.13, -0.68, HZ0 + 0.13), (0.68, HWd - 0.13, HZ0 + 0.13), (-HWd + 0.13, HWd - 0.13, HZ1 - 0.13)):
    box(x1 - x0, 0.1, 0.02, (x0 + x1) / 2, 0.05, z, "rodape")
for x in (-HWd + 0.13, HWd - 0.13):
    box(0.02, 0.1, HZ1 - HZ0 - 0.26, x, 0.05, (HZ0 + HZ1) / 2, "rodape")

# piso, teto, vigas, sanca de luz
plane_xz(2 * HWd - 0.2, HZ1 - HZ0 - 0.2, 0, 0.06, (HZ0 + HZ1) / 2, "piso", up=True)
plane_xz(2 * HWd, HZ1 - HZ0, 0, WH, (HZ0 + HZ1) / 2, "teto", up=False)
z = HZ0 + 1.5
while z < HZ1:
    box(2 * HWd - 0.3, 0.22, 0.2, 0, WH - 0.11, z, "viga"); z += 2.25
box(0.6, 0.04, 0.6, -5.6, WH - 0.24, 43.2, "luminaria")    # plafon do quarto

# telhado de duas águas, com beiral, cumeeira, chaminé e varanda
def roof():
    L0, L1 = HZ0 - 0.8, HZ1 + 0.8
    hw, rise, th = HWd + 0.9, 3.4, 0.18
    for s in (-1, 1):
        a = G(s * hw, WH, L0); b = G(0, WH + rise, L0); c = G(0, WH + rise, L1); d = G(s * hw, WH, L1)
        n = Vector((s * rise, 0, hw)).normalized() * th
        vs = [bm.verts.new(p) for p in (a, b, c, d, a + n, b + n, c + n, d + n)]
        F = [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)]
        faces = [bm.faces.new([vs[i] for i in f]) for f in F]
        bmesh.ops.recalc_face_normals(bm, faces=faces); bm.normal_update()
        assign_uv(faces, "telha")
        for f in faces:  # telhas seguem a inclinação
            for l in f.loops:
                p = l.vert.co
                l[uv0].uv = (p.y / 2.0, math.hypot(p.x, p.z - WH) / 2.0)
    # oitões (triângulos de parede)
    for zz in (HZ0, HZ1):
        a, b, c = G(-HWd, WH, zz), G(HWd, WH, zz), G(0, WH + 3.0, zz)
        for off in (-WT / 2, WT / 2):
            vs = [bm.verts.new(p + Vector((0, -off, 0))) for p in (a, b, c)]
            f = bm.faces.new(vs if (off > 0) == (zz == HZ0) else list(reversed(vs)))
            bm.normal_update(); assign_uv([f], "reboco")
    box(0.3, 0.2, HZ1 - HZ0 + 1.7, 0, WH + rise + 0.02, (HZ0 + HZ1) / 2, "chapeu")
roof()
box(0.9, 2.6, 0.9, 3.6, WH + 2.3, 42, "pedra")
box(1.1, 0.15, 1.1, 3.6, WH + 3.65, 42, "chapeu")
box(4.2, 0.14, 2.0, 0, 2.95, HZ0 - 1.0, "madeira_esc")
box(4.4, 0.06, 2.2, 0, 3.05, HZ0 - 1.0, "toldo")
for px in (-1.9, 1.9):
    box(0.16, 2.9, 0.16, px, 1.45, HZ0 - 1.85, "reboco")
plane_xz(4.4, 2.2, 0, 0.055, HZ0 - 1.0, "calcada")
box(1.8, 0.12, 0.5, 0, 0.06, HZ0 - 2.35, "pedra")         # degrau

# --- sala
plane_xz(6.4, 3.4, 0, 0.07, 37.4, "tapete")
for tx in (2, -2):
    box(1.8, 0.06, 0.8, tx, 0.85, 37.6, "madeira")
    for lx, lz in ((-0.8, -0.32), (0.8, -0.32), (-0.8, 0.32), (0.8, 0.32)):
        box(0.06, 0.82, 0.06, tx + lx, 0.41, 37.6 + lz, "madeira_esc")
    box(0.02, WH - 2.5, 0.02, tx, (WH + 2.5) / 2, 37.6, "metal")
    cone(0.32, 0.06, 0.3, tx, 2.42, 37.6, "cupula")
    sphere(0.07, tx, 2.3, 37.6, "lampada", sub=1)
# sofá com almofadas
box(0.95, 0.42, 2.6, -6.3, 0.25, 36, "sofa")
box(0.28, 0.95, 2.6, -6.72, 0.52, 36, "sofa2")
box(0.95, 0.62, 0.26, -6.3, 0.35, 34.6, "sofa2")
box(0.95, 0.62, 0.26, -6.3, 0.35, 37.4, "sofa2")
box(0.5, 0.16, 0.9, -6.25, 0.54, 35.5, "almofada1")
box(0.5, 0.16, 0.9, -6.25, 0.54, 36.6, "almofada2")
box(0.28, 0.42, 0.42, -6.5, 0.7, 35.0, "almofada2", rot_y=0.25)
# mesa de centro e um livro
box(1.3, 0.4, 0.7, -4.6, 0.2, 36, "madeira_esc")
box(0.3, 0.04, 0.22, -4.4, 0.42, 35.9, "almofada2", rot_y=0.4)
# estante com livros
box(0.42, 2.6, 2.4, 6.62, 1.3, 35.4, "madeira_esc")
box(0.02, 2.4, 2.2, 6.4, 1.3, 35.4, "livros")
# bancada (cozinha)
box(3.2, 0.9, 0.7, -5.1, 0.45, 40.4, "bancada")
box(3.3, 0.06, 0.78, -5.1, 0.93, 40.4, "tampo")
for k in range(3):
    box(0.5, 0.02, 0.02, -6.1 + k * 1.0, 0.75, 40.04, "metal")   # puxadores
# planta no canto
box(0.5, 0.5, 0.5, 6.2, 0.25, 33.7, "vaso")
sphere(0.55, 6.2, 1.05, 33.7, "planta", sy=1.35, sub=1)
# quadros
def picture(mat, w, h, x, y, z, face):
    """face: 'zneg' (parede z=41 vista da sala), 'xneg' (parede x=7)"""
    if face == "zneg":
        box(w + 0.1, h + 0.1, 0.04, x, y, z, "moldura")
        box(w, h, 0.01, x, y, z - 0.025, mat)
    else:
        box(0.04, h + 0.1, w + 0.1, x, y, z, "moldura")
        box(0.01, h, w, x - 0.025, y, z, mat)
picture("quadro1", 1.6, 1.2, -2.2, 2.4, 41 - 0.15, "zneg")
picture("quadro2", 0.9, 1.2, 0.4, 2.4, 41 - 0.15, "zneg")
picture("quadro2", 0.9, 1.2, 6.86, 2.3, 37.2, "xneg")

# --- quarto
box(1.9, 0.35, 2.6, -5.6, 0.2, 43.4, "madeira_esc")
box(1.8, 0.22, 2.5, -5.6, 0.48, 43.4, "lencol")
box(1.84, 0.24, 1.6, -5.6, 0.5, 43.0, "colcha")
box(1.9, 1.0, 0.12, -5.6, 0.5, 44.72, "madeira_esc")
box(0.7, 0.14, 0.42, -5.6, 0.66, 44.3, "branco")
box(0.5, 0.55, 0.5, -4.1, 0.275, 44.5, "madeira_esc")
cone(0.12, 0.08, 0.22, -4.1, 0.66, 44.5, "luminaria", seg=12)    # abajur
box(1.8, 0.06, 0.8, 5.4, 0.78, 44.3, "madeira")
for lx, lz in ((-0.82, -0.32), (0.82, -0.32), (-0.82, 0.32), (0.82, 0.32)):
    box(0.06, 0.76, 0.06, 5.4 + lx, 0.38, 44.3 + lz, "madeira_esc")
box(0.7, 0.45, 0.04, 5.4, 1.1, 44.55, "preto")
box(0.08, 0.14, 0.08, 5.4, 0.86, 44.55, "preto")
box(0.46, 0.06, 0.46, 5.4, 0.48, 43.4, "cadeira")
box(0.46, 0.5, 0.06, 5.4, 0.75, 43.18, "cadeira")

# ------------------------------------------------------------------ objeto
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
me = bpy.data.meshes.new("casa")
bm.to_mesh(me); bm.free()
for name in MAT_NAMES: me.materials.append(bpy.data.materials[name])
casa = bpy.data.objects.new("casa", me)
scene.collection.objects.link(casa)

# vidros (objeto separado, fora do cálculo de luz)
bmv = bmesh.new()
for dir_, c, a, b, y0, y1 in GLASS:
    if dir_ == "x": P = [G(a, y0, c), G(b, y0, c), G(b, y1, c), G(a, y1, c)]
    else:           P = [G(c, y0, a), G(c, y0, b), G(c, y1, b), G(c, y1, a)]
    bmv.faces.new([bmv.verts.new(p) for p in P])
mv = bpy.data.meshes.new("vidros"); bmv.to_mesh(mv); bmv.free()
gm = bpy.data.materials.new("vidro"); gm.use_nodes = True
gm.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.65, 0.8, 0.92, 1)
mv.materials.append(gm)
vidros = bpy.data.objects.new("vidros", mv); scene.collection.objects.link(vidros)

# ------------------------------------------------------------------ UV de luz
bpy.context.view_layer.objects.active = casa
casa.select_set(True)
lm = me.uv_layers.new(name="lightmap")
me.uv_layers.active = lm
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.004, area_weight=0.0, scale_to_bounds=False)
bpy.ops.uv.pack_islands(margin=0.004, rotate=True)
bpy.ops.object.mode_set(mode="OBJECT")
me.uv_layers["UVMap"].active_render = True

# ------------------------------------------------------------------ luzes
world = bpy.data.worlds.new("ceu"); scene.world = world; world.use_nodes = True
bg = world.node_tree.nodes["Background"]
bg.inputs["Color"].default_value = (0.62, 0.76, 0.95, 1); bg.inputs["Strength"].default_value = 1.4

sun_data = bpy.data.lights.new("sol", "SUN"); sun_data.energy = 4.0; sun_data.angle = math.radians(3)
sun_data.color = (1.0, 0.95, 0.86)
sun = bpy.data.objects.new("sol", sun_data); scene.collection.objects.link(sun)
d = Vector((-24, 30, -50)).normalized()      # direção da luz do jogo, em coordenadas do Blender
sun.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()

def point(x, y, z, w, col=(1, 0.86, 0.62), r=0.06):
    L = bpy.data.lights.new("lamp", "POINT"); L.energy = w; L.color = col; L.shadow_soft_size = r
    o = bpy.data.objects.new("lamp", L); o.location = G(x, y, z); scene.collection.objects.link(o)
def area(x, y, z, w, sx, sy, col=(1, 0.95, 0.86)):
    L = bpy.data.lights.new("area", "AREA"); L.energy = w; L.color = col; L.shape = "RECTANGLE"; L.size = sx; L.size_y = sy
    o = bpy.data.objects.new("area", L); o.location = G(x, y, z)  # a luz de área do Blender já aponta para baixo (-Z)
    scene.collection.objects.link(o)
for tx in (2, -2): point(tx, 2.2, 37.6, 90)
point(-4.1, 0.8, 44.5, 25, r=0.1)                    # abajur
area(0, WH - 0.3, 37.2, 260, 9, 5)                    # luz geral da sala (luz difusa do teto)
area(-5.6, WH - 0.3, 43.2, 110, 2.5, 2.5)            # plafon do quarto
area(3.5, WH - 0.3, 43.0, 80, 4, 3)

# ------------------------------------------------------------------ cálculo da luz
scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.cycles.samples = SAMPLES
scene.cycles.max_bounces = 4; scene.cycles.diffuse_bounces = 3
img = bpy.data.images.new("casa_luz", LIGHTMAP_RES, LIGHTMAP_RES, float_buffer=True)
for m in me.materials:
    nt = m.node_tree
    n = nt.nodes.new("ShaderNodeTexImage"); n.image = img; n.select = True; nt.nodes.active = n
vidros.hide_render = True
bake = scene.render.bake
bake.use_pass_direct = True; bake.use_pass_indirect = True; bake.use_pass_color = False
bake.margin = 6; bake.target = "IMAGE_TEXTURES"
t0 = time.time()
bpy.ops.object.select_all(action="DESELECT"); casa.select_set(True); bpy.context.view_layer.objects.active = casa
bpy.ops.object.bake(type="DIFFUSE", pass_filter={"DIRECT", "INDIRECT"}, use_clear=True, uv_layer="lightmap", margin=6)
print(f"BAKE_OK {time.time() - t0:.0f}s")
img.filepath_raw = os.path.join(OUT, "casa_luz.exr"); img.file_format = "OPEN_EXR"; img.save()
vidros.hide_render = False

# ------------------------------------------------------------------ exportar
for m in me.materials:   # tira a textura de cálculo dos materiais antes de exportar
    nt = m.node_tree
    for n in [n for n in nt.nodes if n.type == "TEX_IMAGE"]: nt.nodes.remove(n)
bpy.ops.object.select_all(action="DESELECT"); casa.select_set(True); vidros.select_set(True)
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, "casa.glb"), export_format="GLB", use_selection=True,
                          export_texcoords=True, export_normals=True, export_materials="EXPORT", export_yup=True,
                          export_apply=True)
print("EXPORT_OK", len(me.polygons), "faces")
