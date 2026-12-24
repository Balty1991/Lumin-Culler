# Rafale simulate din cadrele bune: aceeași poză, cu mâna mișcată, focalizare ratată, cadru întunecat. Aplicația le grupează și alege singură.
from PIL import Image, ImageFilter, ImageEnhance
S='@S@/'; import glob, os
os.makedirs('rafale', exist_ok=True)
def crop(im,k,dx,dy):
    w,h=im.size; cw,ch=int(w*k),int(h*k); x=int((w-cw)*dx); y=int((h-ch)*dy); return im.crop((x,y,x+cw,y+ch)).resize((w,h),Image.LANCZOS)
def motion(im,n):
    import numpy as np; a=np.asarray(im).astype('float32'); out=sum(np.roll(a,(i//4,i),(0,1)) for i in range(-n,n+1))/(2*n+1); return Image.fromarray(out.astype('uint8'))
for k in 'A1 A2 A3 A4'.split():
    im=Image.open(glob.glob(S+f'famt/{k}a*')[0]).convert('RGB'); m=max(im.size)/1600
    n=os.path.basename(glob.glob(S+f'famt/{k}a*')[0])[:-4]
    V={'b_miscata':crop(motion(im,int(13*m)),.975,.3,.5),'c_neclara':crop(im.filter(ImageFilter.GaussianBlur(5*m)),.98,.7,.6),'d_tremurata':ImageEnhance.Brightness(crop(motion(im.filter(ImageFilter.GaussianBlur(1.5*m)),int(6*m)),.97,.5,.35)).enhance(.8)}
    for v,i in V.items(): i.save(f'rafale/{k}{v}.jpg',quality=93)
    print(k,im.size)
