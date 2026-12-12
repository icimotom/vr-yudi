"""
Cidade do Laboratório VR (VR Yudi), versão 6: a ilha.
- Rua do quarteirão (mesma de antes: centro a 25 m, 7 m de largura) com calçadas e meio-fio
- Anel externo: estrada de 12 m em curva suave (superelipse), ~500 m de volta
- 3 avenidas de 10 m ligando o quarteirão ao anel (norte, leste, oeste)
- Prédios com térreo de lojas, toldos, cornija, platibanda e caixas no telhado
- Ilha gramada, praia, farol, píer, coqueiros e pedras (o mar e o horizonte são desenhados pelo jogo)
Coordenadas do jogo (x, y, z) -> Blender (x, -z, y). Metros, escala 1:1.
Saída: cidade.glb + cidade_chao_luz.exr + cidade_predios_luz.exr + cidade.json
Uso:  blender -b -P cidade_vr_yudi.py -- <pasta>
"""
import bpy, bmesh, math, sys, os, time, json, random
from mathutils import Vector, Matrix

OUT = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else os.path.join(os.path.dirname(bpy.data.filepath or "."), "saida")
os.makedirs(OUT, exist_ok=True)
LM_RES = int(os.environ.get("LM_RES", "2048")); SAMPLES = int(os.environ.get("LM_SAMPLES", "32"))
rnd = random.Random(2026)

def G(x, y, z): return Vector((x, -z, y))
def lin(h):
    c = [((h >> s) & 255) / 255 for s in (16, 8, 0)]
    return tuple(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

# ------------------------------------------------------------------ materiais
# nome: (cor sRGB para a luz rebatida, azulejo u, azulejo v)
MATS = {
    "grama": (0x6a9a52, 7, 7), "asfalto": (0x3b3e44, 5, 5), "calcada": (0xaaa89f, 1.1, 1.1), "meiofio": (0xb9b6ad, 1, 1),
    "areia": (0xe3d3a4, 4, 4), "areia_molhada": (0xb9a676, 4, 4), "pedra": (0x8d877c, 1, 1), "rocha": (0x7c7a74, 1, 1),
    "linha": (0xf4f4ee, 1, 1), "amarela": (0xf2c230, 1, 1),
    "fachada0": (0xd9cbb5, 3, 3.2), "fachada1": (0xb8c4cc, 3, 3.2), "fachada2": (0xc79a7a, 3, 3.2), "fachada3": (0x9fb0a0, 3, 3.2), "fachada4": (0xe3d9c6, 3, 3.2),
    "loja": (0x8a8f96, 6, 4), "cornija": (0xe8e2d6, 1, 1), "telhado": (0x55524d, 1, 1), "caixa": (0x9aa0a6, 1, 1),
    "toldo1": (0xc0392b, 1, 1), "toldo2": (0x2a7ab0, 1, 1), "toldo3": (0x2e8b57, 1, 1), "toldo4": (0xe0a030, 1, 1),
    "farol_branco": (0xf2f0ea, 1, 1), "farol_vermelho": (0xc0392b, 1, 1), "lampada": (0xfff1c4, 1, 1), "ferro": (0x2e3236, 1, 1),
    "madeira": (0x8a6a44, 1.5, 1.5), "coqueiro": (0x7a5a3a, 1, 1), "folha": (0x3f8a3a, 1, 1), "placa_info": (0x2a5c8a, 1, 1),
}
NAMES = list(MATS)
for n, (h, _, _) in MATS.items():
    M = bpy.data.materials.new(n); M.use_nodes = True
    b = M.node_tree.nodes["Principled BSDF"]; b.inputs["Base Color"].default_value = (*lin(h), 1); b.inputs["Roughness"].default_value = 0.9
    if n == "lampada":
        b.inputs["Emission Color"].default_value = (1, 0.92, 0.7, 1); b.inputs["Emission Strength"].default_value = 2.0

class Mesh:
    def __init__(s, name):
        s.name = name; s.bm = bmesh.new(); s.uv = s.bm.loops.layers.uv.new("UVMap")
    def uv_faces(s, faces, mat, v0=0.0):
        _, tu, tv = MATS[mat]
        for f in faces:
            f.material_index = NAMES.index(mat)
            n = f.normal; ax = max(range(3), key=lambda i: abs(n[i]))
            for l in f.loops:
                p = l.vert.co
                if ax == 2: l[s.uv].uv = (p.x / tu, p.y / tv)                       # chão/teto
                elif ax == 0: l[s.uv].uv = ((p.y if n[0] < 0 else -p.y) / tu, (p.z - v0) / tv)
                else: l[s.uv].uv = ((-p.x if n[1] < 0 else p.x) / tu, (p.z - v0) / tv)
    def new(s, before): return [f for f in s.bm.faces if f not in before]
    def box(s, w, h, d, x, y, z, mat, ry=0.0, v0=0.0):
        before = set(s.bm.faces); ret = bmesh.ops.create_cube(s.bm, size=1.0)
        bmesh.ops.transform(s.bm, matrix=Matrix.Translation(G(x, y, z)) @ Matrix.Rotation(ry, 4, "Z") @ Matrix.Diagonal((w, d, h, 1)), verts=ret["verts"])
        s.bm.normal_update(); fs = s.new(before); s.uv_faces(fs, mat, v0); return fs
    def cyl(s, r, h, x, y, z, mat, seg=16, r2=None):
        before = set(s.bm.faces)
        ret = bmesh.ops.create_cone(s.bm, cap_ends=True, segments=seg, radius1=r, radius2=r if r2 is None else r2, depth=h)
        bmesh.ops.translate(s.bm, vec=G(x, y, z), verts=ret["verts"]); s.bm.normal_update(); fs = s.new(before); s.uv_faces(fs, mat); return fs
    def sphere(s, r, x, y, z, mat, sy=1.0, sub=1, sx=1.0):
        before = set(s.bm.faces); ret = bmesh.ops.create_icosphere(s.bm, subdivisions=sub, radius=r)
        bmesh.ops.transform(s.bm, matrix=Matrix.Translation(G(x, y, z)) @ Matrix.Diagonal((sx, sx, sy, 1)), verts=ret["verts"])
        s.bm.normal_update(); fs = s.new(before); s.uv_faces(fs, mat); return fs
    def quad(s, pts, mat):
        before = set(s.bm.faces); s.bm.faces.new([s.bm.verts.new(G(*p)) for p in pts]); s.bm.normal_update()
        fs = s.new(before); s.uv_faces(fs, mat); return fs
    def strip(s, L, R, y, mat):
        """faixa entre duas listas de pontos (x, z), a altura y"""
        before = set(s.bm.faces)
        lv = [s.bm.verts.new(G(p[0], y, p[1])) for p in L]; rv = [s.bm.verts.new(G(p[0], y, p[1])) for p in R]
        for i in range(len(L) - 1):
            f = s.bm.faces.new([lv[i], rv[i], rv[i + 1], lv[i + 1]])
        fs = s.new(before)
        for f in fs:
            f.normal_update()
            if f.normal.z < 0: f.normal_flip()
        s.uv_faces(fs, mat); return fs
    def to_obj(s):
        bmesh.ops.remove_doubles(s.bm, verts=s.bm.verts, dist=1e-5)
        me = bpy.data.meshes.new(s.name); s.bm.to_mesh(me); s.bm.free()
        for n in NAMES: me.materials.append(bpy.data.materials[n])
        o = bpy.data.objects.new(s.name, me); scene.collection.objects.link(o); return o

CH = Mesh("cidade_chao")
PR = [Mesh("predios_0"), Mesh("predios_1"), Mesh("predios_2")]   # níveis de densidade do jogo
COL = []; BUILD = []

# ------------------------------------------------------------------ formas
def superellipse(a, n=4, N=480):
    """pontos (x, z) de |x/a|^n + |z/a|^n = 1, reamostrados por comprimento"""
    raw = []
    for k in range(N * 4):
        t = 2 * math.pi * k / (N * 4); c, s_ = math.cos(t), math.sin(t)
        raw.append((a * math.copysign(abs(c) ** (2 / n), c), a * math.copysign(abs(s_) ** (2 / n), s_)))
    raw.append(raw[0])
    L = [0.0]
    for i in range(1, len(raw)): L.append(L[-1] + math.dist(raw[i], raw[i - 1]))
    total = L[-1]; out = []; j = 0
    for k in range(N):
        d = total * k / N
        while L[j + 1] < d: j += 1
        f = (d - L[j]) / (L[j + 1] - L[j]); p, q = raw[j], raw[j + 1]
        out.append((p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f))
    return out, total
def offset(pts, d):
    """desloca a curva fechada pela normal (positivo = para fora)"""
    n = len(pts); out = []
    for i in range(n):
        a, b = pts[i - 1], pts[(i + 1) % n]; tx, tz = b[0] - a[0], b[1] - a[1]; l = math.hypot(tx, tz)
        nx, nz = tz / l, -tx / l
        p = pts[i]
        if nx * p[0] + nz * p[1] < 0: nx, nz = -nx, -nz
        out.append((p[0] + nx * d, p[1] + nz * d))
    return out
close = lambda P: P + [P[0]]

# ------------------------------------------------------------------ ilha: grama, praia, fundo de areia
LAWN_A, SAND_A = 100.0, 108.0
lawn, _ = superellipse(LAWN_A, N=240)
before = set(CH.bm.faces)
c = CH.bm.verts.new(G(0, 0, 0)); ring = [CH.bm.verts.new(G(p[0], 0, p[1])) for p in lawn]
for i in range(len(ring)): CH.bm.faces.new([c, ring[i], ring[(i + 1) % len(ring)]])
fs = CH.new(before)
for f in fs:
    f.normal_update()
    if f.normal.z < 0: f.normal_flip()
CH.uv_faces(fs, "grama")
CH.strip(close(lawn), close(offset(lawn, 3.0)), 0.0, "areia")
def slope(a_in, a_out, y_in, y_out, mat):
    A, B = close(lawn), None
    pin, pout = close(offset(lawn, a_in)), close(offset(lawn, a_out))
    before = set(CH.bm.faces)
    lv = [CH.bm.verts.new(G(p[0], y_in, p[1])) for p in pin]; rv = [CH.bm.verts.new(G(p[0], y_out, p[1])) for p in pout]
    for i in range(len(pin) - 1): CH.bm.faces.new([lv[i], rv[i], rv[i + 1], lv[i + 1]])
    fs = CH.new(before)
    for f in fs:
        f.normal_update()
        if f.normal.z < 0: f.normal_flip()
    CH.uv_faces(fs, mat)
slope(3.0, 9.0, 0.0, -0.55, "areia")
slope(9.0, 20.0, -0.55, -2.2, "areia_molhada")

# ------------------------------------------------------------------ rua do quarteirão (igual ao jogo de antes)
R, RW, SW = 25.0, 7.0, 2.2
RL = R + RW / 2
def rect(x0, x1, z0, z1, y, mat, th=0.0):
    if th > 0: return CH.box(x1 - x0, th, z1 - z0, (x0 + x1) / 2, y - th / 2, (z0 + z1) / 2, mat)
    fs = CH.quad([(x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1)], mat)
    for f in fs:
        if f.normal.z < 0: f.normal_flip()
    return fs
for s in (-1, 1):
    rect(-RL, RL, s * R - RW / 2, s * R + RW / 2, 0.03, "asfalto")
    rect(s * R - RW / 2, s * R + RW / 2, -R + RW / 2, R - RW / 2, 0.03, "asfalto")
    # calçadas (dentro e fora) com meio-fio
    # calçada de fora, com abertura onde as avenidas passam (norte, leste e oeste)
    gap = 5.0
    if s < 0:   # norte
        rect(-(RL + SW), -gap, s * RL, s * (RL + SW), 0.15, "calcada", th=0.15); rect(gap, RL + SW, s * RL, s * (RL + SW), 0.15, "calcada", th=0.15)
    else:
        rect(-(RL + SW), RL + SW, s * (RL), s * (RL + SW), 0.15, "calcada", th=0.15)
    rect(s * RL, s * (RL + SW), -RL, -gap, 0.15, "calcada", th=0.15); rect(s * RL, s * (RL + SW), gap, RL, 0.15, "calcada", th=0.15)
    rect(s * RL, s * (RL + SW), -gap, gap, 0.04, "asfalto")
    if s < 0: rect(-gap, gap, s * RL, s * (RL + SW), 0.04, "asfalto")
    rect(-(R - RW / 2), R - RW / 2, s * (R - RW / 2 - SW), s * (R - RW / 2), 0.15, "calcada", th=0.15)
    rect(s * (R - RW / 2 - SW), s * (R - RW / 2), -(R - RW / 2 - SW), R - RW / 2 - SW, 0.15, "calcada", th=0.15)
for t in [x * 4 for x in range(-5, 6)]:
    for s in (-1, 1):
        rect(t - 1, t + 1, s * R - 0.08, s * R + 0.08, 0.036, "linha"); rect(s * R - 0.08, s * R + 0.08, t - 1, t + 1, 0.036, "linha")

# ------------------------------------------------------------------ anel externo (estrada larga em curva)
LOOP_A, LW = 76.0, 12.0
loop, loop_len = superellipse(LOOP_A, N=360)
CH.strip(close(offset(loop, -LW / 2)), close(offset(loop, LW / 2)), 0.04, "asfalto")
CH.strip(close(offset(loop, LW / 2)), close(offset(loop, LW / 2 + 1.5)), 0.035, "calcada")
CH.strip(close(offset(loop, -LW / 2 - 1.5)), close(offset(loop, -LW / 2)), 0.035, "calcada")
for e in (-LW / 2 + 0.35, LW / 2 - 0.35):
    CH.strip(close(offset(loop, e - 0.08)), close(offset(loop, e + 0.08)), 0.046, "linha")
# faixa central amarela tracejada (3 m pinta, 3 m vazio)
step = loop_len / len(loop)
for i in range(len(loop)):
    if int(i * step / 3.0) % 2: continue
    a, b = loop[i], loop[(i + 1) % len(loop)]
    L1, R1 = offset([a, b, loop[(i + 2) % len(loop)]], -0.08), offset([a, b, loop[(i + 2) % len(loop)]], 0.08)
    CH.strip(L1[:2], R1[:2], 0.047, "amarela")

# ------------------------------------------------------------------ avenidas (norte, leste, oeste)
AW = 10.0
AV0, AV1 = RL + SW, LOOP_A - LW / 2 + 1.0
for (axis, s) in (("z", -1), ("x", 1), ("x", -1)):
    if axis == "z":
        rect(-AW / 2, AW / 2, s * AV1, s * AV0, 0.038, "asfalto")
        for e in (-AW / 2, AW / 2):
            rect(e - (1.8 if e < 0 else 0), e + (1.8 if e > 0 else 0), s * AV1, s * AV0, 0.15, "calcada", th=0.15)
        for k in range(int((AV1 - AV0) / 6)):
            z0 = s * (AV0 + 1 + k * 6); rect(-0.08, 0.08, z0, z0 + s * 3, 0.047, "amarela")
    else:
        rect(s * AV0, s * AV1, -AW / 2, AW / 2, 0.038, "asfalto")
        for e in (-AW / 2, AW / 2):
            rect(s * AV0, s * AV1, e - (1.8 if e < 0 else 0), e + (1.8 if e > 0 else 0), 0.15, "calcada", th=0.15)
        for k in range(int((AV1 - AV0) / 6)):
            x0 = s * (AV0 + 1 + k * 6); rect(x0, x0 + s * 3, -0.08, 0.08, 0.047, "amarela")

# ------------------------------------------------------------------ prédios
FACES = ["fachada0", "fachada1", "fachada2", "fachada3", "fachada4"]
TOLDOS = ["toldo1", "toldo2", "toldo3", "toldo4"]
def building(cx, cz, w, d, floors, tier, front):
    """front: lado da fachada principal ('+x','-x','+z','-z'), onde ficam os toldos"""
    M = PR[tier]; H0 = 4.0; H = H0 + floors * 3.2
    fac = rnd.choice(FACES)
    M.box(w, H0, d, cx, H0 / 2, cz, "loja")                         # térreo: vitrines
    M.box(w + 0.12, 0.3, d + 0.12, cx, H0 + 0.15, cz, "cornija")     # faixa sobre as lojas
    M.box(w, H - H0 - 0.3, d, cx, H0 + 0.3 + (H - H0 - 0.3) / 2, cz, fac, v0=H0 + 0.3)
    M.box(w + 0.35, 0.4, d + 0.35, cx, H + 0.2, cz, "cornija")       # cornija
    M.box(w - 0.3, 0.02, d - 0.3, cx, H + 0.41, cz, "telhado")
    for (ox, oz, ww, dd) in ((0, d / 2 - 0.1, w, 0.2), (0, -d / 2 + 0.1, w, 0.2), (w / 2 - 0.1, 0, 0.2, d), (-w / 2 + 0.1, 0, 0.2, d)):
        M.box(ww, 0.8, dd, cx + ox, H + 0.8, cz + oz, "cornija")     # platibanda
    # coisas no telhado: caixa d'água e máquinas
    M.box(min(3, w * 0.3), 2.0, min(3, d * 0.3), cx + w * 0.18, H + 1.4, cz - d * 0.15, "caixa")
    for k in range(rnd.randint(1, 3)):
        M.box(1.0, 0.7, 0.8, cx - w * 0.25 + k * 1.3, H + 0.75, cz + d * 0.2, "caixa")
    if front:
        t = rnd.choice(TOLDOS)
        if front in ("+z", "-z"):
            s = 1 if front == "+z" else -1
            for k in range(max(1, int(w // 4))):
                x = cx - w / 2 + 2 + k * 4
                if x > cx + w / 2 - 1.5: break
                M.box(3.0, 0.08, 1.3, x, 3.25, cz + s * (d / 2 + 0.6), t)
        else:
            s = 1 if front == "+x" else -1
            for k in range(max(1, int(d // 4))):
                z = cz - d / 2 + 2 + k * 4
                if z > cz + d / 2 - 1.5: break
                M.box(1.3, 0.08, 3.0, cx + s * (w / 2 + 0.6), 3.25, z, t)
    COL.append([round(cx - w / 2, 3), round(cx + w / 2, 3), round(cz - d / 2, 3), round(cz + d / 2, 3), tier])
    BUILD.append([round(cx, 2), round(cz, 2), round(w, 2), round(d, 2), round(H, 2), tier])
near = RL + SW + 1.2
for side in ("N", "S", "E", "W"):
    for k, t in enumerate(range(-44, 45, 12)):
        if abs(t) < 11: continue      # passagem das avenidas (norte, leste, oeste) e, no sul, a casa
        w = 9 + rnd.random() * 2.5; d = 8 + rnd.random() * 4; fl = rnd.choice([2, 2, 3, 3, 4, 5, 6, 7])
        dist = near + d / 2; tier = 1 if k % 2 else 0
        front = {"N": "+z", "S": "-z", "E": "-x", "W": "+x"}[side]
        if side == "N": building(t, -dist, w, d, fl, tier, front)
        if side == "S": building(t, dist, w, d, fl, tier, front)
        if side == "E": building(dist, t, d, w, fl, tier, front)
        if side == "W": building(-dist, t, d, w, fl, tier, front)
        d2 = 10; far = near + 15 + d2 / 2; fl2 = rnd.choice([3, 4, 5, 6, 8, 10, 12])
        if side == "N": building(t, -far, w, d2, fl2, 2, None)
        if side == "S": building(t, far, w, d2, fl2, 2, None)
        if side == "E": building(far, t, d2, w, fl2, 2, None)
        if side == "W": building(-far, t, d2, w, fl2, 2, None)

# ------------------------------------------------------------------ postes do anel, farol, píer, coqueiros, pedras
for i in range(0, len(loop), 12):
    x, z = offset([loop[i - 1], loop[i], loop[(i + 1) % len(loop)]], LW / 2 + 0.9)[1]
    CH.cyl(0.07, 6.0, x, 3.0, z, "ferro", seg=8)
    dx, dz = loop[i][0] - x, loop[i][1] - z; l = math.hypot(dx, dz)
    CH.box(0.12, 0.08, 1.6, x + dx / l * 0.8, 6.0, z + dz / l * 0.8, "ferro", ry=math.atan2(dx, -dz))
    CH.box(0.5, 0.12, 0.3, x + dx / l * 1.5, 5.92, z + dz / l * 1.5, "lampada", ry=math.atan2(dx, -dz))
    COL.append([round(x - 0.12, 3), round(x + 0.12, 3), round(z - 0.12, 3), round(z + 0.12, 3), -1])
# farol no canto nordeste
FX, FZ = 82.0, -82.0
CH.cyl(3.2, 1.2, FX, 0.6, FZ, "rocha", seg=14)
for k in range(6):
    CH.cyl(1.55 - k * 0.12, 2.2, FX, 1.2 + 1.1 + k * 2.2, FZ, "farol_branco" if k % 2 == 0 else "farol_vermelho", seg=20, r2=1.55 - (k + 1) * 0.12)
CH.cyl(1.2, 0.3, FX, 14.55, FZ, "ferro", seg=20); CH.cyl(0.8, 1.6, FX, 15.5, FZ, "lampada", seg=16); CH.cyl(1.0, 1.0, FX, 16.8, FZ, "farol_vermelho", seg=16, r2=0.15)
COL.append([FX - 3.2, FX + 3.2, FZ - 3.2, FZ + 3.2, -1])
# píer ao sul (sai da praia para o mar)
PX0, PX1 = 18.0, 22.0
for k in range(14):
    z = 98 + k * 2.0
    CH.box(PX1 - PX0, 0.12, 1.9, (PX0 + PX1) / 2, 0.55, z + 1, "madeira")
    for x in (PX0 + 0.2, PX1 - 0.2): CH.cyl(0.12, 3.0, x, -0.9, z + 0.2, "coqueiro", seg=8)
for x in (PX0 + 0.1, PX1 - 0.1):
    CH.box(0.1, 0.9, 28, x, 1.05, 112, "madeira")
# coqueiros na praia
for k in range(16):
    a = rnd.uniform(0, 2 * math.pi); p = superellipse(LAWN_A + 1.6, N=4)[0]
    t = 2 * math.pi * rnd.random(); c, s_ = math.cos(t), math.sin(t)
    x, z = (LAWN_A + 1.5) * math.copysign(abs(c) ** 0.5, c), (LAWN_A + 1.5) * math.copysign(abs(s_) ** 0.5, s_)
    if abs(x - 20) < 6 and z > 80: continue
    if math.hypot(x - FX, z - FZ) < 10: continue
    lean = rnd.uniform(-0.25, 0.25); h = rnd.uniform(6, 8)
    for j in range(6):
        CH.cyl(0.22 - j * 0.02, h / 6, x + lean * j, (j + 0.5) * h / 6, z, "coqueiro", seg=7, r2=0.2 - j * 0.02)
    top = (x + lean * 6, h, z)
    for f in range(7):
        b = 2 * math.pi * f / 7 + rnd.random() * 0.3
        tip = (top[0] + math.cos(b) * 3.0, top[1] - 1.1, top[2] + math.sin(b) * 3.0)
        side = (-math.sin(b) * 0.5, 0, math.cos(b) * 0.5)
        CH.quad([(top[0] + side[0], top[1], top[2] + side[2]), (top[0] - side[0], top[1], top[2] - side[2]), (tip[0], tip[1], tip[2]), (tip[0] + side[0] * 0.2, tip[1] + 0.3, tip[2] + side[2] * 0.2)], "folha")
        CH.quad([(top[0] - side[0], top[1], top[2] - side[2]), (top[0] + side[0], top[1], top[2] + side[2]), (tip[0] + side[0] * 0.2, tip[1] + 0.3, tip[2] + side[2] * 0.2), (tip[0], tip[1], tip[2])], "folha")
    CH.sphere(0.5, *top, "coqueiro", sy=0.7)
# pedras na beira da água
for k in range(40):
    t = 2 * math.pi * rnd.random(); c, s_ = math.cos(t), math.sin(t); A = LAWN_A + rnd.uniform(6, 11)
    x, z = A * math.copysign(abs(c) ** 0.5, c), A * math.copysign(abs(s_) ** 0.5, s_)
    if abs(x - 20) < 6 and z > 80: continue
    r = rnd.uniform(0.6, 1.8); CH.sphere(r, x, -0.4, z, "rocha", sy=0.55, sub=1, sx=rnd.uniform(0.8, 1.3))
# placa de boas-vindas na avenida norte
CH.box(0.12, 2.0, 0.12, -6.3, 1.0, -40, "ferro"); CH.box(0.12, 2.0, 0.12, -6.3 + 2.6, 1.0, -40, "ferro")
CH.box(2.9, 1.2, 0.08, -5.0, 2.4, -40, "placa_info")

objs = [CH.to_obj()] + [m.to_obj() for m in PR]
chao, predios = objs[0], objs[1:]

# ------------------------------------------------------------------ luz pré-calculada (2 mapas: chão e prédios)
world = bpy.data.worlds.new("ceu"); scene.world = world; world.use_nodes = True
bg = world.node_tree.nodes["Background"]; bg.inputs["Color"].default_value = (0.62, 0.76, 0.95, 1); bg.inputs["Strength"].default_value = 1.4
sd = bpy.data.lights.new("sol", "SUN"); sd.energy = 4.0; sd.angle = math.radians(2.5); sd.color = (1.0, 0.95, 0.86)
sun = bpy.data.objects.new("sol", sd); scene.collection.objects.link(sun)
sun.rotation_euler = Vector((-24, 30, -50)).normalized().to_track_quat("-Z", "Y").to_euler()
scene.render.engine = "CYCLES"; scene.cycles.device = "CPU"; scene.cycles.samples = SAMPLES
scene.cycles.max_bounces = 3; scene.cycles.diffuse_bounces = 2
# casa (só para fazer sombra na rua)
cs = Mesh("casa_sombra"); cs.box(14, 5.5, 12, 0, 2.75, 39, "telhado"); casa_s = cs.to_obj()

def uv_lightmap(objs_):
    for o in scene.objects: o.select_set(o in objs_)
    bpy.context.view_layer.objects.active = objs_[0]
    for o in objs_:
        o.data.uv_layers.new(name="lightmap"); o.data.uv_layers.active = o.data.uv_layers["lightmap"]
    bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.002, area_weight=0.0, scale_to_bounds=False)
    bpy.ops.uv.pack_islands(margin=0.002, rotate=True)       # todos os objetos dividem o mesmo mapa
    bpy.ops.object.mode_set(mode="OBJECT")
    for o in objs_: o.data.uv_layers["UVMap"].active_render = True
def bake(objs_, name):
    img = bpy.data.images.new(name, LM_RES, LM_RES, float_buffer=True)
    for o in objs_:
        for m in o.data.materials:
            nt = m.node_tree
            for n in [n for n in nt.nodes if n.type == "TEX_IMAGE"]: nt.nodes.remove(n)
            n = nt.nodes.new("ShaderNodeTexImage"); n.image = img; nt.nodes.active = n
    for o in scene.objects: o.select_set(o in objs_)
    bpy.context.view_layer.objects.active = objs_[0]
    t0 = time.time()
    bpy.ops.object.bake(type="DIFFUSE", pass_filter={"DIRECT", "INDIRECT"}, use_clear=True, uv_layer="lightmap", margin=4)
    print(f"BAKE_OK {name} {time.time() - t0:.0f}s")
    img.filepath_raw = os.path.join(OUT, name + ".exr"); img.file_format = "OPEN_EXR"; img.save()
uv_lightmap([chao]); uv_lightmap(predios)
bake([chao], "cidade_chao_luz")
bake(predios, "cidade_predios_luz")
for o in [chao] + predios:
    for m in o.data.materials:
        nt = m.node_tree
        for n in [n for n in nt.nodes if n.type == "TEX_IMAGE"]: nt.nodes.remove(n)

# ------------------------------------------------------------------ exportar
for o in scene.objects: o.select_set(o in [chao] + predios)
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, "cidade.glb"), export_format="GLB", use_selection=True,
                          export_texcoords=True, export_normals=True, export_materials="EXPORT", export_yup=True, export_apply=True)
json.dump({"versao": 6, "colisoes": COL, "predios": BUILD, "ilha_a": LAWN_A, "anel_a": LOOP_A, "anel_largura": LW,
           "anel": [[round(p[0], 2), round(p[1], 2)] for p in loop[::4]], "anel_comprimento": round(loop_len, 1),
           "avenidas": {"largura": AW, "de": AV0, "ate": AV1}}, open(os.path.join(OUT, "cidade.json"), "w"), ensure_ascii=False)
tri = sum(len(o.data.polygons) for o in [chao] + predios)
print("EXPORT_OK", tri, "faces", len(BUILD), "prédios", round(loop_len), "m de anel")
