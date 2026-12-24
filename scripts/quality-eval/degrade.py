"""
Strică controlat poze clare: mișcare (6-40 px la latura de 1600, unghi oarecare), defocus, zgomot de
noapte, ceață, fundal topit, subiect mișcat, compresie de WhatsApp. În lumină liniară, ca în aparat.
Pragurile din src/core/qualityJudge.ts (softEdges) s-au ales pe ce iese de aici.

  .venv/bin/python -I scripts/quality-eval/degrade.py poze/ iesire/ [fete.json: {"nume": [[x,y,w,h], ...]}]
"""
import glob,os,numpy as np,cv2,json,sys,zlib
os.makedirs(sys.argv[2],exist_ok=True)
def srgb2lin(a): return (a/255.)**2.2
def lin2(a): return np.clip(a,0,1)**(1/2.2)*255
def mk(L,ang):
    n=int(L)*2+5; k=np.zeros((n,n),np.float32); c=n//2
    for t in np.linspace(-L/2,L/2,int(L*8)+1):
        x=c+t*np.cos(ang); y=c+t*np.sin(ang); x0=int(x);y0=int(y);fx=x-x0;fy=y-y0
        for dx,dy,w in((0,0,(1-fx)*(1-fy)),(1,0,fx*(1-fy)),(0,1,(1-fx)*fy),(1,1,fx*fy)): k[y0+dy,x0+dx]+=w
    return k/k.sum()
def disc(r):
    n=int(np.ceil(r))*2+3;c=n//2;yy,xx=np.mgrid[:n,:n];k=np.clip(r+.5-np.hypot(xx-c,yy-c),0,1).astype(np.float32);return k/k.sum()
def conv(lin,k): return cv2.filter2D(lin,-1,k,borderType=cv2.BORDER_REFLECT)
def noise(a8,s,rg): 
    n=rg.normal(0,s,a8.shape[:2])[...,None]+rg.normal(0,s*.6,a8.shape); return np.clip(a8+n,0,255)
faces=json.load(open(sys.argv[3])) if len(sys.argv)>3 else {}
def main():
  for f in sorted(glob.glob(sys.argv[1]+'/*.jpg')):
    b=os.path.basename(f)[:-4]; im=cv2.imread(f); H,W=im.shape[:2]; s=1600/max(H,W)
    if s<1: im=cv2.resize(im,(round(W*s),round(H*s)),interpolation=cv2.INTER_AREA)
    H,W=im.shape[:2]; u=max(H,W)/1600
    w=lambda n,a,q=88: cv2.imwrite(f'{sys.argv[2]}/{b}@{n}.jpg',np.clip(a,0,255).astype(np.uint8),[cv2.IMWRITE_JPEG_QUALITY,q])
    w('orig',im.astype(float))
    rg=np.random.default_rng(zlib.crc32(b.encode())); lin=srgb2lin(im.astype(np.float32)).astype(np.float32); ang=rg.uniform(0,np.pi)
    small=cv2.resize(im,(round(W*.8),round(H*.8)),interpolation=cv2.INTER_AREA); w('wa',small,55)
    for n,L in(('mot6',6),('mot12',12),('mot20',20),('mot40',40)): w(n,lin2(conv(lin,mk(L*u,ang))))
    for n,r in(('def2',2),('def4',4),('def8',8),('def14',14)): w(n,lin2(conv(lin,disc(r*u))))
    m=lin2(conv(lin,mk(20*u,ang))); w('mot20wa',cv2.resize(m.astype(np.float32),(round(W*.8),round(H*.8)),interpolation=cv2.INTER_AREA),50)
    d=lin2(lin*.12); w('nightnoise',noise(d,7,rg)); w('noise',noise(im.astype(float),9,rg))
    w('nightmot',noise(lin2(conv(lin,mk(24*u,ang))*.12),7,rg))
    w('fog',im*.4+.6*215)
    # subiect / fundal
    fb=faces.get(b,[]); mask=np.zeros((H,W),np.float32)
    if fb:
        for x,y,ww,hh in fb: cv2.ellipse(mask,(int((x+ww/2)*W),int((y+hh*.6)*H)),(int(ww*W*.85)+2,int(hh*H*.95)+2),0,0,360,1,-1); 
        for x,y,ww,hh in fb: cv2.rectangle(mask,(int((x-ww*.6)*W),int((y+hh*1.0)*H)),(int((x+ww*1.6)*W),int((y+hh*3)*H)),1,-1)
    else: mask[int(H*.3):int(H*.7),int(W*.32):int(W*.68)]=1
    mask=cv2.GaussianBlur(mask,(0,0),6*u)[...,None]
    bl=conv(lin,disc(14*u)); w('bokeh',lin2(lin*mask+bl*(1-mask)))
    sm=conv(lin,mk(24*u,ang)); w('submot',lin2(sm*mask+lin*(1-mask)))
if __name__=='__main__': main()
