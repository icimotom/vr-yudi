"""
Praça do Laboratório VR (VR Yudi), versão 5: o miolo do quarteirão.
Caminhos, quadra de treino, pista de corrida (10 m), fonte, canteiros, bancos, postes e lixeiras,
com luz e sombra pré-calculadas (inclusive a sombra das árvores do jogo).

Coordenadas do jogo (x, y, z) -> Blender (x, -z, y). Metros, escala 1:1.
Saída: praca.glb + praca_luz.exr + praca.json (árvores e colisões, lidos pelo jogo).
Uso:  blender -b -P praca_vr_yudi.py -- <pasta>
"""
import bpy, bmesh, math, sys, os, time, json, random
from mathutils import Vector, Matrix

OUT = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else os.path.join(os.path.dirname(bpy.data.filepath or "."), "saida")
os.makedirs(OUT, exist_ok=True)
LM_RES = int(os.environ.get("LM_RES", "2048")); SAMPLES = int(os.environ.get("LM_SAMPLES", "48"))

def G(x, y, z): return Vector((x, -z, y))
def lin(h):
    c = [((h >> s) & 255) / 255 for s in (16, 8, 0)]
    return tuple(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

# nome: (cor sRGB, azulejo em m)  — os nomes com textura no jogo: grama, calcada, pedra
MATS = {
    "grama": (0x6a9a52, 7.0), "calcada": (0xaaa89f, 1.1), "pedra": (0x8d877c, 1.0), "meiofio": (0xb9b6ad, 1.0),
    "quadra": (0x3f7f6a, 1.0), "linha": (0xf4f4ee, 1.0), "pista": (0xb5523b, 1.0),
    "agua": (0x4f9fc9, 1.0), "terra": (0x5a4030, 1.0), "arbusto": (0x3d7a3e, 1.0),
    "flor1": (0xe0413a, 1.0), "flor2": (0xf2c230, 1.0), "flor3": (0x9a5bd1, 1.0), "flor4": (0xf4f0f0, 1.0),
    "madeira": (0x8a5a34, 1.0), "ferro": (0x2e3236, 1.0), "lampada": (0xfff1c4, 1.0), "placa_info": (0x2a5c8a, 1.0),
}
NAMES = list(MATS)
for n, (h, _) in MATS.items():
    M = bpy.data.materials.new(n); M.use_nodes = True
    b = M.node_tree.nodes["Principled BSDF"]; b.inputs["Base Color"].default_value = (*lin(h), 1); b.inputs["Roughness"].default_value = 0.9

bm = bmesh.new(); uv0 = bm.loops.layers.uv.new("UVMap")
def uv_faces(faces, mat):
    tile = MATS[mat][1]
    for f in faces:
        f.material_index = NAMES.index(mat)
        n = f.normal; ax = max(range(3), key=lambda i: abs(n[i])); a, b = [(1, 2), (0, 2), (0, 1)][ax]
        for l in f.loops: l[uv0].uv = (l.vert.co[a] / tile, l.vert.co[b] / tile)
def newf(before): return [f for f in bm.faces if f not in before]
def box(w, h, d, x, y, z, mat, ry=0.0):
    before = set(bm.faces); ret = bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.transform(bm, matrix=Matrix.Translation(G(x, y, z)) @ Matrix.Rotation(ry, 4, "Z") @ Matrix.Diagonal((w, d, h, 1)), verts=ret["verts"])
    bm.normal_update(); fs = newf(before); uv_faces(fs, mat); return fs
def slab(x0, x1, z0, z1, top, th, mat):
    return box(x1 - x0, th, z1 - z0, (x0 + x1) / 2, top - th / 2, (z0 + z1) / 2, mat)
def cyl(r, h, x, y, z, mat, seg=24, r2=None):
    before = set(bm.faces)
    ret = bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=r if r2 is None else r2, depth=h)
    bmesh.ops.translate(bm, vec=G(x, y, z), verts=ret["verts"]); bm.normal_update(); fs = newf(before); uv_faces(fs, mat); return fs
def ring(r0, r1, h, x, y, z, mat, seg=40):
    """anel (borda de fonte): parede entre r0 e r1, de y a y+h"""
    before = set(bm.faces)
    pts = lambda r, yy: [bm.verts.new(G(x + r * math.cos(2 * math.pi * k / seg), yy, z + r * math.sin(2 * math.pi * k / seg))) for k in range(seg)]
    ob, ot, ib, it = pts(r1, y), pts(r1, y + h), pts(r0, y), pts(r0, y + h)
    for k in range(seg):
        j = (k + 1) % seg
        bm.faces.new([ob[k], ob[j], ot[j], ot[k]]); bm.faces.new([ib[j], ib[k], it[k], it[j]]); bm.faces.new([ot[k], ot[j], it[j], it[k]])
    fs = newf(before); bmesh.ops.recalc_face_normals(bm, faces=fs); bm.normal_update(); uv_faces(fs, mat); return fs
def disc(r, x, y, z, mat, seg=40):
    before = set(bm.faces)
    bm.faces.new([bm.verts.new(G(x + r * math.cos(2 * math.pi * k / seg), y, z - r * math.sin(2 * math.pi * k / seg))) for k in range(seg)])
    bm.normal_update(); fs = newf(before); uv_faces(fs, mat); return fs
def sphere(r, x, y, z, mat, sy=1.0, sub=1):
    before = set(bm.faces); ret = bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=r)
    bmesh.ops.transform(bm, matrix=Matrix.Translation(G(x, y, z)) @ Matrix.Diagonal((1, 1, sy, 1)), verts=ret["verts"])
    bm.normal_update(); fs = newf(before); uv_faces(fs, mat); return fs

COL = []   # colisões para o jogo: [x0, x1, z0, z1]
def col(x0, x1, z0, z1): COL.append([round(min(x0, x1), 3), round(max(x0, x1), 3), round(min(z0, z1), 3), round(max(z0, z1), 3)])

# ------------------------------------------------------------------ chão
IN = 19.3                                 # borda interna da calçada da rua
slab(-IN, IN, -IN, IN, 0.02, 0.02, "grama")
# caminho em volta (anel) e meio-fio
A0, A1 = 14.2, 15.6
for s in (-1, 1):
    slab(-A1, A1, s * A0, s * A1, 0.045, 0.03, "calcada")
    slab(s * A0, s * A1, -A0, A0, 0.045, 0.03, "calcada")
for s in (-1, 1):
    for e in (A0, A1):
        slab(-A1 - 0.06, A1 + 0.06, s * e - 0.04, s * e + 0.04, 0.07, 0.07, "meiofio")
        slab(s * e - 0.04, s * e + 0.04, -A0 + 0.04, A0 - 0.04, 0.07, 0.07, "meiofio")
# quadra de treino (alvos, boneco, torre)
QX0, QX1, QZ0, QZ1 = -12.5, 12.5, -13.2, 4.5
slab(QX0, QX1, QZ0, QZ1, 0.04, 0.025, "quadra")
for (x0, x1, z0, z1) in ((QX0, QX1, QZ0, QZ0 + 0.08), (QX0, QX1, QZ1 - 0.08, QZ1), (QX0, QX0 + 0.08, QZ0, QZ1), (QX1 - 0.08, QX1, QZ0, QZ1),
                          (QX0, QX1, -4.4, -4.32), (-0.04, 0.04, -4.36, QZ1)):
    slab(x0, x1, z0, z1, 0.046, 0.01, "linha")
ring(1.8, 1.88, 0.006, 0, 0.04, -4.36, "linha", seg=48)
# pista de corrida de 10 m (as linhas de medida são desenhadas pelo jogo)
slab(-7.5, 7.5, 10.4, 13.6, 0.04, 0.025, "pista")
for z in (10.4, 13.6): slab(-7.5, 7.5, z - 0.03, z + 0.03, 0.046, 0.01, "linha")
# largo da fonte
FX, FZ = -11.5, 9.8
before = set(bm.faces)
disc(3.4, FX, 0.045, FZ, "calcada", seg=48)
ring(3.4, 3.5, 0.07, FX, 0.0, FZ, "meiofio", seg=48)
slab(-14.2, -13.0, 7.4, 12.2, 0.045, 0.03, "calcada")          # ligação com o anel
# fonte: bacia, água, coluna, prato de cima
ring(1.45, 1.65, 0.5, FX, 0.04, FZ, "pedra", seg=40)
disc(1.46, FX, 0.38, FZ, "agua"); cyl(0.28, 1.0, FX, 0.9, FZ, "pedra", seg=16)
cyl(0.75, 0.18, FX, 1.45, FZ, "pedra", seg=24, r2=0.45); disc(0.66, FX, 1.545, FZ, "agua", seg=24)
cyl(0.12, 0.35, FX, 1.7, FZ, "pedra", seg=12); sphere(0.14, FX, 1.95, FZ, "pedra")
col(FX - 1.65, FX + 1.65, FZ - 1.65, FZ + 1.65)

# ------------------------------------------------------------------ bancos, postes, lixeiras, canteiros
def bench(x, z, ry):
    """banco de praça 1,8 m; ry=0 virado para -z (frente para o norte)"""
    c, s_ = math.cos(ry), math.sin(ry)
    def P(dx, dz): return (x + dx * c + dz * s_, z - dx * s_ + dz * c)
    for k in range(3):
        px, pz = P(0, -0.12 + k * 0.13); box(1.8, 0.035, 0.11, px, 0.46, pz, "madeira", ry=ry)
    for k in range(2):
        px, pz = P(0, 0.24); box(1.8, 0.1, 0.035, px, 0.62 + k * 0.16, pz, "madeira", ry=ry)
    for dx in (-0.75, 0.75):
        px, pz = P(dx, 0.02); box(0.06, 0.45, 0.42, px, 0.225, pz, "ferro", ry=ry)
        px, pz = P(dx, 0.25); box(0.05, 0.45, 0.04, px, 0.67, pz, "ferro", ry=ry)
    hw, hd = abs(0.95 * c) + abs(0.3 * s_), abs(0.95 * s_) + abs(0.3 * c)
    col(x - hw, x + hw, z - hd, z + hd)
def lamp(x, z):
    cyl(0.09, 0.3, x, 0.15, z, "ferro", seg=10); cyl(0.05, 3.2, x, 1.75, z, "ferro", seg=8)
    cyl(0.2, 0.06, x, 3.38, z, "ferro", seg=12); sphere(0.2, x, 3.6, z, "lampada"); cyl(0.12, 0.05, x, 3.82, z, "ferro", seg=12)
    col(x - 0.12, x + 0.12, z - 0.12, z + 0.12)
def bin_(x, z):
    cyl(0.22, 0.75, x, 0.375, z, "ferro", seg=14); cyl(0.24, 0.04, x, 0.77, z, "madeira", seg=14)
    col(x - 0.24, x + 0.24, z - 0.24, z + 0.24)
def bed(x, z, w=1.6, seed=0):
    rnd = random.Random(seed)
    box(w, 0.42, w, x, 0.21, z, "pedra"); box(w - 0.16, 0.02, w - 0.16, x, 0.41, z, "terra")
    sphere(0.38, x, 0.62, z, "arbusto", sy=0.8)
    for k in range(18):
        a = rnd.random() * 2 * math.pi; r = 0.42 + rnd.random() * (w / 2 - 0.55)
        sphere(0.06 + rnd.random() * 0.03, x + math.cos(a) * r, 0.5 + rnd.random() * 0.05, z + math.sin(a) * r, rnd.choice(["flor1", "flor2", "flor3", "flor4"]), sub=1)
        sphere(0.09, x + math.cos(a + 0.3) * r * 0.9, 0.46, z + math.sin(a + 0.3) * r * 0.9, "arbusto", sy=0.7, sub=1)
    col(x - w / 2, x + w / 2, z - w / 2, z + w / 2)

# largo da fonte: 2 bancos virados para a fonte, 2 postes, 1 lixeira
bench(FX, FZ - 2.7, math.pi); bench(FX, FZ + 2.7, 0.0)
lamp(FX + 2.6, FZ - 2.3); lamp(FX - 2.6, FZ + 2.3); bin_(FX + 1.6, FZ - 2.95)
# lado leste: área de descanso de frente para a quadra
slab(12.9, 14.2, 6.0, 12.4, 0.045, 0.03, "calcada")
bench(13.55, 7.6, -math.pi / 2); bench(13.55, 10.8, -math.pi / 2); lamp(13.6, 9.2); bin_(13.6, 12.0)
# bancos da quadra (lado sul, olhando para os alvos) e do anel norte
bench(-8.6, 5.4, math.pi); bench(8.6, 5.4, math.pi)     # fora da linha x=-6 usada pelo tutorial
lamp(-12.9, -13.8); lamp(12.9, -13.8); lamp(0, -14.9 + 0.0)
# canteiros nos cantos
bed(13.4, -13.4, seed=1); bed(-13.4, -13.4, seed=2); bed(13.4, 13.4, seed=3)
# placa da pista
box(0.08, 1.1, 0.08, -8.2, 0.55, 14.0, "ferro"); box(0.9, 0.5, 0.05, -8.2, 1.3, 14.0, "placa_info")
col(-8.3, -8.1, 13.9, 14.1)

# ------------------------------------------------------------------ objeto da praça
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
me = bpy.data.meshes.new("praca"); bm.to_mesh(me); bm.free()
for n in NAMES: me.materials.append(bpy.data.materials[n])
praca = bpy.data.objects.new("praca", me); scene.collection.objects.link(praca)

# ------------------------------------------------------------------ árvores (posição fixa, usada pelo jogo e para a sombra)
rnd = random.Random(42); TREES = []
def free(x, z):
    for c in COL:
        if c[0] - 1.0 < x < c[1] + 1.0 and c[2] - 1.0 < z < c[3] + 1.0: return False
    return all(math.hypot(x - t[0], z - t[1]) > 3.0 for t in TREES)
tries = 0
while len(TREES) < 52 and tries < 5000:
    tries += 1
    side = rnd.randrange(4); t = rnd.uniform(-18.4, 18.4); d = rnd.uniform(16.4, 18.4)
    x, z = [(t, -d), (t, d), (-d, t), (d, t)][side]
    if free(x, z): TREES.append([round(x, 2), round(z, 2), round(0.75 + rnd.random() * 0.45, 2), round(rnd.random() * 6.28, 2)])
# sombras das árvores: só para o cálculo da luz (não são exportadas)
proxies = []
for x, z, s, r in TREES:
    for (rr, ox, oy, oz) in ((1.5, 0, 3.0, 0), (1.15, 0.75, 3.9, 0.35), (1.05, -0.65, 3.75, -0.5), (0.9, 0.1, 4.6, -0.1)):
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=rr * s, location=G(x + ox * s, oy * s, z + oz * s)); proxies.append(bpy.context.active_object)
    bpy.ops.mesh.primitive_cylinder_add(vertices=7, radius=0.2 * s, depth=2.4 * s, location=G(x, 1.2 * s, z)); proxies.append(bpy.context.active_object)

# ------------------------------------------------------------------ UV de luz
for o in scene.objects: o.select_set(o == praca)
bpy.context.view_layer.objects.active = praca
lm = me.uv_layers.new(name="lightmap"); me.uv_layers.active = lm
bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.003, area_weight=0.0, scale_to_bounds=False)
bpy.ops.uv.pack_islands(margin=0.003, rotate=True)
bpy.ops.object.mode_set(mode="OBJECT"); me.uv_layers["UVMap"].active_render = True

# ------------------------------------------------------------------ luz
world = bpy.data.worlds.new("ceu"); scene.world = world; world.use_nodes = True
bg = world.node_tree.nodes["Background"]; bg.inputs["Color"].default_value = (0.62, 0.76, 0.95, 1); bg.inputs["Strength"].default_value = 1.4
sd = bpy.data.lights.new("sol", "SUN"); sd.energy = 4.0; sd.angle = math.radians(2.5); sd.color = (1.0, 0.95, 0.86)
sun = bpy.data.objects.new("sol", sd); scene.collection.objects.link(sun)
sun.rotation_euler = Vector((-24, 30, -50)).normalized().to_track_quat("-Z", "Y").to_euler()
scene.render.engine = "CYCLES"; scene.cycles.device = "CPU"; scene.cycles.samples = SAMPLES
scene.cycles.max_bounces = 3; scene.cycles.diffuse_bounces = 2
img = bpy.data.images.new("praca_luz", LM_RES, LM_RES, float_buffer=True)
for m in me.materials:
    nt = m.node_tree; n = nt.nodes.new("ShaderNodeTexImage"); n.image = img; nt.nodes.active = n
for o in scene.objects: o.select_set(o == praca)
bpy.context.view_layer.objects.active = praca
t0 = time.time()
bpy.ops.object.bake(type="DIFFUSE", pass_filter={"DIRECT", "INDIRECT"}, use_clear=True, uv_layer="lightmap", margin=6)
print(f"BAKE_OK {time.time() - t0:.0f}s")
img.filepath_raw = os.path.join(OUT, "praca_luz.exr"); img.file_format = "OPEN_EXR"; img.save()
for m in me.materials:
    nt = m.node_tree
    for n in [n for n in nt.nodes if n.type == "TEX_IMAGE"]: nt.nodes.remove(n)

# ------------------------------------------------------------------ exportar
for o in scene.objects: o.select_set(o == praca)
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, "praca.glb"), export_format="GLB", use_selection=True,
                          export_texcoords=True, export_normals=True, export_materials="EXPORT", export_yup=True, export_apply=True)
json.dump({"versao": 5, "arvores": TREES, "colisoes": COL}, open(os.path.join(OUT, "praca.json"), "w"), ensure_ascii=False)
print("EXPORT_OK", len(me.polygons), "faces", len(TREES), "árvores", len(COL), "colisões")
