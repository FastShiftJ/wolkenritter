// Der Donnerwal: gepanzertes Luftschiff der Krähen. Reine Spiellogik ohne Grafik.
// Seine Bahn hängt nur von der Gefechtszeit ab; im Mehrspieler sieht ihn deshalb jeder am selben Ort, ohne dass die Lage verschickt wird.
//   Abschnitt 1: Motoren zerstören · Abschnitt 2: Die Kesselluken stehen offen · Abschnitt 3: Er stürzt ab
{
  const V3 = THREE.Vector3, Q = THREE.Quaternion, { clamp, rand, smooth } = WR;
  const L = 122, R = 27, INV = new Q, a = new V3, b = new V3, c = new V3, d = new V3, E = new THREE.Euler;
  const girth = z => R * Math.sqrt(Math.max(0, 1 - (z / L) ** 2)); // Rumpfhalbmesser an der Stelle z
  const PATH = { x: -800, y: 1250, z: -2000, r: 2700, w: .0063, a0: Math.PI / 2 };
  const PARTS = [];
  for (const z of [-62, 0, 58]) PARTS.push({ kind: 'turm', at: [0, girth(z) + 1, z], n: [0, 1, 0] });
  for (const z of [-40, 32]) for (const s of [-1, 1]) PARTS.push({ kind: 'turm', at: [s * (girth(z) + .6), 2, z], n: [s, .1, 0] });
  PARTS.push({ kind: 'turm', at: [0, -41, -26], n: [0, -1, 0] });
  for (const z of [-22, 44]) for (const s of [-1, 1]) PARTS.push({ kind: 'motor', at: [s * 43, -11, z], n: [s, -.2, 0] });
  for (const z of [-74, -3]) for (const s of [-1, 1]) PARTS.push({ kind: 'kessel', at: [s * girth(z) * .985, 4, z], n: [s, .15, 0] });
  const KIND = { turm: { name: 'Geschützturm', hp: 80, r: 5.4, b: 9 }, motor: { name: 'Motor', hp: 210, r: 7.6, b: 14 }, kessel: { name: 'Kessel', hp: 260, r: 8.2, b: 14 } };
  WR.SHIP = { name: 'Donnerwal', L, R, girth, PARTS, KIND, SLOT: 10, PART: 20, FALL: 11.5, BREAK: 6.5 };

  WR.Ship = class {
    constructor(battle, { skill = .6, strong = 1 } = {}) {
      this.b = battle; this.skill = skill; this.name = WR.SHIP.name; this.type = 'schiff'; this.slot = WR.SHIP.SLOT; this.team = 1; this.isPlayer = false; this.kills = this.deaths = this.assists = this.saved = 0;
      this.spec = { b: 130 }; this.pos = new V3; this.vel = new V3; this.acc = new V3; this.quat = new Q; this.fwd = new V3; this.up = new V3; this.right = new V3;
      this.phase = 1; this.t2 = this.t3 = 0; this.flak = []; this.flakT = 9; this.salvo = rand(0, 9);
      this.parts = PARTS.map((P, i) => {
        const K = KIND[P.kind], max = K.hp * strong; // Teile sehen für Zielanzeige und Vorhalt aus wie ein Flugzeug
        const o = { i, slot: WR.SHIP.PART + i, part: true, ship: this, kind: P.kind, name: K.name, team: 1, at: new V3(...P.at), n: new V3(...P.n).normalize(), out: new V3, r: K.r, spec: { b: K.b }, max, hp: max, pos: new V3, vel: this.vel, acc: this.acc, health() { return Math.max(0, this.hp / this.max); }, get broken() { return this.hp <= 0; }, get open() { return this.kind !== 'kessel' || this.ship.phase === 2; }, get alive() { return this.hp > 0 && this.open && this.ship.phase < 3; } };
        if (P.kind === 'turm') Object.assign(o, { dir: o.n.clone(), tgt: null, on: false, turn: rand(0, 2), shot: 0, seen: 0 }); return o;
      });
      this.turrets = this.parts.filter(p => p.kind === 'turm'); this.pose(battle.t);
    }
    get alive() { return this.phase < 3; }
    count(kind) { return this.parts.filter(p => p.kind === kind && !p.broken).length; }
    /** Restlicher Zustand 0..1 aus Motoren und Kesseln */
    health() { let h = 0, m = 0; for (const p of this.parts) if (p.kind !== 'turm') { h += Math.max(0, p.hp); m += p.max; } return h / m; }

    pose(t) {
      const P = PATH, base = this.phase === 3 ? this.t3 : t; let k = base; if (this.phase > 1 && this.t2 < base) k = this.t2 + 70 * (1 - Math.exp(-(base - this.t2) / 70)); // ohne Motoren treibt er nur noch
      const s = this.phase === 3 ? t - this.t3 : 0, g = P.a0 + P.w * k, v = P.w * P.r * (this.phase > 1 ? Math.exp(-(base - this.t2) / 70) : 1), f = Math.max(0, s - 2.5);
      this.pos.set(P.x + Math.cos(g) * P.r, P.y + Math.sin(base * .11) * 10 - 3.4 * f * f, P.z + Math.sin(g) * P.r); this.vel.set(-Math.sin(g) * v, -6.8 * f, Math.cos(g) * v); if (s) this.pos.addScaledVector(c.set(-Math.sin(g), 0, Math.cos(g)), v * s);
      this.fall = s; this.quat.setFromEuler(E.set(-.34 * smooth(2, 13, s) + Math.sin(t * .13) * .008, Math.atan2(Math.sin(g), -Math.cos(g)), Math.sin(t * .17) * .02 + .26 * smooth(1, 12, s), 'YXZ'));
      this.fwd.set(0, 0, -1).applyQuaternion(this.quat); this.up.set(0, 1, 0).applyQuaternion(this.quat); this.right.set(1, 0, 0).applyQuaternion(this.quat);
      for (const p of this.parts) { p.pos.copy(p.at).applyQuaternion(this.quat).add(this.pos); p.out.copy(p.n).applyQuaternion(this.quat); }
    }
    local(p, out) { return out.copy(p).sub(this.pos).applyQuaternion(INV.copy(this.quat).conjugate()); }
    /** Liegt der Ort im Rumpf (um grow Meter vergrößert)? Auch die Gondel zählt. */
    inside(p, grow = 0) { this.local(p, a); return (a.x * a.x + a.y * a.y) / (R + grow) ** 2 + a.z * a.z / (L + grow) ** 2 < 1 || Math.abs(a.x) < 5 + grow && a.y < -20 && a.y > -39 - grow && Math.abs(a.z + 4) < 34 + grow; }
    /** Lenkt eine Flugrichtung um den Rumpf herum. Liefert die Dringlichkeit 0..1. */
    steer(p, D, looks = [.4, 1, 1.7, 2.5], room = 26) {
      if (p.pos.distanceToSquared(this.pos) > 420 * 420) return 0; let k = 0;
      for (const t of looks) { b.copy(p.vel).sub(this.vel).multiplyScalar(t).add(p.pos); this.local(b, a); const q = (a.x * a.x + a.y * a.y) / (R + 14 + room) ** 2 + a.z * a.z / (L + room) ** 2; if (q < 1) { k = clamp(1.25 - t * .3, .35, 1); a.z *= .12; if (Math.abs(a.x) + Math.abs(a.y) < 1) a.y = 1; a.normalize().applyQuaternion(this.quat); break; } }
      if (k) D.addScaledVector(a, 2.2 * k).normalize(); return k;
    }
    /** Trifft die Strecke p→q ein Teil oder den Panzer? { part | null, t } */
    hitTest(p, q) {
      if (p.distanceToSquared(this.pos) > 190 * 190) return null; this.local(p, a); this.local(q, b).sub(a); const len2 = Math.max(b.lengthSq(), 1e-6); let best = null, bt = 2;
      for (const x of this.parts) { if (x.broken || !x.open) continue; const t = clamp(c.copy(x.at).sub(a).dot(b) / len2, 0, 1); if (c.copy(a).addScaledVector(b, t).distanceToSquared(x.at) < x.r * x.r && t < bt) { bt = t; best = x; } }
      if (best) return { part: best, t: bt };
      const A = (b.x * b.x + b.y * b.y) / (R * R) + b.z * b.z / (L * L), B = (a.x * b.x + a.y * b.y) / (R * R) + a.z * b.z / (L * L), C = (a.x * a.x + a.y * a.y) / (R * R) + a.z * a.z / (L * L) - 1, D = B * B - A * C; if (D <= 0) return null; const t = (-B - Math.sqrt(D)) / A; return t >= 0 && t <= 1 ? { part: null, t } : null;
    }
    damage(x, amount, by) {
      if (!x.alive || !(amount > 0)) return; x.hp -= amount; if (x.hp > 0) return; x.hp = 0; if (by) by.parts = (by.parts || 0) + 1; this.b.emit('part', x, by);
      if (this.phase === 1 && !this.count('motor')) this.enter(2, this.b.t); else if (this.phase === 2 && !this.count('kessel')) this.enter(3, this.b.t);
    }
    enter(n, t) { this.phase = n; if (n === 2) this.t2 = t; else { this.t3 = t; this.flak.length = 0; for (const x of this.turrets) x.on = false; } this.b.emit('phase', n); }

    // ---------- nur beim Gastgeber: Ziele wählen, Flak ----------
    think(dt) {
      const B = this.b, foes = B.planes.filter(p => p.team === 0 && p.alive), hard = this.phase === 2 ? 1.25 : 1; let guns = 0;
      for (const x of this.turrets) {
        if (x.broken) { x.on = false; x.tgt = null; continue; } guns++; x.turn -= dt;
        if ((x.seen -= dt) <= 0) { x.seen = .35 + Math.random() * .2; let best = null, bs = 1150; for (const p of foes) { a.copy(p.pos).sub(x.pos); const d = a.length(), n = a.dot(x.out) / d; if (n < -.08) continue; const s = d * (p === x.tgt ? .8 : 1) * (1.15 - n * .3); if (s < bs && WR.cloudBetween(x.pos, p.pos) < 110) { bs = s; best = p; } } x.tgt = best; }
        if (x.tgt && !x.tgt.alive) x.tgt = null; if (x.turn <= 0) { x.firing = !x.firing; x.turn = x.firing ? rand(.7, 1.3) * hard : rand(1.4, 2.8) * (1.45 - this.skill * .6) / hard; }
        x.on = !!(x.firing && x.tgt && x.aim !== undefined && x.aim < .12 && x.tgt.pos.distanceTo(x.pos) < 850);
      }
      if ((this.flakT -= dt) <= 0) {
        this.flakT = rand(3.2, 5.6) * (1.5 - this.skill * .5) * (8 / (guns + 2)) / hard; const near = foes.filter(p => { const d = p.pos.distanceTo(this.pos); return d < 1900 && d > 260 && WR.cloudBetween(this.pos, p.pos) < 110; });
        if (guns && near.length) { const men = near.filter(p => p.isPlayer), p = men.length && Math.random() < .6 ? WR.pick(men) : WR.pick(near), miss = 62 - this.skill * 26; for (let i = 0; i < 3; i++) { const t = 1.1 + i * .32; this.flak.push({ t: B.t + t, pos: p.pos.clone().addScaledVector(p.vel, t).add(a.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(miss)) }); } }
      }
      if (this.flak.length && this.flak[0].t <= B.t) { const f = this.flak.shift(); B.emit('flak', f.pos); for (const p of foes) { const d = p.pos.distanceTo(f.pos); if (d < 48) B.strike(p, WR.pick(WR.PARTS), 15 * (1 - d / 60), this); } }
    }
    // ---------- überall: Türme drehen und feuern (ghost: nur zum Ansehen) ----------
    fire(dt, ghost) {
      const v = 640, slew = 1.05 * dt;
      for (const x of this.turrets) {
        if (x.broken) continue; if (x.tgt) { WR.lead(x.pos, this.vel, v, x.tgt, d); d.sub(x.pos).normalize(); } else d.copy(x.out); const m = d.dot(x.out); if (m < .02) d.addScaledVector(x.out, .04 - m).normalize();
        const w = x.aim = x.dir.angleTo(d); if (w > 1e-3) x.dir.lerp(d, Math.min(1, slew / w)).normalize(); x.shot -= dt; if (!x.on || !x.tgt) { x.shot = Math.max(x.shot, 0); continue; }
        while (x.shot <= 0) { x.shot += .13; const sp = .011 + (1 - this.skill) * .012, s = (x.side = -(x.side || 1)); c.crossVectors(x.dir, x.out).normalize(); a.copy(x.pos).addScaledVector(x.out, 1.6).addScaledVector(x.dir, 6.5).addScaledVector(c, s * 1.1); const B = { pos: a.clone(), prev: a.clone(), vel: x.dir.clone().add(b.set(rand(-sp, sp), rand(-sp, sp), rand(-sp, sp))).multiplyScalar(v).add(this.vel), by: this, life: 1.6, dmg: 2.6, tr: true, big: false, ghost }; this.b.bullets.push(B); this.b.emit('shot', this, B, 0); }
      }
    }
    // Stand für Mitspieler: Zustand je Teil in Tausendsteln, Ziel je Turm (-1: keins, +20: feuert)
    pack() { return [this.parts.map(p => Math.ceil(p.hp / p.max * 1000)), this.turrets.map(x => x.tgt ? x.tgt.slot + (x.on ? 20 : 0) : -1)]; }
    unpack([hp, aim]) { this.parts.forEach((p, i) => { p.hp = hp[i] / 1000 * p.max; }); this.turrets.forEach((x, i) => { const k = aim[i]; x.tgt = k < 0 ? null : this.b.planes[k % 20] || null; x.on = k >= 20; }); }
  };
}
