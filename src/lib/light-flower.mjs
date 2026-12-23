/* L'AMOUR — the bouquet of light that opens a 2D gift.
   Real 3D petals (rose, peony, tulip) drawn with WebGL2 and woven from tiny glowing letters. No dependencies.
   public/templates/2d.html carries the same text (without `export`) between its LIGHT FLOWER marks;
   tests/light-flower.test.mjs fails when the two differ. */

/**
 * @typedef {"rose" | "peony" | "tulip"} FlowerKind
 * @typedef {{ x: number, y: number, unit: number }} FlowerFrame
 * @typedef {{ frame?: (w: number, h: number) => FlowerFrame, still?: boolean, maxDpr?: number, onFail?: () => void }} FlowerOptions
 * frame: where the bouquet stands (centre in CSS px) and how many px one bloom radius takes; the bouquet is about 4.4 wide and 5.2 tall.
 * still: draw one finished picture instead of a film.
 */

/** @param {HTMLCanvasElement} canvas @param {FlowerOptions} [options] Returns null when the browser has no WebGL2. */
export function createLightFlower(canvas, options = {}) {
  const gl = canvas.getContext("webgl2", { alpha: true, antialias: false, depth: false, premultipliedAlpha: true, powerPreference: "low-power" });
  if (!gl) return null;
  const TAU = Math.PI * 2, still = !!options.still;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const ease = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const hash = n => { const s = Math.sin(n * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };

  /* ---------- shaders ---------- */
  const COMMON = `#version 300 es
    precision highp float; precision highp int;
    float h1(float n){ return fract(sin(n*127.1+11.7)*43758.5453); }
    mat3 spin(vec3 a,float t){ float c=cos(t),s=sin(t),o=1.-c; return mat3(o*a.x*a.x+c,o*a.x*a.y+a.z*s,o*a.z*a.x-a.y*s,o*a.x*a.y-a.z*s,o*a.y*a.y+c,o*a.y*a.z+a.x*s,o*a.z*a.x+a.y*s,o*a.y*a.z-a.x*s,o*a.z*a.z+c); }`;
  const PETAL_V = COMMON + `
    layout(location=0) in vec3 aP; // petal number, u from base to rim, v across
    uniform mat4 uVP,uM; uniform float uBloom,uTime,uSeed,uBurst,uN; uniform int uKind;
    out vec3 vN,vW; out vec4 vI; out vec2 vS;
    vec3 petal(float k,float u,float v,float b){
      float l=k/max(1.,uN-1.), r1=h1(k+uSeed*7.), r2=h1(k*1.7+uSeed*3.+4.);
      if(uKind==0){ // rose: one long spiral of cupped petals, tight in the heart, rolled back at the rim
        float th=-6.2832+(k+.5)*1.74533+v*1.30;
        float open=mix(.13,1.,smoothstep(l*.42,l*.42+.58,b));
        float ph=1.5708*exp(-th/25.1327)*open*(.96+.08*r1)*mix(1.,.62,smoothstep(.45,1.,l));
        float X=1.-.5*pow(1.25*v*v-.25,2.); X*=mix(.78,1.,b)*(.96+.08*r2);
        float roll=1.95653*u*u*pow(1.27689*u-1.,2.)*sin(ph)*(1.+1.5*(1.-l)*b);
        float x=u+.016*sin(v*5.+k*2.)*u*u;
        float r=X*(x*sin(ph)+roll*cos(ph)), h=X*(x*cos(ph)-roll*sin(ph));
        return vec3(r*sin(th),h*1.02-.12,r*cos(th));
      }
      if(uKind==1){ // peony: a bowl of wide outer petals round a ruffled ball
        float a=k*2.39996+uSeed, open=smoothstep(l*.35,l*.35+.65,b);
        float f0=mix(2.05,.32,pow(l,.62))*mix(.30,1.,open), c=mix(-1.45,-.55,l)*mix(.5,1.,open);
        float L=mix(1.12,.60,pow(l,.8))*mix(.74,1.,b)*(.93+.14*r1);
        float s=u*(1.-.07*pow(sin(v*3.1+k*1.3),2.)*u*u);
        float r=L*(cos(f0)-cos(f0+c*s))/c, h=L*(sin(f0+c*s)-sin(f0))/c;
        float w=mix(.62,.40,l)*L*pow(max(0.,sin(3.1416*pow(min(u,.999)*.80+.02,.72))),.62);
        float f=f0+c*s; vec3 R=vec3(sin(a),0.,cos(a)),T=vec3(cos(a),0.,-sin(a)),U=vec3(0.,1.,0.);
        vec3 n=R*cos(f)-U*sin(f);
        float ruf=(.042+.030*l)*sin(v*5.6+k*2.1+r2*6.)*u*u*u+.010*sin(v*11.+k)*u*u*u*u;
        return R*(r+.03)+U*(h-.05)+T*w*v-n*(.55*w*v*v*(1.-.3*u))+n*ruf;
      }
      // tulip: three outer and three inner petals closing into a cup
      float a=k*2.0944+(k>2.5?1.0472:0.)+uSeed, inner=k>2.5?1.:0., open=mix(.55,1.,b);
      float bulge=sin(3.1416*(.10+.60*u)), rho=(.60-.05*inner)*bulge*open*(1.+.42*u*u*b*(.8+.4*r1));
      float w=(1.02-.1*inner)*pow(max(0.,sin(3.1416*pow(min(u,.999),.80))),.58)+.02;
      float rib=1.+.07*exp(-v*v*22.)*(1.-u)-.05*v*v;
      return vec3(rho*rib*sin(a+w*v),1.62*u*mix(.82,1.,b)-.55+.02*sin(v*5.+k),rho*rib*cos(a+w*v));
    }
    void main(){
      float k=aP.x,u=aP.y,v=aP.z,e=.012;
      vec3 p=petal(k,u,v,uBloom), du=petal(k,min(1.,u+e),v,uBloom)-petal(k,max(0.,u-e),v,uBloom), dv=petal(k,u,v+e,uBloom)-petal(k,u,v-e,uBloom);
      vec3 n=normalize(cross(du,dv)+1e-6);
      vec3 w=(uM*vec4(p,1.)).xyz; n=normalize(mat3(uM)*n); vS=vec2(0.,p.y);
      if(uBurst>0.){ // every petal lets go, turns, rises and becomes a spark
        float r1=h1(k*3.1+uSeed*13.),r2=h1(k*5.3+uSeed*5.),r3=h1(k*7.7+uSeed*2.);
        vec3 c=(uM*vec4(petal(k,.6,0.,uBloom),1.)).xyz;
        float t=max(0.,uBurst-r1*.26), s=1.-smoothstep(.0,.62+r2*.5,t);
        mat3 R=spin(normalize(vec3(r1-.5,r2-.5,r3-.5)+.01),t*(3.+5.*r2));
        vec3 dir=vec3(c.x*1.25+(r2-.5)*2.8,2.6+4.6*r3,(r1-.7)*1.8);
        w=c+R*(w-c)*s+dir*(1.-exp(-1.7*t))*.92; n=R*n; vS=vec2(smoothstep(.05,.60,t),1.);
      }
      vN=n; vW=w; vI=vec4(u,v,k/max(1.,uN-1.),h1(k+uSeed)); gl_Position=uVP*vec4(w,1.);
    }`;
  const LIGHT = `
    uniform vec3 uEye; uniform float uTime,uLit;
    vec3 lamp(vec3 alb,vec3 n,vec3 w,float wrap,float ao){
      vec3 V=normalize(uEye-w),L=normalize(vec3(-.45,.85,.75)),K=normalize(vec3(.75,.45,-.7));
      float d=pow(max(0.,(dot(n,L)+wrap)/(1.+wrap)),1.35), k=pow(max(0.,dot(n,K)),1.4), up=.5+.5*n.y;
      vec3 c=alb*(d*vec3(1.14,1.05,.98)+vec3(.10,.10,.20)*up+vec3(.10,.05,.04))*ao;
      return c+(alb*.7+.06)*k*vec3(1.,.70,.42)*.60*ao;
    }`;
  const PETAL_F = `#version 300 es
    precision highp float; precision highp int;
    in vec3 vN,vW; in vec4 vI; in vec2 vS; out vec4 o;
    uniform vec3 uDeep,uMid,uHi,uRim; uniform int uKind;` + LIGHT + `
    void main(){
      vec3 n=normalize(vN),V=normalize(uEye-vW); bool back=dot(n,V)<0.; if(back) n=-n;
      float u=vI.x,v=vI.y,l=vI.z, nv=max(0.,dot(n,V));
      // light falls on the rims and is lost between the petals
      float depth=uKind==2?.62+.38*u:smoothstep(uKind==0?.22:.10,1.,u);
      float ao=mix(uKind==2?.6:.07,1.,pow(depth,uKind==0?1.75:1.15));
      if(uKind==0) ao*=mix(1.,.80,smoothstep(.55,1.,l));
      ao*=uKind==2?smoothstep(-.75,.35,vS.y)*.55+.45:mix(.26,1.,smoothstep(-.16,uKind==0?.52:.46,vS.y)); // the skirts lie in the shade of their neighbours
      if(back&&uKind==0) ao*=.72;
      float vein=.94+.06*sin(v*26.+sin(u*9.)*1.6)*(1.-u*.6);
      vec3 alb=mix(uDeep,uMid,smoothstep(.0,.55,u)); alb=mix(alb,uHi,smoothstep(.45,1.,u)*(.55+.45*vI.w));
      if(uKind==2) alb=mix(alb,uRim,pow(abs(v),4.)*.55+smoothstep(.75,1.,u)*.4);
      vec3 c=lamp(alb*vein,n,vW,uKind==1?.60:.30,ao);
      float velvet=pow(1.-nv,2.6); c+=mix(uHi,uRim,.35)*velvet*(uKind==0?.26:.22)*ao;
      float edge=max(smoothstep(.90,.985,u),smoothstep(.93,1.,abs(v))*smoothstep(.35,.8,u)*.55);
      c+=uRim*edge*(uKind==1?.14:.40)*(.25+.75*ao);
      vec3 H=normalize(normalize(vec3(-.45,.85,.75))+V); c+=vec3(1.,.86,.72)*pow(max(0.,dot(n,H)),34.)*.20*ao;
      c=mix(c,vec3(1.,.74,.36)*(.30+.95*dot(c,vec3(.4,.4,.2))+.75*edge+.35*velvet),vS.x);
      o=vec4(c*uLit,1.);
    }`;
  const GREEN_V = `#version 300 es
    precision highp float; precision highp int;
    layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec3 aI;
    uniform mat4 uVP,uM; out vec3 vN,vW,vI;
    void main(){ vec4 w=uM*vec4(aP,1.); vN=mat3(uM)*aN; vW=w.xyz; vI=aI; gl_Position=uVP*w; }`;
  const GREEN_F = `#version 300 es
    precision highp float; precision highp int;
    in vec3 vN,vW,vI; out vec4 o; uniform float uGrow,uGold;` + LIGHT + `
    void main(){
      if(vI.x>uGrow||fract(sin(dot(floor(gl_FragCoord.xy/4.),vec2(12.9898,78.233)))*43758.5453)<uGold) discard; // turning gold, it scatters
      vec3 n=normalize(vN),V=normalize(uEye-vW); if(dot(n,V)<0.) n=-n;
      float tip=smoothstep(uGrow-.09,uGrow,vI.x)*step(uGrow,.995); vec3 c;
      if(vI.z>1.5){ float s=pow(max(0.,dot(reflect(-V,n),normalize(vec3(-.3,.8,.6)))),10.); c=lamp(vec3(.84,.62,.28),n,vW,.3,1.)+vec3(1.,.9,.66)*s*.75; }
      else { float leaf=step(.5,vI.z), rib=exp(-vI.y*vI.y*150.)*leaf, side=.90+.10*sin((abs(vI.y)*5.-vI.x*24.)*2.2);
        vec3 alb=mix(vec3(.05,.17,.10),mix(vec3(.03,.13,.085),vec3(.13,.36,.19),smoothstep(.0,.9,vI.x))*side,leaf);
        c=lamp(alb,n,vW,.25,mix(.75,1.,vI.x)); c+=vec3(.30,.55,.36)*rib*.20+vec3(.55,.85,.62)*pow(1.-abs(dot(n,V)),3.)*.16; }
      o=vec4(mix(c,vec3(1.,.76,.38)*(.35+1.1*dot(c,vec3(.4,.4,.2))+tip),max(uGold,tip*.8))*uLit,1.);
    }`;
  const DUST_V = COMMON + `
    layout(location=0) in vec4 aR; uniform mat4 uVP,uM; uniform float uTime,uBurst,uPx,uGather; out float vA; out float vK;
    void main(){
      float a=aR.x*6.2832,t; vec3 p; float size=mix(.022,.060,aR.w*aR.w*aR.w);
      if(uBurst>0.){ // stars thrown up out of the bouquet
        t=max(0.,uBurst-.05-aR.y*.45); float s=sqrt(aR.z)*1.7;
        vec3 o=vec3(cos(a)*s,.45+sin(a)*s*.8,.5*aR.w); vec3 d=vec3(o.x*1.3+(aR.y-.5)*2.4,1.1+3.9*aR.z,(aR.w-.4)*2.4);
        p=o+d*(1.-exp(-1.6*t))*.95+vec3(0.,-.18*t*t,0.); vA=smoothstep(0.,.08,t)*(1.-smoothstep(1.2,2.7+aR.w,t))*(.7+.3*sin(t*19.+a*7.)); size*=2.3;
      } else if(aR.y<.42){ // light caught on the petals
        float s=sqrt(aR.z)*1.75; p=(uM*vec4(cos(a)*s,.55+sin(a)*s*.86,1.05-.42*s,1.)).xyz; float tw=pow(.5+.5*sin(uTime*(1.1+2.4*aR.w)+a*9.),8.);
        vA=tw*smoothstep(1.4,2.8,uTime)*.95; size*=1.7;
      } else { // slow gold dust rising out of the dark
        float sp=.05+.07*aR.w; t=fract(aR.z+uTime*sp); float g=1.-uGather, R=mix(.5,2.5,aR.w)*(1.+.5*t);
        a+=uTime*(.10+.12*aR.w)+g*2.6*t; p=vec3(cos(a)*R*mix(1.,.55,g),-2.7+5.6*t,sin(a)*R*.7);
        vA=sin(t*3.1416)*(.42+.58*sin(uTime*2.+a*5.)*.5+.29)*mix(.55,1.25,g)*smoothstep(0.,.5,uTime);
      }
      vK=aR.y; gl_Position=uVP*vec4(p,1.); gl_PointSize=max(1.5,size*uPx*8.5/gl_Position.w);
    }`;
  const DUST_F = `#version 300 es
    precision highp float; precision highp int;
    in float vA; in float vK; out vec4 o; uniform float uLit;
    void main(){ vec2 q=gl_PointCoord*2.-1.; float d=dot(q,q); if(d>1.) discard;
      float core=exp(-d*22.),halo=exp(-d*4.5)*.30; vec3 c=mix(vec3(1.,.78,.40),vec3(1.,.93,.78),step(.7,vK));
      o=vec4((c*halo+mix(c,vec3(1.),.6)*core)*vA*uLit,0.); }`;
  const POST_V = `#version 300 es
    out vec2 vQ; void main(){ vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2); vQ=p; gl_Position=vec4(p*2.-1.,0.,1.); }`;
  const POST_F = `#version 300 es
    precision highp float; precision highp int;
    in vec2 vQ; out vec4 o; uniform sampler2D uScene,uGlyph; uniform vec2 uRes,uCell; uniform float uWeave,uTime,uGlow;
    void main(){
      vec4 s=texture(uScene,vQ);
      vec3 b=textureLod(uScene,vQ,3.).rgb*.14+textureLod(uScene,vQ,5.).rgb*.26+textureLod(uScene,vQ,6.6).rgb*.44;
      // the same picture written in small glowing letters, strongest while the bouquet is being woven
      vec2 px=vQ*uRes/uCell, id=floor(px), f=fract(px); vec4 m=textureLod(uScene,(id+.5)*uCell/uRes,log2(uCell.y)-1.);
      float lum=dot(m.rgb,vec3(.299,.587,.114)), sh=sin(uTime*3.+id.x*.55+id.y*.95)*.03;
      float g=clamp(floor(clamp(lum*1.25+sh,0.,1.)*12.),0.,12.);
      float ink=texture(uGlyph,vec2((g+f.x)/13.,f.y)).r*step(.02,lum);
      vec3 letter=(m.rgb*1.5+.06)*ink*1.35;
      vec3 c=s.rgb*(1.-uWeave*.62)+letter*uWeave+b*uGlow;
      o=vec4(c,s.a*(1.-uWeave*.25));
    }`;

  function program(vs, fs) {
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      const why = gl.getAttachedShaders(p).map(s => gl.getShaderInfoLog(s)).join(" ") + gl.getProgramInfoLog(p);
      throw new Error("flower shader: " + why);
    }
    const at = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const u = gl.getActiveUniform(p, i); at[u.name] = gl.getUniformLocation(p, u.name); }
    return { p, at };
  }

  /* ---------- shapes ---------- */
  function mesh(attribs, data, index) {
    const vao = gl.createVertexArray(), stride = attribs.reduce((a, b) => a + b, 0) * 4; gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
    let off = 0; attribs.forEach((n, i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, stride, off); off += n * 4; });
    if (index) { gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(index), gl.STATIC_DRAW); }
    gl.bindVertexArray(null);
    return { vao, n: index ? index.length : data.length * 4 / stride };
  }
  const grid = (index, base, nu, nv) => { for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = base + i * (nv + 1) + j, b = a + nv + 1; index.push(a, b, a + 1, a + 1, b, b + 1); } };
  function petals(count, nu, nv) {
    const d = [], ix = [];
    for (let k = 0; k < count; k++) { const base = d.length / 3; for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) d.push(k, Math.pow(i / nu, 0.8), j / nv * 2 - 1); grid(ix, base, nu, nv); }
    return mesh([3], d, ix);
  }
  const V = { add: (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s], sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit: a => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; } };
  /* Any surface f(u, v) -> point, with its normals. info(u, v) -> [growth 0..1, across, material]. */
  function sheet(out, f, info, nu, nv) {
    const base = out.d.length / 9, e = 0.004;
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
      const u = i / nu, v = j / nv, p = f(u, v), n = V.unit(V.cross(V.sub(f(u + e, v), f(u - e, v)), V.sub(f(u, v + e), f(u, v - e))));
      out.d.push(...p, ...n, ...info(u, v));
    }
    grid(out.ix, base, nu, nv);
  }

  /* Where the blooms stand: position, the way they face, size, when they open. */
  const DOME = [
    [-0.12, 0.12, 0.74, -0.06, 0.40, 1, 0.98, 0.25], [-1.12, 0.58, 0.16, -0.54, 0.60, 0.80, 0.76, 0.55], [0.98, 0.66, 0.24, 0.50, 0.66, 0.80, 0.86, 0.75],
    [-0.16, 1.26, -0.08, -0.04, 0.95, 0.70, 0.76, 0.45], [-0.98, -0.52, 0.40, -0.54, 0.02, 1, 0.74, 0.95], [0.86, -0.46, 0.46, 0.50, 0.02, 1, 0.72, 1.10],
    [-1.62, 0.04, -0.36, -0.95, 0.35, 0.55, 0.58, 1.25], [1.62, -0.02, -0.34, 0.95, 0.30, 0.55, 0.60, 1.35], [-0.10, -0.98, 0.50, -0.04, -0.30, 1, 0.64, 1.45],
    [-0.94, 1.44, -0.48, -0.46, 1, 0.42, 0.54, 1.0], [0.66, 1.54, -0.44, 0.34, 1, 0.46, 0.60, 1.15]
  ];
  const TULIPS = [
    [0.02, 0.62, 0.75, 0.02, 1, 0.20, 0.86, 0.25], [-0.80, 0.52, 0.35, -0.34, 1, 0.16, 0.82, 0.5], [0.82, 0.50, 0.35, 0.36, 1, 0.16, 0.82, 0.65],
    [-0.40, 1.36, -0.10, -0.12, 1, 0.06, 0.80, 0.4], [0.46, 1.40, -0.10, 0.14, 1, 0.06, 0.80, 0.55], [-1.30, 0.98, -0.25, -0.52, 1, 0.05, 0.74, 0.9],
    [1.32, 0.95, -0.25, 0.54, 1, 0.05, 0.74, 1.0], [-0.42, -0.28, 0.80, -0.22, 1, 0.40, 0.72, 1.1], [0.46, -0.30, 0.80, 0.24, 1, 0.40, 0.72, 1.2]
  ];
  const TIE = [0, -2.02, 0.05];
  const KINDS = {
    rose: { id: 0, n: 36, heads: DOME, grid: [9, 10], col: [[0.07, 0.0, 0.012], [0.29, 0.001, 0.028], [0.62, 0.011, 0.070], [1.0, 0.44, 0.36]] },
    peony: { id: 1, n: 44, heads: DOME, grid: [7, 10], col: [[0.40, 0.03, 0.17], [0.80, 0.22, 0.44], [0.98, 0.56, 0.68], [1.0, 0.86, 0.86]] },
    tulip: { id: 2, n: 6, heads: TULIPS, grid: [14, 14], col: [[0.36, 0.015, 0.04], [0.74, 0.06, 0.06], [0.96, 0.27, 0.09], [1.0, 0.70, 0.30]] }
  };

  function greens(kind) {
    const out = { d: [], ix: [] }, tulip = kind === "tulip";
    KINDS[kind].heads.forEach((h, i) => {
      const top = V.add([h[0], h[1], h[2]], V.unit([h[3], h[4], h[5]]), tulip ? -0.42 * h[6] : -0.02), foot = [-h[0] * 0.30, -3.05 - 0.10 * hash(i), 0.05 + h[2] * -0.2];
      const mid = [TIE[0] + h[0] * 0.06, TIE[1], TIE[2] + (hash(i + 9) - 0.5) * 0.14], bend = V.add(mid, [h[0] * 0.30, 1.05, h[2] * 0.4]);
      const path = u => { // foot -> tie -> bloom
        if (u < 0.28) { const t = u / 0.28; return V.add(foot, V.sub(mid, foot), t); }
        const t = (u - 0.28) / 0.72, a = (1 - t) * (1 - t), b = 2 * t * (1 - t), c = t * t; return [0, 1, 2].map(k => a * mid[k] + b * bend[k] + c * top[k]);
      };
      sheet(out, (u, v) => { const p = path(clamp(u, 0, 1)), r = 0.040 * (tulip ? 1.35 : 1), a = v * TAU; return [p[0] + Math.cos(a) * r, p[1], p[2] - Math.sin(a) * r]; }, u => [u * 0.8, 0, 0], 16, 6);
    });
    const leaf = (from, dir, len, wid, droop, twist) => {
      const d = V.unit(dir), side = V.unit(V.cross(d, [0.02, twist, 1])), nrm = V.cross(side, d);
      sheet(out, (u, v) => {
        const q = v * 2 - 1, w = wid * Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(clamp(u, 0, 1), tulip ? 0.62 : 0.72))), tulip ? 0.7 : 0.9);
        let p = V.add(from, d, len * u); p = V.add(p, side, w * q); p = V.add(p, nrm, 0.28 * w * q * q + 0.02 * Math.sin(u * 22) * Math.abs(q) * w * 4); p[1] -= droop * u * u * len; return p;
      }, (u, v) => [0.30 + 0.70 * u, v * 2 - 1, 1], 12, 6);
    };
    if (tulip) for (const [x, y, len, tw] of [[-1.15, 1.7, 2.7, 0.2], [1.2, 1.65, 2.7, -0.2], [-0.55, 1.9, 2.3, -0.5], [0.6, 1.9, 2.35, 0.5], [-1.8, 1.3, 2.2, 0.4], [1.8, 1.25, 2.2, -0.4]]) leaf([x * 0.05, -2.0, 0.25], [x, y, 0.75], len, 0.24, 0.12 * Math.abs(x), tw);
    else {
      for (let i = 0; i < 13; i++) { const a = (i / 13) * TAU + 0.24, s = 0.92 + 0.22 * hash(i + 3); leaf([Math.cos(a) * 1.05, 0.28 + Math.sin(a) * 0.95, -0.42], [Math.cos(a) * 1.05, Math.sin(a) + 0.12, 0.34 - 0.3 * hash(i)], 1.22 * s, 0.31 * s, 0.10, (hash(i + 40) - 0.5) * 0.9); }
      for (const [x, y, z] of [[-0.5, 0.40, 0.95], [0.5, 0.42, 0.95], [-1.0, 0.75, 0.6], [1.0, 0.72, 0.6]]) leaf([x * 0.1, -1.85, 0.12], [x, y, z * 0.55], 1.25, 0.24, 0.08, x * 0.6);
    }
    // gold satin ribbon: a band, two loops and two tails
    sheet(out, (u, v) => { const a = u * TAU, r = 0.235 + 0.018 * Math.cos((v - 0.5) * 9); return [TIE[0] + Math.sin(a) * r, TIE[1] + (v - 0.5) * 0.26, TIE[2] + Math.cos(a) * r]; }, (u, v) => [0.34, v, 2], 22, 4);
    for (const s of [-1, 1]) {
      const loop = u => { const a = u * TAU, r = (1 - Math.cos(a)) / 2; return [s * 0.86 * r, 0.30 * Math.sin(a) * (0.35 + 0.65 * r) + 0.20 * r, 0.10 * r]; };
      sheet(out, (u, v) => { const p = loop(u), q = v - 0.5, w = 0.14 + 0.26 * Math.sin(Math.PI * clamp(u, 0, 1)); return [TIE[0] + p[0] - s * q * w * 0.55, TIE[1] + 0.05 + p[1] + q * w * 0.75, TIE[2] + 0.30 + p[2] + q * w * 0.9]; }, (u, v) => [0.40 + 0.2 * u, v, 2], 30, 4);
      sheet(out, (u, v) => { const q = v - 0.5; return [TIE[0] + s * (0.05 + 0.40 * u + 0.07 * Math.sin(u * 6)) + q * (0.13 + 0.10 * u), TIE[1] - 0.02 - 1.0 * u - (0.06 * (0.5 - Math.abs(q)) * -1.6 + 0.02) * u, TIE[2] + 0.28 + 0.11 * Math.sin(u * 6.4 + s) + q * 0.10]; }, (u, v) => [0.42 + 0.3 * u, v, 2], 18, 4);
    }
    sheet(out, (u, v) => { const a = u * TAU, b = v * Math.PI; return [TIE[0] + Math.cos(a) * Math.sin(b) * 0.105, TIE[1] + 0.05 + Math.cos(b) * 0.115, TIE[2] + 0.33 - Math.sin(a) * Math.sin(b) * 0.09]; }, (u, v) => [0.38, v, 2], 10, 6);
    return mesh([3, 3, 3], out.d, out.ix);
  }

  /* ---------- matrices (column-major) ---------- */
  const mul = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o; };
  const place = (p, x, y, z, s) => new Float32Array([x[0] * s, x[1] * s, x[2] * s, 0, y[0] * s, y[1] * s, y[2] * s, 0, z[0] * s, z[1] * s, z[2] * s, 0, p[0], p[1], p[2], 1]);
  const turn = (yaw, pitch) => { const a = Math.cos(yaw), b = Math.sin(yaw), c = Math.cos(pitch), d = Math.sin(pitch); return new Float32Array([a, b * d, -b * c, 0, 0, c, d, 0, b, -a * d, a * c, 0, 0, 0, 0, 1]); };

  /* ---------- state ---------- */
  const EYE = [0, 0.55, 9.2], BUD = 1.7;
  let progs, dust, glyph, target = null, W = 0, H = 0, dpr = 1, quality = 1, kind = "rose", bloomed = null;
  let clock = 0, startAt = 0, stemsDone = false, burstAt = -1, warm = 0, raf = 0, last = 0, running = false, paused = false, dead = false, slow = 0, seen = 0, held = false;
  let px = 0, py = 0, tx = 0, ty = 0;
  const built = {};
  const shapes = k => built[k] ||= { petal: petals(KINDS[k].n, ...KINDS[k].grid), green: greens(k) };

  function letters() {
    const c = document.createElement("canvas"); c.width = 13 * 24; c.height = 30; const x = c.getContext("2d");
    x.font = "700 27px ui-monospace,SFMono-Regular,Menlo,Consolas,monospace"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillStyle = "#fff";
    [..." .,:;-~=+*#%@"].forEach((ch, i) => x.fillText(ch, i * 24 + 12, 16));
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }
  function resize() {
    const r = canvas.getBoundingClientRect(); if (!r.width || !r.height) return false;
    dpr = Math.min(window.devicePixelRatio || 1, options.maxDpr || 2) * quality; W = r.width; H = r.height;
    const w = Math.max(2, Math.round(W * dpr)), h = Math.max(2, Math.round(H * dpr));
    if (target && canvas.width === w && canvas.height === h) return true;
    canvas.width = w; canvas.height = h;
    if (target) { gl.deleteFramebuffer(target.draw); gl.deleteFramebuffer(target.read); gl.deleteTexture(target.tex); target.rb.forEach(b => gl.deleteRenderbuffer(b)); }
    const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex); gl.texStorage2D(gl.TEXTURE_2D, 1 + Math.floor(Math.log2(Math.max(w, h))), gl.RGBA8, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const read = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, read); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    const draw = gl.createFramebuffer(), samples = Math.min(4, gl.getParameter(gl.MAX_SAMPLES)), rb = [[gl.RGBA8, gl.COLOR_ATTACHMENT0], [gl.DEPTH_COMPONENT16, gl.DEPTH_ATTACHMENT]].map(([f, at]) => {
      const b = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, b); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, f, w, h);
      gl.bindFramebuffer(gl.FRAMEBUFFER, draw); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, at, gl.RENDERBUFFER, b); return b;
    });
    target = { w, h, tex, read, draw, rb };
    return true;
  }

  function paint() {
    if (!W && !resize()) return;
    if (held && clock - startAt > BUD) startAt = clock - BUD; // waits half shut, breathing
    const K = KINDS[kind], S = shapes(kind), t = clock - startAt, tb = burstAt < 0 ? 0 : clock - burstAt + 0.001, f = options.frame ? options.frame(W, H) : { x: W / 2, y: H / 2, unit: Math.min(W / 4.6, H / 5.6) };
    // perspective, then slide and scale so the bouquet stands exactly where the page wants it
    const dist = EYE[2], n = 1, far = 30, sx = 2 * f.unit * dist / W, sy = 2 * f.unit * dist / H, ox = f.x / W * 2 - 1, oy = 1 - f.y / H * 2;
    const proj = new Float32Array([sx, 0, 0, 0, 0, sy, 0, 0, -ox, -oy, (far + n) / (n - far), -1, 0, 0, 2 * far * n / (n - far), 0]);
    const vp = mul(proj, new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -EYE[0], 0.35, -EYE[2], 1]));
    const root = turn(still ? -0.10 : Math.sin(clock * 0.42) * 0.20 + px * 0.34, 0.10 + (still ? 0 : Math.sin(clock * 0.31) * 0.03) + py * 0.14);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.draw); gl.viewport(0, 0, target.w, target.h); gl.clearColor(0, 0, 0, 0); gl.depthMask(true); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    const use = p => { gl.useProgram(p.p); gl.uniformMatrix4fv(p.at.uVP, false, vp); if (p.at.uEye) gl.uniform3fv(p.at.uEye, EYE); gl.uniform1f(p.at.uTime, t); gl.uniform1f(p.at.uLit, 1); return p.at; };
    const grow = (stemsDone ? 1 : ease(0, 1.5, t)) * (tb ? 1 - ease(0, 0.55, tb) : 1);
    if (grow > 0.01) {
      const g = use(progs.green); gl.uniformMatrix4fv(g.uM, false, root); gl.uniform1f(g.uGrow, grow >= 0.999 ? 2 : grow); gl.uniform1f(g.uGold, tb ? ease(0, 0.4, tb) : 0);
      gl.bindVertexArray(S.green.vao); gl.drawElements(gl.TRIANGLES, S.green.n, gl.UNSIGNED_SHORT, 0);
    }
    if (tb < 1.6) {
      const q = use(progs.petal); gl.uniform1i(q.uKind, K.id); gl.uniform1f(q.uN, K.n); gl.uniform1f(q.uBurst, tb);
      ["uDeep", "uMid", "uHi", "uRim"].forEach((u, i) => gl.uniform3fv(q[u], K.col[i])); gl.bindVertexArray(S.petal.vao);
      K.heads.forEach((h, i) => {
        const b = ease(h[7] * (stemsDone ? 0.5 : 1) + (stemsDone ? 0 : 0.35), h[7] + (stemsDone ? 1.9 : 2.7), t); if (b <= 0.001) return;
        const sway = still ? 0 : Math.sin(clock * 0.9 + i * 1.9) * 0.025, y = V.unit([h[3] + sway, h[4], h[5]]), a = i * 2.4 + (1 - b) * 1.1, r = V.unit(V.cross(y, [Math.sin(a), 0.21, Math.cos(a)])), z = V.cross(r, y);
        gl.uniformMatrix4fv(q.uM, false, mul(root, place([h[0], h[1], h[2]], r, y, z, h[6] * (0.30 + 0.70 * ease(0, 0.55, b)) * (1 + (still ? 0 : Math.sin(clock * 1.1 + i) * 0.008)))));
        gl.uniform1f(q.uBloom, b * (K.id ? 0.965 : 0.84 + (still ? 0 : 0.035 * Math.sin(clock * 0.8 + i * 1.3)))); gl.uniform1f(q.uSeed, i + 1);
        gl.drawElements(gl.TRIANGLES, S.petal.n, gl.UNSIGNED_SHORT, 0);
      });
    }
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false);
    const d = use(progs.dust); gl.uniformMatrix4fv(d.uM, false, root); gl.uniform1f(d.uBurst, tb); gl.uniform1f(d.uPx, f.unit * dpr); gl.uniform1f(d.uGather, stemsDone ? 1 : ease(0.4, 2.6, t));
    gl.bindVertexArray(dust.vao); gl.drawArrays(gl.POINTS, 0, dust.n); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);

    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, target.draw); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, target.read);
    gl.blitFramebuffer(0, 0, target.w, target.h, 0, 0, target.w, target.h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, glyph); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, target.tex); gl.generateMipmap(gl.TEXTURE_2D);
    const o = progs.post.at; gl.useProgram(progs.post.p); gl.uniform1i(o.uScene, 0); gl.uniform1i(o.uGlyph, 1); gl.uniform2f(o.uRes, target.w, target.h);
    const cell = W < 640 ? 4.6 : 5.4; gl.uniform2f(o.uCell, cell * dpr, cell * 1.25 * dpr);
    gl.uniform1f(o.uWeave, still ? 0.16 : 0.16 + 0.84 * (1 - ease(stemsDone ? 0.3 : 1.2, stemsDone ? 1.7 : 3.2, t))); gl.uniform1f(o.uTime, still ? 0 : t);
    gl.uniform1f(o.uGlow, 0.44 + 0.5 * warm * (tb ? Math.exp(-4 * tb) : 1) + (tb ? 0.9 * Math.exp(-3 * tb) * ease(0, 0.12, tb) : 0));
    gl.bindVertexArray(bloomed); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindVertexArray(null);
  }

  function frame(now) {
    raf = 0; if (!running || dead) return;
    const raw = now - last; last = now; clock += Math.min(0.05, raw / 1000 || 0.016);
    px += (tx - px) * 0.06; py += (ty - py) * 0.06;
    paint();
    // a slow phone gets a softer picture rather than a stuttering one
    if (raw < 400) { slow += raw; if (++seen === 24) { const avg = slow / seen; seen = 0; slow = 0; if (avg > 25 && quality > 0.5) { quality = Math.max(0.5, quality * 0.8); resize(); } } }
    raf = requestAnimationFrame(frame);
  }
  const start = () => { if (dead || running || paused || document.hidden) return; if (still) { clock = startAt + 6; paint(); return; } running = true; last = performance.now(); raf = requestAnimationFrame(frame); };
  const stop = () => { running = false; if (raf) cancelAnimationFrame(raf); raf = 0; };
  const onResize = () => { if (dead) return; if (resize() && !running) paint(); };
  const onVis = () => { if (document.hidden) stop(); else start(); };
  const onLost = e => { e.preventDefault(); if (dead) return; stop(); dead = true; options.onFail?.(); };

  try {
    progs = { petal: program(PETAL_V, PETAL_F), green: program(GREEN_V, GREEN_F), dust: program(DUST_V, DUST_F), post: program(POST_V, POST_F) };
    dust = mesh([4], Array.from({ length: 620 * 4 }, (_, i) => hash(i * 1.37 + 2.1)));
    glyph = letters(); bloomed = gl.createVertexArray();
  } catch (e) { console.warn(e); return null; }
  canvas.addEventListener("webglcontextlost", onLost); document.addEventListener("visibilitychange", onVis);
  const watch = typeof ResizeObserver === "function" ? new ResizeObserver(onResize) : null;
  if (watch) watch.observe(canvas); else addEventListener("resize", onResize);

  return {
    /** Grow the bouquet. A second call only changes the blooms unless `again` is set. @param {FlowerKind} [next] @param {boolean} [again] */
    show(next = "rose", again = false) { if (dead || !KINDS[next]) return; stemsDone = !again && startAt > 0 && KINDS[next].heads === KINDS[kind].heads; kind = next; burstAt = -1; warm = 0; held = false; startAt = clock || 0.0001; if (!clock) clock = 0.0001; start(); },
    /** Grow only to a bud and wait there until `unfold`. @param {FlowerKind} [next] */
    bud(next = "rose") { this.show(next, true); held = !still; },
    unfold() { held = false; start(); },
    /** Let every petal fly up as gold sparks. */
    burst() { if (!dead && !still && burstAt < 0) { burstAt = clock; start(); } },
    /** Warmer while a hand rests on the light below it: 0..1. @param {number} p */
    glow(p) { warm = clamp(p, 0, 1); if (still && !dead) paint(); },
    /** Lean towards a pointer; both values run from -1 to 1. @param {number} x @param {number} y */
    lean(x, y) { tx = clamp(x, -1, 1); ty = clamp(y, -1, 1); },
    pause() { paused = true; stop(); },
    resume() { paused = false; start(); },
    destroy() { if (!dead) stop(); dead = true; canvas.removeEventListener("webglcontextlost", onLost); document.removeEventListener("visibilitychange", onVis); if (watch) watch.disconnect(); else removeEventListener("resize", onResize); gl.getExtension("WEBGL_lose_context")?.loseContext(); }
  };
}
