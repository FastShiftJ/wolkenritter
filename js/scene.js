// Landschaft: Himmel, Meer, Inseln, Wolken. Alles teilt sich Licht und Dunst über WR.U.
{
  const T = THREE, C = h => new T.Color(h), V3 = T.Vector3, { clamp } = WR;
  const SIZE = 21000; // Kantenlänge der Karten für Tiefe und Wolkenschatten
  WR.MOODS = {
    tag: { name: 'Nachmittag', sun: [.62, .56, -.42], sunCol: '#ffedcf', k: 1.12, zen: '#1f74b8', hor: '#b9dde6', glow: '#ffdfae', amb: '#8fb4d6', deep: '#06475f', shal: '#2bb5ad', lit: '#fffaf0', shade: '#8398bd', mist: '#e9eef2' },
    abend: { name: 'Abendlicht', sun: [-.72, .27, -.6], sunCol: '#ffc58a', k: 1.2, zen: '#35528f', hor: '#f3bf9a', glow: '#ff9a4a', amb: '#8d8fb8', deep: '#123a5a', shal: '#3f9a9c', lit: '#ffe3c0', shade: '#76709f', mist: '#ecd3c6' },
    gewitter: { name: 'Gewitter', sun: [.5, .62, -.5], sunCol: '#c3d0d8', k: .62, zen: '#2a3a4b', hor: '#7f939b', glow: '#a9b8ae', amb: '#6d8496', deep: '#0b2b38', shal: '#2c6b70', lit: '#a3b1bd', shade: '#323f54', mist: '#75838f', si: 1.5, fog: 8200, storm: 1 }
  };
  const U = WR.U = { uSun: { value: new V3 }, uSunCol: { value: C('#fff') }, uZen: { value: C('#fff') }, uHor: { value: C('#fff') }, uGlow: { value: C('#fff') }, uAmb: { value: C('#fff') }, uDeep: { value: C('#fff') }, uShal: { value: C('#fff') }, uLit: { value: C('#fff') }, uShade: { value: C('#fff') }, uMist: { value: C('#fff') }, uFog: { value: 1 / 12500 }, uWhite: { value: 0 }, uTime: { value: 0 }, uNoise: { value: null }, uMap: { value: null }, uCloudMap: { value: null }, uStorm: { value: 0 }, uFlash: { value: new T.Vector4(0, 1, 0, 0) } };
  const HEAD = WR.GL = `
uniform vec3 uSun,uSunCol,uZen,uHor,uGlow,uAmb,uDeep,uShal,uLit,uShade,uMist; uniform float uFog,uWhite,uTime,uStorm; uniform vec4 uFlash; uniform sampler2D uNoise,uMap,uCloudMap;
vec3 sky(vec3 d){float h=max(d.y,0.);vec3 c=mix(uHor,uZen,1.-exp(-h*3.6));float s=max(dot(d,uSun),0.);return c+uGlow*(pow(s,5.)*.30*(1.-h)+pow(s,48.)*.35)*(1.-uStorm*.8)+vec3(.62,.72,.95)*uFlash.w*(.16+.9*pow(max(dot(d,uFlash.xyz),0.),6.));}
vec3 haze(vec3 c,vec3 wp){vec3 v=wp-cameraPosition;float d=length(v);v/=d;v.y=max(v.y,0.)*.5;float f=1.-exp(-pow(d*uFog,1.6));c=mix(c,sky(normalize(v)),f);return mix(c,uMist,1.-exp(-d*uWhite));}
vec2 mapUv(vec3 p){return p.xz/${SIZE.toFixed(1)}+.5;}
float cloudShade(vec3 p){return 1.-.5*texture2D(uCloudMap,mapUv(p+uSun*(-p.y/max(uSun.y,.15)))).r;}
`, TAIL = '\n#include <colorspace_fragment>\n';
  const mat = (vs, fs, o = {}) => new T.ShaderMaterial(Object.assign({ uniforms: Object.assign({}, U, o.uniforms), vertexShader: vs, fragmentShader: HEAD + fs }, (delete o.uniforms, o)));
  WR.mat = mat; WR.TAIL = TAIL;

  // Dunst für die Standardmaterialien der Flugzeuge: fogFar = Dunst, fogNear = Weiß in der Wolke
  T.ShaderChunk.fog_fragment = `#ifdef USE_FOG
 gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor,1.-exp(-pow(vFogDepth*fogFar,1.6)));
 gl_FragColor.rgb=mix(gl_FragColor.rgb,mix(fogColor,vec3(1.),.45),1.-exp(-vFogDepth*fogNear));
#endif`;

  function noiseTexture() { // kachelbar: rg = Neigung, b = Höhe, a = zweites Rauschen
    const N = 256, h = new Float32Array(N * N), g = new Float32Array(N * N), r = WR.rng(5);
    const oct = (out, f0, amp) => { for (let o = 0, f = f0, a = amp; f <= 64; o++, f *= 2, a *= .55) { const L = Float32Array.from({ length: f * f }, () => r() * 2 - 1); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const fx = x / N * f, fy = y / N * f, i = fx | 0, j = fy | 0, u = fx - i, v = fy - j, su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v), i1 = (i + 1) % f, j1 = (j + 1) % f; out[y * N + x] += a * ((L[j * f + i] * (1 - su) + L[j * f + i1] * su) * (1 - sv) + (L[j1 * f + i] * (1 - su) + L[j1 * f + i1] * su) * sv); } } };
    oct(h, 8, .5); oct(g, 4, .5); const D = new Uint8Array(N * N * 4), b = v => clamp(v * 127 + 128, 0, 255);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = y * N + x; D[i * 4] = b((h[y * N + (x + 1) % N] - h[y * N + (x + N - 1) % N]) * 2.6); D[i * 4 + 1] = b((h[(y + 1) % N * N + x] - h[(y + N - 1) % N * N + x]) * 2.6); D[i * 4 + 2] = b(h[i]); D[i * 4 + 3] = b(g[i]); }
    const t = new T.DataTexture(D, N, N); t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
  }
  function mapTexture() { // Wassertiefe
    const N = 512, D = new Uint8Array(N * N * 4); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const h = WR.heightAt((i + .5) / N * SIZE - SIZE / 2, (j + .5) / N * SIZE - SIZE / 2), k = (j * N + i) * 4; D[k] = clamp((h + 36) / 46 * 255, 0, 255); D[k + 3] = 255; }
    const t = new T.DataTexture(D, N, N); t.magFilter = t.minFilter = T.LinearFilter; t.needsUpdate = true; return t;
  }
  function cloudTexture(sun) {
    const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, 512, 512); g.globalCompositeOperation = 'lighter';
    for (const k of WR.CLOUDS) for (const p of k.puffs) { const x = p.x - sun.x * p.y / sun.y, z = p.z - sun.z * p.y / sun.y, s = 512 / SIZE, X = (x / SIZE + .5) * 512, Y = (z / SIZE + .5) * 512, R = p.s * s * 1.15; const q = g.createRadialGradient(X, Y, 0, X, Y, R); q.addColorStop(0, 'rgba(90,90,90,1)'); q.addColorStop(1, 'rgba(0,0,0,1)'); g.fillStyle = q; g.beginPath(); g.arc(X, Y, R, 0, 7); g.fill(); }
    const t = new T.CanvasTexture(c); t.flipY = false; t.wrapS = t.wrapT = T.ClampToEdgeWrapping; t.colorSpace = T.NoColorSpace; return t;
  }

  WR.World = class {
    constructor(renderer, scene) { this.r = renderer; this.scene = scene; U.uNoise.value = noiseTexture(); this.group = new T.Group; scene.add(this.group); }
    basics() { U.uMap.value = mapTexture(); this.sky(); this.sea(); this.setMood('tag'); }
    setMood(m) {
      const M = WR.MOODS[m] || WR.MOODS.tag; this.mood = m; U.uStorm.value = M.storm || 0; U.uFlash.value.w = 0; U.uFog.value = 1 / (M.fog || 12500); U.uSun.value.fromArray(M.sun).normalize(); U.uSunCol.value.set(M.sunCol).multiplyScalar(M.k);
      for (const [k, v] of [['uZen', 'zen'], ['uHor', 'hor'], ['uGlow', 'glow'], ['uAmb', 'amb'], ['uDeep', 'deep'], ['uShal', 'shal'], ['uLit', 'lit'], ['uShade', 'shade'], ['uMist', 'mist']]) U[k].value.set(M[v]);
      U.uCloudMap.value?.dispose(); U.uCloudMap.value = cloudTexture(U.uSun.value); this.scene.fog = new T.Fog(C(M.hor), 0, U.uFog.value);
      if (!this.sun) { this.sun = new T.DirectionalLight('#fff', 3); this.hemi = new T.HemisphereLight('#fff', '#456', 1); this.scene.add(this.sun, this.sun.target, this.hemi); }
      this.sun.color.set(M.sunCol); this.sun.intensity = M.si || (m === 'abend' ? 3.4 : 3.1); this.hemi.color.set(M.hor); this.hemi.groundColor.set(M.deep); this.hemi.intensity = .55;
      if (this.env) this.env.dispose(); const s = new T.Scene, pm = new T.PMREMGenerator(this.r); const dome = new T.Mesh(new T.SphereGeometry(50, 24, 16), this.envMat ||= mat('varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', `varying vec3 d;void main(){vec3 n=normalize(d);vec3 c=n.y>0.?sky(n)+uSunCol*6.*pow(max(dot(n,uSun),0.),400.):mix(uHor,mix(uDeep,uShal,.2),smoothstep(0.,-.25,n.y));gl_FragColor=vec4(c,1.);}`, { side: T.BackSide })); s.add(dome); this.env = pm.fromScene(s, .02, .1, 100).texture; pm.dispose(); this.scene.environment = this.env; this.shadeTerrain();
    }
    sky() {
      const m = new T.Mesh(new T.SphereGeometry(100, 32, 20), mat('varying vec3 d;void main(){d=position;vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.);gl_Position=p.xyww;}', `varying vec3 d;
void main(){vec3 n=normalize(d);vec3 c=sky(n);float s=dot(n,uSun);c+=uSunCol*(smoothstep(.99965,.99985,s)*3.+pow(max(s,0.),900.)*.5)*(1.-uStorm);
 if(n.y>0.){vec2 q=n.xz/(n.y+.12);float a=texture2D(uNoise,q*vec2(.035,.11)+.0006*uTime).a,b=texture2D(uNoise,q*vec2(.12,.31)-.0009*uTime).b;float k=smoothstep(.52,.86,a*.75+b*.32)*smoothstep(.02,.22,n.y);c=mix(c,uLit*(.92+.3*pow(max(s,0.),6.)),k*.5*(1.-uStorm));
  vec2 g=n.xz/(n.y+.3);float f=texture2D(uNoise,g*.09+vec2(.0021,.0013)*uTime).a*.62+texture2D(uNoise,g*.24-vec2(.0017,.0026)*uTime).b*.38;c=mix(c,mix(c*.55,c*1.35+.03,smoothstep(.34,.68,f)),uStorm*smoothstep(.0,.16,n.y));}
 float w=min(uWhite*260.,1.);c=mix(c,uMist*(1.+.12*pow(max(s,0.),3.)),w);gl_FragColor=vec4(c,1.);${TAIL}}`, { side: T.BackSide, depthWrite: false })); m.frustumCulled = false; m.renderOrder = -5; this.group.add(m);
    }
    sea() {
      const R = 34000, seg = 72, rings = 26, P = [0, 0, 0], I = []; for (let j = 1; j <= rings; j++) for (let i = 0; i < seg; i++) { const r = R * Math.pow(j / rings, 3.2), a = i / seg * 6.28319; P.push(Math.cos(a) * r, 0, Math.sin(a) * r); }
      for (let i = 0; i < seg; i++) { I.push(0, 1 + (i + 1) % seg, 1 + i); for (let j = 1; j < rings; j++) { const a = 1 + (j - 1) * seg + i, b = 1 + (j - 1) * seg + (i + 1) % seg; I.push(a, b, a + seg, b, b + seg, a + seg); } }
      const g = new T.BufferGeometry; g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setIndex(I);
      this.water = new T.Mesh(g, mat('varying vec3 w;void main(){vec4 p=modelMatrix*vec4(position,1.);w=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}', `varying vec3 w;
void main(){vec3 v=w-cameraPosition;float D=length(v);v/=D;float t=uTime;vec2 p=w.xz;
 vec4 a=texture2D(uNoise,p/61.+vec2(.021,.013)*t),b=texture2D(uNoise,p/187.-vec2(.009,.012)*t),c=texture2D(uNoise,p/1450.+vec2(.0015,.001)*t);
 float near=exp(-D/900.),mid=exp(-D/4200.);vec2 s=(a.xy-.5)*.55*near+(b.xy-.5)*.5*mid+(c.xy-.5)*.35;vec3 n=normalize(vec3(-s.x,1.,-s.y));
 float m=texture2D(uMap,mapUv(w)).r;vec2 e=abs(mapUv(w)-.5);if(max(e.x,e.y)>.495)m=0.;float depth=max(0.,(.7826-m)*46.);
 float sh=cloudShade(w);vec3 col=mix(uDeep,uShal,exp(-depth*.16)*.9);col*=(.55+.5*sh)*(.86+.5*(c.b-.3));col+=uShal*.16*smoothstep(.45,.95,b.b*.6+a.b*.5*near);
 float f=.03+.97*pow(1.-max(dot(-v,n),0.),5.);f=min(f,.72);vec3 r=reflect(v,n);r.y=abs(r.y);col=mix(col,sky(normalize(r)),f);
 vec3 h=normalize(uSun-v);float sp=pow(max(dot(n,h),0.),mix(90.,420.,near));col+=uSunCol*sp*sh*mix(.55,1.5,near);
 float foam=smoothstep(3.4,.2,depth+(a.b-.5)*3.4+sin(depth*2.2-t*1.1)*.7)*step(.02,m);foam=max(foam,smoothstep(.80,.93,a.b*.55+b.b*.5)*near*.75);col=mix(col,vec3(.93,.96,.95)*(.45+.6*sh),foam*.85);
 gl_FragColor=vec4(haze(col,w),1.);${TAIL}}`)); this.water.frustumCulled = false; this.group.add(this.water);
    }
    island(I) {
      const n = I.n, w = n + 1, g = new T.PlaneGeometry(1, 1, n, n), P = g.attributes.position, N = g.attributes.normal, S = new Float32Array(w * w).fill(1);
      for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) { const k = j * w + i, H = I.H; P.setXYZ(k, I.x - I.half + i * I.cell, H[k], I.z - I.half + j * I.cell); const dx = H[j * w + Math.min(i + 1, n)] - H[j * w + Math.max(i - 1, 0)], dz = H[Math.min(j + 1, n) * w + i] - H[Math.max(j - 1, 0) * w + i], c = 2 * I.cell, l = Math.hypot(dx, c, dz); N.setXYZ(k, -dx / l, c / l, -dz / l); }
      // Flächen komplett unter Wasser weglassen
      const ix = []; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * w + i, H = I.H; if (Math.max(H[a], H[a + 1], H[a + w], H[a + w + 1]) < -4) continue; if ((i + j) % 2) ix.push(a, a + w, a + 1, a + 1, a + w, a + w + 1); else ix.push(a, a + w, a + w + 1, a, a + w + 1, a + 1); }
      g.setIndex(ix); g.setAttribute('shade', new T.BufferAttribute(S, 1)); g.deleteAttribute('uv'); g.computeBoundingSphere();
      this.land ||= mat('attribute float shade;varying vec3 w,n;varying float s;void main(){w=position;n=normal;s=shade;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}', `varying vec3 w,n;varying float s;
void main(){vec4 a=texture2D(uNoise,w.xz/43.),b=texture2D(uNoise,w.xz/310.),c=texture2D(uNoise,w.xz/1700.);float D=distance(w,cameraPosition),nr=exp(-D/1500.);
 vec3 N=normalize(n+vec3(a.x-.5,0.,a.y-.5)*.8*nr+vec3(b.x-.5,0.,b.y-.5)*.7);float h=w.y+(b.b-.5)*26.,sl=1.-n.y+(a.b-.5)*.10+(b.b-.5)*.10;
 vec3 sand=vec3(.80,.68,.46),grass=mix(vec3(.30,.40,.11),vec3(.47,.47,.16),c.b),wood=vec3(.07,.19,.09),rock=mix(vec3(.36,.31,.28),vec3(.56,.50,.44),b.b),high=vec3(.52,.50,.38);
 // Felder in flachen Lagen
 vec2 q=w.xz/150.+(b.ba-.5)*.25;vec2 id=floor(q);float r=fract(sin(dot(id,vec2(12.98,78.2)))*43758.5);vec2 fq=abs(fract(q)-.5);float field=smoothstep(.10,.04,sl)*smoothstep(12.,26.,h)*smoothstep(150.,90.,h)*step(.35,r)*smoothstep(.5,.56,c.a+.06);
 vec3 crop=r<.55?vec3(.66,.55,.22):r<.75?vec3(.42,.47,.15):r<.88?vec3(.50,.33,.18):vec3(.25,.38,.13);crop*=.9+.18*step(.5,fract((r>.6?w.x:w.z)/14.))*nr;crop=mix(crop,wood*1.3,smoothstep(.46,.485,max(fq.x,fq.y)));
 vec3 k=mix(grass,wood,smoothstep(.45,.62,c.a*.7+b.a*.35)*smoothstep(520.,330.,h)*.9);k=mix(k,crop,field);k=mix(k,high,smoothstep(330.,620.,h));k=mix(k,rock,smoothstep(.17,.33,sl));k=mix(sand,k,smoothstep(3.,11.,h-sl*16.));k=mix(k*.55,k,smoothstep(-1.5,2.5,w.y));k*=.84+.4*a.b*nr+.16*(1.-nr);
 float cs=cloudShade(w),l=max(dot(N,uSun),0.)*s*cs;vec3 amb=uAmb*(.34+.2*N.y)+uGlow*.05+vec3(.5,.58,.75)*uFlash.w*.45;vec3 col=k*(uSunCol*l*1.55+amb);gl_FragColor=vec4(haze(col,w),1.);${TAIL}}`);
      const m = new T.Mesh(g, this.land); m.userData.I = I; I.mesh = m; this.group.add(m); (this.lands ||= []).push(m);
    }
    flash(from, cam, k) { const F = U.uFlash.value, d = from.clone().sub(cam.position), l = d.length(); d.normalize(); F.set(d.x, d.y, d.z, Math.max(F.w, k * Math.min(1, 2600 / (l + 700)))); }
    shadeTerrain() { // Bergschatten einmal vorab berechnen
      const s = U.uSun.value; for (const m of this.lands || []) { const I = m.userData.I, S = m.geometry.attributes.shade, w = I.n + 1, st = I.cell * 1.5, hl = Math.hypot(s.x, s.z); for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) { const k = j * w + i; let v = 1; if (I.H[k] > -3) { let x = i, z = j, y = I.H[k] + 3; for (let q = 1; q < 22; q++) { x += s.x / hl * 1.5; z += s.z / hl * 1.5; y += s.y / hl * st; const X = x | 0, Z = z | 0; if (X < 0 || Z < 0 || X >= w || Z >= w || y > I.peak * 1.1) break; const o = I.H[Z * w + X] - y; if (o > 0) v = Math.min(v, 1 - Math.min(1, o / (st * .5))); } } S.array[k] = .12 + .88 * v; } S.needsUpdate = true; }
    }
    props() { // Bäume, Dörfer, Leuchttürme, Boote
      const solid = this.solid = mat('varying vec3 w,n,k;attribute vec3 color;void main(){mat4 m=modelMatrix*instanceMatrix;vec4 p=m*vec4(position,1.);w=p.xyz;n=normalize(mat3(m)*normal);k=color;\n#ifdef USE_INSTANCING_COLOR\nk*=instanceColor;\n#endif\ngl_Position=projectionMatrix*viewMatrix*p;}', `varying vec3 w,n,k;void main(){vec3 N=normalize(n);float l=max(dot(N,uSun),0.)*cloudShade(w);vec3 c=k*(uSunCol*l*1.5+uAmb*(.42+.2*N.y)+vec3(.5,.58,.75)*uFlash.w*.4);gl_FragColor=vec4(haze(c,w),1.);${TAIL}}`);
      const paint = (g, f) => { g = g.index ? g.toNonIndexed() : g; const p = g.attributes.position, a = new Float32Array(p.count * 3), c = new T.Color; for (let i = 0; i < p.count; i++) { c.set(typeof f === 'string' ? f : f(p.getX(i), p.getY(i), p.getZ(i))); c.toArray(a, i * 3); } g.setAttribute('color', new T.BufferAttribute(a, 3)); g.deleteAttribute('uv'); return g; };
      const join = L => { const o = new T.BufferGeometry; for (const k of ['position', 'normal', 'color']) { const A = L.map(g => g.attributes[k].array), r = new Float32Array(A.reduce((s, a) => s + a.length, 0)); let q = 0; for (const a of A) { r.set(a, q); q += a.length; } o.setAttribute(k, new T.BufferAttribute(r, 3)); } return o; };
      const tree = join([paint(new T.ConeGeometry(5, 11, 6).translate(0, 8, 0), '#2c5a2b'), paint(new T.ConeGeometry(3.6, 9, 6).translate(0, 13.5, 0), '#386a30')]), bush = paint(new T.IcosahedronGeometry(5.6, 0).scale(1, .85, 1).translate(0, 4, 0), (x, y) => y > 4 ? '#5f8a35' : '#40682b');
      const roof = new T.CylinderGeometry(.01, 7.2, 5, 4, 1).rotateY(Math.PI / 4).scale(1, 1, 1.25).translate(0, 9.4, 0), house = join([paint(new T.BoxGeometry(9, 8, 11.5).translate(0, 3, 0), '#f1e6d2'), paint(roof, '#c4552f')]);
      const r = WR.rng(9), M = new T.Matrix4, Q = new T.Quaternion, E = new T.Euler, S = new V3, P = new V3, col = new T.Color, trees = [];
      const inst = (geo, list, tint) => { if (!list.length) return; const m = new T.InstancedMesh(geo, solid, list.length); list.forEach((o, i) => { m.setMatrixAt(i, M.compose(P.set(o[0], o[1], o[2]), Q.setFromEuler(E.set(0, o[3], 0)), S.setScalar(o[4]))); if (tint) m.setColorAt(i, col.setScalar(tint(o))); }); m.computeBoundingSphere(); this.group.add(m); return m; };
      this.villages = [];
      for (const I of WR.ISLANDS) {
        const slope = (x, z) => Math.hypot(WR.heightAt(x + 12, z) - WR.heightAt(x - 12, z), WR.heightAt(x, z + 12) - WR.heightAt(x, z - 12)) / 24, A = [], B = [], H = [], cnt = Math.round(I.r * I.r / 5200);
        const spot = () => [I.x + (r() * 2 - 1) * I.half, I.z + (r() * 2 - 1) * I.half];
        for (let k = 0; k < (I.r > 900 ? 1 + I.r / 1100 : 0) | 0; k++) for (let t = 0; t < 300; t++) { const [x, z] = spot(), h = WR.heightAt(x, z); if (h < 9 || h > 60 || slope(x, z) > .13) continue; this.villages.push([x, h, z]); for (let q = 0; q < 26; q++) { const a = r() * 6.28, d = 18 + Math.sqrt(r()) * 140, X = x + Math.cos(a) * d, Z = z + Math.sin(a) * d, y = WR.heightAt(X, Z); if (y > 5 && slope(X, Z) < .25 && !H.some(o => Math.hypot(o[0] - X, o[2] - Z) < 17)) H.push([X, y, Z, a, .85 + r() * .5]); } break; }
        for (let t = 0, c = 0; t < cnt * 5 && c < cnt; t++) { const [x, z] = spot(), h = WR.heightAt(x, z); if (h < 8 || h > 430 || slope(x, z) > .5 || WR.noise(x / 420 + 9, z / 420) < -.05 + (h < 40 ? .25 : 0)) continue; if (H.some(o => Math.hypot(o[0] - x, o[2] - z) < 14)) continue; (h > 110 || r() < .3 ? A : B).push([x, h - 1.5, z, r() * 6, .8 + r() * .9]); c++; }
        for (const m of [inst(tree, A, () => .8 + r() * .45), inst(bush, B, () => .8 + r() * .45)]) if (m) { m.userData.I = I; trees.push(m); } inst(house, H, () => .9 + r() * .15);
      }
      this.trees = trees;
      const light = join([paint(new T.CylinderGeometry(3.2, 5, 34, 14, 6).translate(0, 17, 0), (x, y) => (y / 5.67 | 0) % 2 ? '#f6f0e4' : '#d9481f'), paint(new T.CylinderGeometry(4.4, 4.4, 1.2, 14).translate(0, 34.6, 0), '#333c44'), paint(new T.CylinderGeometry(2.5, 2.5, 4.6, 12).translate(0, 37.4, 0), '#ffe9a8'), paint(new T.ConeGeometry(3.7, 3.4, 14).translate(0, 41.4, 0), '#b5391a')]), LT = [];
      for (const I of WR.ISLANDS) if (I.r < 1300 && I.r > 400 || I.r > 2500) { let b = null; for (let t = 0; t < 2600; t++) { const a = r() * 6.28, d = I.r * (.4 + r() * .8), x = I.x + Math.cos(a) * d, z = I.z + Math.sin(a) * d, h = WR.heightAt(x, z); if (h > 5 && h < 45 && (!b || d > b[5])) b = [x, h - 2, z, 0, 1.25, d]; } if (b) LT.push(b); } inst(light, LT);
      const hull = new T.CylinderGeometry(2.6, 1.6, 3, 10).scale(1, 1, 3.4).translate(0, .8, 0), sail = (x0, z0, z1, h) => { const g = new T.BufferGeometry; g.setAttribute('position', new T.Float32BufferAttribute([0, 3, z0, x0, 3.4, z1, 0, h, z0, 0, 3, z0, 0, h, z0, x0, 3.4, z1], 3)); g.computeVertexNormals(); return g; };
      const boat = join([paint(hull, (x, y) => y > 1.5 ? '#d8b98a' : '#7c3d22'), paint(new T.CylinderGeometry(.16, .22, 20, 5).translate(0, 11, -1), '#5b4632'), paint(sail(1.6, -.6, 8, 20), '#fff4dc'), paint(sail(-1.2, -1.4, -9, 17), '#ff9a4d')]), BT = [];
      for (let t = 0; t < 900 && BT.length < 34; t++) { const a = r() * 6.28, d = Math.sqrt(r()) * 9000, x = Math.cos(a) * d, z = Math.sin(a) * d; if (WR.heightAt(x, z) < -20) BT.push([x, 0, z, r() * 6.28, 1.1 + r() * .7]); } this.boats = inst(boat, BT);
    }
    bakePuff() { // Wolkenballen einmal auf der GPU vorrechnen: Licht von rechts/links/oben in RGB, Dichte in A
      const rt = new T.WebGLRenderTarget(512, 512, { minFilter: T.LinearMipmapLinearFilter, magFilter: T.LinearFilter, generateMipmaps: true }), cam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1), s = new T.Scene;
      const m = new T.ShaderMaterial({ depthTest: false, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: `varying vec2 u;float seed;
float hh(vec3 p){p=fract(p*.3183+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float ns(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(hh(i),hh(i+vec3(1,0,0)),f.x),mix(hh(i+vec3(0,1,0)),hh(i+vec3(1,1,0)),f.x),f.y),mix(mix(hh(i+vec3(0,0,1)),hh(i+vec3(1,0,1)),f.x),mix(hh(i+vec3(0,1,1)),hh(i+vec3(1,1,1)),f.x),f.y),f.z);}
float de(vec3 p){vec3 q=p*2.6+seed*7.3+20.;float n=ns(q)*.55+ns(q*2.3)*.28+ns(q*5.1)*.17;return clamp((n*1.15-.18+.52-length(p*vec3(1.,1.08,1.))*1.02)*3.2,0.,1.);}
float li(vec3 p,vec3 d){float s=0.;for(int i=1;i<5;i++)s+=de(p+d*float(i)*.15);return exp(-s*.95);}
void main(){vec2 c=floor(u*2.);seed=c.x+c.y*2.+1.;vec2 p=(fract(u*2.)*2.-1.)*1.04;float tr=1.;vec3 L=vec3(0.);for(int i=0;i<20;i++){vec3 q=vec3(p,1.-float(i)*.1);float d=de(q)*.34;if(d>.004){vec3 l=vec3(li(q,vec3(.92,.25,.3)),li(q,vec3(-.92,.25,.3)),li(q,vec3(0.,.96,.28)));L+=tr*d*l;tr*=1.-d;}if(tr<.03)break;}float a=1.-tr;vec2 e=smoothstep(1.03,.9,abs(p));a*=e.x*e.y;gl_FragColor=vec4(L/max(1.-tr,.02),a);}` });
      s.add(new T.Mesh(new T.PlaneGeometry(2, 2), m)); this.r.setRenderTarget(rt); this.r.render(s, cam); this.r.setRenderTarget(null); this.puffTex = rt.texture; m.dispose();
    }
    clouds() {
      const L = []; for (const c of WR.CLOUDS) for (const p of c.puffs) L.push(p); this.puffs = L; const n = L.length;
      const g = new T.InstancedBufferGeometry; g.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); this.ca = new T.InstancedBufferAttribute(new Float32Array(n * 4), 4); this.cb = new T.InstancedBufferAttribute(new Float32Array(n * 4), 4); this.ca.setUsage(T.DynamicDrawUsage); this.cb.setUsage(T.DynamicDrawUsage); g.setAttribute('a', this.ca); g.setAttribute('b', this.cb); g.instanceCount = n; this.cg = g; this.order = Array.from({ length: n }, (_, i) => i); this.dist = new Float32Array(n);
      const m = mat(HEAD + `attribute vec4 a,b;varying vec2 u;varying vec3 l;varying vec4 fg;varying float al,mac,fl;
void main(){vec3 v=a.xyz-cameraPosition;fl=pow(max(dot(normalize(v),uFlash.xyz),0.),10.);float d=length(v);vec3 f=v/d,r=normalize(cross(f,vec3(0.,1.,0.))+vec3(1e-4,0.,0.)),up=cross(r,f);float s=a.w*1.42,ro=b.w;al=smoothstep(.22,.95,d/s);
 vec2 q=position.xy,k=vec2(cos(ro),sin(ro));q=vec2(q.x*k.x-q.y*k.y,q.x*k.y+q.y*k.x);vec3 rr=r*k.x+up*k.y,uu=up*k.x-r*k.y;l=vec3(dot(uSun,rr),dot(uSun,uu),-dot(uSun,f));
 vec3 w=a.xyz+(r*q.x+up*q.y)*s-f*a.w*.35;vec3 nn=normalize(vec3(fract(b.x),fract(b.y),fract(b.z))*2.2-1.1);mac=dot(nn,uSun);float vi=floor(b.x);{vec3 z=f;z.y=max(z.y,0.)*.5;float F=1.-exp(-pow(d*uFog,1.6)),W=1.-exp(-d*uWhite);fg=vec4(mix(sky(normalize(z))*F,uMist,W),(1.-F)*(1.-W));}vec2 c=vec2(mod(vi,2.),floor(vi/2.));u=(position.xy*.49+.5+c)*.5;
 gl_Position=al<.01?vec4(2.,2.,2.,1.):projectionMatrix*viewMatrix*vec4(w,1.);}`, `uniform sampler2D uPuff;varying vec2 u;varying vec3 l;varying vec4 fg;varying float al,mac,fl;
void main(){vec4 t=texture2D(uPuff,u);float a=t.a*al;if(a<.012)discard;vec3 p=max(l,0.),m=max(-l,0.);float avg=(t.r+t.g+t.b)*.333;
 float L=p.x*t.r+m.x*t.g+p.y*t.b+m.y*(1.-t.b)*.35+p.z*(.30+.75*avg)+m.z*(.34+.34*t.b+.3*(1.-t.a));L=L*(.72+.42*mac)+.10*mac;L=smoothstep(.02,1.02,L*1.12);
 vec3 c=mix(uShade*(.70+.45*t.b),uLit*min(uSunCol,vec3(1.15)),L);c+=uGlow*m.z*(1.-t.a)*.22;c+=vec3(.6,.7,.95)*uFlash.w*(.18+.5*fl)*(.4+.6*t.b);gl_FragColor=vec4(c*fg.a+fg.rgb,a);${TAIL}}`, { uniforms: { uPuff: { value: this.puffTex } }, transparent: true, depthWrite: false });
      this.cm = new T.Mesh(g, m); this.cm.frustumCulled = false; this.cm.renderOrder = 5; this.group.add(this.cm); this.tick = 0; this.sorted = new V3(1e9, 0, 0);
    }
    update(cam, time, dt, q) {
      const F = U.uFlash.value; if (F.w > .002) { F.w *= Math.exp(-7.5 * dt); if (F.w > .1 && Math.random() < dt * 9) F.w = Math.min(1, F.w * 1.9); } else F.w = 0; this.hemi.intensity = .55 + F.w * 2.4; const c = cam.position; U.uTime.value = time; this.water.position.set(c.x, 0, c.z); const k = WR.cloudAt(c); U.uWhite.value = WR.damp(U.uWhite.value, k * k * .0135, 5, dt); this.scene.fog.near = U.uWhite.value; this.inside = k;
      if (this.sorted.distanceToSquared(c) > 1600) { // Wolkenballen von hinten nach vorn sortieren
        this.sorted.copy(c); const P = this.puffs, D = this.dist, O = this.order; for (let i = 0; i < P.length; i++) { const p = P[i]; D[i] = (p.x - c.x) ** 2 + (p.y - c.y) ** 2 + (p.z - c.z) ** 2; } O.sort((x, y) => D[y] - D[x]);
        const A = this.ca.array, B = this.cb.array, e = v => clamp(v / 2.2 + .5, .01, .99); for (let i = 0; i < O.length; i++) { const p = P[O[i]], j = i * 4; A[j] = p.x; A[j + 1] = p.y; A[j + 2] = p.z; A[j + 3] = p.s; B[j] = p.v + e(p.nx); B[j + 1] = e(p.ny); B[j + 2] = e(p.nz); B[j + 3] = p.rot; } this.ca.needsUpdate = this.cb.needsUpdate = true;
      }
      if (this.tick++ % 20 === 0) for (const m of this.trees) { const I = m.userData.I; m.visible = Math.hypot(c.x - I.x, c.y, c.z - I.z) - I.r < (q ? 4200 : 2200); }
    }
  };
}
