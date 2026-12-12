import bpy, numpy as np, sys, cv2
src, dst = sys.argv[1], sys.argv[2]
img = bpy.data.images.load(src); w,h = img.size
a = np.array(img.pixels[:],dtype=np.float32).reshape(h,w,4)[...,:3][::-1].copy()
used = (a.sum(-1)>1e-5).astype(np.float32)
# 1) tira o chuvisco: média ponderada só com pixels da mesma ilha (não mistura peças vizinhas)
def nconv(x,s):
    num=cv2.GaussianBlur(x*used[...,None],(0,0),s); den=cv2.GaussianBlur(used,(0,0),s)[...,None]
    return num/np.maximum(den,1e-6)
b = nconv(a,1.3)
b = cv2.bilateralFilter(b,7,0.35,3)          # suaviza mais onde a luz é parecida, preserva sombras marcadas
b = np.where(used[...,None]>0,b,nconv(b,3))  # preenche o fundo para não vazar preto nas bordas
L = b[used>0].mean(-1)
print('percentis 5/50/95/99:', np.percentile(L,[5,50,95,99]).round(3))
k = float(sys.argv[3]) if len(sys.argv)>3 else 0.6/np.percentile(L,50)   # exposição fixa opcional (áreas externas usam 0.55)
out = (1-np.exp(-b*k))**(1/1.6)
cv2.imwrite(dst,(np.clip(out,0,1)[...,::-1]*255+0.5).astype(np.uint8),[cv2.IMWRITE_JPEG_QUALITY,90])
print('k=%.3f salvo'%k)
