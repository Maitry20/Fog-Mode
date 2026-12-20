import { paintBoard, paintSprites, SPRITES } from './sprites';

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

float fg;
vec3 skyTop,skyHor,amb,fogC; float dens;

vec3 veil(vec3 c,float z,vec2 p){
  float w=.65+.7*n2(vec2(p.x*1.6+uCam*.012+uT*.02,p.y*5.+z*.07));
  return mix(c,fogC,1.-exp(-z*dens*w));
}

// One row of roadside things at depth z. S = size of one sprite cell in metres.
vec4 row(vec2 p,float z,float S,float seed,float keep,int mode){
  float y=EYE+(p.y-HZ)*z/F;
  if(y<0.||y>S*.975) return vec4(0);
  float lod=max(0.,log2(512./(S*F/z*uView.w)));
  vec4 acc=vec4(0); int N=z<45.?4:1; float span=uVel*.014;
  for(int k=0;k<N;k++){
    float wx=p.x*z/F+uCam+seed*331.+(N>1?(float(k)/float(N-1)-.5)*span:0.);
    float c=floor(wx/S), u=wx/S-c, h=h11(c*1.7+seed*13.);
    if(h>keep) continue;
    float q=h11(c*3.1+seed*7.); float id;
    if(mode==0) id=q<.3?3.:q<.5?1.:q<.64?6.:q<.82?0.:q<.93?2.:7.;
    else if(mode==1) id=q<.26?0.:q<.44?2.:q<.56?1.:q<.74?4.:q<.88?5.:q<.95?3.:6.;
    else id=q<.42?0.:q<.6?2.:q<.76?4.:q<.89?3.:5.;
    if(id!=5.&&h11(c*5.3+seed)>.5) u=1.-u;
    float sc=id==5.?1.:mix(1.,id==4.?1.2:1.95,pow(h11(c*9.1+seed),1.3));
    float uu=.5+(u-.5+(h11(c*4.7+seed)-.5)*.5*(1.-1./sc))*sc, vv=(y/S)*sc+.0235;
    if(uu<.01||uu>.99||vv>.99) continue;
    acc+=textureLod(uSpr,vec2((id+uu)/${SPRITES}.,vv),lod);
  }
  return acc/float(N);
}

vec3 ground(vec2 p,float z,float wx){
  float px=z/(F*uView.w);                       // metres per pixel
  // Fields: long plots, each with its own crop. Winter: mustard in flower, young wheat, ploughed soil.
  float band=floor(log2(z/9.)*2.2), cell=floor((wx+band*37.)/(38.+30.*h11(band)));
  float k=h21(vec2(cell,band)), soft=n2(vec2(wx*.05,z*.12));
  vec3 wheat=mix(vec3(.23,.31,.12),vec3(.39,.45,.18),soft);
  vec3 mustard=mix(vec3(.60,.50,.10),vec3(.86,.70,.14),soft);
  vec3 soil=mix(vec3(.33,.25,.17),vec3(.47,.37,.26),soft);
  vec3 c=k<.56?mustard:k<.86?wheat:soil;
  float smear=1.+uVel*.3/max(z*.12,1.);
  float fine=exp(-px*7.), mid=exp(-px*1.6);
  float g=(n2(vec2(wx*9./smear,z*7.))-.5)*fine+(n2(vec2(wx*2.2/smear,z*1.5))-.5)*mid*.9+(fbm(vec2(wx*.16,z*.2))-.5)*.8;
  c*=1.+g*.8;
  if(k<.56) c=mix(c,vec3(.28,.34,.11),smoothstep(.5,.75,n2(vec2(wx*1.4/smear,z*1.1)))*.55*mid);
  // Mud bunds between plots.
  float fb=fract(log2(z/9.)*2.2); c=mix(c,vec3(.34,.33,.17),smoothstep(.07,.0,min(fb,1.-fb))*.8);
  // Rough grass, then the ballast and rails of the next track.
  float verge=smoothstep(15.5,12.,z+n2(vec2(wx*.7,3.))*2.2);
  vec3 grass=mix(vec3(.27,.28,.14),vec3(.52,.47,.25),n2(vec2(wx*1.6/smear,z*2.6)));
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

void over(inout vec3 c,vec4 s,float z,vec2 p){ if(s.a>.002){ vec3 k=veil(s.rgb/s.a*amb,z,p); c=mix(c,k,s.a); } }

void main(){
  vec2 fc=vec2(gl_FragCoord.x,uRes.y-gl_FragCoord.y);
  bool in0=false; for(int i=0;i<2;i++){ vec4 w=uWin[i]; if(fc.x>=w.x-2.&&fc.x<=w.x+w.z+2.&&fc.y>=w.y-2.&&fc.y<=w.y+w.w+2.) in0=true; }
  if(!in0){ o=vec4(.06,.08,.1,1.); return; }
  vec2 p=vec2(fc.x-uView.x-uView.z*.5,uView.y+uView.w*.5-fc.y)/uView.w;
  p.y+=sin(uT*9.)*.0007*min(uVel,14.)/14.;

  // Where a finger has wiped the glass you can see out.
  float wp=texture(uWipe,vec2(fc.x/uRes.x,1.-fc.y/uRes.y)).a;
  wp=smoothstep(.22,.62,wp+(n2(fc/uView.w*26.)-.5)*.22);
  fg=uFog*(1.-.78*wp);

  float day=smoothstep(.08,.6,uSun), lit=smoothstep(-.38,-.02,uSun);
  skyTop=mix(vec3(.035,.06,.11),mix(vec3(.36,.49,.61),vec3(.36,.58,.78),day),lit);
  skyHor=mix(vec3(.10,.14,.20),mix(vec3(.96,.74,.53),vec3(.84,.90,.91),day),lit);
  amb=mix(vec3(.16,.20,.29),mix(vec3(1.02,.87,.72),vec3(1.08,1.06,1.),day),lit);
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

  // Aravalli ridges.
  for(int i=0;i<2;i++){
    float z=i==0?3400.:1700., hm=i==0?330.:150.;
    float r=ridge((p.x*z/F+uCam)/(i==0?900.:620.)+float(i)*40.);
    float top=HZ+F*(hm*r*r*1.5)/z;
    float m=smoothstep(top+.0015,top-.0015,p.y)*step(-.001,e);
    vec3 hc=mix(skyHor,skyTop*.72,i==0?.45:.72)*mix(1.,.9,n2(p*vec2(60.,90.)));
    hc=mix(hc,fogC,1.-exp(-z*dens*.55));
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
const BETWEEN_STATIONS = 460; // m of fields before the board comes round again

export class SceneRenderer {
  private gl: WebGL2RenderingContext;
  private prog: WebGLProgram;
  private u: Record<string, WebGLUniformLocation | null> = {};
  private boardTex: WebGLTexture;
  private cam = 400;
  private vel = 0;
  private board = 575; // first seen once the opening fog has cleared
  private oldBoard = -1e6;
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
    for (const n of ['uRes', 'uView', 'uWin', 'uCam', 'uVel', 'uT', 'uFog', 'uSun', 'uBoard', 'uTrain', 'uSpr', 'uBrd', 'uWipe']) this.u[n] = gl.getUniformLocation(p, n);
    this.upload(gl.createTexture()!, 0, paintSprites());
    this.boardTex = gl.createTexture()!;
    this.setStation('', '');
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

  setStation(id: string, name: string) {
    this.upload(this.boardTex, 1, paintBoard(id, name));
  }

  /** Let the station board go past the window once. */
  passStation() {
    if (this.stop) return;
    this.oldBoard = this.board;
    this.board = this.cam + 62;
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
      if (this.cam - this.board > BETWEEN_STATIONS) this.passStation();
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
