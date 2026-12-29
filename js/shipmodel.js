// Aussehen des Luftschiffs: zwei Rumpfhälften (sie brechen beim Absturz auseinander), Flossen, Gondel, Motoren, Türme und Kesselluken.
{
  const T = THREE, V3 = T.Vector3, { clamp, smooth, damp } = WR, { L, R, girth, PARTS, BREAK } = WR.SHIP, CUT = 12;
  const HULL = '#6d5274', SPINE = '#443150', BELLY = '#c6b3c6', GROOVE = '#927e98', RED = '#d3264a', IRON = '#4b4650', DARK = '#221a29', BONE = '#efe4d6';
  let cache;
  // Nietenreihen und Plattenstöße rechnet der Farbteil des Materials aus dem Ort am Rumpf; uHurt verrußt ihn
  function plates(hurt) {
    const m = new T.MeshStandardMaterial({ vertexColors: true, roughness: .55, metalness: .22, envMapIntensity: .8 });
    m.onBeforeCompile = s => {
      s.uniforms.uHurt = hurt; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vO;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvO=position;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vO;uniform float uHurt;float h3(vec3 p){p=fract(p*.3183+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}float n3(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}`).replace('#include <color_fragment>', `#include <color_fragment>
float away=fwidth(vO.z)+fwidth(vO.y),kk=clamp(1.-away*1.1,0.,1.);float za=vO.z/7.,ring=floor(za),an=atan(vO.y,vO.x)*4.4563+mod(ring,2.)*.5;vec2 q=vec2(fract(za),fract(an));vec2 e=min(q,1.-q);float seam=max(1.-smoothstep(0.,.018+away*.06,e.x),1.-smoothstep(0.,.02+away*.08,e.y));
diffuseColor.rgb*=1.-seam*.45*kk;diffuseColor.rgb*=.9+.2*h3(vec3(ring,floor(an),3.));vec2 rv=abs(fract(vec2(vO.z*1.,an*7.))-.5);float riv=step(e.x,.07)*(1.-smoothstep(.12,.2,rv.y));diffuseColor.rgb*=1.+riv*.35*kk;
float gr=n3(vO*vec3(.35,.12,.35))*.6+n3(vO*.9)*.4;diffuseColor.rgb*=.82+.3*gr;float so=smoothstep(.95-uHurt*.62,1.1-uHurt*.55,n3(vO*.09+7.)*.7+gr*.42);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.03,.026,.028),so*.9);float glow=smoothstep(.022,0.,abs(n3(vO*.13+3.)*.75+n3(vO*.6)*.25-.5))*smoothstep(.42,.6,n3(vO*.05+11.))*so*smoothstep(.55,1.,uHurt);`)
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=vec3(1.3,.34,.06)*glow;');
    }; m.customProgramCacheKey = () => 'platten'; return m;
  }
  function build() {
    const { Geo, move, body, wing, cyl, rod } = WR.geo, o = {}, deg = Math.PI / 180;
    const hull = (z0, z1) => { const S = [], n = 13; for (let i = 0; i <= n; i++) { const t = i / n, z = z0 < 0 ? z1 + (z0 - z1) * Math.sin((1 - t) * 1.5708) : z0 + (z1 - z0) * Math.sin(t * 1.5708); S.push([z, Math.max(.05, girth(z)), Math.max(.05, girth(z)), 0]); } return S; };
    const skin = (x, y, z) => { const r = Math.max(1, girth(z)), a = Math.atan2(y, Math.abs(x)) / deg; if (Math.abs(z + 100) < 3) return RED; if (z > 84 && z < 90) return RED; if (a > 58) return SPINE; if (a < -28) return Math.floor((a + 90) / 8.6) % 2 && z > -104 && z < 66 ? GROOVE : BELLY; if (a > 2 && a < 11 && z > -78 && z < 76) return RED; return HULL; };
    for (const [k, z0, z1] of [['front', -L, CUT], ['back', CUT, L]]) {
      const G = new Geo; G.add(body(hull(z0, z1), 44, 3), skin); const s = k === 'front' ? 1 : -1; for (let i = 0; i < 9; i++) { const q = girth(CUT) * (1 - i / 9); G.add(new T.TorusGeometry(q, .5, 4, 26), i % 2 ? '#c24a18' : '#1a1216', move(0, 0, CUT - s * (1 + i * .8))); } G.add(new T.CircleGeometry(girth(CUT) * .99, 32), '#2a1412', move(0, 0, CUT - s * 6, 0, s > 0 ? 0 : Math.PI, 0)); o[k] = G;
    }
    const F = o.front, B = o.back;
    // Gesicht: Augen, Maul mit Zähnen
    for (const s of [-1, 1]) {
      const z = -92, r = girth(z), a = 26 * deg, x = Math.cos(a) * r * s, y = Math.sin(a) * r; F.add(new T.SphereGeometry(1, 18, 12), BONE, move(x * .97, y * .97, z, 0, 0, 0, [1.5, 3.1, 4.4])); F.add(new T.SphereGeometry(1, 16, 10), RED, move(x * 1.03, y * 1.0, z - .8, 0, 0, 0, [1.2, 2.2, 2.5])); F.add(new T.SphereGeometry(1, 12, 8), DARK, move(x * 1.075, y * 1.0, z - 1.3, 0, 0, 0, [.7, 1.7, 1.1])); F.add(new T.BoxGeometry(2.4, 1.3, 11), SPINE, move(x * 1.02, y + 3.6, z, -.22, 0, s * -.35));
      for (let i = 0; i < 12; i++) { const q = -113 + i * 3.1, e = (-15 + i * .55) * deg, g = girth(q); F.add(new T.BoxGeometry(.7, 1.5, 3.4), DARK, move(Math.cos(e) * g * s, Math.sin(e) * g, q, 0, -s * Math.atan((girth(q + 1) - girth(q - 1)) / 2), 0)); F.add(new T.ConeGeometry(1.05, 3.1, 4), BONE, move(Math.cos(e) * (g + .2) * s, Math.sin(e) * g - 1.6, q, Math.PI, 0, s * .22)); }
    }
    // Spanten, Rückengrat, Flossen
    for (const [G, zs] of [[F, [-70, -45, -20, 4]], [B, [22, 46, 70]]]) for (const z of zs) G.add(new T.TorusGeometry(girth(z) + .15, .5, 5, 44), SPINE, move(0, 0, z)); for (let z = -84; z < 80; z += 12) (z < 6 ? F : B).add(new T.BoxGeometry(2.2, 1.6, 9), SPINE, move(0, girth(z + 4) + .4, z + 4, -Math.atan((girth(z + 5) - girth(z + 3)) / 2)));
    for (const s of [-1, 1]) B.add(wing([[6, 0, 78, 34, .1], [24, 3, 92, 26, .09], [40, 9, 108, 17, .08], [49, 14, 122, 6, .07]], 0, 1, s), (x, y, z) => Math.abs(x) > 41 ? RED : HULL); B.add(wing([[0, 8, 74, 38, .09], [0, 25, 88, 28, .08], [0, 40, 104, 17, .07], [0, 47, 114, 9, .06]], 0, 1, 1, true), (x, y) => y > 39 ? RED : HULL); const low = wing([[0, 6, 82, 30, .09], [0, 20, 94, 21, .08], [0, 31, 106, 11, .07]], 0, 1, 1, true); B.add(low, SPINE, move(0, 0, 0, 0, 0, Math.PI));
    // Gondel mit Kommandobrücke
    F.add(body([[-41, .6, .6, -29], [-38, 4, 3.6, -31, 2.6], [-30, 5.2, 4.8, -32, 3.4], [-4, 5.2, 4.8, -32, 3.4], [6, 4.8, 4.4, -31.5, 3.2], [11, 2.8, 2.8, -30, 2.4]], 24, 4), (x, y) => y < -34.4 ? RED : IRON); for (const z of [-28, -12, 2]) for (const s of [-1, 1]) rod(F, [s * 3, -28, z], [s * 10, -23, z], .5, DARK); F.add(cyl(4.4, 5, 2.6, 16), IRON, move(0, -38, -26));
    const W = new Geo; for (const s of [-1, 1]) for (let z = -34; z < 5; z += 3) W.add(new T.BoxGeometry(.3, 1.9, 1.9), '#ffffff', move(s * 5.15, -31, z)); for (let i = -1; i < 2; i++) W.add(new T.BoxGeometry(1.9, 1.9, .3), '#ffffff', move(i * 2.4, -30.4, -37.7, .3)); for (const s of [-1, 1]) for (let z = -58; z < 9; z += 5.5) { const e = -20 * deg, g = girth(z); W.add(new T.SphereGeometry(.62, 8, 6), '#ffffff', move(Math.cos(e) * g * s, Math.sin(e) * g, z)); } o.lightsF = W;
    const W2 = new Geo; for (const s of [-1, 1]) for (let z = 15; z < 72; z += 5.5) { const e = -20 * deg, g = girth(z); W2.add(new T.SphereGeometry(.62, 8, 6), '#ffffff', move(Math.cos(e) * g * s, Math.sin(e) * g, z)); } o.lightsB = W2;
    // Sockel, Ausleger, Lukenrahmen
    for (const P of PARTS) { const [x, y, z] = P.at, G = z < CUT ? F : B, n = new V3(...P.n).normalize(), q = new T.Quaternion().setFromUnitVectors(new V3(0, 1, 0), n), at = k => new T.Matrix4().compose(new V3(x, y, z).addScaledVector(n, k), q, new V3(1, 1, 1));
      if (P.kind === 'turm') { G.add(cyl(4.1, 5, 2.4, 20), IRON, at(-1.2)); G.add(new T.TorusGeometry(4.2, .4, 5, 24).rotateX(Math.PI / 2), RED, at(-.1)); }
      if (P.kind === 'motor') { const s = Math.sign(x); for (const k of [-4, 4]) { rod(G, [s * girth(z) * .93, -2, z + k], [x - s * 2.6, y + 1, z + k * .6], .9, IRON, 1.7); rod(G, [s * girth(z) * .8, -16, z + k], [x - s * 2.6, y - 1, z + k * .6], .6, DARK, 1.6); } }
      if (P.kind === 'kessel') { G.add(new T.TorusGeometry(7.4, 1.1, 7, 30).rotateX(Math.PI / 2), IRON, at(.4)); for (let i = 0; i < 10; i++) { const a = i / 10 * 6.283; G.add(cyl(.45, .45, .8, 6).translate(Math.cos(a) * 7.4, 1.3, Math.sin(a) * 7.4), BONE, at(.4)); } } }
    // bewegliche Teile
    const H = new Geo; H.add(new T.SphereGeometry(3.7, 20, 10, 0, 6.2832, 0, 1.6), (x, y, z) => y > 3 ? RED : IRON, move(0, -.2, 0, 0, 0, 0, [1, .92, 1])); H.add(new T.BoxGeometry(4.4, 1.7, 2.4), DARK, move(0, 1.3, -2.6)); o.dome = H.build(); const Bl = new Geo; for (const s of [-1, 1]) { Bl.add(cyl(.34, .42, 7, 10), '#2d2a31', move(s * 1.1, 0, -5, Math.PI / 2)); Bl.add(cyl(.56, .56, 1, 10), '#3f3a44', move(s * 1.1, 0, -8.2, Math.PI / 2)); } o.barrel = Bl.build();
    const N = new Geo; N.add(body([[-7.6, 1.6, 1.6, 0], [-7.2, 2.6, 2.6, 0], [-4, 3.2, 3.2, 0], [2, 3, 3, 0], [6, 1.9, 1.9, .3], [9, .3, .3, .5]], 20, 4), (x, y, z) => z < -5.6 ? RED : z > 1.4 && z < 2.6 ? DARK : IRON); for (let i = 0; i < 5; i++) for (const s of [-1, 1]) N.add(cyl(.3, .36, 1.5, 7), '#7a4a33', move(s * 2.6, 1.6, -4 + i * 1.5, .9, 0, s * -.7)); o.pod = N.build(); const Pr = new Geo; Pr.add(body([[-10, .05, .05, 0], [-9.4, .8, .8, 0], [-7.7, 1.4, 1.4, 0]], 14, 3), RED); for (let i = 0; i < 4; i++) { const b = wing([[1, 0, -.4, .9, .2], [3, 0, -.65, 1.3, .12], [6.4, 0, -.5, 1, .08], [7.6, 0, -.2, .4, .07]], 0, 1, 1); b.applyMatrix4(new T.Matrix4().makeRotationX(.8)); Pr.add(b, x => Math.abs(x) > 6.6 ? RED : '#26242b', move(0, 0, -8.6, 0, 0, i * Math.PI / 2)); } o.prop = Pr.build();
    const Dr = new Geo; Dr.add(new T.CylinderGeometry(7, 7, 1.1, 24, 1, false, 0, Math.PI), IRON); Dr.add(new T.BoxGeometry(1.2, 1.5, 12.5), DARK, move(1.2, .1, 0)); for (const z of [-4, 0, 4]) Dr.add(new T.BoxGeometry(4.4, 1.5, .8), DARK, move(3.4, .1, z)); o.door = Dr.build();
    o.front = F.build(); o.back = B.build(); o.lightsF = o.lightsF.build(); o.lightsB = o.lightsB.build(); return o;
  }

  WR.ShipModel = class {
    constructor(scene) {
      const o = cache ||= build(); this.g = new T.Group; this.F = new T.Group; this.B = new T.Group; this.g.add(this.F, this.B); this.scene = scene; scene.add(this.g); this.hurt = { value: 0 }; this.t = 0; this.open = 0;
      this.mat = plates(this.hurt); this.steel = new T.MeshStandardMaterial({ vertexColors: true, roughness: .45, metalness: .35 }); this.burnt = new T.MeshStandardMaterial({ vertexColors: true, color: '#3a3032', roughness: .95 }); this.lamp = new T.MeshBasicMaterial({ color: '#ffd796' });
      this.F.add(new T.Mesh(o.front, this.mat), new T.Mesh(o.lightsF, this.lamp)); this.B.add(new T.Mesh(o.back, this.mat), new T.Mesh(o.lightsB, this.lamp));
      this.fire = WR.mat('varying vec2 u;varying vec3 w;void main(){u=uv;vec4 p=modelMatrix*vec4(position,1.);w=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}', `varying vec2 u;varying vec3 w;uniform float uOn;void main(){vec2 p=u*2.-1.;float r=length(p),a=texture2D(uNoise,p*.35+vec2(uTime*.05,-uTime*.21)).b,b=texture2D(uNoise,p*.8-vec2(uTime*.13,uTime*.31)).a;float h=clamp(1.25-r*.8+(a+b-1.)*1.1,0.,1.4);vec3 c=mix(vec3(.25,.02,.01),vec3(1.,.36,.05),smoothstep(.15,.7,h));c=mix(c,vec3(1.,.93,.62),smoothstep(.7,1.2,h));c*=.8+.25*sin(uTime*7.);float bars=smoothstep(.05,.09,abs(fract(p.x*2.5+.5)-.5))*smoothstep(.05,.09,abs(fract(p.y*2.5+.5)-.5));c=mix(vec3(.03,.02,.02),c,mix(1.,max(bars,.12),step(r,.97)))*uOn+vec3(.02);gl_FragColor=vec4(mix(haze(c,w),c,.6),1.);${WR.TAIL}}`, { uniforms: { uOn: { value: 1 } } });
      this.parts = PARTS.map(P => {
        const G = P.at[2] < CUT ? this.F : this.B, g = new T.Group, n = new V3(...P.n).normalize(), x = { kind: P.kind, g }; g.position.set(...P.at); G.add(g);
        if (P.kind === 'motor') { x.pod = new T.Mesh(o.pod, this.steel); x.prop = new T.Mesh(o.prop, this.steel); g.add(x.pod, x.prop); }
        else { g.quaternion.setFromUnitVectors(new V3(0, 1, 0), n); x.inv = g.quaternion.clone().conjugate(); if (P.kind === 'turm') { x.head = new T.Mesh(o.dome, this.steel); x.gun = new T.Mesh(o.barrel, this.steel); x.gun.position.y = 1.3; x.head.rotation.order = 'YXZ'; x.head.add(x.gun); g.add(x.head); } else { const f = new T.Mesh(new T.CircleGeometry(7, 28).rotateX(-Math.PI / 2), this.fire); f.position.y = .6; x.doors = [0, 1].map(i => { const h = new T.Group, m = new T.Mesh(o.door, this.steel); h.rotation.y = i * Math.PI; h.position.y = 1.1; h.add(m); g.add(h); return m; }); g.add(f); x.core = f; } }
        return x;
      });
      // Wimpel am Heck
      const pg = new T.PlaneGeometry(1, 1, 18, 2); this.flag = new T.Mesh(pg, WR.mat('uniform float uTime;varying vec2 u;varying vec3 w;varying float k;void main(){u=uv;float x=uv.x;vec3 p=vec3(sin(x*9.-uTime*7.)*x*2.6+sin(x*4.-uTime*3.)*x*1.6,(uv.y-.5)*9.*(1.-x*.55)-x*x*3.,x*42.);k=cos(x*9.-uTime*7.);vec4 q=modelMatrix*vec4(p,1.);w=q.xyz;gl_Position=projectionMatrix*viewMatrix*q;}', `varying vec2 u;varying vec3 w;varying float k;void main(){vec3 c=mix(vec3(.60,.03,.08),vec3(.13,.07,.15),smoothstep(.30,.27,abs(u.y-.5)));if(u.x>.94-abs(u.y-.5)*.0+.05*sin(u.y*20.))discard;gl_FragColor=vec4(haze(c*(uAmb*.7+uSunCol*(.45+.28*k)),w),1.);${WR.TAIL}}`, { side: T.DoubleSide })); this.flag.position.set(0, 44, 120); this.flag.frustumCulled = false; this.B.add(this.flag); this.v = new V3;
    }
    dispose() { this.scene.remove(this.g); this.mat.dispose(); this.steel.dispose(); this.burnt.dispose(); this.lamp.dispose(); this.fire.dispose(); }
    pose(S, dt) {
      this.t += dt; const g = this.g; g.visible = true; g.position.copy(S.pos); g.quaternion.copy(S.quat); const f = S.phase === 3 ? S.fall : 0; this.hurt.value = damp(this.hurt.value, S.phase === 3 ? 1 : (1 - S.health()) * .62, 1.2, dt); this.open = damp(this.open, S.phase > 1 ? 1 : 0, 1.6, dt);
      // Auseinanderbrechen: Bug taucht ab, Heck kippt nach
      const k = Math.max(0, f - BREAK), z = CUT; for (const [G, a, d] of [[this.F, -.055, -1], [this.B, .07, 1]]) { const r = a * k * k * .55; G.rotation.x = r; G.position.set(0, z * Math.sin(r) - (d > 0 ? .9 : .3) * k * k, z - z * Math.cos(r) + d * k * 2.2); }
      const dark = f > 1 ? Math.sin(this.t * 31) > .2 && f < 5 ? 1 : .05 : 1; this.lamp.color.setRGB(1 * dark, .84 * dark, .58 * dark); this.fire.uniforms.uOn.value = S.phase === 2 ? 1 : .15;
      S.parts.forEach((p, i) => {
        const x = this.parts[i], dead = p.broken; if (x.dead !== dead) { x.dead = dead; const m = dead ? this.burnt : this.steel; if (x.pod) x.pod.material = x.prop.material = m; if (x.head) x.head.material = x.gun.material = m; if (x.doors) for (const d of x.doors) d.material = m; }
        if (x.prop) { x.spin = damp(x.spin ?? 22, dead || S.phase > 1 ? 0 : 22, .8, dt); x.prop.rotation.z += x.spin * dt; if (dead) x.pod.rotation.x = damp(x.pod.rotation.x, .16, 2, dt); }
        else if (x.head) { const v = this.v.copy(p.dir).applyQuaternion(S.quat.clone().conjugate()).applyQuaternion(x.inv); if (!dead) { x.head.rotation.y = Math.atan2(-v.x, -v.z); x.gun.rotation.x = Math.asin(clamp(v.y, -.15, 1)); } else x.gun.rotation.x = damp(x.gun.rotation.x, -.22, 3, dt); }
        else { const o = this.open * (dead ? .8 : 1); x.doors.forEach((d, j) => { d.position.x = o * 6.6; d.position.y = o * .5; d.rotation.z = -o * .5; }); x.core.visible = !dead; }
      });
    }
  };
}
