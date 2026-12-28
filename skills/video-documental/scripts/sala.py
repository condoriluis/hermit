"""sala.py — la sala de la mirada `proyector` (components/miradas.py), dibujada con ruido y luz: pared de yeso, suelo que
refleja la pantalla y sillas de espaldas. Lo que deja está en `assets/miradas/`; se corre solo si cambia el dibujo o la placa.

    python -I -B -X utf8 <skill>/scripts/sala.py <skill>/assets/miradas
"""
import sys

import cv2
import numpy as np

rng=np.random.default_rng(7)
def ruido(h,w,escalas):
    f=np.zeros((h,w),np.float32)
    for e,k in escalas:
        f+=k*cv2.resize(rng.standard_normal((max(2,h//e+2),max(2,w//e+2))).astype(np.float32),(w,h),interpolation=cv2.INTER_CUBIC)
    return f
def sala(v):
    W,H=(1080,1920) if v else (1920,1080)
    pw,ph=(980,1120) if v else (1320,800); cx,cy=(W//2,860) if v else (W//2,470)
    suelo=1560 if v else 948
    y,x=np.mgrid[0:H,0:W].astype(np.float32)
    # el relieve del yeso, iluminado de lado
    r=ruido(H,W,((3,.35),(9,.6),(28,.9),(90,1.2)))
    gx=cv2.Sobel(r,cv2.CV_32F,1,0,ksize=5)+.6*cv2.Sobel(r,cv2.CV_32F,0,1,ksize=5); gx/=gx.std()
    dx=np.maximum(abs(x-cx)-pw/2,0); dy=np.maximum(abs(y-cy)-ph/2,0); d=np.hypot(dx,dy)
    halo=.20*np.exp(-d/150)+.09*np.exp(-d/520)
    dentro=np.clip(1-d/5,0,1)
    centro=1-.16*(((x-cx)/(pw/2))**2+((y-cy)/(ph/2))**2)/2
    luz=.035+halo*(1-dentro)+dentro*centro*.97
    pared=luz*(1+.045*gx*(1-.62*dentro))*(1+.05*ruido(H,W,((160,1),))*(1-dentro))
    col=np.stack([pared*c for c in ((.70,.80,1.0))],-1)           # BGR cálido fuera
    col=col*(1-dentro[...,None])+np.stack([pared*c for c in (.90,.965,1.0)],-1)*dentro[...,None]
    # el suelo de madera: refleja la pantalla, borroso y con vetas
    n=H-suelo
    ref=col[suelo-n*2:suelo][::-1]; ref=cv2.resize(ref,(W,n)); ref=cv2.GaussianBlur(ref,(0,0),sigmaX=26,sigmaY=60)
    t=np.linspace(0,1,n)[:,None]
    prof=1/(t*.9+.16)
    tabla=((np.arange(W)[None]-cx)*prof/ (260 if v else 330)+100)
    junta=np.clip(abs((tabla%1)-.5)*2*18-16.4,0,1)
    veta=cv2.resize(rng.standard_normal((n//3+1,W//40+1)).astype(np.float32),(W,n),interpolation=cv2.INTER_CUBIC)
    s=ref*np.array([.50,.62,.86])*.42*(.95-.35*t[...,None])*(1+.10*veta[...,None])*(1-.6*junta[...,None])+.012
    col[suelo:]=s
    zoc=26 if v else 18
    col[suelo-zoc:suelo]=col[suelo-zoc:suelo]*np.linspace(.5,.28,zoc)[:,None,None]
    col[suelo-zoc-2:suelo-zoc]*=1.5
    im=np.clip(col,0,1)**(1/1.5)
    im+=rng.normal(0,.006,im.shape)
    return np.clip(im*255,0,255).astype(np.uint8)
def sillas(v):
    """Dos o tres filas de respaldos, en sombra, con el filo de luz de la pantalla."""
    W,H=(1080,1920) if v else (1920,1080)
    E=2; a=np.zeros((H*E,W*E),np.float32); filo=np.zeros_like(a)
    filas=((1640,250,1.0,0),(1800,360,1.0,.5)) if v else ((985,190,1.0,0),(1062,270,1.0,.5))
    for y0,an,k,of in filas:
        m=np.zeros_like(a)
        n=int(W/an)+3
        for j in range(-1,n):
            x=(j+of)*an+an*.12; w=an*.76; h=an*.78
            p=[(x+w*.05,y0+h),(x+w*.0,y0+h*.25)]
            for q in np.linspace(0,np.pi,24): p.append((x+w/2-np.cos(q)*w/2, y0+h*.20-np.sin(q)*h*.20))
            p+= [(x+w,y0+h*.25),(x+w*.95,y0+h),(x+w*.9,H+40),(x+w*.1,H+40)]
            cv2.fillPoly(m,[np.int32(np.array(p)*E)],1.0,cv2.LINE_AA)
        m=cv2.GaussianBlur(m,(0,0),2.2*E)
        arriba=np.clip(m-np.roll(m,int(5*E),0),0,1)
        filo=np.maximum(filo*(1-m),arriba); a=np.maximum(a,m)
    a=cv2.resize(a,(W,H),interpolation=cv2.INTER_AREA); filo=cv2.resize(filo,(W,H),interpolation=cv2.INTER_AREA)
    c=np.stack([.03+filo*.42*.62,.03+filo*.42*.80,.04+filo*.42],-1)
    return (np.dstack([np.clip(c,0,1),a*.985])*255).astype(np.uint8)
if __name__=='__main__':
    d=sys.argv[1]
    for v,n in ((True,'v'),(False,'h')):
        cv2.imwrite(f'{d}/sala-{n}.jpg',sala(v),[cv2.IMWRITE_JPEG_QUALITY,88])
        cv2.imwrite(f'{d}/sillas-{n}.webp',np.ascontiguousarray(sillas(v)),[cv2.IMWRITE_WEBP_QUALITY,80])
