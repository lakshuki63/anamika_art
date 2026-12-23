/** How far, in world units, a pigment can stand off the paper. */
export const RELIEF = 1.9;

export const NOISE = /* glsl */ `
float hash(vec3 p){ p=fract(p*.3183099+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float noise(vec3 x){
  vec3 i=floor(x), f=fract(x); f=f*f*(3.-2.*f);
  return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z);
}
float fbm(vec3 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*noise(p); p=p*2.03+vec3(17.1,3.7,9.2); a*=.5; } return s; }
`;

/* ---------- pigment: one point per painting pixel ---------- */
export const pigmentVertex = /* glsl */ `
attribute vec3 aCol,aTint; attribute vec4 aGal; attribute float aSeed;
uniform float uTime,uForm,uScatter,uBang,uGlow,uDim,uShrink,uPx,uCell,uTouch,uReveal,uGrow,uPlanet,uShare;
uniform vec2 uSize;
uniform vec2 uPointer; uniform vec3 uOrigin; uniform mat3 uTilt;
varying vec3 vCol; varying float vA,vK,vS;
vec3 swirl(vec3 p,float t){ return vec3(sin(p.y*.55+t+p.z),sin(p.z*.5+t*1.1+p.x*.6),sin(p.x*.45-t*.9+p.y*.5)); }
void main(){
  float spin=aGal.y+uTime*.035+.25*sin(uTime*.05+aGal.w);
  vec3 g=uTilt*vec3(cos(spin)*aGal.x,aGal.z,sin(spin)*aGal.x)*uGrow;
  g+=.12*swirl(g*1.7+aSeed*9.,uTime*.3);
  // on the journey it is a planet instead: the picture wrapped round a globe, some of its paint in a ring
  const float R=4.4;
  float ring=step(.8,fract(aSeed*31.7));
  vec2 loose=(vec2(fract(aSeed*57.3),fract(aSeed*113.9))-.5)*uCell*3.;
  float lat=clamp((position.y+loose.y)/uSize.y*2.,-1.,1.), lon=(position.x+loose.x)/uSize.x*3.14159;
  // the whole picture faces you, and its mirror image covers the far side
  lon=mix(lon,3.14159-lon,step(.5,fract(aSeed*77.1)))+.55*sin(uTime*.12);
  vec3 ball=vec3(sin(lon)*sqrt(1.-lat*lat),lat,cos(lon)*sqrt(1.-lat*lat));
  float rr=6.1+aGal.x*.42, ra=aGal.y+uTime*.12;
  vec3 hoop=vec3(cos(ra)*rr,aGal.z*.12,sin(ra)*rr);
  hoop=vec3(hoop.x*.95-hoop.y*.31,hoop.x*.31+hoop.y*.95,hoop.z);
  hoop=vec3(hoop.x,hoop.y*.92+hoop.z*-.39,hoop.y*.39+hoop.z*.92);
  g=mix(g,mix(ball*R,hoop,ring),uPlanet);

  float k=clamp(uForm*1.7-aSeed*.7,0.,1.); k=k*k*(3.-2.*k);
  vec3 q=position; q.z*=${RELIEF.toFixed(2)};
  // diving in: the pigments separate and drift past the eye
  float s=uScatter*uScatter;
  q.z+=s*((position.z-.35)*26.+(aSeed-.5)*24.);
  q.xy*=1.+s*(.15+aSeed*.9);
  q+=s*2.2*swirl(q*.5,uTime*.4+aSeed*4.);
  // touching: paint lifts off the paper under the pointer
  float d=distance(position.xy,uPointer);
  float touch=uTouch*k*(1.-s)*smoothstep(2.3,.0,d+aSeed*.7);
  vec2 away=normalize(position.xy-uPointer+vec2(.001));
  q+=touch*vec3(away*(.35+aSeed*1.1)+.6*swirl(q*1.3,uTime*1.3+aSeed*6.).xy,.5+aSeed*3.2);

  vec3 local=mix(g,q,k)+sin(k*3.14159)*(1.3+aSeed*2.)*swirl(mix(g,q,k)*.4+aSeed*3.,uTime*.25);
  vec4 world=modelMatrix*vec4(local,1.);
  float b=clamp(uBang*1.55-aSeed*.55,0.,1.); b=1.-pow(1.-b,3.);
  vec3 burst=uOrigin+normalize(vec3(sin(aSeed*91.),cos(aSeed*57.),sin(aSeed*33.+1.)))*b*24.;
  world.xyz=mix(burst,world.xyz,b);
  vec4 mv=viewMatrix*world; gl_Position=projectionMatrix*mv;

  vec3 lit=aTint*(.95+uGlow*1.1);
  vS=smoothstep(.0,.35,uScatter);
  vCol=mix(lit,mix(aCol,aTint*1.15,vS),k);
  vK=k;
  float globe=uPlanet*(1.-k)*b;
  vec3 mid=(modelViewMatrix*vec4(0.,0.,0.,1.)).xyz, out_=normalize((modelViewMatrix*vec4(ball,0.)).xyz);
  float facing=dot(out_,normalize(-mv.xyz));
  // lit from the upper left, with a thin bright edge of air
  float day=.13+1.12*smoothstep(-.25,.85,dot(out_,normalize(vec3(-.55,.55,.65))));
  vec3 land=aCol*day+aTint*pow(1.-clamp(facing,0.,1.),3.)*.5;
  vCol=mix(vCol,mix(land,aTint*.9,ring),globe);
  vK=mix(vK,1.-ring*.6,globe);
  // the far side, and the part of the ring behind the globe, are out of sight
  vec3 ray=normalize(mv.xyz); float gap=length(mid-ray*dot(mid,ray));
  float behind=step(length(mid),length(mv.xyz))*(1.-smoothstep(R*.97,R*1.02,gap));
  float seen=mix(1.,mix(smoothstep(-.02,.1,facing),1.-behind,ring),globe);
  float star=(.075+.06*aSeed+.5*pow(fract(aSeed*7.13),26.))*sqrt(uGrow);
  star=mix(star,mix(uCell*3.3,.1+.07*aSeed,ring)*inversesqrt(uShare),uPlanet);
  float size=mix(star,uCell*(1.75+vS*1.6*aSeed),k);
  gl_PointSize=clamp(size*uShrink*uPx/max(-mv.z,.1),1.1,90.);
  float near=smoothstep(.4,3.5,-mv.z);
  vA=near*seen*mix(mix(.8,1.,globe)*uDim*uShrink,1.,k)*smoothstep(0.,.08,b)*(1.-s*.35)
    *mix(1.,smoothstep(.03,.16,touch),uReveal);
}`;

export const pigmentFragment = /* glsl */ `
uniform float uPaper; varying vec3 vCol; varying float vA,vK,vS;
void main(){
  float r=length(gl_PointCoord-.5)*2.; if(r>1.) discard;
  float a=mix(exp(-r*r*3.2),smoothstep(1.,.72,r),vK*(1.-vS))*vA;
  // galaxies add light, paintings cover it: one blend mode, premultiplied
  gl_FragColor=vec4(vCol*a,a*mix(mix(.12,1.,uPaper),1.,vK*(1.-vS*.7)));
}`;

/* ---------- the painting itself, full resolution, in relief ---------- */
export const paintingVertex = /* glsl */ `
uniform sampler2D uDepth; uniform float uTime; varying vec2 vUv;
void main(){ vUv=uv; vec3 p=position; p.z=texture2D(uDepth,uv).r*${RELIEF.toFixed(2)}; gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.); }`;

export const paintingFragment = /* glsl */ `
uniform sampler2D uMap; uniform float uReveal,uTouch,uTime; uniform vec2 uPointer,uSize; varying vec2 vUv;
${NOISE}
void main(){
  vec2 p=(vUv-.5)*uSize;
  float n=fbm(vec3(p*.75,2.)), fine=fbm(vec3(p*3.,7.));
  // colour seeps outward from the middle, the way a wash takes to wet paper
  float reach=length(p/uSize)*.9+n*.9;
  float a=smoothstep(reach-.05,reach+.1,uReveal*1.75);
  float hole=smoothstep(2.1,.7,distance(p,uPointer)+(fine-.5)*2.4+n*.6)*uTouch;
  a*=1.-hole;
  if(a<.004) discard;
  vec4 c=texture2D(uMap,vUv);
  float rim=a*(1.-a)*4.;
  gl_FragColor=vec4(c.rgb*(1.-.35*rim)*a,a);
}`;

/* ---------- space, painted wet on wet ---------- */
export const screenVertex = /* glsl */ `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,1.,1.); }`;

export const nebulaFragment = /* glsl */ `
varying vec2 vUv; uniform mat4 uInvProj,uCamWorld; uniform vec3 uA,uB,uC; uniform float uTime,uGain;
${NOISE}
void main(){
  vec4 v=uInvProj*vec4(vUv*2.-1.,1.,1.);
  vec3 d=normalize((uCamWorld*vec4(normalize(v.xyz/v.w),0.)).xyz);
  float t=uTime*.012;
  vec3 q=d*2.1;
  vec3 w=vec3(fbm(q+t),fbm(q+vec3(5.2,1.3,8.)-t),fbm(q+vec3(9.1,4.7,2.)));
  float f=fbm(q+w*2.1+t*.5);
  float g=fbm(q*1.6-w*1.7+4.);
  vec3 c=vec3(.016,.02,.055)+vec3(.02,.012,.05)*w.y;
  float wa=smoothstep(.42,.74,f), wb=smoothstep(.46,.72,g), wc=smoothstep(.5,.78,w.x*.55+f*.5);
  c+=uA*wa*.46+uB*wb*.34+uC*wc*wa*.6;
  // dust lanes, and a hot seam where two washes meet
  float dust=smoothstep(.40,.62,fbm(q*4.3+w*2.4));
  c*=mix(1.,.52,dust*wa);
  c+=mix(uC,vec3(1.,.9,.8),.35)*pow(wa*wb,2.)*.38;
  // washes dry darker at the rim: a thin line of pooled pigment
  float pool=smoothstep(.035,.0,abs(f-.5))+smoothstep(.025,.0,abs(g-.55));
  c+=mix(uA,uC,g)*pool*.10;
  gl_FragColor=vec4(c*uGain,1.);
}`;

export const skyFragment = /* glsl */ `
varying vec2 vUv; uniform sampler2D uNeb; uniform float uInk,uAspect,uTime; uniform vec2 uCenter; uniform vec3 uDrop;
${NOISE}
vec3 paper(vec2 p){
  float fibre=fbm(vec3(p*vec2(38.,9.),1.))*.5+fbm(vec3(p*vec2(7.,46.),4.))*.5;
  float blot=fbm(vec3(p*2.2,3.));
  return vec3(.918,.898,.862)+(fibre-.48)*.085+(blot-.5)*vec3(.03,.035,.05);
}
void main(){
  vec3 sky=texture2D(uNeb,vUv).rgb;
  sky+=(hash(vec3(gl_FragCoord.xy,1.))-.5)*.012;
  if(uInk<2.4){
    vec2 p=(vUv-uCenter)*vec2(uAspect,1.);
    float ang=atan(p.y,p.x);
    float edge=fbm(vec3(cos(ang)*1.6,sin(ang)*1.6,uInk*.9))*.75+fbm(vec3(p*9.,uInk*.4))*.16;
    float d=length(p)*(1.45-edge*.95);
    float in_=uInk-d;
    float stain=smoothstep(.0,.012,in_);
    float halo=smoothstep(-.10,.0,in_)*.30*smoothstep(0.,.05,uInk);
    vec3 pp=paper(p)*(1.-.10*length(vUv-.5));
    pp=mix(pp,pp*mix(vec3(1.),uDrop*1.5+.25,.8),halo);
    vec3 wash=uDrop*(.55+.5*fbm(vec3(p*5.,2.)));
    wash*=1.-.45*smoothstep(.05,.0,in_);
    vec3 inside=mix(wash,sky,smoothstep(.02,.24,in_));
    sky=mix(pp,inside,stain);
  }
  gl_FragColor=vec4(sky,1.);
}`;

/* ---------- the drop: a universe held in one bead of ink ---------- */
export const dropVertex = /* glsl */ `
uniform float uTime,uWobble; varying vec3 vN,vV,vP;
${NOISE}
void main(){
  float n=noise(normal*1.7+uTime*.55)-.5+.4*(noise(normal*3.4-uTime*.7)-.5);
  vec3 p=position*(1.+n*uWobble);
  vec4 mv=modelViewMatrix*vec4(p,1.);
  vN=normalize(normalMatrix*normalize(position+normal*n*uWobble*.4)); vV=normalize(-mv.xyz); vP=normal;
  gl_Position=projectionMatrix*mv;
}`;
export const dropFragment = /* glsl */ `
uniform vec3 uPig[6]; uniform vec3 uDrop; uniform float uTime,uGlow; varying vec3 vN,vV,vP;
${NOISE}
vec3 pigment(float x){
  x=fract(x)*6.; vec3 c=vec3(0.); float s=0.;
  for(int i=0;i<6;i++){ float d=abs(x-float(i)); d=min(d,6.-d); float w=exp(-d*d*2.2); c+=uPig[i]*w; s+=w; }
  return c/s;
}
void main(){
  vec3 n=normalize(vN), v=normalize(vV);
  float f=1.-max(dot(n,v),0.);
  // a tilted spiral, magnified by the bead it sits in and crowded toward its rim
  vec3 r=n-v*dot(n,v);
  vec2 c=r.xy*(1.05+1.5*f*f)+vec2(.10,-.08);
  c=mat2(.90,.43,-.43,.90)*c; c.y*=1.75;
  float rad=length(c), base=atan(c.y,c.x);
  float cloud=fbm(vec3(c*2.6,uTime*.05)), fine=fbm(vec3(c*8.,uTime*.03+4.));
  float ang=base+log(rad+.10)*2.5-uTime*.14+(cloud-.5)*1.1;
  float arm=pow(.5+.5*cos(ang*3.),1.7);
  float disc=exp(-rad*.95);
  vec3 hue=pigment(ang/6.2832+rad*.16);
  vec3 col=uDrop*.13+vec3(.008,.008,.04);
  col+=hue*arm*disc*(.55+1.9*fine)*1.25;
  col+=hue*disc*cloud*.30;
  col*=1.-.55*smoothstep(.5,.68,fine)*(1.-arm)*disc;
  col+=vec3(1.,.86,.66)*(exp(-rad*rad*16.)*1.15+exp(-rad*4.)*.38);
  for(int k=0;k<2;k++){
    vec2 g=c*(13.+float(k)*15.); vec2 id=floor(g); float h=hash(vec3(id,3.+float(k)));
    vec2 o=vec2(hash(vec3(id,9.)),hash(vec3(id,5.)))*.5+.25;
    col+=step(.72,h)*smoothstep(.24,.0,length(fract(g)-o))*(.55+.45*sin(uTime*2.+h*60.))*mix(vec3(1.),pigment(h*7.),.4);
  }
  col=mix(col,uDrop*1.2,pow(f,2.3));
  col+=uDrop*.6*pow(f,6.);
  float spec=pow(max(dot(reflect(-normalize(vec3(-.5,.8,.6)),n),v),0.),90.);
  float window=smoothstep(.945,.985,dot(n,normalize(vec3(-.52,.62,.55))));
  col+=spec*.75+window*.16;
  col+=uGlow*(uDrop+.15)*.45;
  gl_FragColor=vec4(col,1.);
}`;

export const trailVertex = /* glsl */ `
attribute vec3 aCol; attribute float aAge; uniform float uPx,uTime; varying vec3 vCol; varying float vA;
void main(){
  float s=fract(sin(aAge*917.3)*4375.5);
  vec3 p=position+aAge*vec3(sin(aAge*60.+uTime),cos(aAge*47.+uTime*.8),sin(aAge*31.))*.7;
  vec4 mv=viewMatrix*vec4(p,1.); gl_Position=projectionMatrix*mv;
  gl_PointSize=clamp((.05+.16*s*s)*(1.-aAge*.6)*uPx/max(-mv.z,.1),1.,26.);
  vCol=aCol; vA=(1.-aAge)*(1.-aAge)*smoothstep(.5,2.5,-mv.z);
}`;
export const trailFragment = /* glsl */ `
uniform float uAlpha; varying vec3 vCol; varying float vA;
void main(){ float r=length(gl_PointCoord-.5)*2.; float a=exp(-r*r*3.)*vA*uAlpha; gl_FragColor=vec4(vCol*a*1.3,a*.25); }`;

export const coreVertex = /* glsl */ `varying vec2 vUv; uniform float uSizeW;
void main(){ vUv=uv; vec4 mv=modelViewMatrix*vec4(0.,0.,0.,1.); mv.xy+=position.xy*uSizeW; gl_Position=projectionMatrix*mv; }`;
export const coreFragment = /* glsl */ `varying vec2 vUv; uniform vec3 uCol; uniform float uAlpha;
void main(){ float r=length(vUv-.5)*2.; float a=pow(max(1.-r,0.),2.6)*uAlpha; gl_FragColor=vec4(uCol*a,a*.1); }`;

/* ---------- stars: an endless box around the camera, drawn out into lines when it moves ---------- */
const STAR = /* glsl */ `
attribute float aSeed; uniform vec3 uCam,uVel; uniform float uTime,uPx,uPaper; varying vec3 vCol; varying float vA;
const float B=170.;
vec4 place(out float z){
  vec3 p=mod(position-uCam+B*.5,B)-B*.5;
  vec4 mv=viewMatrix*vec4(p+uCam,1.); z=-mv.z; return mv;
}
vec3 tint(){ float h=fract(aSeed*13.7); return h<.55?vec3(.93,.95,1.):h<.75?vec3(.62,.77,1.):h<.9?vec3(1.,.84,.62):vec3(1.,.66,.72); }
`;
export const starVertex = `${STAR}
void main(){
  float z; vec4 mv=place(z); gl_Position=projectionMatrix*mv;
  float m=pow(fract(aSeed*7.13),9.);
  gl_PointSize=clamp((.11+.42*m)*uPx/max(z,1.),1.2,9.);
  vCol=tint();
  vA=(1.-uPaper)*smoothstep(6.,24.,z)*smoothstep(85.,60.,z)*(.35+.65*m)*(.7+.3*sin(uTime*(1.+aSeed*3.)+aSeed*90.));
}`;
export const starFragment = /* glsl */ `varying vec3 vCol; varying float vA;
void main(){ float r=length(gl_PointCoord-.5)*2.; float a=exp(-r*r*3.)*vA; gl_FragColor=vec4(vCol*a,0.); }`;
export const streakVertex = `attribute float aEnd; ${STAR}
void main(){
  float z; vec4 mv=place(z);
  mv.xyz+=(viewMatrix*vec4(uVel,0.)).xyz*aEnd;
  gl_Position=projectionMatrix*mv;
  vCol=tint();
  vA=(1.-uPaper)*(1.-aEnd)*smoothstep(1.,9.,z)*smoothstep(85.,40.,z)*smoothstep(.35,3.,length(uVel))*.7;
}`;
export const streakFragment = /* glsl */ `varying vec3 vCol; varying float vA; void main(){ gl_FragColor=vec4(vCol*vA,0.); }`;
