import bpy, numpy as np, sys, cv2
src,dst=sys.argv[1],sys.argv[2]
img=bpy.data.images.load(src); w,h=img.size
a=np.array(img.pixels[:],dtype=np.float32).reshape(h,w,4)[...,0][::-1].copy()
used=(a>1e-5).astype(np.float32)
num=cv2.GaussianBlur(a*used,(0,0),1.2); den=cv2.GaussianBlur(used,(0,0),1.2); b=num/np.maximum(den,1e-6)
b=np.where(used>0,b,1.0)
b=np.clip(0.35+0.65*b,0,1)   # AO suave: nunca escurece mais que 65%
cv2.imwrite(dst,(b*255+0.5).astype(np.uint8),[cv2.IMWRITE_JPEG_QUALITY,90]); print('ok',b.mean())
