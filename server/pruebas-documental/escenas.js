// El «archivo» de los dos proyectos de prueba: lugares y cosas inventados, modelados con distancias (SDF) y trazados aquí,
// rayo a rayo, con sol, sombra, aire y grano. Ninguna imagen sale de internet ni de un modelo de IA.
// Cada escena da su `mapa` (distancia y material), su `color`, su cámara y su luz; `t` son los segundos del clip.

const COMUN = `#version 300 es
precision highp float; precision highp int;
out vec4 F; uniform vec2 R; uniform float t; uniform vec2 punto; uniform float acerca;
#define PI 3.14159265
float h1(float n){ return fract(sin(n)*43758.5453); }
float h2(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float h3(vec3 p){ p=fract(p*.3183099+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float n2(vec2 x){ vec2 i=floor(x),u=fract(x); u=u*u*(3.-2.*u); return mix(mix(h2(i),h2(i+vec2(1,0)),u.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),u.x),u.y); }
float n3(vec3 x){ vec3 i=floor(x),u=fract(x); u=u*u*(3.-2.*u);
 return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),u.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),u.x),u.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),u.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),u.x),u.y),u.z); }
float f2(vec2 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*n2(p); p=mat2(1.6,1.2,-1.2,1.6)*p; a*=.5; } return s; }
float f3(vec3 p){ float a=.5,s=0.; for(int i=0;i<4;i++){ s+=a*n3(p); p=p*2.03+7.; a*=.5; } return s; }
mat2 rt(float a){ float c=cos(a),s=sin(a); return mat2(c,-s,s,c); }
float bx(vec3 p, vec3 b){ vec3 q=abs(p)-b; return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.); }
float cy(vec3 p, float r, float h){ vec2 d=vec2(length(p.xz)-r,abs(p.y)-h); return min(max(d.x,d.y),0.)+length(max(d,0.)); }
float cx(vec3 p, float r, float h){ return cy(p.yxz,r,h); }
float cp(vec3 p, vec3 a, vec3 b, float r){ vec3 q=p-a,d=b-a; return length(q-d*clamp(dot(q,d)/dot(d,d),0.,1.))-r; }
float sm(float a,float b,float k){ float h=max(k-abs(a-b),0.)/k; return min(a,b)-h*h*k*.25; }
vec2 u2(vec2 a, vec2 b){ return a.x<b.x?a:b; }
float prisma(vec3 p, float w, float h, float l){ vec2 n=normalize(vec2(h,w)); return max(max(dot(vec2(abs(p.x),p.y),n)-w*n.x,-p.y),abs(p.z)-l)*.9; }
// Un pueblo de montaña: la torre (12 de alto), sus casas y los pinos.
vec2 torre(vec3 p){
 float lejos=max(length(p.xz)-2.3,p.y-14.); if(lejos>1.2) return vec2(lejos,1.);
 float d=bx(p-vec3(0,5,0),vec3(1.25,5,1.25));
 d=min(d,bx(p-vec3(0,.35,0),vec3(1.45,.35,1.45))); d=min(d,bx(p-vec3(0,6.9,0),vec3(1.4,.11,1.4))); d=min(d,bx(p-vec3(0,9.95,0),vec3(1.48,.14,1.48)));
 vec3 q=p; if(abs(q.x)>abs(q.z)) q.xz=q.zx; q.z=abs(q.z);
 vec3 v=q-vec3(0,8.3,1.25); float arco=max(length(vec2(q.x,max(v.y-.25,0.)))-.52,max(-v.y-.75,abs(v.z)-.6)); d=max(d,-arco);
 float ven=max(max(abs(q.x)-.16,abs(q.y-4.6)-.5),abs(q.z-1.25)-.25); d=max(d,-ven);
 float pu=max(length(vec2(p.x,max(p.y-1.5,0.)))-.55,abs(p.z-1.3)-.3); d=max(d,-pu);
 vec2 r=vec2(d,1.);
 vec3 c=p-vec3(0,10.05,0); float te=max(max(dot(abs(c.xz),vec2(0.,1.)),dot(abs(c.xz),vec2(1.,0.)))*.87+c.y*.5-1.35,-c.y); r=u2(r,vec2(te*.9,2.));
 r=u2(r,vec2(min(cy(p-vec3(0,13.,0),.035,.55),bx(p-vec3(0,13.2,0),vec3(.22,.03,.03))),4.));
 r=u2(r,vec2(cx(p.zyx.xyz-vec3(1.25,5.95,0),.62,.06),3.));
 vec3 b=p-vec3(0,8.25,0); float ca=max(length(b.xz)-(.28+.2*smoothstep(.1,-.45,b.y)+.05*smoothstep(-.35,-.5,b.y)),abs(b.y)-.45); r=u2(r,vec2(ca*.8,4.));
 return r; }
vec2 casa(vec3 p, vec3 s){ vec2 r=vec2(bx(p-vec3(0,s.y,0),s),1.); vec3 q=p; q.z=abs(q.z);
 float w=max(max(abs(abs(q.x)-s.x*.5)-.17,abs(q.y-s.y*1.15)-.26),abs(q.z-s.z)-.07); r.x=max(r.x,-w);
 r=u2(r,vec2(prisma(p-vec3(0,s.y*2.-.03,0),s.x+.2,s.x*.75,s.z+.2),2.)); r=u2(r,vec2(bx(p-vec3(s.x*.45,s.y*2.+s.x*.55,0),vec3(.14,.45,.17)),1.)); return r; }
float pino(vec3 p, float h){ float a=atan(p.z,p.x),r=length(p.xz); float y=p.y/h; float k=fract(y*5.); return max(r-(1.-y)*h*.3*(.62+.38*(1.-k))-.05*sin(a*7.+p.y*3.),max(-p.y+.1,p.y-h))*.55; }
vec3 piedra(vec3 p, vec3 n, vec3 base){ vec2 q=abs(n.y)>.6?p.xz:abs(n.x)>abs(n.z)?p.zy:p.xy; q*=vec2(1.5,3.); float f=floor(q.y); q.x+=f*.5+h1(f)*.3; vec2 c=fract(q); float j=smoothstep(0.,.09,min(min(c.x,1.-c.x)*.7,min(c.y,1.-c.y)*.5)); float g=h2(floor(q)); return base*(.68+.42*g)*(.55+.45*j)*(.8+.4*f3(p*5.)); }
vec3 teja(vec3 p, vec3 b){ float s=sin(p.z*14.)*sin(p.y*16.); return b*(.75+.25*s)*(.7+.6*n2(p.zy*3.)); }
vec3 madera(vec3 p, vec3 b){ return b*(.6+.5*f2(vec2(p.x*1.2+p.z*.4,(p.y+p.z)*16.)))*(.85+.3*n3(p*3.)); }
`
const FINAL = `
vec3 nor(vec3 p,float e){ vec2 k=vec2(1,-1); return normalize(k.xyy*mapa(p+k.xyy*e).x+k.yyx*mapa(p+k.yyx*e).x+k.yxy*mapa(p+k.yxy*e).x+k.xxx*mapa(p+k.xxx*e).x); }
float sombra(vec3 p, vec3 l){ float s=1.,d=.03; for(int i=0;i<34;i++){ float h=mapa(p+l*d).x; s=min(s,.5+7.*h/d); if(s<0.) return 0.; d+=clamp(h,.04,1.2); if(d>24.) break; } return smoothstep(0.,1.,s); }
float ao(vec3 p, vec3 n){ float o=0.,k=1.; for(int i=1;i<6;i++){ float d=.13*float(i)*ESC; o+=k*(d-mapa(p+n*d).x)/ESC; k*=.7; } return clamp(1.-1.1*o,0.,1.); }
vec3 mira(vec2 u){
 vec3 ro,ta; float z; camara(ro,ta,z); vec3 f=normalize(ta-ro),r=normalize(cross(f,vec3(0,1,0))),v=cross(r,f);
 vec3 rd=normalize(u.x*r+u.y*v+z*f); float d=.05,m=-1.; vec3 p;
 for(int i=0;i<PASOS;i++){ p=ro+rd*d; vec2 h=mapa(p); if(h.x<.0006*d){ m=h.y; break; } d+=h.x*SALTO; if(d>LEJOS) break; }
 vec3 c=cielo(rd);
 if(m>-.5){ vec3 n=nor(p,.0012*d+.0004); vec3 b=color(m,p,n,rd); vec3 l=normalize(SOL); float sh=sombra(p+n*.012*ESC,l), a=ao(p,n);
  vec3 ref=reflect(rd,n); float fr=pow(1.-max(0.,dot(n,-rd)),5.);
  vec3 q=b*(max(0.,dot(n,l))*sh*LUZ+cielo(normalize(n+vec3(0,.35,0)))*a*AMB+max(0.,dot(n,normalize(vec3(-l.x,.2,-l.z))))*.10*a*LUZ);
  q+=brillo(m)*(pow(max(0.,dot(ref,l)),28.)*sh*LUZ*.6+cielo(ref)*(.08+.9*fr)*a)+luzpropia(m,p);
  float k=1.-exp(-pow(d*NIEBLA,1.4)); c=mix(q,cielo(vec3(rd.x,.06,rd.z)),k); }
 return encima(c,rd,ro,d); }
void main(){ vec2 g=gl_FragCoord.xy; vec3 c=vec3(0); for(int i=0;i<MUESTRAS;i++){ vec2 o=vec2(h1(float(i)*3.1),h1(float(i)*7.7+1.))-.5; vec2 u=(g+o*float(MUESTRAS>1)-.5*R)/R.y*2.; c+=mira(u/acerca+punto); } c*=EXPO/float(MUESTRAS); c=mix(vec3(dot(c,vec3(.3,.6,.1))),c,1.08);
 c=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14); c=pow(clamp(c,0.,1.),vec3(1./2.2)); c+=(h3(vec3(g,t*61.))-.5)*.035; F=vec4(c,1.); }`

const VALLE = `float suelo(vec2 p){ return .25*f2(p*.12)-.1; } float monte(vec2 p){ float r=length(p-vec2(0,-6.)); return smoothstep(20.,75.,r)*(26.*f2(p*.028+3.)-3.+4.*f2(p*.12)); }`
const D = {
  sol: 'vec3(-.6,.55,.5)',
  luz: 'vec3(1.,.9,.75)*2.6',
  amb: '1.0',
  niebla: '.011',
  lejos: '140.',
  salto: '.85',
  pasos: '150',
  esc: '1.',
  cielo: `vec3 cielo(vec3 r){ float n=f2(r.xz/(abs(r.y)+.18)*1.1+3.); return mix(vec3(.62,.66,.70),vec3(.25,.37,.55),smoothstep(0.,.7,r.y))+smoothstep(.45,.8,n)*smoothstep(0.,.25,r.y)*.42; }`,
  brillo: 'float brillo(float m){ return m==4.?.7:0.; }',
  propia: 'vec3 luzpropia(float m, vec3 p){ return vec3(0); }',
  encima: 'vec3 encima(vec3 c, vec3 rd, vec3 ro, float d){ return c; }',
  color: `vec3 color(float m, vec3 p, vec3 n, vec3 rd){ if(m==0.) return mix(vec3(.20,.22,.10),vec3(.32,.27,.18),f2(p.xz*.7))*(.6+.7*f2(p.xz*5.)); if(m==1.) return piedra(p,n,vec3(.62,.54,.43)); if(m==2.) return teja(p,vec3(.42,.17,.10)); if(m==3.){ vec2 q=p.xy-RELOJ; float r=length(q),a=atan(q.y,q.x); float h=smoothstep(.03,.0,abs(fract(a/PI*6.+.5)-.5)/6.*r*3.)*step(.44,r)*step(r,.54); float ag=min(length(q-vec2(-.1,.16)*clamp(dot(q,vec2(-.1,.16))/.0356,0.,1.5)),length(q-vec2(.22,.3)*clamp(dot(q,vec2(.22,.3))/.138,0.,1.15))); return mix(vec3(.82,.78,.66),vec3(.04),max(h,smoothstep(.035,.02,ag))); } if(m==4.) return vec3(.20,.13,.06); if(m==5.) return madera(p,vec3(.34,.21,.11)); if(m==6.) return vec3(.05,.08,.04)*(.6+n3(p*4.)); if(m==7.) return vec3(.07,.06,.055)*(.7+.6*n3(p*7.)); return vec3(.5); }`
}
const RELOJ = 'vec2(0.,5.95)'

// Gente de espaldas o en silueta: nunca una cara. `a` mueve los brazos y las piernas.
const GENTE = `float persona(vec3 p, float a, float tira){ float co=length(p-vec3(0,1.,0))-1.45; if(co>.6) return co; p.yz=rt(tira*.38)*p.yz; float d=cp(p,vec3(0,.95,0),vec3(0,1.42,0),.2); d=sm(d,cp(p,vec3(-.17,1.42,0),vec3(.17,1.42,0),.11),.1); d=min(d,length(p-vec3(0,1.77,0))-.125); d=min(d,cy(p-vec3(0,1.86,0),.2,.015)); d=min(d,cy(p-vec3(0,1.92,0),.12,.07));
 float s=sin(a)*.28; d=sm(d,min(cp(p,vec3(-.1,.92,0),vec3(-.13,.06,s),.085),cp(p,vec3(.1,.92,0),vec3(.13,.06,-s),.085)),.08);
 d=sm(d,min(cp(p,vec3(-.2,1.4,0),vec3(-.12,1.12,-.55*tira+.05),.06),cp(p,vec3(.2,1.4,0),vec3(.12,1.08,-.55*tira+.05),.06)),.06); return d*.85; }`

const pueblo = `float casas(vec3 p, out float m){ vec2 r=vec2(1e3,1.); for(int i=0;i<9;i++){ float k=float(i); vec3 q=p-vec3((k<5.?-1.:1.)*(4.6+2.2*h1(k*3.))+0.,suelo(vec2(0)),-9.+mod(k,5.)*4.3+h1(k)*1.4); float co=length(q-vec3(0,1.6,0))-3.6; if(co>min(r.x,1.5)){ r.x=min(r.x,co+.4); continue; } q.xz=rt((h1(k*7.)-.5)*.7)*q.xz; r=u2(r,casa(q,vec3(1.3+.4*h1(k+9.),1.15+.5*h1(k+2.),1.5+.5*h1(k+5.)))); } m=r.y; return r.x; }
float pinos(vec3 p){ if(length(p.xz-vec2(0,-4.))<8.) return 3.; if(p.y>34.) return p.y-30.; float d=1e3; vec2 c=floor(p.xz/3.6); for(int i=-1;i<2;i++) for(int j=-1;j<2;j++){ vec2 k=c+vec2(i,j); vec2 o=(k+.3+.4*vec2(h2(k),h2(k+7.)))*3.6; if(length(o-vec2(0,-4.))<13.+4.*h2(k+3.)) continue; if(length(o)>46.||(o.y>4.&&abs(o.x)<13.)) continue; float cr=length(p.xz-o)-1.9; if(cr>min(d,1.8)){ d=min(d,cr+.3); continue; } vec3 q=p-vec3(o.x,suelo(o)+monte(o),o.y); d=min(d,pino(q,2.8+2.6*h2(k+1.))); } return d; }`

export const ESCENAS = {
  // ---------- «El pueblo que movió su torre» ----------
  torre: {
    pre: VALLE + pueblo,
    mapa: `vec2 mapa(vec3 p){ vec2 r=vec2((p.y-suelo(p.xz)-monte(p.xz))*.75,0.); r=u2(r,torre(p-vec3(0,0,0))); float m; float c=casas(p,m); r=u2(r,vec2(c,m)); r=u2(r,vec2(pinos(p),6.)); return r; }`,
    cam: 'ro=vec3(5.4,2.0,15.5-t*.25); ta=vec3(.4,5.8,0.); z=1.75;'
  },
  casas: {
    pre: VALLE + pueblo,
    mapa: `vec2 mapa(vec3 p){ vec2 r=vec2((p.y-suelo(p.xz)-monte(p.xz))*.75,0.); r=u2(r,torre(p)); float m; float c=casas(p,m); r=u2(r,vec2(c,m)); r=u2(r,vec2(pinos(p),6.)); return r; }`,
    cam: 'ro=vec3(-15.+t*.4,15.,17.); ta=vec3(0.,1.5,-3.); z=1.9;',
    sol: 'vec3(.75,.5,.25)'
  },
  rieles: {
    pre: VALLE + pueblo + GENTE,
    mapa: `vec2 mapa(vec3 p){ float av=t*.16; vec2 r=vec2((p.y-suelo(p.xz)-monte(p.xz))*.75,0.); vec3 q=p-vec3(av,1.05,0); r=u2(r,torre(q)); r=u2(r,vec2(bx(q-vec3(0,-.12,0),vec3(1.9,.13,1.7)),5.)); vec3 v=q; v.z=abs(v.z)-1.25; r=u2(r,vec2(bx(v-vec3(0,-.4,0),vec3(2.5,.13,.16)),5.)); vec3 w=v; w.x=mod(w.x+.5,1.)-.5; r=u2(r,vec2(max(cy(w.xzy-vec3(0,0,-.68),.2,.1),abs(q.x)-2.4),7.)); vec3 b=p; b.z=abs(b.z)-1.25; r=u2(r,vec2(bx(b-vec3(0,.12,0),vec3(30.,.07,.07)),7.)); b=p; b.x=mod(b.x+.4,.8)-.4; r=u2(r,vec2(max(bx(b-vec3(0,.0,0),vec3(.14,.07,2.0)),abs(p.x)-30.),5.)); vec3 a=q; a.xz=abs(a.xz); r=u2(r,vec2(cp(a,vec3(1.8,0,1.6),vec3(1.28,3.6,1.28),.09),5.)); r=u2(r,vec2(cp(p,vec3(av+1.3,1.5,.0),vec3(12.,.9,.6),.035),4.)); float m; float c=casas(p+vec3(3.,0,7.),m); r=u2(r,vec2(c,m)); r=u2(r,vec2(pinos(p),6.));
     for(int i=0;i<4;i++){ float k=float(i); vec3 g=p-vec3(4.2+k*1.25,.02,2.4+.5*h1(k)); r=u2(r,vec2(persona(g,k*2.+t*2.,0.),7.)); } return r; }`,
    cam: 'ro=vec3(8.6,1.7,11.5); ta=vec3(1.6+t*.1,4.4,0.); z=1.55;',
    reloj: 'vec2(t*.16,7.0)',
    sol: 'vec3(-.25,.5,.8)'
  },
  ruedas: {
    pre: '',
    mapa: `vec2 mapa(vec3 p){ vec2 r=vec2(p.y+.62+.12*f2(p.xz*3.),0.); r=u2(r,vec2(min(bx(p-vec3(0,-.14,0),vec3(9.,.035,.2)),min(bx(p-vec3(0,-.3,0),vec3(9.,.17,.045)),bx(p-vec3(0,-.48,0),vec3(9.,.035,.24)))),7.)); float av=t*.42; vec3 q=p; q.x=mod(p.x-av+1.25,2.5)-1.25; q.y-=.62; q.xy=rt(av/.72)*q.xy; float ru=max(length(q.xy)-.72,abs(q.z)-.17); ru=min(ru,max(length(q.xy)-.85,abs(q.z+.2)-.05)); float a=atan(q.y,q.x),l=length(q.xy); a=mod(a+PI/6.,PI/3.)-PI/6.; ru=max(ru,-max(max(abs(l-.42)-.17,abs(a*l)-.13),abs(q.z)-.4)); r=u2(r,vec2(ru*.8,4.)); r=u2(r,vec2(cx(q.zyx,.12,.5),7.)); vec3 s=p; s.x=mod(s.x+.6,1.2)-.6; r=u2(r,vec2(bx(s-vec3(0,-.62,0),vec3(.24,.13,1.4)),5.)); r=u2(r,vec2(bx(p-vec3(0,1.75,0),vec3(9.,.32,.42)),5.)); return r; }`,
    cam: 'ro=vec3(-1.9+t*.25,.75,3.4); ta=vec3(.25+t*.25,.55,0.); z=1.5;',
    sol: 'vec3(-.5,.55,.65)',
    esc: '.25',
    niebla: '.03',
    color: D.color.replace('if(m==4.) return vec3(.20,.13,.06);', 'if(m==4.) return vec3(.10,.09,.085)*(.5+f3(p*9.));')
  },
  cabrestante: {
    pre: GENTE,
    mapa: `vec2 mapa(vec3 p){ vec2 r=vec2(p.y+.05*f2(p.xz*2.),0.); vec3 q=p; float a=t*.5; r=u2(r,vec2(cy(p-vec3(0,.12,0),1.15,.12),5.)); q.xz=rt(a)*q.xz; float h=.46-.12*sin(clamp(p.y-.25,0.,1.3)*2.4); r=u2(r,vec2(max(length(q.xz)-h,abs(p.y-.95)-.75)*.8,5.)); float y=p.y-.9; r=u2(r,vec2(max(length(vec2(length(p.xz)-h-.05,mod(y,.13)-.065))-.06,abs(y)-.32)*.8,1.)); vec3 b=q; float an=atan(b.z,b.x); an=mod(an+PI/4.,PI/2.)-PI/4.; b.xz=length(b.xz)*vec2(cos(an),sin(an)); r=u2(r,vec2(bx(b-vec3(1.4,1.5,0),vec3(1.35,.07,.07)),5.)); r=u2(r,vec2(cp(p,vec3(.4,.85,.1),vec3(9.,1.05,-7.),.055),1.)); for(int i=0;i<4;i++){ float k=float(i)*PI/2.+PI; vec3 g=q; g.xz=rt(-k)*g.xz; g-=vec3(2.25,0,.62); r=u2(r,vec2(persona(g,t*5.+k,1.),7.)); } return r; }`,
    cam: 'ro=vec3(3.6,2.5,5.6); ta=vec3(0.,.95,0.); z=1.55;',
    sol: 'vec3(-.7,.42,-.3)',
    niebla: '.03',
    color: D.color.replace('piedra(p,n,vec3(.62,.54,.43))', 'vec3(.45,.36,.22)*(.6+.5*sin(p.y*60.+p.x*30.))')
  },
  agua: {
    pre: VALLE,
    mapa: `vec2 mapa(vec3 p){ float w=.05*n2(p.xz*1.3+t*.5)+.03*n2(p.xz*vec2(3.,5.)-t*.7); float l=(.55+t*.02); vec2 r=vec2((p.y-l-w)*.8,8.); float ab=abs(p.x+3.*sin(p.z*.06))-9.; r=u2(r,vec2((p.y-max(0.,ab)*.55-3.*f2(p.xz*.13)*smoothstep(-6.,8.,ab)+1.)*.6,0.)); vec3 c=p-vec3(-3.,-1.15,-9.); c.xz=rt(.4)*c.xz; r=u2(r,casa(c,vec3(1.5,1.3,1.9))); c=p-vec3(2.6,-1.7,-15.); c.xz=rt(-.3)*c.xz; r=u2(r,casa(c,vec3(1.6,1.3,2.))); for(int i=0;i<6;i++){ float k=float(i); r=u2(r,vec2(cp(p,vec3(1.2+k*.75,-.5,-3.-k*2.6),vec3(1.25+k*.75+.15*h1(k),1.35,-3.-k*2.6),.05),5.)); } return r; }`,
    cam: 'ro=vec3(.5,2.1,5.5); ta=vec3(-.2,1.5,-10.); z=1.5;',
    sol: 'vec3(.35,.32,-.85)',
    niebla: '.016',
    brillo: 'float brillo(float m){ return m==8.?1.2:0.; }',
    color: D.color.replace('return vec3(.5);', 'return vec3(.03,.045,.05);')
  },
  campana: {
    pre: '',
    mapa: `vec2 mapa(vec3 p){ vec2 r=vec2(1e3,0.); float g=.62*sin(t*2.5); vec3 q=p-vec3(0,1.5,0); q.xy=rt(g)*q.xy; q.y+=1.5; float y=q.y; float pr=.52+.13*smoothstep(1.2,.6,y)+.36*pow(smoothstep(.75,-.55,y),2.2); float c=max(length(q.xz)-pr,max(y-1.12,-y-.55)); c=max(c,-max(length(q.xz)-pr+.09,y-1.0)); c=min(c,length(vec2(length(q.xz)-pr,y-.02))-.03); c=min(c,length(vec2(length(q.xz)-pr,y+.36))-.03); r=u2(r,vec2(c*.7,4.)); vec3 b=p-vec3(0,1.5,0); b.xy=rt(g*1.45)*b.xy; r=u2(r,vec2(min(cp(b,vec3(0,-.4,0),vec3(0,-2.05,0),.045),length(b-vec3(0,-2.08,0))-.16),7.)); r=u2(r,vec2(bx(q-vec3(0,1.42,0),vec3(1.05,.24,.2)),5.)); r=u2(r,vec2(cx(p.zyx-vec3(0,1.5,0),.07,1.6),7.)); float mu=max(bx(p-vec3(0,.6,-.0),vec3(3.6,4.,.55)),-max(length(vec2(p.x,max(p.y-1.1,0.)))-1.75,-p.y-2.2)); r=u2(r,vec2(mu,1.)); return r; }`,
    cam: 'ro=vec3(1.1,-.35,5.2); ta=vec3(0.,.55,0.); z=1.65;',
    sol: 'vec3(-.55,.35,.7)',
    esc: '.5',
    niebla: '.002'
  },
  grieta: {
    pre: `float gr(vec3 p){ float x=.35*sin(p.y*1.3)+.3*(f2(vec2(p.y*2.2,1.))-.5)+.12*(n2(vec2(p.y*9.,4.))-.5); return abs(p.x-x)-(.012+.05*smoothstep(-2.4,2.,p.y)*(.5+n2(vec2(p.y*5.,2.)))); }`,
    mapa: `vec2 mapa(vec3 p){ vec2 q=p.xy*vec2(1.0,1.9); float f=floor(q.y); q.x+=f*.5+h1(f)*.4; vec2 c=fract(q)-.5; float j=smoothstep(.36,.49,max(abs(c.x)*1.0,abs(c.y)*.96)); float d=p.z-.1*f3(p*3.)-.10*h2(floor(q))+.10*j; d=max(d,-max(gr(p),-p.z-.5)); vec2 r=vec2(d*.5,1.); r=u2(r,vec2(cp(p,vec3(.95,3.,.45),vec3(.95,-.55,.45),.012),1.)); vec3 b=p-vec3(.95,-.85,.45); r=u2(r,vec2(max(length(b.xz)-.13*smoothstep(-.42,.1,b.y),abs(b.y)-.34)*.7,4.)); return r; }`,
    cam: 'ro=vec3(.7,-.1,4.2); ta=vec3(.25,.05,0.); z=1.75;',
    sol: 'vec3(-.8,.45,.42)',
    esc: '.25',
    niebla: '.001',
    color: D.color.replace('piedra(p,n,vec3(.62,.54,.43))', 'vec3(.52,.46,.38)*(.5+.75*f3(p*4.))*(p.z>.4?.3:1.)')
  },
  campo: {
    pre: VALLE + GENTE,
    mapa: `vec2 mapa(vec3 p){ vec2 r=vec2((p.y+.9-1.2*exp(-p.z*p.z*.05)+.12*f2(p.xz*1.2))*.8,7.); vec2 s=vec2(1e3); for(int i=0;i<7;i++){ float k=float(i); vec3 g=p-vec3(-4.6+k*1.35+t*.22,.27+.02*sin(t*4.+k),0.); g.xz=rt(-PI/2.)*g.xz; s=u2(s,vec2(persona(g,t*3.2+k*1.7,.85),7.)); } r=u2(r,s); r=u2(r,vec2(cp(p,vec3(-9.,2.1,0.),vec3(5.+t*.22,1.38,0.),.035),7.)); return r; }`,
    cam: 'ro=vec3(-.3,.95,7.2); ta=vec3(-.3,1.02,0.); z=2.3;',
    sol: 'vec3(.25,.12,-.95)',
    luz: 'vec3(1.,.8,.6)*2.',
    amb: '.35',
    niebla: '.008',
    cielo: `vec3 cielo(vec3 r){ float n=f2(vec2(r.x*2.4+t*.02,r.y*7.)); float s=max(0.,dot(r,normalize(vec3(.25,.12,-.95)))); return mix(vec3(.95,.72,.50),vec3(.30,.36,.46),smoothstep(-.02,.55,r.y))*(.65+.6*n)+pow(s,18.)*vec3(.9,.7,.45); }`
  },
  noche: {
    expo: '1.',
    pre: VALLE + pueblo,
    mapa: `vec2 mapa(vec3 p){ vec2 r=vec2((p.y-suelo(p.xz)-monte(p.xz))*.75,0.); r=u2(r,torre(p)); float m; float c=casas(p,m); r=u2(r,vec2(c,m)); r=u2(r,vec2(pinos(p),6.)); vec3 q=p; q.x=abs(q.x)-2.2; q.z-=3.; r=u2(r,vec2(min(cy(q-vec3(0,.9,0),.04,.9),bx(q-vec3(0,1.95,0),vec3(.12,.17,.12))),q.y>1.75?9.:7.)); return r; }`,
    cam: 'ro=vec3(-4.6,1.3,15.); ta=vec3(.4,5.4,0.); z=1.7;',
    sol: 'vec3(-.5,.62,.35)',
    luz: 'vec3(.42,.55,.85)*.75',
    amb: '.5',
    niebla: '.013',
    cielo: `vec3 cielo(vec3 r){ vec2 q=r.xy/(abs(r.z)+.2)*60.; float e=step(.985,h2(floor(q)))*smoothstep(.4,.0,length(fract(q)-.5))*step(.1,r.y); return mix(vec3(.05,.075,.12),vec3(.012,.02,.045),smoothstep(0.,.6,r.y))+e*.7; }`,
    propia: `vec3 luzpropia(float m, vec3 p){ vec3 c=vec3(0); vec3 w=vec3(1.,.55,.2); if(m==9.) return w*6.; vec3 a=p-vec3(2.2,2.,3.),b=p-vec3(-2.2,2.,3.); c+=w*(.5/(.5+dot(a,a))+.5/(.5+dot(b,b))); c+=w*.8*smoothstep(1.6,.0,length(p-vec3(0,8.2,.6)));  return c*(m==1.?vec3(.62,.54,.43):vec3(.25)); }`
  },
  hoy: {
    pre: VALLE + pueblo,
    mapa: `vec2 mapa(vec3 p){ float w=.03*n2(p.xz*1.6+t*.5)+.02*n2(p.xz*vec2(3.,6.)-t*.6); vec2 r=vec2((p.y+.55-w)*.8,8.); float o=length((p.xz-vec2(0,-4.))*vec2(.8,1.))-8.; r=u2(r,vec2((p.y+max(o,-.4)*.35+.25*f2(p.xz*.5)-.2)*.7,0.)); r=u2(r,vec2((p.y-monte(p.xz)+1.4)*.7,0.)); r=u2(r,torre(p-vec3(0,.1,-3.))); r=u2(r,vec2(pino(p-vec3(-4.6,.2,-5.),4.6),6.)); r=u2(r,vec2(pino(p-vec3(4.4,.1,-7.),5.6),6.)); r=u2(r,vec2(pino(p-vec3(6.,.1,-5.),3.6),6.)); return r; }`,
    cam: 'ro=vec3(-3.4+t*.3,1.5,15.); ta=vec3(.2,4.6,-3.); z=1.6;',
    sol: 'vec3(.6,.35,.62)',
    luz: 'vec3(1.,.78,.52)*3.',
    niebla: '.012',
    brillo: 'float brillo(float m){ return m==8.?1.3:0.; }',
    reloj: 'vec2(0.,6.05)',
    color: D.color.replace('return vec3(.5);', 'return vec3(.02,.04,.045);')
  },
  // Un pliego sobre una mesa: el plano de la torre, dibujado a mano.
  plano: {
    pre: `float ra(vec2 p, vec2 a, vec2 b){ vec2 q=p-a,d=b-a; return length(q-d*clamp(dot(q,d)/dot(d,d),0.,1.)); }
     float trazo(vec2 q){ float d=1e3; vec2 p=vec2(abs(q.x),q.y); d=min(d,ra(p,vec2(.38,-1.),vec2(.38,.72))); d=min(d,ra(p,vec2(0,-1.),vec2(.44,-1.))); d=min(d,ra(p,vec2(0,.72),vec2(.46,.72))); d=min(d,ra(p,vec2(.46,.72),vec2(0,1.18))); d=min(d,ra(p,vec2(0,.12),vec2(.4,.12))); d=min(d,abs(length(vec2(p.x,p.y+.08))-.13)); d=min(d,abs(max(length(vec2(p.x,max(p.y-.45,0.)))-.16,.28-p.y))); d=min(d,abs(max(length(vec2(p.x,max(p.y+.62,0.)))-.13,-1.-p.y))); d=min(d,ra(p,vec2(0,-1.12),vec2(.9,-1.12))); d=min(d,ra(p,vec2(0,-1.2),vec2(.9,-1.2))); for(int i=0;i<4;i++) d=min(d,abs(length(p-vec2(.12+.2*float(i),-1.06))-.05)); d=min(d,ra(p,vec2(.38,.3),vec2(.78,-1.02))); d=min(d,ra(q,vec2(1.05,-1.),vec2(1.05,1.18))); d=min(d,ra(q,vec2(1.,-1.),vec2(1.1,-1.))); d=min(d,ra(q,vec2(1.,1.18),vec2(1.1,1.18))); d=min(d,ra(q,vec2(-.9,-1.36),vec2(.9,-1.36))); return d; }`,
    mapa: `vec2 mapa(vec3 p){ vec2 r=vec2(p.y+.03,5.); vec3 q=p; q.xz=rt(.09)*q.xz; float ond=.035*sin(q.x*1.7)*sin(q.z*1.2)+.10*smoothstep(1.2,1.75,abs(q.x))*smoothstep(.6,1.6,abs(q.z)); r=u2(r,vec2(bx(q-vec3(0,.02+ond,0),vec3(1.7,.006,1.75))*.7,1.)); vec3 l=p-vec3(1.35,.12,1.15); l.xz=rt(.7)*l.xz; r=u2(r,vec2(cx(l,.055,.75),2.)); vec3 t2=p-vec3(-1.75,.28,-1.2); r=u2(r,vec2(max(cy(t2,.26,.27),-cy(t2-vec3(0,.12,0),.21,.27)),4.)); return r; }`,
    cam: 'ro=vec3(-.2,4.6,2.5-t*.06); ta=vec3(.05,0.,.05); z=2.35;',
    sol: 'vec3(-.75,.62,-.35)',
    esc: '.25',
    niebla: '.001',
    luz: 'vec3(1.,.86,.66)*2.4',
    amb: '.6',
    color: `vec3 color(float m, vec3 p, vec3 n, vec3 rd){ if(m==5.) return madera(p.xzy*vec3(1.,.5,.5),vec3(.20,.11,.06)); if(m==2.) return vec3(.55,.30,.05); if(m==4.) return vec3(.06); vec2 q=p.xz; q=rt(.09)*q; vec2 u=vec2(q.x+.15,-q.y)*1.05; float d=trazo(u+.006*vec2(n2(u*9.),n2(u*9.+4.))); float g=smoothstep(.004,.0,abs(fract(u.x*5.)-.5)/5.)+smoothstep(.004,.0,abs(fract(u.y*5.)-.5)/5.); vec3 c=vec3(.70,.60,.43)*(.82+.3*f2(q*2.))*(1.-.18*smoothstep(.02,.0,abs(q.x))-.18*smoothstep(.02,.0,abs(q.y+.1))); c=mix(c,vec3(.30,.36,.45),g*.22); float tx=step(.45,n2(vec2(u.x*42.,floor(u.y*18.)*9.)))*step(.35,fract(u.y*18.))*step(abs(u.x+1.15),.32)*step(abs(u.y+.75),.36); return mix(c,vec3(.07,.09,.16),clamp(smoothstep(.013,.006,d)+tx*.75,0.,1.)); }`
  },

  // ---------- «El lago que canta» ----------
  lago: {
    pre: VALLE + HIELO(),
    mapa: `vec2 mapa(vec3 p){ vec2 r=vec2(p.y,10.); float o=22.-length((p.xz-vec2(0,-8.))*vec2(1.,.72)+3.*n2(p.xz*.12)); r=u2(r,vec2((p.y-max(0.,-o)*.35*(f2(p.xz*.07)*2.2)+.2-.1*f2(p.xz*.4))*.6,11.)); r=u2(r,vec2(pinosn(p,o),6.)); return r; }`,
    cam: 'ro=vec3(-3.+t*.5,17.,24.); ta=vec3(0.,-2.,-6.); z=1.6;',
    sol: 'vec3(.7,.38,-.25)',
    luz: 'vec3(1.,.90,.78)*2.6',
    niebla: '.009'
  },
  grietas: {
    pre: HIELO(),
    mapa: `vec2 mapa(vec3 p){ return vec2(p.y+.01*n2(p.xz*2.),10.); }`,
    cam: 'ro=vec3(.0+t*.35,1.75,1.9); ta=vec3(.35+t*.35,0.,-.35); z=1.45;',
    sol: 'vec3(-.45,.42,-.7)',
    niebla: '.03',
    corre: '1.'
  },
  estrellas: {
    expo: '1.',
    pre: VALLE + HIELO(),
    mapa: `vec2 mapa(vec3 p){ vec2 r=vec2(p.y,10.); r=u2(r,vec2((p.y-smoothstep(24.,60.,length(p.xz))*(20.*f2(p.xz*.03+3.)+2.)+.3)*.6,11.)); vec3 c=p-vec3(2.6,.1,-7.); c.xz=rt(-.5)*c.xz; r=u2(r,casa(c,vec3(1.1,.95,1.4))); return r; }`,
    cam: 'ro=vec3(-1.2,1.3,8.); ta=vec3(.4,2.7,-7.); z=1.35;',
    sol: 'vec3(.5,.6,.4)',
    luz: 'vec3(.45,.6,.95)*.6',
    amb: '.8',
    niebla: '.008',
    cielo: `vec3 cielo(vec3 r){ vec3 q3=r; float g=t*.02; q3.xz=rt(g)*q3.xz; vec2 q=q3.xz/(q3.y+.35)*34.; float h=h2(floor(q)); float e=step(.9,h)*smoothstep(.32*h1(h*99.),.0,length(fract(q)-.5))*1.6; float v=f2(q*.09+2.)*smoothstep(.55,.0,abs(r.x*.7+r.y*.5-.45)); float au=smoothstep(.1,.32,r.y)*smoothstep(.75,.3,r.y)*pow(f2(vec2(r.x*5.+t*.1,r.y*.7+t*.05)),1.6); return mix(vec3(.05,.10,.15),vec3(.012,.022,.06),smoothstep(0.,.6,r.y))+e*step(.02,r.y)+v*vec3(.20,.20,.30)+au*vec3(.10,.55,.38)*1.3; }`,
    propia: `vec3 luzpropia(float m, vec3 p){ vec3 a=p-vec3(2.0,1.1,-5.6); float k=.9/(.35+dot(a,a)); vec3 w=vec3(1.,.6,.25); return w*k*(m==1.?.5:m==10.?.12:.05); }`,
    brillo: 'float brillo(float m){ return m==10.?.8:0.; }'
  },
  hidrofono: {
    expo: '1.25',
    pre: '',
    mapa: `vec2 mapa(vec3 p){ float te=2.1+.10*sin(p.x*2.+t)+.18*f2(p.xz*1.5); float ho=length(p.xz-vec2(.2,-.4))-.55; vec2 r=vec2(max(te-p.y,-ho)*.6,10.); float b=.05*sin(t*1.3); r=u2(r,vec2(cp(p,vec3(.2,4.,-.4),vec3(.2+b,.25,-.4),.02),7.)); vec3 q=p-vec3(.2+b,-.2,-.4); r=u2(r,vec2(cy(q,.13,.40)-.03,4.)); r=u2(r,vec2(length(q-vec3(0,-.52,0))-.155,7.)); r=u2(r,vec2(length(vec2(length(q.xz)-.17,q.y-.12))-.02,2.)); r=u2(r,vec2(length(vec2(length(q.xz)-.17,q.y+.12))-.02,2.)); return r; }`,
    cam: 'ro=vec3(-.7+t*.06,-.75,3.6); ta=vec3(.12,.35,0.); z=1.5;',
    sol: 'vec3(.05,.98,.12)',
    luz: 'vec3(.7,.95,1.)*3.',
    amb: '1.1',
    esc: '.3',
    niebla: '.13',
    cielo: 'vec3 cielo(vec3 r){ return mix(vec3(.004,.03,.05),vec3(.05,.24,.30),smoothstep(-.6,.9,r.y)); }',
    encima: `vec3 encima(vec3 c, vec3 rd, vec3 ro, float d){ float s=0.; for(int i=0;i<14;i++){ vec3 p=ro+rd*(.3+float(i)*.32+.3*h2(gl_FragCoord.xy)); if(length(p-ro)>d) break; float r=length(p.xz-vec2(.2,-.4)); s+=smoothstep(.7+(2.1-p.y)*.18,.1,r)*(.45+.9*n2(vec2(atan(p.z+.4,p.x-.2)*5.,t*.6)))*step(p.y,2.2); } return c+s*.035*vec3(.55,.95,1.); }`,
    color: D.color.replace('return vec3(.5);', 'return vec3(.30,.55,.62)*(.5+f3(p*3.));')
  },
  orilla: {
    pre: VALLE + HIELO() + GENTE,
    mapa: `vec2 mapa(vec3 p){ vec2 r=vec2(p.y,10.); r=u2(r,vec2((p.y-smoothstep(26.,64.,length(p.xz))*(17.*f2(p.xz*.03+9.)+3.)+.3)*.6,11.)); vec3 g=p-vec3(.55,0,1.6); g.xz=rt(PI)*g.xz; r=u2(r,vec2(persona(g,.6,0.),7.)); vec3 s=p-vec3(-.9,0,.6); r=u2(r,vec2(min(bx(s-vec3(0,.3,0),vec3(.42,.05,.75)),min(cp(vec3(abs(s.x),s.yz),vec3(.33,.05,-.8),vec3(.33,.05,.85),.035),bx(s-vec3(0,.52,.05),vec3(.3,.18,.4)))),5.)); return r; }`,
    cam: 'ro=vec3(-.2+t*.12,1.5,6.6); ta=vec3(.15,1.55,0.); z=1.6;',
    sol: 'vec3(.4,.2,-.85)',
    luz: 'vec3(1.,.78,.58)*2.6',
    niebla: '.013',
    cielo: `vec3 cielo(vec3 r){ float s=max(0.,dot(r,normalize(vec3(.4,.2,-.85)))); float n=f2(vec2(r.x*3.,r.y*11.)); return mix(vec3(.88,.70,.60),vec3(.30,.44,.62),smoothstep(0.,.5,r.y))*(.75+.4*n)+pow(s,24.)*vec3(1.,.75,.45); }`
  },
  termometro: {
    pre: '',
    mapa: `vec2 mapa(vec3 p){ vec2 r=vec2((p.y+1.55-.28*f2(p.xz*1.3+5.)-.02*n2(p.xz*22.))*.8,11.); vec3 q=p; q.xz=rt(.18)*q.xz; q.xy=rt(.05)*q.xy; r=u2(r,vec2(bx(q,vec3(.48,1.75,.07))-.03,5.)); r=u2(r,vec2(cp(q,vec3(0,-1.1,.12),vec3(0,1.45,.12),.052),12.)); r=u2(r,vec2(length(q-vec3(0,-1.2,.13))-.135,2.)); return r; }`,
    cam: 'ro=vec3(.75-t*.05,.15,5.); ta=vec3(0.,-.02,0.); z=2.05;',
    sol: 'vec3(-.6,.5,.62)',
    esc: '.3',
    niebla: '.012',
    brillo: 'float brillo(float m){ return m==12.||m==2.?.8:0.; }',
    color: `vec3 color(float m, vec3 p, vec3 n, vec3 rd){ if(m==11.) return vec3(.80,.85,.92)*(.85+.2*n2(p.xz*9.)); if(m==2.) return vec3(.55,.02,.02); vec3 q=p; q.xz=rt(.18)*q.xz; q.xy=rt(.05)*q.xy; if(m==12.) return q.y<-.62?vec3(.60,.02,.02):vec3(.62,.66,.68); float y=q.y*10.; float l=smoothstep(.07,.03,abs(fract(y)-.5))*step(.09,abs(q.x))*step(abs(q.x),(mod(floor(y),5.)==0.?.34:.22))*step(abs(q.y-.18),1.3); return mix(vec3(.80,.77,.68)*(.9+.12*f2(q.xy*4.)),vec3(.05),l); }`
  },
  testigo: {
    pre: HIELO(),
    mapa: `vec2 mapa(vec3 p){ vec2 r=vec2(p.y+.5,5.); vec3 q=p; q.xz=rt(.35+t*.05)*q.xz; float d=cx(q,.42,1.75)-.02+.012*f3(p*7.); r=u2(r,vec2(d*.8,13.)); vec3 b=q; b.x=abs(b.x)-1.05; r=u2(r,vec2(max(bx(b-vec3(0,-.42,0),vec3(.12,.2,.6)),-cx(q,.44,3.)),7.)); vec3 g=p-vec3(0,-.46,1.0); g.xz=rt(.35)*g.xz; r=u2(r,vec2(bx(g,vec3(1.8,.02,.13)),3.)); return r; }`,
    cam: 'ro=vec3(-1.3,1.55,3.5); ta=vec3(.05,-.12,.1); z=1.7;',
    sol: 'vec3(.35,.55,-.7)',
    luz: 'vec3(.95,.97,1.)*2.6',
    esc: '.3',
    niebla: '.001',
    brillo: 'float brillo(float m){ return m==13.?1.:0.; }',
    propia: `vec3 luzpropia(float m, vec3 p){ if(m!=13.) return vec3(0); return vec3(.16,.30,.36)*(.35+.9*smoothstep(-.4,.45,p.y)); }`,
    color: `vec3 color(float m, vec3 p, vec3 n, vec3 rd){ if(m==13.){ vec3 q=p; q.xz=rt(.35+t*.05)*q.xz; float a=smoothstep(.45,.75,n2(vec2(q.x*7.,2.))); float bu=smoothstep(.72,.80,n3(q*vec3(9.,13.,13.)))+smoothstep(.74,.82,n3(q*vec3(24.,30.,30.))); return mix(vec3(.30,.50,.56),vec3(.75,.86,.88),clamp(a*.6+bu*.7+abs(n.x)*.2,0.,1.)); } if(m==3.){ vec3 g=p-vec3(0,-.46,1.0); g.xz=rt(.35)*g.xz; float y=g.x*10.; float l=smoothstep(.1,.05,abs(fract(y)-.5))*step(mod(floor(y),5.)==0.?-.06:.02,g.z); return mix(vec3(.85,.78,.40),vec3(.04),l); } if(m==5.) return vec3(.16,.19,.21)*(.9+.2*n2(p.xz*30.)); return vec3(.05); }`
  },
  perfora: {
    pre: HIELO(),
    mapa: `vec2 mapa(vec3 p){ float ho=length(p.xz)-.34; vec2 r=vec2(max(p.y-.16*exp(-pow((length(p.xz)-.62)*4.,2.))*(.4+n2(p.xz*9.)),-ho)*.7,p.y>.02?11.:10.); vec3 q=p; q.y+=t*.12; q.xz=rt(t*4.)*q.xz; float a=atan(q.z,q.x); float he=mod(q.y*2.2-a/(2.*PI)+.5,1.)-.5; float d=max(max(abs(he)*.45-.03,length(q.xz)-.29),abs(p.y-.9)-1.9); r=u2(r,vec2(d*.55,4.)); r=u2(r,vec2(max(length(q.xz)-.07,-p.y-2.),7.)); r=u2(r,vec2(cy(p-vec3(0,3.05-t*.12,0),.36,.32)-.04,2.)); r=u2(r,vec2(cx(p-vec3(0,3.05-t*.12,0),.05,1.2),7.)); for(int i=0;i<12;i++){ float k=float(i),s=fract(h1(k)+t*.8); float an=h1(k*5.)*6.28; vec3 c=vec3(cos(an)*(.35+s*.7),.15+s*1.1-s*s*1.3,sin(an)*(.35+s*.7)); r=u2(r,vec2(length(p-c)-.045*h1(k+2.)-.015,11.)); } return r; }`,
    cam: 'ro=vec3(2.1,1.9,4.3); ta=vec3(0.,.95,0.); z=1.55;',
    sol: 'vec3(-.6,.45,.4)',
    esc: '.4',
    niebla: '.02',
    brillo: 'float brillo(float m){ return m==4.||m==10.?.9:0.; }'
  },
  onda: {
    pre: '',
    mapa: `vec2 mapa(vec3 p){ float r=length(p.xz-vec2(-1.2,.4)); float f=t*2.6; float a=.16*sin(r*(5.+r*1.6)-t*9.)*smoothstep(f+.6,f-.6,r)*exp(-r*.24); vec2 q=vec2((p.y-a)*.45,10.); q=u2(q,vec2(length(p-vec3(-1.2,.55+abs(sin(t*2.2))*.0+max(0.,1.4-t*4.),.4))-.22,7.)); return q; }`,
    cam: 'ro=vec3(1.6,2.3,5.6); ta=vec3(0.,-.1,0.); z=1.6;',
    sol: 'vec3(-.5,.35,-.75)',
    luz: 'vec3(.95,.97,1.)*2.4',
    niebla: '.05',
    brillo: 'float brillo(float m){ return .9; }',
    cielo: 'vec3 cielo(vec3 r){ return mix(vec3(.72,.80,.84),vec3(.30,.46,.58),smoothstep(0.,.8,r.y)); }',
    color: `vec3 color(float m, vec3 p, vec3 n, vec3 rd){ if(m==7.) return vec3(.55,.02,.02); float r=length(p.xz-vec2(-1.2,.4)); vec2 g=abs(fract(p.xz*2.)-.5); float l=smoothstep(.47,.5,max(g.x,g.y)); return mix(vec3(.16,.32,.38),vec3(.62,.78,.82),l*.6+.25*n2(p.xz*3.)); }`
  },
  cuaderno: {
    pre: '',
    mapa: `vec2 mapa(vec3 p){ vec2 r=vec2(p.y+.12,5.); vec3 q=p; q.xz=rt(-.12)*q.xz; float o=.05*smoothstep(.0,.35,abs(q.x))-.05*smoothstep(1.,1.7,abs(q.x)); r=u2(r,vec2(bx(q-vec3(0,-.03+o,0),vec3(1.65,.05,1.2))*.7,1.)); vec3 l=p-vec3(1.15,.12,.95); l.xz=rt(.55)*l.xz; r=u2(r,vec2(cx(l,.05,.8),2.)); r=u2(r,vec2(max(cy(p-vec3(-2.05,.2,-1.),.42,.32),-cy(p-vec3(-2.05,.32,-1.),.36,.32)),3.)); r=u2(r,vec2(cy(p-vec3(-2.05,.12,-1.),.36,.3),7.)); return r; }`,
    cam: 'ro=vec3(.1,3.9,2.4-t*.08); ta=vec3(0.,0.,.05); z=2.1;',
    sol: 'vec3(-.7,.6,-.35)',
    esc: '.25',
    niebla: '.001',
    amb: '.8',
    color: `vec3 color(float m, vec3 p, vec3 n, vec3 rd){ if(m==5.) return madera(p.xzy*vec3(1.,.5,.5),vec3(.42,.30,.19)); if(m==2.) return vec3(.02,.10,.20); if(m==3.) return vec3(.75,.77,.75); if(m==7.) return vec3(.05,.025,.01); vec2 q=rt(-.12)*p.xz; vec3 c=vec3(.86,.84,.77)*(.94+.08*f2(q*5.)); c=mix(c,vec3(.45,.60,.72),smoothstep(.012,.0,abs(fract(q.y*8.)-.5)/8.)*.4); c*=1.-.4*smoothstep(.12,.0,abs(q.x)); float ink=0.; if(q.x<0.){ float f=floor(q.y*8.); ink=step(.42,n2(vec2(q.x*26.,f*7.)))*step(.55,fract(q.y*8.)+.25*n2(vec2(q.x*40.,f)))*step(-1.45,q.x)*step(q.x,-.2-.5*h1(f))*step(abs(q.y),.98); } else { vec2 u=(q-vec2(.18,-.2))/vec2(1.25,.75); float in1=step(0.,u.x)*step(u.x,1.)*step(abs(u.y),1.); float cu=.75-1.5*exp(-u.x*3.2); float s=smoothstep(.16,.0,abs(-u.y-cu))+.6*smoothstep(.1,.0,abs(-u.y-cu*.5+.3)); ink=max(in1*s*(.5+.6*n2(q*70.)),max(smoothstep(.02,.008,abs(u.x))*step(abs(u.y),1.05),smoothstep(.025,.01,abs(u.y-1.))*step(0.,u.x)*step(u.x,1.05))); } return mix(c,vec3(.05,.09,.20),clamp(ink,0.,1.)*.9); }`
  },
  cabana: {
    expo: '1.',
    pre: VALLE + HIELO(),
    mapa: `vec2 mapa(vec3 p){ vec2 r=vec2(p.y-.06*f2(p.xz*.8),11.); r=u2(r,vec2((p.y-smoothstep(20.,60.,length(p.xz))*(19.*f2(p.xz*.032+1.)+2.)+.3)*.6,11.)); vec3 c=p-vec3(0,.05,0); c.xz=rt(.5)*c.xz; vec2 k=casa(c,vec3(1.35,1.05,1.7)); if(k.y==1.) k.y=5.; if(k.y==2.) k.y=11.; r=u2(r,k); r=u2(r,vec2(cp(p,vec3(-2.6,0,1.),vec3(-2.6,2.9,1.),.035),7.)); vec3 b=p-vec3(-2.6,2.7,1.); r=u2(r,vec2(max(bx(b-vec3(.32,0,0),vec3(.32,.13,.01)),-1.),2.)); return r; }`,
    cam: 'ro=vec3(-3.6+t*.15,1.35,7.4); ta=vec3(-.35,1.5,0.); z=1.6;',
    sol: 'vec3(-.6,.3,.5)',
    luz: 'vec3(.55,.62,.9)*.9',
    amb: '.7',
    niebla: '.014',
    cielo: `vec3 cielo(vec3 r){ return mix(vec3(.55,.42,.50),vec3(.08,.14,.30),smoothstep(-.02,.5,r.y))*(.85+.3*f2(vec2(r.x*3.,r.y*12.))); }`,
    propia: `vec3 luzpropia(float m, vec3 p){ vec3 c=p; c.xz=rt(.5)*c.xz; vec3 q=c; q.z=abs(q.z); float w=step(max(abs(abs(q.x)-.68)-.17,abs(q.y-1.25)-.26),0.)*step(abs(q.z-1.66),.1); vec3 lu=vec3(1.,.55,.2); vec3 a=c-vec3(0,.7,2.6); return lu*(w*3.5+.35/(.4+dot(a,a))*(m==11.?.9:.3)); }`,
    color: D.color
  },
  amanecer: {
    pre: VALLE + HIELO(),
    mapa: `vec2 mapa(vec3 p){ vec2 r=vec2(p.y,10.); r=u2(r,vec2((p.y-smoothstep(28.,66.,length(p.xz))*(16.*f2(p.xz*.03+5.)+2.)+.3)*.6,11.)); return r; }`,
    cam: 'ro=vec3(t*.5,.85+t*.04,6.); ta=vec3(t*.5+.2,1.2,-6.); z=1.35;',
    sol: 'vec3(.06,.13,-.95)',
    luz: 'vec3(1.,.70,.42)*3.4',
    niebla: '.012',
    cielo: `vec3 cielo(vec3 r){ float s=max(0.,dot(r,normalize(vec3(.06,.13,-.95)))); return mix(vec3(.98,.62,.40),vec3(.28,.42,.62),smoothstep(-.02,.5,r.y))*(.8+.35*f2(vec2(r.x*3.,r.y*14.)))+pow(s,60.)*vec3(1.4,1.,.6)+smoothstep(.9992,.9996,s)*3.; }`
  }
}

/** El hielo de un lago: placas, grietas blancas en capas y burbujas atrapadas. */
function HIELO() {
  return `float gri(vec2 p, float e){ vec2 q=p*e+vec2(1.6*f2(p*e*.7),1.6*f2(p*e*.7+9.)); vec2 i=floor(q),f=fract(q); float a=9.,b=9.; for(int x=-1;x<2;x++) for(int y=-1;y<2;y++){ vec2 g=vec2(x,y); vec2 o=vec2(h2(i+g),h2(i+g+17.))+g-f; float d=dot(o,o); if(d<a){ b=a; a=d; } else b=min(b,d); } return sqrt(b)-sqrt(a); }
vec3 hielo(vec3 p, vec3 rd, float corre){ vec2 q=p.xz; float n=f2(q*.35); vec3 c=mix(vec3(.015,.07,.10),vec3(.10,.27,.33),n);
 for(int i=0;i<3;i++){ float k=float(i); vec2 u=q-rd.xz/max(.12,-rd.y)*k*.16; float g=gri(u+k*3.7,.42+.22*k); float an=.016+.02*n2(u*3.); c+=smoothstep(an*(1.+k),0.,g)*vec3(.62,.80,.84)*(k==0.?.95:.42)*smoothstep(.2,.6,n2(u*.5+k)); c+=smoothstep(.25,.0,g)*vec3(.05,.10,.11); float b=n2(u*9.+k*5.); c+=smoothstep(.80,.88,b)*.22*vec3(.7,.9,.95); }
 if(corre>.5){ float x=t*2.6-1.6; float y=.55*sin(q.x*1.6)+.35*(f2(vec2(q.x*2.4,3.))-.5)-.2; float d=abs(q.y-y); float v=smoothstep(x+.05,x-.15,q.x); c+=v*(smoothstep(.022,.0,d)*1.5+smoothstep(.3,.0,d)*.16)*vec3(.85,.97,1.); float r=abs(q.y-y-.5*max(0.,fract(q.x*.8)-.3)*sign(sin(floor(q.x*.8)*9.))); c+=v*smoothstep(.012,.0,r)*.8*vec3(.8,.95,1.); }
 float ni=smoothstep(.55,.72,f2(q*.55+4.))*(1.-.9*corre); return mix(c,vec3(.80,.86,.92),ni*.8); }
float pinosn(vec3 p, float o){ float d=1e3; if(o>4.) return o; vec2 c=floor(p.xz/2.6); for(int i=-1;i<2;i++) for(int j=-1;j<2;j++){ vec2 k=c+vec2(i,j); vec2 u=(k+.3+.4*vec2(h2(k),h2(k+7.)))*2.6; float b=22.-length((u-vec2(0,-8.))*vec2(1.,.72)+3.*n2(u*.12)); if(b>-.9||h2(k+5.)>.72) continue; float y=max(0.,-b)*.35*(f2(u*.07)*2.2)-.2; d=min(d,pino(p-vec3(u.x,y,u.y),1.7+1.7*h2(k+1.))); } return d; }`
}

const FONDOS = {
  // Dónde se graban: un taller con estantes y una ventana, y un laboratorio de madera clara.
  taller: {
    expo: '1.',
    pre: '',
    mapa: `vec2 mapa(vec3 p){ vec2 r=vec2(p.z+3.,1.); r=u2(r,vec2(p.y+3.6,5.)); vec3 q=p-vec3(1.9,0,-2.55); q.y=mod(q.y+.65,1.3)-.65; r=u2(r,vec2(max(bx(q-vec3(0,-.6,0),vec3(1.7,.05,.4)),abs(p.y)-3.1),5.)); float k=floor((p.x-.2)/.26); vec3 b=vec3(mod(p.x-.2,.26)-.13,mod(p.y+.65,1.3)-.65,p.z+2.5); float f=floor((p.y+.65)/1.3); float a=.28+.22*h2(vec2(k,f)); r=u2(r,vec2(max(max(bx(b-vec3(0,-.55+a,0),vec3(.1,a,.25)),max(.35-p.x,p.x-3.4)),max(abs(p.y)-3.,step(.86,h2(vec2(k,f+4.)))*.2)),20.)); r=u2(r,vec2(max(bx(p-vec3(-2.4,.5,-2.95),vec3(1.05,1.6,.14)),-bx(p-vec3(-2.4,.5,-2.8),vec3(.93,1.48,.5))),5.)); r=u2(r,vec2(bx(p-vec3(-2.4,.5,-2.97),vec3(.95,1.5,.04)),9.)); r=u2(r,vec2(min(bx(p-vec3(-2.4,.5,-2.9),vec3(.03,1.5,.05)),bx(p-vec3(-2.4,.5,-2.9),vec3(.95,.03,.05))),5.)); vec3 l=p-vec3(-.55,-.9,-2.3); r=u2(r,vec2(min(cy(l,.03,1.2),max(length(l.xz)-.5+.28*(l.y-1.2),abs(l.y-1.45)-.35)),l.y>1.05?21.:7.)); return r; }`,
    cam: 'ro=vec3(0.,-.2,5.4); ta=vec3(0.,-.2,-3.); z=1.55;',
    sol: 'vec3(-.75,.35,.6)',
    luz: 'vec3(1.,.84,.64)*1.0',
    amb: '.55',
    cielo: 'vec3 cielo(vec3 r){ return vec3(.34,.30,.27); }',
    niebla: '.001',
    propia:
      'vec3 luzpropia(float m, vec3 p){ if(m==9.) return vec3(1.2,1.35,1.5); if(m==21.) return vec3(2.2,1.25,.55); vec3 a=p-vec3(-.55,.5,-2.1); return vec3(1.,.55,.22)*.28/(.25+dot(a,a)); }',
    color: `vec3 color(float m, vec3 p, vec3 n, vec3 rd){ if(m==20.){ float k=h2(vec2(floor((p.x-.2)/.26),floor((p.y+.65)/1.3))); return k<.3?vec3(.30,.08,.05):k<.55?vec3(.08,.16,.18):k<.8?vec3(.42,.32,.18):vec3(.12,.10,.09); } if(m==5.) return madera(p,vec3(.24,.13,.07)); if(m==1.) return vec3(.30,.34,.32)*(.9+.2*f2(p.xy*2.)); return vec3(.1); }`
  },
  estudio: {
    pre: '',
    mapa: `vec2 mapa(vec3 p){ vec2 r=vec2(p.z+3.,1.); r=u2(r,vec2(max(bx(p-vec3(-1.9,.2,-2.95),vec3(1.7,1.25,.06)),-1.),20.)); vec3 q=p-vec3(2.5,0,-2.6); q.y=mod(q.y+.8,1.6)-.8; r=u2(r,vec2(max(bx(q-vec3(0,-.7,0),vec3(1.3,.05,.38)),abs(p.y)-3.1),5.)); for(int i=0;i<7;i++){ float k=float(i); float y=-1.5+1.6*mod(k,3.)+.05; vec3 c=p-vec3(1.55+.42*mod(k*1.7,4.6),y,-2.5); float h=.22+.2*h1(k); r=u2(r,vec2(k<4.?cy(c-vec3(0,h,0),.13+.06*h1(k*3.),h):length(c-vec3(0,.24,0))-.24,k<4.?22.:23.)); } r=u2(r,vec2(p.y+3.6,5.)); return r; }`,
    cam: 'ro=vec3(0.,-.2,5.4); ta=vec3(0.,-.2,-3.); z=1.55;',
    sol: 'vec3(-.6,.6,.7)',
    luz: 'vec3(1.,.95,.88)*1.3',
    amb: '.9',
    cielo: 'vec3 cielo(vec3 r){ return vec3(.46,.50,.53); }',
    niebla: '.001',
    brillo: 'float brillo(float m){ return m==22.?.6:0.; }',
    color: `vec3 color(float m, vec3 p, vec3 n, vec3 rd){ if(m==20.){ vec2 q=p.xy-vec2(-1.9,.2); float a=f2(q*1.3+3.); float l=smoothstep(.02,.0,abs(fract(a*9.)-.5)/9.*3.); vec3 c=mix(vec3(.50,.62,.66),vec3(.72,.74,.66),smoothstep(.4,.6,a)); return mix(c,vec3(.18,.28,.34),l*.7)*(max(abs(q.x)-1.6,abs(q.y)-1.15)>0.?.2:1.); } if(m==5.) return madera(p,vec3(.50,.36,.22)); if(m==22.) return vec3(.30,.48,.52); if(m==23.) return vec3(.62,.22,.12); return vec3(.40,.46,.47); }`
  }
}
Object.assign(ESCENAS, FONDOS)

const HIELADO = 'if(m==10.) return hielo(p,rd,CORRE); if(m==11.) return vec3(.78,.84,.92)*(.8+.3*f2(p.xz*2.));'

/** El programa de una escena, con lo que no dice tomado de `D`. */
export function codigo(nombre, muestras) {
  const e = ESCENAS[nombre]
  if (!e) throw new Error(`no hay escena «${nombre}»`)
  const v = (k) => e[k] ?? D[k]
  let color = v('color')
  if (e.pre.includes('vec3 hielo(')) color = color.replace('vec3 rd){', 'vec3 rd){ ' + HIELADO)
  else if (nombre === 'termometro' || nombre === 'testigo') color += ''
  const def = {
    SOL: v('sol'),
    LUZ: v('luz'),
    AMB: v('amb'),
    NIEBLA: v('niebla'),
    LEJOS: v('lejos'),
    SALTO: v('salto'),
    PASOS: v('pasos'),
    ESC: v('esc'),
    RELOJ: e.reloj || RELOJ,
    CORRE: e.corre || '0.',
    MUESTRAS: muestras,
    EXPO: e.expo || '.66'
  }
  return (
    COMUN.replace(
      '#define PI',
      Object.entries(def)
        .map(([k, x]) => `#define ${k} ${x}`)
        .join('\n') + '\n#define PI'
    ) +
    e.pre +
    '\n' +
    e.mapa +
    '\n' +
    v('cielo') +
    '\n' +
    v('brillo') +
    '\n' +
    v('propia') +
    '\n' +
    v('encima') +
    '\n' +
    color +
    `\nvoid camara(out vec3 ro, out vec3 ta, out float z){ ${e.cam} }` +
    FINAL
  )
}

export class Escena {
  constructor(gl, nombre, muestras = 2) {
    this.gl = gl
    const p = gl.createProgram()
    for (const [t, s] of [
      [
        gl.VERTEX_SHADER,
        '#version 300 es\nvoid main(){ vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2); gl_Position=vec4(p*2.-1.,0.,1.); }'
      ],
      [gl.FRAGMENT_SHADER, codigo(nombre, muestras)]
    ]) {
      const o = gl.createShader(t)
      gl.shaderSource(o, s)
      gl.compileShader(o)
      if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(`${nombre}: ${gl.getShaderInfoLog(o)}`)
      gl.attachShader(p, o)
    }
    gl.linkProgram(p)
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`${nombre}: ${gl.getProgramInfoLog(p)}`)
    // biome-ignore lint/correctness/useHookAtTopLevel: es WebGL, no un hook de React
    gl.useProgram(p)
    gl.bindVertexArray(gl.createVertexArray())
    this.p = p
  }
  /** Por franjas, para que la tarjeta de video no corte un dibujo largo. */
  async cuadro(t, w, h, punto, acerca) {
    const gl = this.gl,
      u = (n) => gl.getUniformLocation(this.p, n)
    gl.viewport(0, 0, w, h)
    gl.uniform2f(u('R'), w, h)
    gl.uniform1f(u('t'), t)
    gl.uniform2f(u('punto'), ...punto)
    gl.uniform1f(u('acerca'), acerca)
    gl.enable(gl.SCISSOR_TEST)
    const paso = Math.ceil(h / 8)
    for (let y = 0; y < h; y += paso) {
      gl.scissor(0, y, w, paso)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      gl.finish()
    }
    gl.disable(gl.SCISSOR_TEST)
  }
}
