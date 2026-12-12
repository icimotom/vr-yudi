"""
Carro do Laboratório VR (VR Yudi), versão 5.
Hatch compacto com interior (painel, tela, volante, bancos, console, portas).
Medidas em metros, coordenadas do carro: frente em -z, motorista à esquerda (x<0).
Um ponto do carro (x, y, z) fica no Blender em (x, -z, y).

Saída: carro.glb (objetos: carro_corpo, carro_vidros, roda, volante) + carro_ao.exr (sombra de contato pré-calculada).
Uso:  blender -b -P carro_vr_yudi.py -- <pasta>   ou   Blender > Scripting > Run Script
"""
import bpy, bmesh, math, sys, os, time
from mathutils import Vector, Matrix

OUT = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else os.path.join(os.path.dirname(bpy.data.filepath or "."), "saida")
os.makedirs(OUT, exist_ok=True)
AO_RES = int(os.environ.get("AO_RES", "1024")); AO_SAMPLES = int(os.environ.get("AO_SAMPLES", "48"))

def G(x, y, z): return Vector((x, -z, y))
def lin(h):
    c = [((h >> s) & 255) / 255 for s in (16, 8, 0)]
    return tuple(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

MATS = {  # nome: (cor sRGB, rugosidade, metal, modo de UV)
    "pintura":   (0xd8312b, 0.35, 0.0, "box"),
    "preto":     (0x1d1f22, 0.7, 0.0, "box"),
    "plastico":  (0x2b2e33, 0.8, 0.0, "box"),
    "cromo":     (0xc9ced4, 0.2, 1.0, "box"),
    "pneu":      (0x18191b, 0.9, 0.0, "box"),
    "aro":       (0xa9b0b8, 0.3, 1.0, "box"),
    "farol":     (0xf4f1e2, 0.1, 0.0, "box"),
    "lanterna":  (0xc4161c, 0.3, 0.0, "box"),
    "seta":      (0xf2992e, 0.3, 0.0, "box"),
    "banco":     (0x3a3f47, 0.9, 0.0, "box"),
    "banco2":    (0x50565f, 0.9, 0.0, "box"),
    "painel":    (0x26292e, 0.8, 0.0, "box"),
    "forro":     (0xb9b4aa, 0.9, 0.0, "box"),
    "carpete":   (0x2a2c30, 1.0, 0.0, "box"),
    "tela":      (0x0b0f14, 0.2, 0.0, "full"),
    "tela2":     (0x10161d, 0.2, 0.0, "full"),
    "placa":     (0xf2f2f2, 0.5, 0.0, "full"),
    "arco":      (0x141516, 1.0, 0.0, "box"),
    "volante":   (0x1b1c1f, 0.6, 0.0, "box"),
    "logo":      (0xc9ced4, 0.3, 1.0, "box"),
}
NAMES = list(MATS)
for n, (h, r, m, _) in MATS.items():
    M = bpy.data.materials.new(n); M.use_nodes = True
    b = M.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*lin(h), 1); b.inputs["Roughness"].default_value = r; b.inputs["Metallic"].default_value = m

def new_bm():
    bm = bmesh.new(); bm.loops.layers.uv.new("UVMap"); return bm

def uv_faces(bm, faces, mat):
    uv = bm.loops.layers.uv["UVMap"]; mode = MATS[mat][3]
    for f in faces:
        f.material_index = NAMES.index(mat)
        n = f.normal; ax = max(range(3), key=lambda i: abs(n[i])); a, b = [(1, 2), (0, 2), (0, 1)][ax]
        pts = [(l.vert.co[a], l.vert.co[b]) for l in f.loops]
        if mode == "full":
            a0 = min(p[0] for p in pts); a1 = max(p[0] for p in pts); b0 = min(p[1] for p in pts); b1 = max(p[1] for p in pts)
            flip = (ax == 1 and n[1] < 0) or (ax == 0 and n[0] < 0)
            for l, (pa, pb) in zip(f.loops, pts):
                u = (pa - a0) / max(1e-6, a1 - a0); v = (pb - b0) / max(1e-6, b1 - b0)
                l[uv].uv = (1 - u if flip else u, v)
        else:
            for l, (pa, pb) in zip(f.loops, pts): l[uv].uv = (pa, pb)

def faces_of(vs): return list({f for v in vs for f in v.link_faces})

def box(bm, w, h, d, x, y, z, mat, rx=0.0, ry=0.0, rz=0.0, bevel=0.0):
    """caixa no espaço do carro; rx/ry/rz em radianos (eixos do carro)"""
    before = set(bm.faces)
    ret = bmesh.ops.create_cube(bm, size=1.0); vs = ret["verts"]
    R = Matrix.Rotation(ry, 4, "Z") @ Matrix.Rotation(-rz, 4, "Y") @ Matrix.Rotation(rx, 4, "X")   # eixos do carro -> Blender
    bmesh.ops.transform(bm, matrix=Matrix.Translation(G(x, y, z)) @ R @ Matrix.Diagonal((w, d, h, 1)), verts=vs)
    if bevel > 0:
        es = list({e for v in vs for e in v.link_edges})
        bmesh.ops.bevel(bm, geom=es, offset=bevel, segments=2, profile=0.5, affect="EDGES", clamp_overlap=True)
    bm.normal_update(); fs = [f for f in bm.faces if f not in before]
    uv_faces(bm, fs, mat); return fs

def prism(bm, profile, x0, x1, mat, bevel=0.0, special=None, smat="arco"):
    """perfil lateral [(z, y), ...] extrudado de x0 a x1. special: índices de arestas do perfil (i -> i+1) que recebem smat"""
    before = set(bm.faces)
    left = [bm.verts.new(G(x0, y, z)) for z, y in profile]
    right = [bm.verts.new(G(x1, y, z)) for z, y in profile]
    caps = [bm.faces.new(left), bm.faces.new(list(reversed(right)))]
    sides = []
    n = len(profile)
    for i in range(n):
        j = (i + 1) % n; sides.append(bm.faces.new([left[i], right[i], right[j], left[j]]))
    bmesh.ops.recalc_face_normals(bm, faces=caps + sides); bm.normal_update()
    uv_faces(bm, caps + sides, mat)
    spec_v = set()
    if special:
        uv_faces(bm, [sides[i] for i in special], smat)
        for i in special: spec_v |= {left[i], right[i], left[(i + 1) % n], right[(i + 1) % n]}
    if bevel > 0:
        es = [e for e in {e for v in left + right for e in v.link_edges} if not (set(e.verts) & spec_v)]
        bmesh.ops.bevel(bm, geom=es, offset=bevel, segments=2, profile=0.5, affect="EDGES", clamp_overlap=True)
    bm.normal_update()
    return [f for f in bm.faces if f not in before]

def arch_profile(z_end, z_start, zc, front):
    """caixa de roda: arco de raio 0,41 em torno do eixo (zc, 0,35)"""
    pts = []
    for k in range(13):
        a = math.pi * k / 12
        pts.append((zc + 0.41 * math.cos(a) * (1 if front else -1), 0.35 + 0.41 * math.sin(a)))
    return pts

def cyl(bm, r, depth, x, y, z, mat, axis="x", seg=24, r2=None):
    ret = bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=r if r2 is None else r2, depth=depth)
    R = {"x": Matrix.Rotation(math.pi / 2, 4, "Y"), "y": Matrix.Identity(4), "z": Matrix.Rotation(math.pi / 2, 4, "X")}[axis]
    bmesh.ops.transform(bm, matrix=Matrix.Translation(G(x, y, z)) @ R, verts=ret["verts"])
    bm.normal_update(); uv_faces(bm, faces_of(ret["verts"]), mat)

def quad(bm, pts, mat):
    f = bm.faces.new([bm.verts.new(G(*p)) for p in pts]); bm.normal_update(); uv_faces(bm, [f], mat); return f

def to_obj(bm, name, mats):
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    for n in NAMES: me.materials.append(bpy.data.materials[n])
    o = bpy.data.objects.new(name, me); scene.collection.objects.link(o); return o

# ======================================================== carroceria (sólidos)
W = 0.86        # meia-largura
BELT = 0.98     # linha de cintura (base dos vidros)
ROOF = 1.47
bm = new_bm()
# frente (capô e para-lamas) com caixa de roda em z=-1,35
arc = arch_profile(0, 0, -1.35, True)           # de z=-0,94 a z=-1,76, passando por cima
prof = [(-0.55, 0.30), (-0.94, 0.30)] + arc + [(-1.76, 0.30), (-2.10, 0.30), (-2.14, 0.56), (-2.08, 0.80), (-1.85, 0.86), (-0.55, BELT)]
prism(bm, prof, -W, W, "pintura", bevel=0.035, special=list(range(1, 1 + 14)))
box(bm, 1.10, 0.48, 0.86, 0, 0.54, -1.35, "arco")                      # fecha o túnel entre as rodas
# traseira (porta-malas e tampa) com caixa de roda em z=1,45
arc = arch_profile(0, 0, 1.45, False)           # de z=1,86 a z=1,04
prof = [(2.10, 0.30), (1.86, 0.30)] + arc + [(1.04, 0.30), (1.00, 0.30), (1.00, BELT), (1.98, 1.02), (2.10, 0.90), (2.14, 0.56)]
prism(bm, prof, -W, W, "pintura", bevel=0.035, special=list(range(1, 1 + 14)))
box(bm, 1.10, 0.48, 0.86, 0, 0.54, 1.45, "arco")
# portas (laterais da cabine) e assoalho
for s_ in (-1, 1):
    prism(bm, [(-0.55, 0.30), (1.00, 0.30), (1.00, BELT), (-0.55, BELT)], s_ * W - 0.035, s_ * W + 0.035, "pintura", bevel=0.015)
prism(bm, [(-0.55, 0.26), (1.00, 0.26), (1.00, 0.34), (-0.55, 0.34)], -W + 0.03, W - 0.03, "carpete")
uv_faces(bm, box(bm, 1.64, 0.02, 0.45, 0, 1.00, 0.78, "carpete"), "carpete")       # bagageiro (atrás dos bancos)
# colunas e teto
def bar(a, b, t, mat="pintura"):
    a, b = Vector(a), Vector(b); d = b - a; L = d.length; mid = (a + b) / 2
    ret = bmesh.ops.create_cube(bm, size=1.0)
    q = Vector((0, 1, 0)).rotation_difference(G(*d) - G(0, 0, 0))
    bmesh.ops.transform(bm, matrix=Matrix.Translation(G(*mid)) @ q.to_matrix().to_4x4() @ Matrix.Diagonal((t, L, t, 1)), verts=ret["verts"])
    bm.normal_update(); uv_faces(bm, faces_of(ret["verts"]), mat)
for s in (-1, 1):
    bar((s * 0.80, BELT, -0.55), (s * 0.72, ROOF - 0.02, 0.05), 0.07)          # coluna A
    bar((s * 0.80, BELT, 0.62), (s * 0.74, ROOF - 0.02, 0.62), 0.08)           # coluna B (atrás do motorista)
    bar((s * 0.80, BELT, 1.95), (s * 0.74, ROOF - 0.02, 1.25), 0.09)           # coluna C
    bar((s * 0.75, ROOF - 0.02, 0.05), (s * 0.75, ROOF - 0.02, 1.25), 0.06)    # calha do teto
prism(bm, [(0.02, ROOF - 0.03), (1.28, ROOF - 0.03), (1.28, ROOF + 0.02), (0.02, ROOF + 0.02)], -0.77, 0.77, "pintura", bevel=0.02)
# forro do teto (por dentro)
quad(bm, [(-0.72, ROOF - 0.035, 0.05), (0.72, ROOF - 0.035, 0.05), (0.72, ROOF - 0.035, 1.25), (-0.72, ROOF - 0.035, 1.25)], "forro")

# ======================================================== frente e traseira
box(bm, 1.80, 0.20, 0.16, 0, 0.36, -2.13, "plastico", bevel=0.04)
for s in (-1, 1):
    uv_faces(bm, box(bm, 0.34, 0.13, 0.05, s * 0.58, 0.70, -2.10, "farol", ry=0.0, bevel=0.02), "farol")
    uv_faces(bm, box(bm, 0.08, 0.06, 0.04, s * 0.80, 0.58, -2.13, "seta"), "seta")
    uv_faces(bm, box(bm, 0.30, 0.12, 0.05, s * 0.60, 0.74, 2.115, "lanterna", bevel=0.02), "lanterna")
uv_faces(bm, box(bm, 0.70, 0.16, 0.04, 0, 0.58, -2.15, "preto", bevel=0.02), "preto")      # grade
uv_faces(bm, box(bm, 0.50, 0.12, 0.012, 0, 0.42, -2.215, "placa"), "placa")                  # placa dianteira
uv_faces(bm, box(bm, 1.80, 0.20, 0.16, 0, 0.36, 2.13, "plastico", bevel=0.04), "plastico")
uv_faces(bm, box(bm, 0.50, 0.12, 0.012, 0, 0.58, 2.152, "placa"), "placa")                    # placa traseira
uv_faces(bm, box(bm, 1.6, 0.03, 3.9, 0, 0.25, 0, "preto"), "preto")                           # assoalho por baixo
# retrovisores externos, maçanetas, frisos das portas
for s in (-1, 1):
    uv_faces(bm, box(bm, 0.05, 0.04, 0.10, s * 0.89, 1.00, -0.42, "preto"), "preto")
    uv_faces(bm, box(bm, 0.14, 0.10, 0.06, s * 0.98, 1.02, -0.42, "pintura", bevel=0.015), "pintura")
    uv_faces(bm, box(bm, 0.01, 0.08, 0.05, s * 1.045, 1.02, -0.40, "cromo"), "cromo")
    for z in (0.10,):
        uv_faces(bm, box(bm, 0.02, 0.03, 0.14, s * (W + 0.04), 0.82, z, "cromo"), "cromo")
    uv_faces(bm, box(bm, 0.006, 0.66, 0.008, s * (W + 0.037), 0.64, 0.62, "preto"), "preto")
    uv_faces(bm, box(bm, 0.006, 0.66, 0.008, s * (W + 0.037), 0.64, -0.53, "preto"), "preto")
    uv_faces(bm, box(bm, 0.02, 0.05, 1.45, s * (W + 0.03), 0.42, 0.22, "preto"), "preto")     # soleira

# ======================================================== interior
# painel: base, tampo inclinado, cobertura dos instrumentos, tela, saídas de ar
uv_faces(bm, box(bm, 1.64, 0.26, 0.30, 0, 0.82, -0.52, "painel", bevel=0.03), "painel")
uv_faces(bm, box(bm, 1.64, 0.05, 0.30, 0, 0.98, -0.60, "painel", rx=0.22, bevel=0.02), "painel")
uv_faces(bm, box(bm, 0.46, 0.10, 0.16, -0.40, 1.00, -0.40, "painel", rx=-0.15, bevel=0.03), "painel")
uv_faces(bm, box(bm, 0.38, 0.13, 0.01, -0.40, 0.96, -0.305, "tela", rx=-0.25), "tela")          # quadro de instrumentos
uv_faces(bm, box(bm, 0.24, 0.15, 0.01, 0.0, 0.90, -0.362, "tela2", rx=-0.25), "tela2")          # tela central
for x in (-0.72, -0.12, 0.12, 0.72):
    uv_faces(bm, box(bm, 0.10, 0.05, 0.02, x, 0.88, -0.37, "preto"), "preto")
uv_faces(bm, box(bm, 1.64, 0.46, 0.03, 0, 0.55, -0.53, "carpete"), "carpete")          # parede corta-fogo (pés)
# coluna de direção
cyl(bm, 0.035, 0.30, -0.40, 0.86, -0.33, "plastico", axis="z", seg=12)
# console central e alavanca
uv_faces(bm, box(bm, 0.22, 0.34, 0.90, 0, 0.47, -0.05, "painel", bevel=0.02), "painel")
uv_faces(bm, box(bm, 0.16, 0.02, 0.16, 0, 0.65, 0.05, "preto"), "preto")
cyl(bm, 0.012, 0.12, 0, 0.71, 0.05, "cromo", axis="y", seg=8)
cyl(bm, 0.03, 0.05, 0, 0.78, 0.05, "preto", axis="y", seg=12)
uv_faces(bm, box(bm, 0.10, 0.03, 0.18, 0, 0.66, 0.35, "preto"), "preto")                       # freio de mão
# bancos dianteiros
for x in (-0.40, 0.40):
    uv_faces(bm, box(bm, 0.50, 0.12, 0.52, x, 0.44, 0.48, "banco", rx=0.06, bevel=0.04), "banco")
    uv_faces(bm, box(bm, 0.50, 0.62, 0.12, x, 0.82, 0.80, "banco", rx=-0.18, bevel=0.04), "banco")
    uv_faces(bm, box(bm, 0.46, 0.28, 0.10, x, 0.70, 0.74, "banco2", rx=-0.18, bevel=0.03), "banco2")
    uv_faces(bm, box(bm, 0.26, 0.16, 0.10, x, 1.24, 0.90, "banco", rx=-0.1, bevel=0.03), "banco")
    cyl(bm, 0.008, 0.10, x - 0.07, 1.13, 0.88, "cromo", axis="y", seg=6); cyl(bm, 0.008, 0.10, x + 0.07, 1.13, 0.88, "cromo", axis="y", seg=6)
    uv_faces(bm, box(bm, 0.30, 0.10, 0.36, x, 0.33, 0.48, "plastico"), "plastico")
# portas por dentro: forro, apoio de braço, maçaneta, alto-falante
for s in (-1, 1):
    x = s * (W - 0.06)
    uv_faces(bm, box(bm, 0.02, 0.50, 1.50, x, 0.70, 0.22, "painel"), "painel")
    uv_faces(bm, box(bm, 0.06, 0.04, 0.42, x - s * 0.03, 0.72, -0.05, "banco2"), "banco2")
    uv_faces(bm, box(bm, 0.03, 0.03, 0.10, x - s * 0.02, 0.86, -0.28, "cromo"), "cromo")
    cyl(bm, 0.06, 0.01, x - s * 0.012, 0.50, -0.30, "preto", axis="x", seg=14)
# retrovisor interno e para-sóis
uv_faces(bm, box(bm, 0.24, 0.07, 0.02, 0, 1.36, -0.02, "preto", bevel=0.01), "preto")
cyl(bm, 0.008, 0.06, 0, 1.42, 0.0, "preto", axis="y", seg=6)
for x in (-0.40, 0.40):
    uv_faces(bm, box(bm, 0.36, 0.015, 0.16, x, ROOF - 0.06, 0.12, "forro"), "forro")
# pedais
for x, w in ((-0.52, 0.06), (-0.40, 0.10), (-0.28, 0.06)):
    uv_faces(bm, box(bm, w, 0.08, 0.02, x, 0.42, -0.38, "preto", rx=0.6), "preto")
corpo = to_obj(bm, "carro_corpo", NAMES)

# ======================================================== vidros
bmv = bmesh.new()
def glass(pts):
    bmv.faces.new([bmv.verts.new(G(*p)) for p in pts])
glass([(-0.78, BELT + 0.01, -0.53), (0.78, BELT + 0.01, -0.53), (0.71, ROOF - 0.04, 0.04), (-0.71, ROOF - 0.04, 0.04)])        # para-brisa
glass([(-0.78, 1.02, 1.95), (0.78, 1.02, 1.95), (0.72, ROOF - 0.04, 1.27), (-0.72, ROOF - 0.04, 1.27)])                       # vidro traseiro
for s in (-1, 1):
    x0, x1 = s * 0.80, s * 0.74
    glass([(x0, BELT + 0.01, -0.50), (x0, BELT + 0.01, 0.58), (x1, ROOF - 0.05, 0.58), (x1, ROOF - 0.05, 0.08)])
    glass([(x0, BELT + 0.01, 0.66), (x0, BELT + 0.01, 1.88), (x1, ROOF - 0.05, 1.24), (x1, ROOF - 0.05, 0.66)])
mv = bpy.data.meshes.new("carro_vidros"); bmv.to_mesh(mv); bmv.free()
gm = bpy.data.materials.new("vidro_carro"); gm.use_nodes = True
gm.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.3, 0.42, 0.5, 1); mv.materials.append(gm)
vidros = bpy.data.objects.new("carro_vidros", mv); scene.collection.objects.link(vidros)

# ======================================================== roda (uma; o jogo copia 4 vezes)
bmr = new_bm()
def rcyl(r, d, x, mat, seg=28, r2=None):
    ret = bmesh.ops.create_cone(bmr, cap_ends=True, segments=seg, radius1=r, radius2=r if r2 is None else r2, depth=d)
    bmesh.ops.transform(bmr, matrix=Matrix.Translation(Vector((x, 0, 0))) @ Matrix.Rotation(math.pi / 2, 4, "Y"), verts=ret["verts"])
    bmr.normal_update(); uv_faces(bmr, faces_of(ret["verts"]), mat)
rcyl(0.34, 0.22, 0, "pneu"); rcyl(0.33, 0.235, 0, "pneu"); rcyl(0.22, 0.24, 0.002, "aro"); rcyl(0.06, 0.25, 0.004, "logo", seg=12)
for k in range(5):
    a = k * 2 * math.pi / 5
    ret = bmesh.ops.create_cube(bmr, size=1.0)
    bmesh.ops.transform(bmr, matrix=Matrix.Rotation(a, 4, "X") @ Matrix.Translation(Vector((0.125, 0, 0.12))) @ Matrix.Diagonal((0.01, 0.045, 0.18, 1)), verts=ret["verts"])
    bmr.normal_update(); uv_faces(bmr, faces_of(ret["verts"]), "preto")
roda = to_obj(bmr, "roda", NAMES)

# ======================================================== volante (centro na origem, aro no plano XY do jogo, virado para +z)
bmw = new_bm()
R0, t = 0.17, 0.022
N = 24
for k in range(N):
    a0, a1 = k * 2 * math.pi / N, (k + 1) * 2 * math.pi / N
    p0 = Vector((math.cos(a0) * R0, math.sin(a0) * R0, 0)); p1 = Vector((math.cos(a1) * R0, math.sin(a1) * R0, 0))
    d = p1 - p0; mid = (p0 + p1) / 2
    ret = bmesh.ops.create_cube(bmw, size=1.0)
    q = Vector((1, 0, 0)).rotation_difference(G(*d) - G(0, 0, 0))
    bmesh.ops.transform(bmw, matrix=Matrix.Translation(G(*mid)) @ q.to_matrix().to_4x4() @ Matrix.Diagonal((d.length * 1.05, t * 1.6, t * 1.6, 1)), verts=ret["verts"])
    bmw.normal_update(); uv_faces(bmw, faces_of(ret["verts"]), "volante")
for a in (0, math.pi, -math.pi / 2):     # raios: esquerda, direita, baixo
    ret = bmesh.ops.create_cube(bmw, size=1.0)
    c = Vector((math.cos(a) * R0 / 2, math.sin(a) * R0 / 2, -0.012))
    bmesh.ops.transform(bmw, matrix=Matrix.Translation(G(*c)) @ Matrix.Rotation(a, 4, "Y") @ Matrix.Diagonal((R0, 0.012, 0.03, 1)), verts=ret["verts"])
    bmw.normal_update(); uv_faces(bmw, faces_of(ret["verts"]), "volante")
ret = bmesh.ops.create_cone(bmw, cap_ends=True, segments=20, radius1=0.06, radius2=0.055, depth=0.05)
bmesh.ops.transform(bmw, matrix=Matrix.Translation(G(0, 0, -0.02)) @ Matrix.Rotation(math.pi / 2, 4, "X"), verts=ret["verts"]); bmw.normal_update(); uv_faces(bmw, faces_of(ret["verts"]), "volante")
ret = bmesh.ops.create_cone(bmw, cap_ends=True, segments=16, radius1=0.022, radius2=0.022, depth=0.006)
bmesh.ops.transform(bmw, matrix=Matrix.Translation(G(0, 0, 0.008)) @ Matrix.Rotation(math.pi / 2, 4, "X"), verts=ret["verts"]); bmw.normal_update(); uv_faces(bmw, faces_of(ret["verts"]), "logo")
ret = bmesh.ops.create_cube(bmw, size=1.0)       # marca do centro (topo), ajuda a ver o giro
bmesh.ops.transform(bmw, matrix=Matrix.Translation(G(0, R0, 0.004)) @ Matrix.Diagonal((0.02, 0.012, 0.04, 1)), verts=ret["verts"]); bmw.normal_update(); uv_faces(bmw, faces_of(ret["verts"]), "seta")
volante = to_obj(bmw, "volante", NAMES)

# ======================================================== sombra de contato (AO) na carroceria
bpy.context.view_layer.objects.active = corpo
for o in scene.objects: o.select_set(o == corpo)
me = corpo.data
lm = me.uv_layers.new(name="ao"); me.uv_layers.active = lm
bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.006, area_weight=0.0, scale_to_bounds=False)
bpy.ops.uv.pack_islands(margin=0.006, rotate=True)
bpy.ops.object.mode_set(mode="OBJECT")
me.uv_layers["UVMap"].active_render = True
world = bpy.data.worlds.new("ceu"); scene.world = world; world.light_settings.distance = 0.5
scene.render.engine = "CYCLES"; scene.cycles.device = "CPU"; scene.cycles.samples = AO_SAMPLES
img = bpy.data.images.new("carro_ao", AO_RES, AO_RES, float_buffer=True)
for m in me.materials:
    if not m: continue
    nt = m.node_tree; n = nt.nodes.new("ShaderNodeTexImage"); n.image = img; nt.nodes.active = n
vidros.hide_render = True; roda.hide_render = True; volante.hide_render = True
t0 = time.time()
bpy.ops.object.bake(type="AO", use_clear=True, uv_layer="ao", margin=6)
print(f"BAKE_OK {time.time() - t0:.0f}s")
img.filepath_raw = os.path.join(OUT, "carro_ao.exr"); img.file_format = "OPEN_EXR"; img.save()
for m in me.materials:
    if not m: continue
    nt = m.node_tree
    for n in [n for n in nt.nodes if n.type == "TEX_IMAGE"]: nt.nodes.remove(n)
vidros.hide_render = roda.hide_render = volante.hide_render = False

# ======================================================== exportar
for o in scene.objects: o.select_set(o.name in ("carro_corpo", "carro_vidros", "roda", "volante"))
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, "carro.glb"), export_format="GLB", use_selection=True,
                          export_texcoords=True, export_normals=True, export_materials="EXPORT", export_yup=True, export_apply=True)
print("EXPORT_OK", len(corpo.data.polygons), "faces no corpo")
