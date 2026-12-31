/** Timeline and drawing of the scan effect « Bloom »: light reads the page, then the paper opens on its digital version. */

export const BLOOM_MS = 3700;
/** The page underneath can be used from here: the paper is almost all gone. */
export const BLOOM_READY_MS = 3050;

export interface BloomFrame {
  rot: number;
  warp: number;
  scale: number;
  /** Height of the light on the page, in pixels from the top of the screen; far below once it has passed. */
  band: number;
  bandLight: number;
  /** Radius of the opening; 0 while the paper is whole. */
  ring: number;
  ringLight: number;
  /** How much of the backdrop is there. */
  back: number;
}

const clamp = (x: number) => Math.min(1, Math.max(0, x));
const lerp = (a: number, b: number, x: number) => a + (b - a) * x;
const inOut = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

/** `cy`, `h`: middle and height of the page on the screen; `reach`: radius that clears the whole screen. */
export function bloomFrame(t: number, page: { cy: number; h: number; tilt: number }, reach: number): BloomFrame {
  const seg = (a: number, b: number) => clamp((t - a) / (b - a));
  const settle = 1 - Math.pow(1 - seg(0, 400), 3);
  const s = seg(350, 1850);
  const e = lerp(s, s * s * (3 - 2 * s), 0.55);
  const open = seg(2150, 3050);
  const grow = inOut(seg(1950, 2750));
  return {
    back: clamp(t / 220),
    rot: lerp(page.tilt, page.tilt * 0.35, settle) * (1 - grow),
    warp: 0.8 * (1 - seg(1500, 2100)),
    scale: lerp(1.06, 1, settle) * lerp(1, 1.22, grow),
    band: s >= 1 ? 1e5 : lerp(page.cy - page.h / 2 - 55, page.cy + page.h / 2 + 60, e),
    bandLight: clamp(s / 0.07) * clamp((1 - s) / 0.07),
    ring: open > 0 ? lerp(2, reach, Math.pow(open, 1.5)) : 0,
    ringLight: clamp(open * 9) * (1 - inOut(seg(2550, 3500))),
  };
}

const VERTEX = 'attribute vec2 a;varying vec2 v;void main(){v=vec2(a.x*.5+.5,.5-a.y*.5);gl_Position=vec4(a,0.,1.);}';

// `scene` gives what is seen at a point; near the light it is read nine times, a little further each
// time, one colour after the other: the text bends and the light splits. Alpha 0 shows the page of the
// app underneath.
const FRAGMENT = `precision highp float;
varying vec2 v;
uniform vec2 uS,uC,uSz;
uniform sampler2D uPage;
uniform vec3 uPaper,uBg,uTone;
uniform float uRot,uScale,uWarp,uBand,uBandA,uR,uRA,uMono,uT,uBack;
vec2 toPaper(vec2 p){
  vec2 q=p-uC; float c=cos(uRot),s=sin(uRot); q=vec2(c*q.x+s*q.y,-s*q.x+c*q.y)/uScale;
  q.x+=uWarp*(4.5*sin(q.y*.021+.8)+1.8*sin(q.y*.047));
  q.x*=1.+uWarp*.035*sin(q.y*.013+2.);
  return q;
}
float ringD(vec2 p){
  vec2 q=(p-uC)*vec2(1.,.8); float a=atan(q.y,q.x);
  return length(q)-uR-(sin(a*2.+1.)+.55*sin(a*3.-.7)+.35*sin(a*5.+2.))*min(uR*.11,9.);
}
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
vec4 scene(vec2 p){
  vec4 bg=vec4(uBg,1.)*uBack;
  vec2 uv=toPaper(p)/uSz+.5;
  if(uv.x>0.&&uv.x<1.&&uv.y>0.&&uv.y<1.){
    vec4 a=texture2D(uPage,uv);
    float f=1.-.16*smoothstep(.60,.604,uv.y)+.20*smoothstep(.82,.824,uv.y)-.10*uv.y;
    f*=.94+.06*sin(uv.x*5.+uv.y*9.);
    vec3 before=(a.rgb*.80+.05*a.a)*vec3(.79,.755,.715)*f;
    vec3 after=min(a.rgb/uPaper,vec3(a.a));
    bg=vec4(mix(before,after,smoothstep(12.,-12.,p.y-uBand)),a.a)*uBack+bg*(1.-a.a);
  }
  if(uR>0.) bg*=1.-smoothstep(7.,-7.,ringD(p));
  return bg;
}
vec3 irid(float h){
  float x=fract(h)*5.;
  vec3 A=vec3(.42,.92,.96),B=vec3(.30,.46,1.),C=vec3(.62,.28,1.),E=vec3(1.,.22,.80),F=vec3(1.,.58,.70);
  vec3 r=x<1.?mix(A,B,x):x<2.?mix(B,C,x-1.):x<3.?mix(C,E,x-2.):x<4.?mix(E,F,x-3.):mix(F,A,x-4.);
  vec3 g=mix(uTone*.62,mix(uTone,vec3(1.),.45),.5+.5*cos(6.2832*h));
  return mix(r,g,uMono);
}
void main(){
  vec2 p=v*uS;
  float wob=sin(p.x*.018+uT*3.)*8.+sin(p.x*.043-uT*2.)*3.;
  float db=(p.y-uBand+wob)/27.,gb=exp(-db*db)*uBandA;
  float dr=0.,gr=0.; vec2 dir=vec2(0.);
  if(uR>0.){ dr=ringD(p)/(15.+min(uR,260.)*.10); gr=exp(-dr*dr)*uRA; dir=normalize(p-uC+.001); }
  vec4 col;
  vec2 e=max(abs(toPaper(p))-uSz*.5+6.,0.); float near=exp(-dot(e,e)/1100.);
  if(gb*near+gr>.012){
    vec2 disp=vec2(0.,-1.)*gb*30.-dir*gr*(16.+uR*.16);
    vec4 acc=vec4(0.),sum=vec4(0.);
    for(int i=0;i<9;i++){
      float t=float(i)/8.;
      vec4 w=vec4(clamp(1.2-abs(t*4.-vec3(1.,2.,3.))*.8,0.,1.),1.); w.rgb=mix(w.rgb,vec3(.6),uMono*.8);
      acc+=scene(p+disp*(.25+t*.95))*w; sum+=w;
    }
    col=acc/sum;
  } else col=scene(p);
  float L=dot(col.rgb,vec3(.33));
  vec3 ib=irid(p.x/390.*.80+.06+db*.12+uT*.04);
  col.rgb*=mix(vec3(1.),mix(vec3(1.),ib*1.25,.62)*1.12,gb*near*smoothstep(.1,.6,L));
  col.rgb+=ib*gb*near*mix(.62,.10,smoothstep(.05,.55,L));
  if(uR>0.){
    float a=atan(p.y-uC.y,p.x-uC.x)/6.2832;
    vec3 ir=irid(a+.12+dr*.16); float g2=exp(-dr*dr*.62)*uRA;
    L=dot(col.rgb,vec3(.33));
    col.rgb*=mix(vec3(1.),mix(vec3(1.),ir*1.25,.7),g2*smoothstep(.15,.7,L));
    float add=g2*mix(.60,.10,smoothstep(.05,.6,L));
    col.rgb+=ir*add; col.a=max(col.a,add*.8);
  }
  col.rgb+=(hash(gl_FragCoord.xy+fract(uT))-.5)/200.*col.a;
  gl_FragColor=vec4(min(col.rgb,vec3(1.)),min(col.a,1.));
}`;

export interface BloomLook {
  background: [number, number, number];
  tone: [number, number, number];
  /** Light in the colour of the theme instead of the prism. */
  mono: boolean;
}

/** Colour of the paper: its brightest common shade, so that the page comes out white after the light. */
function paperColour(page: HTMLCanvasElement): [number, number, number] {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const x = c.getContext('2d', { willReadFrequently: true })!;
  x.drawImage(page, 0, 0, 32, 32);
  const d = x.getImageData(4, 4, 24, 24).data;
  const px = Array.from({ length: d.length / 4 }, (_, i) => [d[i * 4], d[i * 4 + 1], d[i * 4 + 2]] as [number, number, number]);
  px.sort((a, b) => b[0] + b[1] + b[2] - a[0] - a[1] - a[2]);
  const mid = px[Math.floor(px.length * 0.2)];
  return mid.map((n) => Math.max(0.6, n / 255)) as [number, number, number];
}

/** Draws the effect on `canvas`; null where the screen cannot (no WebGL). */
export function createBloom(canvas: HTMLCanvasElement, image: HTMLImageElement, look: BloomLook) {
  const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false });
  if (!gl) return null;
  const shader = (type: number, text: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, text);
    gl.compileShader(s);
    return s;
  };
  const program = gl.createProgram()!;
  gl.attachShader(program, shader(gl.VERTEX_SHADER, VERTEX));
  gl.attachShader(program, shader(gl.FRAGMENT_SHADER, FRAGMENT));
  gl.bindAttribLocation(program, 0, 'a');
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const at = (name: string) => gl.getUniformLocation(program, name);

  const W = canvas.clientWidth;
  const H = canvas.clientHeight;
  const ratio = image.naturalWidth / Math.max(1, image.naturalHeight);
  const h = Math.min(H * 0.64, (W * 0.8) / ratio);
  const w = h * ratio;
  const EDGE = 6; // clear border, so that the edges of the paper stay smooth when it turns
  const k = Math.min(3, Math.max(1.5, window.devicePixelRatio || 1), 2048 / (h + 2 * EDGE), 2048 / (w + 2 * EDGE));
  const page = document.createElement('canvas');
  page.width = Math.round((w + 2 * EDGE) * k);
  page.height = Math.round((h + 2 * EDGE) * k);
  page.getContext('2d')!.drawImage(image, EDGE * k, EDGE * k, w * k, h * k);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, page);
  for (const [name, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, name, value);

  const cy = H * 0.47;
  const reach = 1.5 * Math.hypot(W / 2, H * 0.42);
  gl.uniform2f(at('uS'), W, H);
  gl.uniform2f(at('uC'), W / 2, cy);
  gl.uniform2f(at('uSz'), w + 2 * EDGE, h + 2 * EDGE);
  gl.uniform1i(at('uPage'), 0);
  gl.uniform3fv(at('uPaper'), paperColour(page));
  gl.uniform3fv(at('uBg'), look.background);
  gl.uniform3fv(at('uTone'), look.tone);
  gl.uniform1f(at('uMono'), look.mono ? 1 : 0);
  const U = Object.fromEntries(['uRot', 'uWarp', 'uScale', 'uBand', 'uBandA', 'uR', 'uRA', 'uT', 'uBack'].map((n) => [n, at(n)]));

  let density = Math.min(2, window.devicePixelRatio || 1);
  const size = () => {
    canvas.width = Math.round(W * density);
    canvas.height = Math.round(H * density);
    gl.viewport(0, 0, canvas.width, canvas.height);
  };
  size();
  return {
    draw(t: number) {
      const f = bloomFrame(t, { cy, h, tilt: ratio < 0.55 ? -0.045 : -0.03 }, reach);
      gl.uniform1f(U.uRot, f.rot);
      gl.uniform1f(U.uWarp, f.warp);
      gl.uniform1f(U.uScale, f.scale);
      gl.uniform1f(U.uBand, f.band);
      gl.uniform1f(U.uBandA, f.bandLight);
      gl.uniform1f(U.uR, f.ring);
      gl.uniform1f(U.uRA, f.ringLight);
      gl.uniform1f(U.uT, t / 1000);
      gl.uniform1f(U.uBack, f.back);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    /** A slow phone draws fewer points rather than fewer images. */
    lighter() {
      if (density <= 1) return;
      density = 1;
      size();
    },
    end: () => gl.getExtension('WEBGL_lose_context')?.loseContext(),
  };
}
