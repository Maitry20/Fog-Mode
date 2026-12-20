import { paintBoard, paintSprites, ROWS, SPRITES, TOUR } from './sprites';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface SceneInput {
  /** 0 clear .. 1 dense fog. */
  fog: number;
  moving: boolean;
  /** Pull into the station and stop with its board in the window. */
  arriving: boolean;
  /** Sun height: -1 midnight, 0 sunrise, 1 noon. */
  sun: number;
}

const VERT = `#version 300 es
in vec2 a; void main(){ gl_Position=vec4(a,0.,1.); }`;

// Units: metres. The camera is at a seated passenger's eye height, looking straight out of the window.
const FRAG = `#version 300 es
precision highp float;
precision highp int;
uniform vec2 uRes; uniform vec4 uView; uniform vec4 uWin[2];
uniform float uCam, uVel, uT, uFog, uSun, uTrain; uniform vec2 uBoard;
uniform vec3 uLand; // land behind, land ahead, how far the new one has come
uniform sampler2D uSpr, uBrd, uWipe;
out vec4 o;
const float HZ=-.07, F=.95, EYE=2.9;

float h11(float p){ p=fract(p*.1031); p*=p+33.33; p*=p+p; return fract(p); }
float h21(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float n2(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
float n1(float x){ float i=floor(x),f=fract(x); f=f*f*(3.-2.*f); return mix(h11(i),h11(i+1.),f); }
float fbm(vec2 p){ float s=0.,a=.5; for(int i=0;i<4;i++){ s+=a*n2(p); p=p*2.03+17.1; a*=.5; } return s; }
float ridge(float x){ return n1(x)*.55+n1(x*2.3+9.)*.27+n1(x*5.1+3.)*.12+n1(x*13.)*.05; }

// Sharp crests, for the high mountains.
float crag(float x){ float s=0.,a=.5; for(int i=0;i<6;i++){ s+=a*(1.-abs(n1(x)*2.-1.)); x=x*2.07+3.7; a*=.42; } return s; }

float fg;
int LA,LB; float M; // the two lands at this pixel and their mix
vec3 skyTop,skyHor,amb,fogC; float dens;

vec3 veil(vec3 c,float z,vec2 p){
  float w=.65+.7*n2(vec2(p.x*1.6+uCam*.012+uT*.02,p.y*5.+z*.07));
  return mix(c,fogC,1.-exp(-z*dens*w));
}

// Lands: 0 plains, 1 paddy, 2 coast, 3 desert, 4 tea hills, 5 Deccan, 6 mountains, 7 river, 8 city, 9 forest, 10 village.
// Sprites: 0 tree, 1 acacia, 2 palms, 3 shrubs, 4 house, 5 temple, 6 field life, 7 pole,
//          8 boat, 9 camel, 10 fort, 11 boulders, 12 gopuram, 13 tea pickers, 14 hut, 15 pines,
//          16 ghats, 17 towers, 18 flats, 19 shops, 20 traffic, 21 sal trees, 22 elephants, 23 bullock cart.
float thing(float q,int mode,int L){
  if(L==6){ if(mode==0) return q<.62?15.:q<.86?3.:0.; if(mode==1) return q<.7?15.:q<.86?4.:0.; return q<.85?15.:4.; }
  if(L==7){ if(mode==0) return q<.7?3.:2.; if(mode==1) return 8.; if(mode==3) return 16.; return q<.6?0.:q<.85?2.:5.; }
  if(L==8){ if(mode==0) return q<.66?20.:q<.8?0.:7.; if(mode==1) return q<.62?19.:q<.9?18.:0.; if(mode==3) return q<.6?18.:17.; return 17.; }
  if(L==9){ if(mode==0) return q<.42?21.:q<.7?0.:q<.9?3.:22.; if(mode==1) return q<.45?21.:q<.95?0.:22.; return q<.4?21.:0.; }
  if(L==10){ if(mode==0) return q<.3?23.:q<.52?14.:q<.7?6.:q<.86?0.:3.; if(mode==1) return q<.4?14.:q<.58?4.:q<.82?0.:q<.93?2.:5.; return q<.5?0.:q<.68?4.:q<.86?14.:2.; }
  if(L==1){ if(mode==0) return q<.34?2.:q<.6?3.:q<.74?14.:q<.86?6.:q<.95?0.:7.;
    if(mode==1) return q<.34?2.:q<.6?14.:q<.86?0.:3.; return q<.45?0.:q<.85?2.:3.; }
  if(L==2){ if(mode==0) return q<.8?2.:3.; if(mode==1) return 8.; return 2.; }
  if(L==3){ if(mode==0) return q<.36?1.:q<.7?3.:9.; if(mode==1) return q<.34?1.:q<.6?9.:q<.88?3.:4.; return q<.34?1.:q<.78?3.:10.; }
  if(L==4){ if(mode==0) return q<.5?13.:0.; if(mode==1) return q<.5?0.:q<.82?13.:q<.94?4.:2.; return q<.86?0.:2.; }
  if(L==5){ if(mode==0) return q<.34?11.:q<.58?1.:q<.84?3.:2.; if(mode==1) return q<.34?11.:q<.5?1.:q<.66?2.:q<.78?12.:q<.9?4.:0.; return q<.4?11.:q<.68?0.:q<.84?1.:3.; }
  if(mode==0) return q<.3?3.:q<.5?1.:q<.64?6.:q<.82?0.:q<.93?2.:7.;
  if(mode==1) return q<.26?0.:q<.44?2.:q<.56?1.:q<.74?4.:q<.88?5.:q<.95?3.:6.;
  return q<.42?0.:q<.6?2.:q<.76?4.:q<.89?3.:5.;
}

// One row of roadside things at depth z. S = size of one sprite cell in metres.
vec4 rowOf(vec2 p,float z,float S,float seed,float keep,int mode,int L){
  if(L==2) keep=z>600.?.97:z>400.?0.:z>80.?.22:z>40.?.62:keep; // open water
  else if(L==3) keep*=z>200.?.42:.75;
  else if(L==4) keep*=z>200.?.8:.95;
  else if(L==6) keep=z>200.?.95:keep*1.1;
  else if(L==7){ keep=z>200.?.97:z>40.?.26:.22; if(z>200.&&z<300.){ mode=3; keep=1.; S*=1.6; } else if(z>40.&&z<200.) mode=1; } // boats midstream, ghats beyond
  else if(L==8){ keep=z>80.?1.:z>40.?.5:.42; if(z>400.) S*=z>600.?4.8:3.3; else if(z>200.) S*=2.; else if(z>140.) S*=1.5; if(z>140.&&z<300.) mode=3; }
  else if(L==9) { keep=z>80.?1.:z>40.?.95:.6; S*=z>200.?.62:z>80.?.72:.8; }
  else if(L==10) keep=z>80.?.92:z>40.?.8:.24;
  if(keep<=0.) return vec4(0);
  if(L==2&&mode==2&&z<400.) mode=1;
  float y=EYE+(p.y-HZ)*z/F;
  if(y<0.||y>S*.975) return vec4(0);
  float lod=max(0.,log2(512./(S*F/z*uView.w)));
  vec4 acc=vec4(0); int N=z<45.?4:1; float span=uVel*.014;
  for(int k=0;k<N;k++){
    float wx=p.x*z/F+uCam+seed*331.+(N>1?(float(k)/float(N-1)-.5)*span:0.);
    float c=floor(wx/S), u=wx/S-c, h=h11(c*1.7+seed*13.);
    if(h>keep) continue;
    float id=thing(h11(c*3.1+seed*7.),mode,L);
    bool big=id==5.||id==10.||id==12.||(id>15.5&&id<19.5);
    if(!big&&h11(c*5.3+seed)>.5) u=1.-u;
    float sc=big?1.:(id==9.||id==13.||id==22.||id==23.)?(L==9?1.35:1.75):L==9?mix(1.,1.25,h11(c*9.1+seed)):mix(1.,id==4.?1.2:1.95,pow(h11(c*9.1+seed),1.3));
    float uu=.5+(u-.5+(h11(c*4.7+seed)-.5)*.5*(1.-1./sc))*sc, vv=(y/S)*sc+.0235;
    if(uu<.01||uu>.99||vv>(id<8.?.99:.95)) continue;
    acc+=textureLod(uSpr,vec2((mod(id,8.)+uu)/${SPRITES}.,(vv+${ROWS - 1}.-floor(id/8.))/${ROWS}.),lod);
  }
  return acc/float(N);
}
vec4 row(vec2 p,float z,float S,float seed,float keep,int mode){
  vec4 a=M<1.?rowOf(p,z,S,seed,keep,mode,LA):vec4(0), b=M>0.?rowOf(p,z,S,seed,keep,mode,LB):vec4(0);
  return mix(a,b,M);
}

vec3 water(vec2 p,float z,float wx){
  float px=z/(F*uView.w);
  float w=(n2(vec2(wx*.9+uT*.5,z*2.4-uT*.35))-.5)*exp(-px*1.2)+(n2(vec2(wx*.12,z*.35+uT*.12))-.5)*.7;
  vec3 c=mix(skyHor*.94,skyTop*.8,clamp(.42+w*.5-z*.0006,0.,1.));
  float gl=exp(-abs(p.x-.2)*(5.+z*.01))*smoothstep(.05,.4,w+.12);
  return c/max(amb,vec3(.1))*.86+vec3(1.,.78,.45)*gl*.5;
}

vec3 groundOf(vec2 p,float z,float wx,int L){
  float px=z/(F*uView.w);                       // metres per pixel
  // Fields: long plots, each with its own crop. Winter: mustard in flower, young wheat, ploughed soil.
  float band=floor(log2(z/9.)*2.2), cell=floor((wx+band*37.)/(38.+30.*h11(band)));
  float k=h21(vec2(cell,band)), soft=n2(vec2(wx*.05,z*.12));
  vec3 wheat=mix(vec3(.23,.31,.12),vec3(.39,.45,.18),soft);
  vec3 mustard=mix(vec3(.60,.50,.10),vec3(.86,.70,.14),soft);
  vec3 soil=mix(vec3(.33,.25,.17),vec3(.47,.37,.26),soft);
  vec3 c=k<.56?mustard:k<.86?wheat:soil;
  if(L==1) c=mix(vec3(.22,.40,.10),vec3(.45,.60,.17),soft);
  if(L==3) c=mix(vec3(.62,.43,.25),vec3(.90,.69,.43),fbm(vec2(wx*.018,z*.05)));
  if(L==4) c=mix(vec3(.12,.25,.09),vec3(.30,.45,.14),soft);
  if(L==6) c=mix(vec3(.24,.33,.13),vec3(.46,.50,.22),soft);
  if(L==7) c=mix(vec3(.50,.42,.29),vec3(.70,.61,.43),soft);
  if(L==8) c=mix(vec3(.36,.34,.31),vec3(.54,.50,.45),soft);
  if(L==9) c=mix(vec3(.12,.18,.08),vec3(.30,.34,.14),soft);
  if(L==10) c=k<.34?mix(vec3(.50,.39,.26),vec3(.68,.55,.38),soft):k<.7?wheat*1.1:mustard;
  if(L==5) c=k<.5?mix(vec3(.43,.25,.16),vec3(.62,.39,.25),soft):k<.78?mix(vec3(.27,.36,.13),vec3(.42,.48,.19),soft):mix(vec3(.56,.46,.24),vec3(.72,.60,.33),soft);
  float smear=1.+uVel*.3/max(z*.12,1.);
  float fine=exp(-px*7.), mid=exp(-px*1.6);
  float g=(n2(vec2(wx*9./smear,z*7.))-.5)*fine+(n2(vec2(wx*2.2/smear,z*1.5))-.5)*mid*.9+(fbm(vec2(wx*.16,z*.2))-.5)*.8;
  c*=1.+g*.8;
  if(L==0&&k<.56) c=mix(c,vec3(.28,.34,.11),smoothstep(.5,.75,n2(vec2(wx*1.4/smear,z*1.1)))*.55*mid);
  // Mud bunds between plots.
  float fb=fract(log2(z/9.)*2.2), bund=smoothstep(.07,.0,min(fb,1.-fb));
  // Some rice plots are flooded, with seedlings standing in the sky.
  if(L==1&&k>.5){ float sd=smoothstep(.5,.8,n2(vec2(wx*3./smear,z*1.8)))*mid; c=mix(water(p,z,wx),vec3(.30,.46,.13),.12+sd*.6); }
  // Wind ripples on the sand, scrub in the hollows.
  if(L==3){ float rp=sin(z*2.6+n2(vec2(wx*.35,z*.4))*7.); c*=1.+rp*.07*fine; c=mix(c,vec3(.42,.38,.22),smoothstep(.62,.8,n2(vec2(wx*.6/smear,z*.5)))*.5*mid); bund=0.; }
  // Tea: clipped bushes in long rows, dark paths between.
  if(L==4){ float rw=abs(fract(z*.42+n2(vec2(wx*.05,z*.05))*2.2)-.5)*2.; c*=mix(1.,.5+.75*smoothstep(.0,.45,rw),exp(-px*2.5)); bund*=.35; }
  if(L==7||L==8||L==9) bund=0.;
  // Terraces stepping up to the foothills.
  if(L==6){ float tr=fract(log2(z/9.)*3.6+n2(vec2(wx*.02,3.))*1.4); c*=.72+.5*tr; bund=0.; }
  // A wide river: a sandy bank, the stream, and the other side.
  if(L==7){ float sh=z+n2(vec2(wx*.05,7.))*7.+n2(vec2(wx*.4,5.))*1.5;
    c=mix(c,water(p,z,wx),smoothstep(35.,36.5,sh)*smoothstep(252.,246.,z));
    c=mix(c,vec3(.92,.90,.84),smoothstep(1.,.0,abs(sh-36.-.6*sin(uT*.6+wx*.07)))*.45); }
  // A road beside the line, with its white dashes and kerb.
  if(L==8){ float rd=smoothstep(19.5,20.,z)*smoothstep(38.,37.4,z); c=mix(c,vec3(.17,.17,.18)*(1.+g*.4),rd);
    c=mix(c,vec3(.86,.84,.78),smoothstep(.32,.2,abs(z-28.5))*step(.5,fract(wx/7.))*.8);
    c=mix(c,mix(vec3(.85,.72,.2),vec3(.12),step(.5,fract(wx/1.6))),smoothstep(.5,.3,abs(z-38.2))*.8); }
  c=mix(c,L==5?vec3(.34,.22,.13):vec3(.34,.33,.17),bund*.8);
  // Coast: a strip of sand, then the lagoon.
  if(L==2){ float sh=z+n2(vec2(wx*.03,2.))*16.+n2(vec2(wx*.3,5.))*2.;
    vec3 sand=mix(vec3(.66,.55,.38),vec3(.86,.76,.56),soft)*(1.+g*.4);
    c=mix(mix(c*vec3(.55,.9,.7),sand,smoothstep(26.,36.,sh)),water(p,z,wx),smoothstep(60.,62.,sh));
    c=mix(c,vec3(.95,.93,.88),smoothstep(1.6,.0,abs(sh-62.-sin(uT*.6+wx*.05)))*.7); }
  // Rough grass, then the ballast and rails of the next track.
  float verge=smoothstep(15.5,12.,z+n2(vec2(wx*.7,3.))*2.2);
  vec3 grass=mix(vec3(.27,.28,.14),vec3(.52,.47,.25),n2(vec2(wx*1.6/smear,z*2.6)));
  if(L==1||L==4||L==2||L==9||L==6) grass*=vec3(.78,1.08,.75); if(L==3) grass=mix(grass,vec3(.74,.55,.34),.75); if(L==8) grass=mix(grass,vec3(.42,.39,.34),.6); if(L==5) grass=mix(grass,vec3(.56,.31,.18),.5);
  c=mix(c,grass*(1.+(n2(vec2(wx*12./smear,z*9.))-.5)*.6),verge);
  float bal=smoothstep(9.7,9.3,z+.3*n2(vec2(wx,1.)));
  vec3 stone=vec3(.40,.37,.34)*(.75+.5*n2(vec2(wx*11./smear,z*11.)));
  float sl=smoothstep(.35,.2,abs(fract(wx/.65)-.5)*.65)*smoothstep(12.,0.,uVel);
  stone=mix(stone,vec3(.50,.48,.45),sl*.7*step(6.3,z)*step(z,8.9));
  c=mix(c,stone,bal);
  for(int i=0;i<2;i++){ float rz=i==0?6.75:8.42; float d=abs(z-rz);
    c=mix(c,vec3(.30,.21,.16),smoothstep(.16,.10,d)); c=mix(c,vec3(.78,.76,.74),smoothstep(.06,.03,d)); }
  return c;
}
vec3 ground(vec2 p,float z,float wx){
  if(M<=0.) return groundOf(p,z,wx,LA); if(M>=1.) return groundOf(p,z,wx,LB);
  return mix(groundOf(p,z,wx,LA),groundOf(p,z,wx,LB),M);
}
// Height of the far and near hills, as a share of the Aravallis, and how green they are.
vec3 hills(int L){ return L==1?vec3(.12,.0,.3):L==2?vec3(.45,.0,.3):L==3?vec3(.75,.55,0.):L==4?vec3(1.25,2.3,1.):L==5?vec3(1.1,1.25,.15):L==6?vec3(1.,1.25,.8):L==7?vec3(.4,0.,.3):L==8?vec3(.5,.3,0.):L==9?vec3(1.2,1.9,1.):L==10?vec3(.5,.3,.2):vec3(1.,1.,0.); }
vec3 tint(int L){ return L==1?vec3(.97,1.01,1.):L==2?vec3(.95,1.,1.05):L==3?vec3(1.06,.99,.90):L==4?vec3(.94,1.01,1.02):L==5?vec3(1.03,.99,.95):L==6?vec3(.93,.99,1.06):L==8?vec3(1.,.98,.97):L==9?vec3(.96,1.01,.97):vec3(1.); }

void over(inout vec3 c,vec4 s,float z,vec2 p){ if(s.a>.002){ vec3 k=veil(s.rgb/s.a*amb,z,p); c=mix(c,k,s.a); } }

void main(){
  vec2 fc=vec2(gl_FragCoord.x,uRes.y-gl_FragCoord.y);
  bool in0=false; for(int i=0;i<2;i++){ vec4 w=uWin[i]; if(fc.x>=w.x-2.&&fc.x<=w.x+w.z+2.&&fc.y>=w.y-2.&&fc.y<=w.y+w.w+2.) in0=true; }
  if(!in0){ o=vec4(.06,.08,.1,1.); return; }
  vec2 p=vec2(fc.x-uView.x-uView.z*.5,uView.y+uView.w*.5-fc.y)/uView.w;
  p.y+=sin(uT*9.)*.0007*min(uVel,14.)/14.;

  // The next land arrives from the direction of travel.
  LA=int(uLand.x+.5); LB=int(uLand.y+.5);
  float ed0=mix(3.,-1.9,uLand.z); M=smoothstep(ed0,ed0+.9,p.x);

  // Where a finger has wiped the glass you can see out.
  float wp=texture(uWipe,vec2(fc.x/uRes.x,1.-fc.y/uRes.y)).a;
  wp=smoothstep(.22,.62,wp+(n2(fc/uView.w*26.)-.5)*.22);
  fg=uFog*(1.-.78*wp);

  float day=smoothstep(.08,.6,uSun), lit=smoothstep(-.38,-.02,uSun);
  skyTop=mix(vec3(.035,.06,.11),mix(vec3(.36,.49,.61),vec3(.36,.58,.78),day),lit);
  skyHor=mix(vec3(.10,.14,.20),mix(vec3(.96,.74,.53),vec3(.84,.90,.91),day),lit);
  amb=mix(vec3(.16,.20,.29),mix(vec3(1.02,.87,.72),vec3(1.08,1.06,1.),day),lit);
  { vec3 tn=mix(tint(LA),tint(LB),smoothstep(0.,1.,uLand.z)); skyTop*=tn; skyHor*=tn; amb*=mix(vec3(1.),tn,.6); }
  fogC=mix(skyHor,vec3(dot(skyHor,vec3(.33)))*vec3(1.,1.,1.02),.35+.35*fg)*mix(1.,.94,fg);
  dens=mix(.0011,.052,fg*fg*.75+fg*.25);

  float e=p.y-HZ;
  // Sky, low sun, thin streaks of cloud.
  float up=clamp(e/.55,0.,1.);
  vec3 c=mix(skyHor,skyTop,pow(up,.72));
  float cl=smoothstep(.48,.8,fbm(vec2(p.x*1.3+uT*.004+uCam*.00006,p.y*7.)));
  c=mix(c,mix(skyHor*1.08,vec3(1.),.25),cl*.45*smoothstep(0.,.2,e)*lit);
  vec2 sp=p-vec2(.2,HZ+.035+uSun*.55); float sd=length(sp);
  float sunOn=smoothstep(-.12,.02,uSun)*(1.-.82*fg);
  c+=vec3(1.,.62,.30)*(exp(-sd*5.)*.36+exp(-sd*16.)*.35)*(lit*(1.-.55*fg))*(1.-.5*day);
  c=mix(c,max(c,vec3(1.,.95,.80)),smoothstep(.036,.030,sd)*sunOn);
  c=mix(c,fogC,fg*exp(-max(e,0.)*mix(5.,1.1,fg)));

  // Hills on the horizon.
  vec3 hl=mix(hills(LA),hills(LB),M); float sn=mix(LA==6?1.:0.,LB==6?1.:0.,M);
  for(int i=0;i<2;i++){
    float z=i==0?3400.:1700., hm=i==0?330.*hl.x:150.*hl.y;
    float hx=(p.x*z/F+uCam)/(i==0?900.:620.)+float(i)*40.;
    float r=mix(ridge(hx),n1(hx*.8+.5)*.75+n1(hx*2.6)*.22+n1(hx*7.)*.06+n1(hx*31.)*.018,hl.z*hl.z); // green hills are rounder
    float cr=0., hg=hm*r*r*1.5;
    if(i==0&&sn>0.){ cr=crag(hx*.62); hg=mix(hg,330.*(.35+3.3*cr*cr),sn); }
    float top=HZ+F*hg/z;
    float m=smoothstep(top+.0015,top-.0015,p.y)*step(-.001,e);
    vec3 hc=mix(skyHor,skyTop*.72,i==0?.45:.72)*mix(1.,.9,n2(p*vec2(60.,90.)));
    hc=mix(hc,mix(hc,vec3(.26,.38,.22)*amb,.62)*(.62+.75*fbm(vec2(hx*16.+p.y*30.,p.y*70.))),hl.z*float(i));
    if(i==0&&sn>0.){ // snow above, blue rock below, the sun on one side of every crest
      float al=e/max(top-HZ,.001), f1=fbm(vec2(hx*7.,p.y*24.));
      vec2 q=vec2(hx*4.2,p.y*7.); float w=(f1-.5)*.5;
      float face=fbm(vec2(q.x+q.y*1.7+w,q.y*.6))-fbm(vec2(q.x-q.y*1.7+w+9.,q.y*.6)); // gullies fan out downhill
      float lee=smoothstep(-.10,.12,face+(crag(hx*.62+.05)-cr)*1.2);
      vec3 rock=mix(vec3(.30,.36,.47),vec3(.52,.47,.47),lee), snow=mix(vec3(.60,.68,.82),vec3(1.05,.93,.82),lee);
      vec3 mt=mix(rock,snow,smoothstep(.22,.58,al+(f1-.5)*.8+face*.5))*mix(vec3(.35),vec3(1.),lit);
      hc=mix(hc,mt,sn); }
    hc=mix(hc,fogC,1.-exp(-z*dens*.55*(i==0?mix(1.,.05,sn):mix(1.,.22,hl.z*hl.z))));
    c=mix(c,hc,m);
  }

  if(e<0.){
    float z=F*EYE/max(-e,.0004), wx=p.x*z/F+uCam;
    vec3 gcol=ground(p,z,wx);
    float pl=max(smoothstep(26.,25.,abs(wx-uBoard.y)),smoothstep(26.,25.,wx-uBoard.x)*smoothstep(-13.,-12.,wx-uBoard.x))*step(z,17.);
    if(pl>0.){ // platform
      vec3 pc=vec3(.55,.52,.47)*(.88+.2*n2(vec2(wx*3.,z*3.)));
      vec2 t=abs(fract(vec2(wx*.8,z*.8))-.5); pc*=1.-.22*smoothstep(.47,.5,max(t.x,t.y))*exp(-z*.06);
      gcol=mix(gcol,pc,pl*smoothstep(5.,5.1,z));
    }
    // warm sheen towards the sun
    gcol*=amb*(.82+.35*exp(-abs(p.x-.2)*2.2)*lit);
    c=veil(gcol,z,p);
  }

  over(c,row(p,620.,27.,1.,.97,2),620.,p);
  over(c,row(p,410.,30.,2.,.8,2),410.,p);
  over(c,row(p,255.,30.,3.,.6,2),255.,p);
  over(c,row(p,150.,21.,4.,.58,1),150.,p);
  over(c,row(p,92.,17.,5.,.4,1),92.,p);
  over(c,row(p,52.,14.,6.,.34,0),52.,p);
  vec2 sd2=abs(p.x*27./F+uCam-uBoard); bool st=min(sd2.x,sd2.y)<16.;
  if(!st) over(c,row(p,27.,10.,7.,.20,0),27.,p);

  // Station name board.
  for(int b=0;b<2;b++){ float z=12., x=(p.x*z/F+uCam-(b==0?uBoard.x:uBoard.y))/5.2+.5, y=(EYE+e*z/F-.1)/3.1;
    if(x>-.1&&x<1.1&&y>0.&&y<1.){ vec4 a=vec4(0); float s=uVel*.016/5.2;
      for(int k=0;k<6;k++){ float u=x+(float(k)/5.-.5)*s; if(u>0.&&u<1.) a+=texture(uBrd,vec2(u,y)); }
      a/=6.; if(a.a>.002) c=mix(c,veil(a.rgb/a.a*mix(amb,vec3(1.),.35),z*.6,p),a.a); } }

  // Overhead electrification: wires and masts of the next track.
  { float z=10.4, wx=p.x*z/F+uCam, y=EYE+e*z/F, q=abs(fract(wx/54.)-.5)*2., px=z/(F*uView.w);
    float s=1.-q; float mess=6.75-1.0*(1.-q*q), cont=5.45;
    float w=smoothstep(.022+px,.022,abs(y-mess))+smoothstep(.02+px,.02,abs(y-cont));
    float dr=abs(fract(wx/6.)-.5)*6.; w+=smoothstep(.012+px,.012,dr)*step(cont,y)*step(y,mess)*.6*smoothstep(14.,2.,uVel);
    vec3 wc=veil(vec3(.13,.13,.14)*amb,z,p); c=mix(c,wc,clamp(w,0.,1.)*.8);
    float b=.02+uVel*.011, mx=(fract(wx/54.+.5)-.5)*54.;
    float cov=clamp((min(mx+b,.15)-max(mx-b,-.15))/(2.*b),0.,1.)*step(y,8.2)*step(0.,y);
    float arm=step(0.,mx+.1)*step(mx,2.4)*(smoothstep(.07,.04,abs(y-(7.3-mx*.32)))+smoothstep(.06,.03,abs(y-(5.5+mx*.06))));
    float lat=.8+.2*step(.5,fract((y+mx)*2.4));
    vec3 mc=veil(vec3(.40,.43,.42)*lat*amb,z,p); c=mix(c,mc,clamp(cov+arm*smoothstep(10.,1.,uVel),0.,1.)*.95); }

  // A train going the other way: red engine, then blue coaches, smeared by speed.
  if(uTrain<900.){ float z=6.1, x=p.x*z/F-uTrain, y=EYE+e*z/F; const float LEN=112.5;
    if(x>-.6&&x<LEN+.6&&y>.1&&y<4.15){
      bool eng=x<19.5; float m=eng?x:mod(x-19.5,23.25), L2=eng?19.2:22.9, B=.3;
      float body=smoothstep(-B,B,m)*smoothstep(L2+B,L2-B,m);
      vec3 t=eng?vec3(.66,.16,.11):vec3(.10,.27,.50);
      if(eng) t=mix(t,vec3(.90,.80,.56),smoothstep(1.55,1.6,y)*smoothstep(2.05,2.,y));
      else { t=mix(t,vec3(.62,.76,.86),smoothstep(1.95,2.,y)*smoothstep(3.05,3.,y)); t=mix(t,vec3(.88,.68,.16),smoothstep(1.72,1.75,y)*smoothstep(1.87,1.84,y)); }
      float wn=smoothstep(.62,.30,abs(fract(m/1.62)-.5)*1.62)*smoothstep(1.6,2.2,m)*smoothstep(L2-1.6,L2-2.2,m);
      float wy=smoothstep(2.12,2.16,y)*smoothstep(2.88,2.84,y);
      t=mix(t,mix(vec3(.06,.08,.10),vec3(.95,.78,.5),.16),wn*wy*.85);
      t*=.82+.3*smoothstep(1.2,3.4,y); t*=1.-.25*smoothstep(3.35,3.5,y);
      t=mix(t,vec3(.36,.38,.39),smoothstep(3.55,3.62,y));
      t=mix(vec3(.05),t,body);
      float under=smoothstep(1.,.95,y); float bog=smoothstep(5.2,3.6,abs(m-L2*.5)-2.2<0.?9.:abs(abs(m-L2*.5)-L2*.33)+1.6);
      t=mix(t,vec3(.07,.07,.075),under);
      float a=mix(body*.0+1.,mix(.55,1.,bog),under)*smoothstep(-.6,.2,x)*smoothstep(LEN+.6,LEN-.2,x)*smoothstep(4.15,4.0,y+.16*smoothstep(1.2,0.,min(m,L2-m)));
      c=mix(c,veil(t*amb,z,p),clamp(a,0.,1.)); } }

  // Glass: breath and cold gather at the edges as the fog thickens.
  vec4 w=fc.x<uWin[0].x+uWin[0].z+3.?uWin[0]:uWin[1];
  vec2 q=(fc-w.xy)/w.zw; float ed=min(min(q.x,1.-q.x)*w.z,min(q.y,1.-q.y)*w.w)/uView.w;
  float mist=smoothstep(.02+.22*fg,0.,ed+.05*n2(fc/uView.w*9.))*fg;
  c=mix(c,fogC*1.02,mist*.55);
  float film=uFog*(1.-wp)*(.26+.16*n2(fc/uView.w*5.)); c=mix(c,fogC*1.05,film);
  float rim=uFog*wp*(1.-wp)*4.; c=mix(c,vec3(1.)*dot(fogC,vec3(.36)),rim*.28);
  c+=vec3(1.,.95,.88)*.028*smoothstep(.12,0.,abs(fract((q.x*w.z/uView.w+q.y*.45)*.8)-.5))*lit;
  c*=mix(.72,1.,smoothstep(0.,.07,ed));
  c=mix(vec3(dot(c,vec3(.3,.59,.11))),c,1.06);
  c+=(h21(gl_FragCoord.xy+fract(uT)*91.)-.5)*.022;
  o=vec4(c,1.);
}`;

const CRUISE = 13; // m/s
const PASSING = 6; // m/s through a station
const BETWEEN_STATIONS = 120; // m of country after a board before the next one is set up
const NEW_LAND = 30; // m after a board, the next land starts to arrive ...
const LAND_CHANGE = 95; // ... and over this many m it fills the window

export class SceneRenderer {
  private gl: WebGL2RenderingContext;
  private prog: WebGLProgram;
  private u: Record<string, WebGLUniformLocation | null> = {};
  private boardTex: WebGLTexture;
  private cam = 400;
  private vel = 0;
  private board = 575; // first seen once the opening fog has cleared
  private oldBoard = -1e6;
  private tour = 0;
  private leaving = true; // the board ahead or just passed is the current city's
  private sign: [id: string, name: string] = [TOUR[0].id, TOUR[0].name];
  private land = { from: TOUR[0].land, to: TOUR[0].land, start: 0 };
  private stop: { from: number; d: number; v: number; T: number; t: number } | null = null;
  private train = 1e4; // metres to the front of the train on the next track
  private nextTrain = 19; // seconds
  private wipeCv = document.createElement('canvas');
  private wipeTex: WebGLTexture;
  private wiped = 0; // seconds of mist still to grow back
  private fadeIn = 0;
  private fog: number | null = null;
  private sun: number | null = null;
  private first = true;

  static create(canvas: HTMLCanvasElement): SceneRenderer | null {
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'low-power' });
    if (!gl) return null;
    try {
      return new SceneRenderer(gl);
    } catch (e) {
      console.warn('Window scene unavailable:', e);
      return null;
    }
  }

  private constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    const p = gl.createProgram()!;
    for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]] as const) {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader');
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'link');
    this.prog = p;
    gl.useProgram(p);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const a = gl.getAttribLocation(p, 'a');
    gl.enableVertexAttribArray(a);
    gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    for (const n of ['uRes', 'uView', 'uWin', 'uCam', 'uVel', 'uT', 'uFog', 'uSun', 'uBoard', 'uLand', 'uTrain', 'uSpr', 'uBrd', 'uWipe']) this.u[n] = gl.getUniformLocation(p, n);
    this.upload(gl.createTexture()!, 0, paintSprites());
    this.boardTex = gl.createTexture()!;
    this.repaintSign();
    gl.uniform1i(this.u.uSpr, 0);
    gl.uniform1i(this.u.uBrd, 1);
    gl.uniform1i(this.u.uWipe, 2);
    this.wipeCv.width = 512;
    this.wipeCv.height = 256;
    this.wipeTex = gl.createTexture()!;
    this.upload(this.wipeTex, 2, this.wipeCv);
  }

  private upload(tex: WebGLTexture, unit: number, img: HTMLCanvasElement) {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  /** Also called once the web font is in. */
  repaintSign() {
    this.upload(this.boardTex, 1, paintBoard(...this.sign));
  }

  /** Let one station board go past the window. `picked` shows a station the traveller chose. */
  passStation(picked?: [id: string, name: string]) {
    if (this.stop) return;
    this.oldBoard = this.board;
    this.board = this.cam + 62;
    if (picked) {
      this.sign = picked;
      this.repaintSign();
    }
  }

  /** Leave this city: from here on the country and the next board belong to the next one. */
  private nextCity() {
    const from = this.land.to;
    this.tour = (this.tour + 1) % TOUR.length;
    const { id, name, land } = TOUR[this.tour];
    this.land = { from, to: land, start: this.cam };
    this.sign = [id, name];
    this.repaintSign(); // the old board is out of sight by now
    this.leaving = false;
  }

  /** Clear the mist along a stroke. Positions and radius are fractions of the canvas. */
  wipe(x0: number, y0: number, x1: number, y1: number, rx: number, ry: number) {
    const g = this.wipeCv.getContext('2d')!;
    const { width: W, height: H } = this.wipeCv;
    const n = Math.max(1, Math.ceil(Math.hypot((x1 - x0) / rx, (y1 - y0) / ry) * 3));
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      g.save();
      g.translate((x0 + (x1 - x0) * t) * W, (y0 + (y1 - y0) * t) * H);
      g.scale(rx * W, ry * H);
      const gr = g.createRadialGradient(0, 0, 0.35, 0, 0, 1);
      gr.addColorStop(0, 'rgba(255,255,255,.75)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr;
      g.fillRect(-1, -1, 2, 2);
      g.restore();
    }
    this.wiped = 14;
  }

  private regrow(dt: number) {
    if (this.wiped <= 0) return;
    this.wiped -= dt;
    this.fadeIn += dt;
    const g = this.wipeCv.getContext('2d')!;
    if (this.wiped <= 0) g.clearRect(0, 0, this.wipeCv.width, this.wipeCv.height);
    else if (this.fadeIn > 0.12) {
      this.fadeIn = 0;
      g.globalCompositeOperation = 'destination-out';
      g.fillStyle = 'rgba(0,0,0,.02)';
      g.fillRect(0, 0, this.wipeCv.width, this.wipeCv.height);
      g.globalCompositeOperation = 'source-over';
    }
    this.upload(this.wipeTex, 2, this.wipeCv);
  }

  /** windows[0] is the main window; the horizon and scale follow it. All rects in canvas pixels. */
  draw(dt: number, t: number, s: SceneInput, windows: Rect[], still: boolean): { mast: number; fog: number } {
    const gl = this.gl;
    const ease = this.first || still ? 1 : 1 - Math.exp(-dt / 1.4);
    this.fog = (this.fog ?? s.fog) + (s.fog - (this.fog ?? s.fog)) * ease;
    this.sun = (this.sun ?? s.sun) + (s.sun - (this.sun ?? s.sun)) * ease;
    this.regrow(dt);
    if (s.arriving && !this.stop && !still) {
      const near = this.board - this.cam;
      if (near < 4 || near > 40) {
        this.oldBoard = this.board;
        this.board = this.cam + 27;
      }
      const d = this.board - this.cam;
      this.stop = { from: this.cam, d, v: this.vel, t: 0, T: Math.min(3.3, Math.max(2.2, (2.1 * d) / Math.max(this.vel, 8))) };
    } else if (!s.arriving) this.stop = null;
    this.nextTrain -= dt;
    if (this.train < 900) {
      this.train -= (this.vel + 21) * (s.arriving ? 2.2 : 1) * dt;
      if (this.train < -145) this.train = 1e4;
    } else if (this.nextTrain <= 0 && !still && !this.stop && Math.abs(this.board - this.cam) > 45) {
      this.train = 34;
      this.nextTrain = 48;
    }
    if (still) this.vel = 0;
    else if (this.stop) {
      const q = this.stop;
      q.t = Math.min(q.T, q.t + dt);
      const u = q.t / q.T;
      const at = q.from + (u ** 3 - 2 * u * u + u) * q.v * q.T + (3 * u * u - 2 * u ** 3) * q.d;
      this.vel = dt > 0 ? Math.max(0, (at - this.cam) / dt) : 0;
      this.cam = at;
    } else {
      if (this.leaving && this.cam - this.board > NEW_LAND) this.nextCity();
      if (this.cam - this.board > BETWEEN_STATIONS) {
        this.passStation();
        this.leaving = true;
      }
      const near = this.board - this.cam;
      const target = !s.moving ? 0 : near > -14 && near < 34 ? PASSING : CRUISE;
      this.vel = this.first ? target : this.vel + (target - this.vel) * (1 - Math.exp(-dt / 1.6));
      this.cam += this.vel * dt;
    }
    this.first = false;

    const W = gl.drawingBufferWidth;
    const H = gl.drawingBufferHeight;
    const [m, side = { x: -10, y: -10, w: 0, h: 0 }] = windows;
    gl.viewport(0, 0, W, H);
    gl.useProgram(this.prog);
    gl.uniform2f(this.u.uRes, W, H);
    gl.uniform4f(this.u.uView, m.x, m.y, m.w, m.h);
    gl.uniform4fv(this.u.uWin, [m.x, m.y, m.w, m.h, side.x, side.y, side.w, side.h]);
    gl.uniform1f(this.u.uCam, this.cam);
    gl.uniform1f(this.u.uVel, this.vel);
    gl.uniform1f(this.u.uT, still ? 0 : t % 3600);
    gl.uniform1f(this.u.uFog, this.fog);
    gl.uniform1f(this.u.uSun, this.sun);
    gl.uniform2f(this.u.uBoard, this.board, this.oldBoard);
    gl.uniform3f(this.u.uLand, this.land.from, this.land.to, Math.min(1, (this.cam - this.land.start) / LAND_CHANGE));
    gl.uniform1f(this.u.uTrain, this.train);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    // Where the nearest mast is on screen, so its shadow can cross the coach with it.
    const mast = Math.round(this.cam / 54) * 54;
    return { mast: m.x + m.w / 2 + (((mast - this.cam) * 0.95) / 10.4) * m.h, fog: this.fog };
  }

  dispose() {
    this.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}
