/** Los sombreadores: un solo pincel para todo lo vivo, el corte del suelo por capas, el cielo que cambia de hora y el revelado. */
const RUIDO = /* glsl */ `
uniform sampler2D uR; uniform vec3 uSol, uSolC, uCielo, uRebote, uFoco, uFocoC, uNiebla; uniform float uT, uMojado, uBrillaSuelo; uniform sampler2D uSM; uniform mat4 uSMat; uniform vec3 cam; uniform vec4 uFrente;
vec4 R(vec2 p){ return texture(uR, p); }
#ifdef LLANO
float alto(vec2 p){ return 0.; }
#else
float alto(vec2 p){ float x=p.x,z=p.y; float s = z < -1.6 ? (0.11*cos(z*2.4)+0.1)*clamp((-1.6-z)/1.5,0.,1.) : 0.; return 0.2*exp(-(x*x*0.8+(z+0.1)*(z+0.1)*0.7))+0.03*sin(x*1.7+0.5)+0.018*sin(x*4.1+z*2.0)+s; }
#endif
float sombra(vec3 P, vec3 N){ vec4 q = uSMat*vec4(P+N*0.02+uSol*0.012,1.); vec3 c = q.xyz/q.w*0.5+0.5; if(c.x<0.||c.x>1.||c.y<0.||c.y>1.||c.z>1.) return 1.; float s=0.; float e=1.1/2048.; float g = R(P.xy*7.3+P.z*3.1).b*6.283; mat2 m = mat2(cos(g),sin(g),-sin(g),cos(g));
 s+=step(c.z-.0008,texture(uSM,c.xy+m*vec2(1.2,.3)*e).r); s+=step(c.z-.0008,texture(uSM,c.xy+m*vec2(-1.,.9)*e).r); s+=step(c.z-.0008,texture(uSM,c.xy+m*vec2(.2,-1.7)*e).r); s+=step(c.z-.0008,texture(uSM,c.xy+m*vec2(-.5,-.4)*e).r); s+=step(c.z-.0008,texture(uSM,c.xy+m*vec2(.7,2.1)*e).r); return s/5.; }
#ifdef LLANO
// el sol entra por la ventana: un charco de luz con la sombra de su marco sobre la mesa y otro en la pared
float cruza(float x, float a, float w, float b){ return 1.-.72*smoothstep(w+b,w-b,abs(x-a)); }
float ventana(vec3 P){ if(P.x>4.2||P.x<-4.4) return 1.; if(P.z<-1.9){ vec2 q=vec2(P.x-1.0-.35*(P.y-1.6),P.y-1.5); float w=smoothstep(1.3,1.12,abs(q.x))*smoothstep(1.15,1.,abs(q.y))*cruza(q.x,.1,.05,.05)*cruza(q.y,.15,.045,.05); return mix(.1,1.,w*(.75+.25*R(P.xy*.13).r)); }
 vec2 q=P.xz-uSol.xz*(.5*P.y/max(.2,uSol.y)); q=vec2(q.x*.94+q.y*.34,q.y*.94-q.x*.34); float e=.1+.05*P.y; float w=smoothstep(2.15+e,2.15-e,abs(q.x-.45))*smoothstep(1.2+e,1.2-e,abs(q.y+.02)); w*=cruza(q.x,-.98,.05,e*.7)*cruza(q.x,1.98,.05,e*.7)*cruza(q.y,-.74,.045,e*.7); return mix(.14,1.,w); }
#else
float ventana(vec3 P){ return 1.; }
#endif
// lo que se refleja en la loza, el metal y el vidrio: el cielo del huerto, o el cuarto con su ventana
vec3 entorno(vec3 d, float fino){
#ifdef LLANO
 vec3 c=mix(vec3(.16,.12,.09),vec3(.62,.58,.5),smoothstep(-.35,.7,d.y))*(.45+.55*uCielo*1.6); vec2 v=vec2(d.x+.55,d.y-.34); float b=mix(.02,.3,fino); float w=smoothstep(.3+b,.3-b,abs(v.x))*smoothstep(.3+b,.3-b,abs(v.y)); w*=1.-.75*smoothstep(.03+b*.3,.0,abs(v.x))*(1.-fino); c+=uSolC*w*mix(2.1,.9,fino); c+=vec3(.95,.97,1.)*smoothstep(.12+b,.02,abs(d.x-.75))*.22; return c;
#else
 vec3 c=mix(uRebote*.5,mix(uNiebla,uCielo*1.25,smoothstep(.0,.6,d.y)),smoothstep(-.08,.1,d.y)); return c+uSolC*pow(max(0.,dot(d,uSol)),mix(180.,8.,fino))*mix(2.4,.5,fino);
#endif
}
vec3 niebla(vec3 c, vec3 P){ float d = length(P-cam); float f = 1.-exp(-max(0.,d-17.)*0.0095); return mix(c,uNiebla,f*clamp(.3+P.y*.1+max(0.,-P.z)*.05,0.,1.)); }
`
export const V_VIVO = /* glsl */ `${RUIDO}
in vec4 aM; in vec3 color; out vec3 vP, vN, vC; out vec4 vM; out vec2 vU;
#ifdef QUIETO
in vec4 aI;
#endif
void main(){ vec3 p = position; vec3 n = normal;
#ifdef QUIETO
 float a = aI.w*6.283; mat2 m = mat2(cos(a),sin(a),-sin(a),cos(a)); float e = .8+.4*fract(aI.w*7.7); p.xz = m*p.xz*e; n.xz = m*n.xz; p.y *= e; float k = clamp(p.y/6.,0.,1.); p.x += k*k*.5*(sin(uT*1.6-aI.x*.5+aI.z)+.5); p += vec3(aI.x, alto(aI.xz), aI.z);
#endif
 vP = p; vN = n; vC = color;
#ifdef QUIETO
 vC *= mix(vec3(.34,.5,.42), vec3(.66,.62,.42), fract(aI.w*13.3));
#endif
 vM = aM; vU = uv; gl_Position = projectionMatrix*viewMatrix*vec4(p,1.); }`
export const F_VIVO = /* glsl */ `${RUIDO}
in vec3 vP, vN, vC; in vec4 vM; in vec2 vU; out vec4 sale;
void main(){ int t = int(vM.x+.5); vec3 V = normalize(cam-vP); vec3 N = normalize(vN); bool hoja = t>=1&&t<=3||t==7; if(dot(N,V)<0.) N=-N; float d = length(cam-vP);
 vec3 c = vC; float tr = vM.y, br = vM.z; float rel = 0.; float s = vM.w*17.;
 vec3 q = vP*.9; float n1 = R(vU*vec2(.5,.9)+s*.13).r, n2 = R(vP.xy*.55+vP.z*.3+s*.07).r; float fino = R(vP.xy*3.1+vP.zx*1.7).b;
 if(t==1){ float u=vU.x, v=vU.y; float ner = smoothstep(.13,.015,abs(u))*(1.-v*.55); float par = abs(fract(u*11.+.5)-.5)*2.; par = smoothstep(.0,.55,par); c = mix(c*vec3(.7,.8,.55), c*vec3(1.16,1.1,.95), par*.55+.3); c = mix(c, c*vec3(1.6,1.5,1.35)+vec3(.05,.06,.015), ner*.85); c *= .78+.5*n1; c = mix(c, c*vec3(1.3,1.12,.7), smoothstep(.55,.8,n2)*.5); c = mix(c,c*vec3(1.35,1.25,.8),smoothstep(.86,1.,abs(u))*.6); rel = (par-.5)*.1+ner*.25; }
 else if(t==2){ float u=vU.x, v=vU.y; float ner=smoothstep(.07,.01,abs(u))*(1.-v*.6); float l=abs(fract(v*6.-abs(u)*1.15)-.5)*2.; float lat=smoothstep(.2,.02,l)*(1.-abs(u)*.7); c*= .82+.36*n1; c=mix(c*vec3(.84,.93,.8),c,smoothstep(0.,.5,l)); c=mix(c,c*1.35+vec3(.05,.07,.01),max(ner,lat*.6)); c=mix(c,c*vec3(1.25,1.15,.6),smoothstep(.9,1.,abs(u))*.5); rel=-lat*.25+smoothstep(.1,.6,l)*.12; }
 else if(t==3){ float a=vU.x*3.1416, r=vU.y; float k=a/1.2566; float m=abs(k-floor(k+.5)); float ner=smoothstep(.05/(r+.12),.008/(r+.12),m*1.2566)*(1.-r*.5); float l=abs(fract(r*5.5-m*1.9)-.5)*2.; float lat=smoothstep(.2,.02,l)*smoothstep(0.,.15,r)*(1.-.5*r); float man=smoothstep(.52,.72,R(vec2(k*.19+s,r*.42)).r+.2*(1.-smoothstep(0.,.25,m)))*smoothstep(.1,.3,r)*smoothstep(1.,.7,r); c*=.76+.5*n1; c=mix(c,c*vec3(1.55,1.5,1.5)+vec3(.05,.07,.05),man*.55); c=mix(c,c*1.4+vec3(.07,.1,.02),max(ner,lat*.55)); c=mix(c,c*vec3(1.3,1.2,.7),smoothstep(.93,1.,r)*.6); rel=-lat*.3-ner*.4+smoothstep(0.,.6,l)*.16; }
 else if(t==4){ float e=R(vec2(vU.x*3.,vU.y*.22)+s).r; float fi=R(vec2(vU.x*4.,vU.y*.06)+s).g; c*=.74+.5*e; c=mix(c,c*vec3(1.2,1.16,1.),smoothstep(.35,.7,fi)*.5); rel=(fi-.5)*.3; }
 else if(t==5){ float e=R(vec2(vU.x*1.5,vU.y*2.)+s).r; c*=.78+.42*e; rel=(e-.5)*.5; c*=mix(vec3(.72,.6,.48),vec3(1.),smoothstep(-.1,.7,N.z)); }
 else if(t==6||t==11||t==12||t==13){ float e=R(vU*vec2(1.,1.3)+s*.1).r; c*=.82+.36*e; if(t==12){ float mm=smoothstep(.56,.6,R(vU*vec2(1.,.8)+.37).r); c=mix(c,vec3(.72,.42,.3),mm*.75); } if(t==13) rel=(R(vU*vec2(2.,1.)).g-.5)*.12; }
 else if(t==7){ float ve=smoothstep(.25,.0,abs(fract(vU.x*10.+.5)-.5)*2.)*.4; c*=.86+.3*n1; c=mix(c,c*vec3(1.,.72,.35),ve*smoothstep(.1,.8,vU.y)); c*=mix(vec3(.9,.72,.4),vec3(1.),smoothstep(.0,.5,vU.y)); }
 else if(t==8){ c*=.8+.4*n2; }
 else if(t==14){ c*=.97+.06*n2; }
 else if(t==15){ c*=.9+.2*R(vec2(vU.x*6.,vU.y*.3)).a; }
 else if(t==16){ vec2 h=vU*vec2(70.,56.); float tr2=sin(h.x*3.1416)*sin(h.y*3.1416); c*=.86+.2*n1+.1*tr2; rel=tr2*.1*clamp(1.5-d*.25,0.,1.); }
 else if(t==17){ vec2 h=(abs(vN.y)>.6?vP.xz:abs(vN.x)>.6?vP.zy:vP.xy); float g=R(h*.55).g; float g2=R(h*1.4+.3).g; float po=max(smoothstep(.34,.12,g),smoothstep(.3,.1,g2)*.7); c=mix(c,c*vec3(.42,.34,.25),po*.8); rel=-po*.5; }
 else if(t==18){ float e=R(vP.xy*.9+vP.z*.5).r, g=R(vP.xy*2.6+vP.z).a; c*=.78+.42*e; c=mix(c,c*vec3(1.35,1.3,1.25),smoothstep(.62,.8,g)*.35); rel=(g-.5)*.16+.05*sin(vU.y*64.); br+=vM.w*.25; }
 else if(t==19){ vec2 h=abs(vN.y)>.6?vP.xz:vP.xy; h=s>1.?h:vU*vec2(1.,.6); float e=R(vec2(h.x*.16,h.y*1.9)+s*.1).r, g=R(vec2(h.x*.5,h.y*7.)+s*.2).a; c*=.68+.5*e+.22*(g-.5); rel=(g-.5)*.06; }
 else if(t==21){ vec2 h=vP.xy*vec2(1.15,2.3); h.x+=.5*mod(floor(h.y),2.); vec2 f=abs(fract(h)-.5)*2.; float j=max(smoothstep(.955,.985,f.x),smoothstep(.91,.965,f.y)); float id=R(floor(h)*.137+.05).b; c*=.86+.24*id; c=mix(c,vec3(.55,.5,.43),j); br*=1.-j*.9; N=normalize(N+vec3((id-.5)*.05,(fract(id*7.)-.5)*.05,0.)); rel=-j*.12; }
 else if(t==22){ vec2 h=abs(vN.y)>.6?vP.xz:vP.xy; float e=R(h*.3).r, g=R(h*1.7).b; c*=.84+.28*e; c=mix(c,c*vec3(.62,.58,.54),smoothstep(.8,1.,R(h*2.3+.2).a)*.5); c*=.97+.06*g; }
 else if(t==23){ sale=vec4(c*(1.+vM.y*2.),1.); return; }
 else if(t==24){ float e=R(vU*vec2(1.3,.9)+s*.1).r; float pu=smoothstep(.16,.04,R(vU*vec2(1.6,1.1)+s).g); c*=.86+.24*e; c=mix(c,c*1.35+.03,pu*.35); rel=(R(vU*vec2(2.,1.4)+s).g-.5)*.05; }
 else if(t==26){ vec2 h=vP.xy*vec2(6.5,3.6); float g=R(h).g, g2=R(h*.5+.3).r; float pa=smoothstep(.4,.6,g); c*=(.7+.3*g2)*(1.1-.9*g); c=mix(c,c*vec3(.42,.62,.3),pa*.8); rel=-g*.03; }
 else if(t==27){ vec2 h=abs(vN.y)>.6?vP.xz:vP.xy; vec4 a=R(h*.55), b=R(h*1.9+.2); float cl=smoothstep(.3,.08,b.g)*step(.55,R(floor(h*26.)*.0173).b), ve=smoothstep(.035,.0,abs(a.r-.5+.12*(b.r-.5))); c*=.62+.7*a.r+.3*(b.a-.5); c=mix(c,c*3.2+vec3(.05,.045,.04),cl*.75); c=mix(c,c*2.4+.02,ve*.4); br*=.75+.25*b.r; }
 else if(t==28){ vec2 h=abs(vN.y)>.6?vP.xz:vP.xy; float f=floor(h.y*3.4); float l=h.x*.42+R(vec2(f*.13,.4)).b*3.; float id=R(vec2(f*.17,floor(l)*.23)+.03).b; float j=max(smoothstep(.475,.495,abs(fract(h.y*3.4)-.5)),smoothstep(.492,.498,abs(fract(l)-.5))); float e=R(vec2(h.x*.2+id*7.,h.y*2.3)).r, g=R(vec2(h.x*.55+id,h.y*9.)).a; c*=mix(.62,1.18,id)*(.72+.5*e+.25*(g-.5)); c=mix(c,c*vec3(.3,.22,.16),j); rel=-j*.02+(g-.5)*.015; br*=1.-j; }
 else if(t==25){ c*=.9+.2*R(vec2(vU.x*1.2,vU.y)).r; }
 else { c*=.86+.28*n2; }
 N=normalize(N+ (rel!=0. ? (-dFdx(rel)*normalize(dFdx(vP)+1e-6)-dFdy(rel)*normalize(dFdy(vP)+1e-6))*1.1 : vec3(0.)));
 float h0=alto(vP.xz);
#ifdef LLANO
 float bajo=0.;
#else
 float bajo=smoothstep(.05,-.25,vP.y-h0)*step(-.6,vP.z);
#endif
 float L=dot(N,uSol); float sh=sombra(vP,N)*(1.-bajo*.75)*ventana(vP);
 float dif=max(0.,(L+.22)/1.22); dif*=dif*.35+.65; float atras=max(0.,-L*.85+.15)*tr; vec3 H=normalize(uSol+V); float es=pow(max(0.,dot(N,H)),mix(7.,90.,br))*br*(hoja?.55:1.1); float fre=pow(1.-max(0.,dot(N,V)),3.5);
 float ao=mix(.42,1.,smoothstep(-.1,.95,vP.y-h0)); if(bajo>.5) ao=.55;
#ifdef LLANO
 ao=mix(.6,1.,smoothstep(0.,.5,vP.y)); if(vP.y<-.02) ao=.55; if(vP.z<-1.6) ao=.9; if(abs(vN.y)>.9&&(t==19||t==22||t==27||t==28)) ao=.95;
#endif
 vec3 amb=mix(uRebote,uCielo,N.y*.5+.5)*ao*(1.-bajo*.6);
 vec3 lz=uSolC*sh*dif+amb; vec3 o=c*lz; o+=c*vec3(1.25,1.3,.5)*uSolC*atras*sh*1.05; o+=uSolC*es*sh*mix(vec3(1.),c*2.,.25)*(t==27?.16:.55)+uCielo*fre*(.05+br*.14)*(1.-bajo);
 vec3 F=uFoco-vP; float fd=length(F); F/=fd; float fl=max(0.,dot(N,F)*.8+.2)/(1.+fd*fd*.028); 
#ifdef LLANO
 o+=c*uFocoC*fl*.55;
#else
 o+=c*uFocoC*fl*.12*(1.-bajo);
#endif
 o+=c*uFocoC*fl*bajo+uFocoC*bajo*pow(max(0.,dot(N,normalize(F+V))),40.)*br*(t==18?.1:.5); 
 if(t==8||t==9){ float ay=(1.-sh)*(1.-bajo)*(.35+.65*max(0.,dot(N,V))); o+=c*(uCielo*.55+uSolC*.2)*ay; } // en la sombra, el bicho se sigue viendo
 if(t==14||t==15||t==24||t==25||t==18||t==21||t==22||t==19||t==27||t==28){ float ru=t==15?.3:t==27?.16:t==28?.5:t==14||t==24?mix(.75,.12,br):.7; vec3 re=entorno(reflect(-V,N),ru)*mix(.55,1.,sh); float fr=t==15?.68:(.035+.6*pow(1.-max(0.,dot(N,V)),5.))*br; if(t==27) fr=(.035+.42*pow(1.-max(0.,dot(N,V)),4.))*br; o=t==15?mix(o*.8,re*c*1.35,fr):o+re*fr; }
 if(t==10){ o+=vC*vM.y*(.55+.5*fre); o+=vec3(1.,.55,.5)*fre*.25; } if(t==9) o+=pow(max(0.,dot(N,normalize(vec3(-.4,.8,.5)))),60.)*.9;
 o*=.94+.12*fino; sale=vec4(niebla(o,vP),1.); }`
/** Lo transparente: alas, vidrio, agua, hielo y bolsa. `uFondo` es lo opaco ya pintado, que se ve torcido a través de ello. */
export const F_CLARO = /* glsl */ `${RUIDO}
in vec3 vP, vN, vC; in vec4 vM; in vec2 vU; out vec4 sale; uniform sampler2D uFondo; uniform vec2 uPx;
void main(){ int t=int(vM.x+.5); vec3 V=normalize(cam-vP); vec3 N=normalize(vN); bool atras=dot(N,V)<0.; if(atras) N=-N; float s=vM.w; vec2 p=gl_FragCoord.xy*uPx; float nv=max(0.,dot(N,V)); float d=length(cam-vP); vec3 VN=mat3(viewMatrix)*N; vec3 H=normalize(uSol+V); float sh=.35+.65*sombra(vP,N)*ventana(vP);
 if(t==20){ float ve=smoothstep(.12,.02,abs(fract(vU.y*3.+abs(vU.x))-.5)); sale=vec4(mix(vec3(.9,.95,1.),vec3(.35,.25,.15),ve*.6)*(.5+.5*uSolC.r*.4),.34+ve*.3); return; }
 if(t==31){ vec2 on=vec2(R(vP.xy*.5+uT*.05).r,R(vP.xz*.5-uT*.06).r)-.5; if(s>.5&&s<1.5) N=normalize(N+vec3(on.x,0.,on.y)*.5); vec2 q=p+(VN.xy*.03+on*.012)*(6./(d+1.)); vec3 f=texture(uFondo,q).rgb; vec3 c=vC; if(s>.5) f=mix(f,vec3(dot(f,vec3(.3,.5,.2))),.72); float es=pow(max(0.,dot(N,H)),140.)*(s>1.5?.15:1.); float fr=.03+.8*pow(1.-nv,4.); vec3 o=mix(f,f*(c*1.5+.18)+c*(uCielo*(s>1.5?.5:.22)+uSolC*(s>1.5?.14:.05)),s>1.5?.72:.6); o=mix(o,entorno(reflect(-V,N),.1),fr*.7); o+=uSolC*es*sh*1.4; if(s<.5||s>1.5) o+=uCielo*.28*smoothstep(.93,1.,s>1.5?vU.y:0.); sale=vec4(o,1.); return; }
 if(t==33){ float ar=R(vU*vec2(3.,.9)+s*.1).r+.5*R(vU*vec2(7.,2.3)).a; vec3 n2=normalize(N+vec3(dFdx(ar),dFdy(ar),0.)*14.*clamp(4./d,.3,1.)); float fr=pow(1.-max(0.,dot(n2,V)),2.); float es=pow(max(0.,dot(n2,H)),34.); vec3 re=entorno(reflect(-V,n2),.25); float a=.07+.34*fr+.5*es*sh+.16*smoothstep(.78,1.02,ar); sale=vec4((vC*(uCielo*.8+uSolC*.35)+re*.5)*.75+uSolC*es*1.1,min(.82,a)*(atras?.5:1.)); return; }
 float fr=pow(1.-nv,t==32?2.2:3.); vec3 re=entorno(reflect(-V,N),t==32?.25:.05); float es=pow(max(0.,dot(N,H)),t==32?60.:220.);
 if(t==32){ float gr=R(vP.xy*.8+vP.z+s).r; vec3 f=texture(uFondo,p+VN.xy*.06*(4./(d+1.))+(gr-.5)*.02).rgb; float ne=smoothstep(.5,.78,gr+.3*R(vP.xy*3.1).a*(1.-fr)); vec3 o=f*(vC*.9+.1)+uCielo*.1; o=mix(o,vec3(.85,.93,.97)*(uCielo*.9+uSolC*.3),ne*.55); o=mix(o,re,fr*.55); o+=uSolC*es*sh*1.6; sale=vec4(o,.97); return; }
 if(s>1.5&&s<2.5){ sale=vec4(re*.6+uSolC*es*1.5+vec3(.3),.1+.55*fr+.6*es); return; } // espuma
 vec3 f=texture(uFondo,p-VN.xy*.05*(1.-nv)).rgb; float bo=smoothstep(.5,.06,nv); vec3 o=mix(f*vC*.62,re,clamp(.12+fr*.75,0.,1.)); o+=uSolC*es*sh*1.7; float a=s>2.5?.3+.5*fr:clamp(.035+bo*.8+fr*.3+es*1.2,0.,.95); sale=vec4(o,atras?a*.55:a); }`
/** El suelo: el corte de frente y la tierra de arriba. uv: x, y de la malla; `vD`, cuánto hay hasta la superficie. */
export const V_SUELO = /* glsl */ `${RUIDO}
in float aD; in vec3 color; out vec3 vP, vN, vC; out float vD; void main(){ vP=position; vN=normal; vD=aD; vC=color; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }`
export const F_SUELO = /* glsl */ `${RUIDO}
in vec3 vP, vN, vC; in float vD; out vec4 sale; uniform vec4 uHo[6]; uniform vec2 uHr[6]; uniform vec4 uOlla[2], uHalo[2], uFoso; uniform float uPerfil[14];
float medio(float y){ float k=clamp(y/1.3,0.,1.)*13.; int i=int(min(k,12.)); return y<0.||y>1.3?0.:mix(uPerfil[i],uPerfil[i+1],k-float(i)); }
float caps(vec2 p, vec2 a, vec2 b){ vec2 q=p-a, r=b-a; return length(q-r*clamp(dot(q,r)/max(1e-4,dot(r,r)),0.,1.)); }
float H(vec2 p){ vec4 a=R(p*.21), b=R(p*.83+.3), c=R(p*2.9+.7); vec4 f=R(p*7.3+.1); return a.r*1.0+(1.-b.g)*.15+b.a*.3+(1.-c.g)*.1+c.r*.12+f.a*.06; }
void main(){ for(int i=0;i<2;i++) if(uOlla[i].z>0.&&vP.z>-1.3){ vec3 q=(vP-vec3(uOlla[i].xy,0.))/uOlla[i].z; if(length(q.xz*vec2(1.,step(vP.z,-.02)))<medio(q.y)*.985*uOlla[i].w) discard; }
 if(uFoso.w>0.&&vP.z>-.62){ float n=R(vP.xy*1.3+.2).r-.5, n2=R(vP.xy*4.1).b-.5; if(vP.y>uFoso.y+n*.1+n2*.04 && abs(vP.x-uFoso.x)<uFoso.z+(vP.y-uFoso.y)*.3+n*.14+n2*.05) discard; }
 vec3 N=normalize(vN); vec3 V=normalize(cam-vP); bool corte = abs(N.z)>.6 && vD>-.5; vec2 p = corte? vP.xy*.5 : vP.xz*.5; if(vC.r>0.){ p = (abs(N.y)>.6? vP.xz : abs(N.x)>.6? vP.zy : vP.xy)*.9+vC.g*9.; }
 float d=max(0.,vD); float e=.0045*clamp(length(cam-vP)*.25,.6,6.); float h=H(p), hx=H(p+vec2(e,0.)), hy=H(p+vec2(0.,e)); vec2 g=vec2(hx-h,hy-h)/e*.13; vec3 T=corte?vec3(1.,0.,0.):vec3(1.,0.,0.), B=corte?vec3(0.,1.,0.):vec3(0.,0.,1.); float lej=clamp(1.-length(cam-vP)*.03,.25,1.); N=normalize(N-(T*g.x+B*g.y)*lej);
 vec4 a=R(vP.xy*.06+.2), b=R(vP.xy*.31), c=R(p*1.7+.1); float w=(a.r-.5)*1.3+(b.r-.5)*.45; float dd=d+w*min(1.,d*1.6);
 vec3 k1=vec3(.046,.026,.016), k2=vec3(.135,.068,.033), k3=vec3(.235,.108,.05), k4=vec3(.30,.118,.056), k5=vec3(.24,.11,.07);
 vec3 o=mix(k1,k2,smoothstep(.12,.62,dd)); o=mix(o,k3,smoothstep(1.25,1.75,dd)); o=mix(o,k4,smoothstep(2.5,2.9,dd)); o=mix(o,k5,smoothstep(3.9,4.4,dd)); o*=mix(.82,1.25,smoothstep(.0,.16,abs(fract(dd*1.4+.1*b.a)-.5)));
 if(!corte && vC.r<=0.){ o=mix(vec3(.16,.085,.042),vec3(.075,.04,.022),smoothstep(.35,.65,b.r)); float s=-vP.z; o=mix(o,vec3(.085,.12,.03)*(.7+.7*a.r),smoothstep(3.,15.,s)*.85); }
 o*=.5+h*.62; o=mix(o,o*vec3(1.5,1.28,.95),smoothstep(.62,.8,c.r)*.55); 
 if(corte){ float hi=R(vP.xy*.62+vec2(.0,b.r*.12)).a; float hif=smoothstep(.035,.0,abs(hi-.5))*smoothstep(1.7,.25,d)*smoothstep(.45,.6,a.g+.25); o=mix(o,vec3(.62,.5,.34),hif*.33); float hu=smoothstep(.72,.9,1.-R(vP.xy*1.3).g)*smoothstep(.55,.1,d); o=mix(o,vec3(.32,.19,.08),hu*.35); }
 if(vC.r>.5){ vec3 pi=mix(vec3(.20,.15,.115),vec3(.27,.15,.09),vC.g); pi=mix(pi,vec3(.115,.115,.12),step(.72,fract(vC.g*7.3))); o=mix(o,pi*(.6+h*.55),vC.b); }
 float hu2=0., bo=0.; if(corte||vD<.3) for(int i=0;i<6;i++) if(uHr[i].x>.001){ float q=caps(vP.xy,uHo[i].xy,uHo[i].zw)+(b.r-.5)*.07+(c.r-.5)*.03-uHr[i].x; hu2=max(hu2,smoothstep(.015,-.03,q)); bo=max(bo,smoothstep(.05,.0,abs(q-.02))*smoothstep(0.,.03,uHr[i].x)); } o=mix(o,vec3(.022,.012,.008)*(.6+h),hu2*.94); o*=1.+bo*.5;
 // agua: baja como un frente, oscurece y brilla; y lo que la calabaza conserva
 float fr=uFrente.x+(b.r-.5)*.75+(c.r-.5)*.12-abs(vP.x-uFrente.y)*uFrente.z; float mo=smoothstep(fr+.03,fr-.1,d)*uFrente.w; float li=smoothstep(.07,.0,abs(d-fr+.02))*uFrente.w*step(.05,uFrente.x); float som=uMojado*smoothstep(3.9,2.2,abs(vP.x+.2)+(b.r-.5)*1.5)*smoothstep(1.15,.2,d+(c.r-.5)*.5); mo=max(mo,som); for(int i=0;i<2;i++) if(uHalo[i].w>0.){ float q=length((vP.xy-uHalo[i].xy)*vec2(1.,.92))+(b.r-.5)*.5+(c.r-.5)*.16; float m2=smoothstep(uHalo[i].z+.05,uHalo[i].z-.16,q)*uHalo[i].w; mo=max(mo,m2); li=max(li,smoothstep(.06,.0,abs(q-uHalo[i].z+.05))*uHalo[i].w*.7); } o*=mix(1.,.5,mo);
 if(corte) o*=mix(vec3(1.),vec3(.5,.42,.36),min(1.,uBrillaSuelo)*exp(-pow(length((vP.xy-vec2(.55,-.95))*vec2(.62,.8)),2.)*1.1)*smoothstep(.32,.6,b.r+.25*c.r));
 float L=dot(N,uSol); float sh=sombra(vP,N); float dif=max(0.,(L+.08)/1.08); float ab=corte? mix(1.,.5,smoothstep(0.,4.5,d)):1.; vec3 amb=mix(uRebote,uCielo,N.y*.5+.5)*(.32+h*.42)*ab; vec3 lz=uSolC*sh*dif*mix(1.,.62,corte?smoothstep(.0,2.5,d):0.)+amb; vec3 Fo=uFoco-vP; float fd=length(Fo); Fo/=fd; lz+=uFocoC*max(0.,dot(N,Fo)*.9+.1)/(1.+fd*fd*.028); vec3 r=o*lz; 
 vec3 Hh=normalize(uSol+V), Hf=normalize(Fo+V); r+=(uSolC*sh*pow(max(0.,dot(N,Hh)),9.)+uFocoC*pow(max(0.,dot(N,Hf)),12.)*1.2)*mo*.05; r+=vec3(.3,.5,.62)*li*.2*(uSolC.r*.3+.4); 
 if(corte) r+=vec3(.62,.36,.12)*uBrillaSuelo*exp(-pow(length((vP.xy-vec2(.62,-.95))*vec2(.8,.72)),2.)*.55)*(.06+.5*smoothstep(.62,.95,R(vP.xy*.9+vec2(0.,uT*.015)).r+.3*R(vP.xy*3.).b*h));
 sale=vec4(niebla(r,vP),1.); }`
export const V_TODO = `out vec2 vU; void main(){ vU=uv; gl_Position=vec4(position.xy,1.,1.); }`
export const F_CIELO = /* glsl */ `${RUIDO}
in vec2 vU; out vec4 sale; uniform mat4 uInv; uniform vec3 uArriba, uHoriz, uNube, uMonte; uniform float uAz;
float cres(float x,float s){ return R(vec2(x*.11+s,s)).r*.6+R(vec2(x*.37+s,.3+s)).r*.22+R(vec2(x*1.3+s,.6)).r*.07; }
void main(){ vec4 q=uInv*vec4(vU*2.-1.,1.,1.); vec3 D=normalize(q.xyz/q.w-cam); float az=atan(D.x,-D.z), el=asin(D.y); float al=clamp(el*2.6+.02,0.,1.); vec3 me=mix(uHoriz,uArriba*1.35+vec3(.05,.07,.06),.45); vec3 c=mix(mix(uHoriz,me,smoothstep(0.,.3,al)),uArriba,smoothstep(.12,.85,al)); float g=exp(-pow(length(vec2(az-uAz,(el-.42)*.8)),2.)*3.2); c+=uSolC*g*.17;
 vec2 n=vec2(az*1.25+uT*.009, el*3.6); float nu=R(n*.42).r*.62+R(n*1.1+.3).r*.27+R(n*3.1+uT*.004).r*.13; float nl=R(n*.42+vec2(.02*sign(uAz),.045)).r*.62+R(n*1.1+.3+vec2(.02,.05)).r*.27; float cu=smoothstep(.57,.72,nu)*smoothstep(.02,.2,el); c=mix(c,mix(uNube*.95+uArriba*.1,uNube*1.5,clamp((nu-nl)*5.+.5,0.,1.)),cu*.86);
 float vo=max(.17*exp(-pow(abs(az-.015)*6.,1.2)),.1*exp(-pow(abs(az-.21)*7.5,1.25)))+.012*R(vec2(az*3.,.1)).r; float mi=smoothstep(.0,.0035,vo+.005-el); float ne=smoothstep(.138,.152,el+.03*R(vec2(az*4.,el*3.)).r); vec3 mo=mix(uMonte*(.9+.35*R(vec2(az*2.3,el*1.1)).r),vec3(.95,.93,.98)*dot(uNube,vec3(.33)),ne*.8); mo=mix(uHoriz,mo,.62+.3*smoothstep(0.,.25,el)); c=mix(c,mo,mi);
 for(int i=0;i<3;i++){ float fi=float(i); float cr=.062-.018*fi+.06*(cres(az*3.+fi*3.,fi*.37+.1)-.45); float m=smoothstep(.0,.003,cr-el); vec3 co=mix(uMonte*vec3(.62,.95,.62)*(.8+.5*R(vec2(az*(3.+fi*2.),el*4.)).r),uHoriz,.40-.14*fi); c=mix(c,co,m); }
 sale=vec4(c,1.); }`
/** Motas, gotas y brillos: cuadros que miran a la cámara. aT: forma (0 mota, 1 gota que cae, 2 burbuja de aire, 3 rayo). */
export const V_MOTA = /* glsl */ `in vec3 aO; in vec4 aC; in vec3 aT; out vec2 vU; out vec4 vC; out float vT; void main(){ vec3 d=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]), a=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]); vU=position.xy*2.; vC=aC; vT=aT.z; gl_Position=projectionMatrix*viewMatrix*vec4(aO+d*position.x*aT.x+a*position.y*aT.y,1.); }`
export const F_MOTA = /* glsl */ `in vec2 vU; in vec4 vC; in float vT; out vec4 sale; void main(){ float r=length(vU); if(r>1.) discard; float a; vec3 c=vC.rgb; if(vT<.5) a=pow(1.-r,1.8); else if(vT<1.5) a=(1.-r)*.9; else if(vT>2.5){ float h=smoothstep(.34,.0,length(vU-vec2(-.34,.36))); a=smoothstep(1.,.86,r)*.95; c=mix(c*(.55+.5*smoothstep(.3,1.,r)+.25*(-vU.y)),vec3(2.2),h); } else { float z=sqrt(1.-r*r); a=.16+.75*smoothstep(.72,.97,r)*smoothstep(1.,.97,r)+.95*smoothstep(.2,.05,length(vU-vec2(-.38,.42))); c=mix(c,vec3(1.),.35*(1.-z)); } sale=vec4(c,a*vC.a); }`
/** Rayos de luz: se camina del ojo a la escena y se pregunta dónde hay sombra. */
export const F_RAYOS = /* glsl */ `${RUIDO}
in vec2 vU; out vec4 sale; uniform sampler2D uZ; uniform mat4 uInv; void main(){ float z=texture(uZ,vU).r; vec4 q=uInv*vec4(vU*2.-1.,z*2.-1.,1.); vec3 P=q.xyz/q.w; vec3 D=P-cam; float l=min(length(D),26.); D=normalize(D); float j=R(gl_FragCoord.xy/512.).b; float s=0.; for(int i=0;i<14;i++){ float k=(float(i)+j)/14.; vec3 p=cam+D*l*k; if(p.y>alto(p.xz)||p.z>.1){ vec4 c=uSMat*vec4(p,1.); vec3 u=c.xyz/c.w*.5+.5; float v=(u.x<0.||u.x>1.||u.y<0.||u.y>1.)?.7:step(u.z-.001,texture(uSM,u.xy).r); v*=ventana(p); s+=v*exp(-max(0.,p.y)*.06)*(.55+.8*R(p.xy*.09+vec2(uT*.01,0.)).r)*step(-.2,p.y); } } s=s/14.*l*.0042; float m=max(0.,dot(D,uSol)); sale=vec4(uSolC*s*(.3+1.6*m*m),1.); }`
/** El revelado: profundidad de campo, resplandor, rayos, color de película, viñeta y grano. */
export const F_REVELA = /* glsl */ `uniform sampler2D uC,uZ,uB,uY; uniform vec2 uPx; uniform float uF,uAp,uT,uCerca,uLejos,uVin; uniform vec3 uTinte; uniform vec4 uLetra; uniform vec2 uLetraK; uniform vec2 uColor; in vec2 vU; out vec4 sale;
float lin(float z){ z=z*2.-1.; return 2.*uCerca*uLejos/(uLejos+uCerca-z*(uLejos-uCerca)); }
float coc(float d){ return clamp(abs(d-uF)/d*uAp-.0012,0.,.0125); }
// detrás de lo que se lee: más borroso y más hondo, sin caja
float letra(vec2 p){ vec2 q=abs(p-uLetra.xy)/uLetra.zw; return smoothstep(1.5,.55,length(pow(q,vec2(2.6))))*uLetraK.x; }
void main(){ float d0=lin(texture(uZ,vU).r); float le=letra(vU); float r0=max(coc(d0),le*.0115); vec3 s=texture(uC,vU).rgb; float w=1.; float as=uPx.x/uPx.y; float j=fract(sin(dot(gl_FragCoord.xy,vec2(12.9,78.2)))*43758.5)*6.283; if(r0>.0009||texture(uB,vU).a>.02){ for(int i=0;i<30;i++){ float k=(float(i)+.5)/30.; float a=float(i)*2.39996+j*.35; float r=sqrt(k)*.0125; vec2 q=vU+vec2(cos(a),sin(a)*as)*r; float d=lin(texture(uZ,q).r); float c=max(coc(d),letra(q)*.0115); if(d>d0) c=min(c,r0*1.6); float p=smoothstep(r-.0012,r+.0012,c); vec3 m=texture(uC,q).rgb; p*=1.+.55*min(3.,max(m.r,m.g)); s+=m*p; w+=p; } } vec3 c=s/w;
 c+=texture(uB,vU).rgb*.16+texture(uY,vU).rgb; c*=uTinte; c*=.92; c=mix(c,mix(vec3(dot(c,vec3(.3,.6,.1))),c,.95)*uLetraK.y,le); float l=dot(c,vec3(.3,.6,.1)); c=mix(vec3(l),c,uColor.x); c=max(c,0.); c=(c*(2.3*c+.04))/(c*(2.1*c+.62)+.13); c=pow(clamp(c,0.,1.),vec3(1./2.2)); c=mix(c,c*c*(3.-2.*c),uColor.y); vec2 v=(vU-.5)*vec2(.9,.8); c*=1.-uVin*smoothstep(.16,.62,dot(v,v)*2.1); c+=(fract(sin(dot(gl_FragCoord.xy+uT*60.,vec2(91.7,33.1)))*43758.5)-.5)*.011; sale=vec4(c,1.); }`
export const F_BRILLO = /* glsl */ `uniform sampler2D uC; uniform vec2 uD; uniform float uCorta; in vec2 vU; out vec4 sale; void main(){ vec3 s=vec3(0.); float w=0.; for(int i=-7;i<=7;i++){ float g=exp(-float(i*i)/22.); vec3 c=texture(uC,vU+uD*float(i)).rgb; if(uCorta>0.) c=max(vec3(0.),min(c,vec3(4.))-uCorta); s+=c*g; w+=g; } sale=vec4(s/w,1.); }`
/** Lo opaco, a media medida, para verlo torcido a través del vidrio y del agua. */
export const F_COPIA = /* glsl */ `uniform sampler2D uC; in vec2 vU; out vec4 sale; void main(){ sale=texture(uC,vU); }`
