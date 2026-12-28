// Screen effects: HDR target with multisampling, bloom, speed blur, colour grade, lens rain. Also draws the mirror.
(function () {
  const G = window.G;
  const VS = 'varying vec2 v; void main(){ v=uv; gl_Position=vec4(position.xy,0.,1.); }';
  G.Post = class {
    constructor(renderer) {
      this.r = renderer; this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.scene = new THREE.Scene(); this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.scene.add(this.quad);
      const o = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false }; this.main = new THREE.WebGLRenderTarget(4, 4, Object.assign({}, o, { depthBuffer: true, samples: 4 }));
      this.mips = Array.from({ length: 5 }, () => new THREE.WebGLRenderTarget(4, 4, o)); this.ups = Array.from({ length: 4 }, () => new THREE.WebGLRenderTarget(4, 4, o)); this.mirror = new THREE.WebGLRenderTarget(640, 160, Object.assign({}, o, { depthBuffer: true })); this.mirrorCam = new THREE.PerspectiveCamera(17, 4, 0.5, 900);
      const mat = (u, f) => new THREE.ShaderMaterial({ uniforms: u, vertexShader: VS, fragmentShader: 'varying vec2 v; ' + f, depthTest: false, depthWrite: false });
      this.down = mat({ t: { value: null }, px: { value: new THREE.Vector2() }, first: { value: 0 } }, `uniform sampler2D t; uniform vec2 px; uniform float first;
        void main(){ vec3 c=vec3(0.); for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){ float w=(i==0?2.:1.)*(j==0?2.:1.); vec3 s=min(texture2D(t,v+vec2(i,j)*px).rgb,vec3(24.)); if(first>.5){ float l=max(s.r,max(s.g,s.b)); s*=smoothstep(.95,2.4,l); } c+=s*w; } gl_FragColor=vec4(c/16.,1.); }`);
      this.up = mat({ a: { value: null }, b: { value: null }, px: { value: new THREE.Vector2() } }, `uniform sampler2D a,b; uniform vec2 px; void main(){ vec3 c=vec3(0.); for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){ float w=(i==0?2.:1.)*(j==0?2.:1.); c+=texture2D(b,v+vec2(i,j)*px).rgb*w; } gl_FragColor=vec4(texture2D(a,v).rgb+c/16.*.92,1.); }`);
      this.final = mat({ t: { value: null }, bl: { value: null }, sp: { value: 0 }, ex: { value: 1 }, rain: { value: 0 }, time: { value: 0 }, asp: { value: 1.7 }, tint: { value: new THREE.Vector3(1, 1, 1) }, mid: { value: new THREE.Vector2(0.5, 0.52) }, flash: { value: 0 } },
        `uniform sampler2D t,bl; uniform float sp,ex,rain,time,asp,flash; uniform vec3 tint; uniform vec2 mid;
        float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
        vec3 aces(vec3 x){ x*=.8; return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
        void main(){ vec2 q=v; vec2 off=vec2(0.);
          if(rain>.01){ for(int k=0;k<2;k++){ float s=k==0?9.:16.; vec2 g=vec2(v.x*asp,v.y)*s; g.y+=time*(k==0?.35:.12); vec2 id=floor(g),f=fract(g)-.5; float r=h(id+float(k)*17.); if(r>1.-rain*.2){ vec2 c=(vec2(h(id+3.),h(id+7.))-.5)*.5; vec2 d=f-c; float R=.09+.13*h(id+11.); float m=smoothstep(R,R*.3,length(d)); off-=d*m*.11; } } q+=off; }
          vec2 d=q-mid; float e=length(d*vec2(1.,.8)); vec3 c=texture2D(t,q).rgb;
          float amt=sp*smoothstep(.26,.8,e)*.042; if(amt>.0008){ float n=h(v*913.); for(int i=1;i<8;i++){ c+=texture2D(t,q-d*amt*(float(i)+n-.5)).rgb; } c/=8.; }
          c+=texture2D(bl,q).rgb*.16; c*=ex*tint; c*=1.-.26*smoothstep(.35,1.05,length((v-.5)*vec2(1.,.86))*1.35);
          c=aces(c); float l=dot(c,vec3(.2126,.7152,.0722)); c=mix(vec3(l),c,.96); c=mix(c,c*c*(3.-2.*c),.06); c=pow(max(c,0.),vec3(1./2.2)); c+=(h(v*771.+time)-.5)*.018; c=mix(c,vec3(1.),flash);
          gl_FragColor=vec4(c,1.); }`);
      this.glass = mat({ t: { value: this.mirror.texture }, ex: { value: 1 } }, `uniform sampler2D t; uniform float ex; void main(){ vec3 x=texture2D(t,vec2(1.-v.x,v.y)).rgb*ex*.7; x=clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); vec2 b=min(v,1.-v)*vec2(4.,1.); float e=smoothstep(.02,.035,min(b.x,b.y)); gl_FragColor=vec4(mix(vec3(.05),pow(x,vec3(.4545)),e),1.); }`);
      this.size();
    }
    size() { const s = this.r.getDrawingBufferSize(new THREE.Vector2()); this.w = s.x; this.h = s.y; this.main.setSize(s.x, s.y); let w = s.x, h = s.y; this.mips.forEach((m, i) => { w = Math.max(2, w >> 1); h = Math.max(2, h >> 1); m.setSize(w, h); if (i < 4) this.ups[i].setSize(w, h); }); this.final.uniforms.asp.value = s.x / s.y; }
    pass(mat, to) { this.quad.material = mat; this.r.setRenderTarget(to); this.r.render(this.scene, this.cam); }
    render(scene, cam, o) {
      const r = this.r, auto = r.shadowMap.autoUpdate; r.setRenderTarget(this.main); r.render(scene, cam);
      let src = this.main.texture, w = this.w, h = this.h; this.mips.forEach((m, i) => { const u = this.down.uniforms; u.t.value = src; u.px.value.set(1 / w, 1 / h); u.first.value = i ? 0 : 1; this.pass(this.down, m); src = m.texture; w = m.width; h = m.height; });
      let low = this.mips[4]; for (let i = 3; i >= 0; i--) { const u = this.up.uniforms; u.a.value = this.mips[i].texture; u.b.value = low.texture; u.px.value.set(1 / low.width, 1 / low.height); this.pass(this.up, this.ups[i]); low = this.ups[i]; }
      const u = this.final.uniforms; u.t.value = this.main.texture; u.bl.value = low.texture; u.sp.value = o.speed || 0; u.ex.value = o.exposure; u.rain.value = o.rain || 0; u.time.value = o.time % 100; u.flash.value = o.flash || 0; if (o.tint) u.tint.value.set(...o.tint);
      this.pass(this.final, null);
      if (o.mirror) { // rear view, refreshed on alternate frames
        if ((this.tick = !this.tick)) { const m = this.mirrorCam, p = o.mirror; m.position.set(p.x + Math.sin(p.h) * -0.6, p.y + 1.25, p.z + Math.cos(p.h) * -0.6); m.lookAt(p.x - Math.sin(p.h) * 30, p.y + 0.5 + p.sl * -30, p.z - Math.cos(p.h) * 30); p.hide.visible = false; r.shadowMap.autoUpdate = false; r.setRenderTarget(this.mirror); r.render(scene, m); r.shadowMap.autoUpdate = auto; p.hide.visible = true; }
        const R = o.mirrorRect; r.setRenderTarget(null); r.setViewport(R[0], R[1], R[2], R[3]); r.setScissor(R[0], R[1], R[2], R[3]); r.setScissorTest(true); this.glass.uniforms.ex.value = o.exposure; const ac = r.autoClear; r.autoClear = false; this.quad.material = this.glass; r.render(this.scene, this.cam); r.autoClear = ac; r.setScissorTest(false); r.setViewport(0, 0, innerWidth, innerHeight);
      }
    }
  };
})();
