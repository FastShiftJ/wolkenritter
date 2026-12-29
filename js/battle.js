// Gefecht: Flugzeuge, Geschosse, Treffer, Punkte, Wiedereinstieg. Ereignisse gehen über on(...) an Grafik, Ton und Anzeige.
{
  const V3 = THREE.Vector3, { clamp, rand, pick } = WR;
  const NAMES = [['Falke', 'Komet', 'Distel', 'Funke', 'Möwe'], ['Natter', 'Rabe', 'Dorn', 'Schlick', 'Eule']];
  const a = new V3, b = new V3, l = new V3, d = new V3;
  WR.LEVELS = { rekrut: { name: 'Rekrut', foe: .3, ally: .55, hurt: .55 }, flieger: { name: 'Flieger', foe: .6, ally: .6, hurt: .8 }, ass: { name: 'Ass', foe: .95, ally: .65, hurt: 1 } };
  WR.Battle = class {
    // people (Mehrspieler): [{ slot, name, type }], me = eigener Platz. Ohne people fliegt ein Mensch auf Platz 0.
    constructor(o) {
      this.o = Object.assign({ type: 'segler', level: 'flieger', time: 480, goal: 1000, player: true, me: 0, duel: false, schiff: false, sturm: false }, o); if (this.o.schiff) this.o.duel = false; this.t = 0; this.left = this.o.time; this.score = [0, 0]; this.over = false; this.handlers = {}; this.bullets = []; this.debris = []; this.chutes = []; this.seen = [new Map, new Map]; this.lastRadio = [-9, -9]; this.stats = {};
      const people = new Map((this.o.people || (this.o.player ? [{ slot: 0, name: 'Du', type: this.o.type }] : [])).map(h => [h.slot, h]));
      const L = WR.LEVELS[this.o.level]; this.L = L; this.planes = []; this.boltT = rand(5, 9);
      this.ship = this.o.schiff ? new WR.Ship(this, { skill: L.foe, strong: ({ rekrut: .75, flieger: 1, ass: 1.25 }[this.o.level] || 1) * (1 + .4 * (Math.max(1, people.size) - 1)) }) : null;
      for (let i = 0; i < 10; i++) {
        const team = i < 5 ? 0 : 1, h = people.get(i), p = new WR.Plane(h ? h.type : this.kind(i), team, i); p.name = h ? h.name : NAMES[team][i % 5]; p.isPlayer = !!h; p.kills = p.deaths = p.assists = p.saved = p.parts = 0; p.respawn = 0; p.paint = h && h.paint || ''; p.charge = 0; p.hurt = p.isPlayer ? L.hurt : 1;
        p.onBreak = (pl, k) => this.emit('break', pl, k); this.planes.push(p); this.spawn(p, true);
        p.pilot = new WR.Pilot(p, this, clamp((team || this.o.duel ? L.foe : L.ally) + rand(-.12, .12), .1, 1));
      }
      if (this.ship) for (const p of this.planes.slice(8)) { p.alive = false; p.reserve = true; } // nur drei Begleitjäger
      this.player = this.planes[this.o.me];
    }
    kind(i) { return ['segler', 'hecht', 'keiler', 'segler', 'hecht'][(i * 3 + (Math.random() * 3 | 0)) % 5]; }
    on(e, f) { (this.handlers[e] ||= []).push(f); }
    emit(e, ...x) { for (const f of this.handlers[e] || []) f(...x); }
    /** Platz 0–9: Flugzeug, 10: Luftschiff, ab 20: Teil des Luftschiffs */
    unit(k) { return this.planes[k] || (this.ship ? k === WR.SHIP.SLOT ? this.ship : this.ship.parts[k - WR.SHIP.PART] : null) || null; }
    get humans() { return this.planes.filter(p => p.isPlayer).length; }
    // Mensch übernimmt den Platz eines KI-Piloten und startet mit einer frischen Maschine
    adopt(p, name, type, paint) { p.isPlayer = true; p.name = name; p.paint = paint || ''; p.hurt = this.L.hurt; p.kills = p.deaths = p.assists = p.saved = p.parts = 0; this.emit('roster', p); this.respawnPlane(p, type); }
    // KI-Pilot fliegt für jemanden weiter, der gegangen ist
    release(p) { p.isPlayer = p.auto = false; p.paint = ''; p.name = NAMES[p.team][p.slot % 5]; p.hurt = 1; p.p = p.q = p.r = 0; p.jam = false; p.heat = 0; p.pilot.reset(); if (!p.alive) p.respawn = Math.max(1, Math.min(p.respawn, 4)); this.emit('roster', p); }
    wantSpawn(type) { this.respawnPlane(this.player, type); }
    spawn(p, first) {
      const s = p.team ? -1 : 1, i = p.slot % 5, z = s * (first ? 3600 : 5200);
      let x = first ? (i - 2) * 130 * 1 : rand(-2200, 2200); if (first && i === 0) x = 0; else if (first) x = [0, -140, 140, -280, 280][i];
      const y = first ? 1500 + (i % 2) * 40 : rand(1300, 2100); p.place(x, y, z + (first ? Math.abs(x) * .7 * s : 0), s > 0 ? 0 : Math.PI, p.spec.vmax * .85); if (this.ship && this.ship.alive) this.spawnShip(p, first); p.charge = 0; p.ctl.thr = .95; p.ctl.fire = false; p.ctl.boost = false; if (p.pilot) p.pilot.reset();
    }
    // Beim Luftschiff: Krähen fallen aus dessen Hangar, Wolkenritter fliegen von außen an
    spawnShip(p, first) {
      const S = this.ship, i = p.slot % 5;
      if (p.team) { a.set(first ? (i - 2) * 75 : rand(-6, 6), first ? 70 + i % 2 * 40 : -56, first ? -40 + i * 40 : 30).applyQuaternion(S.quat).add(S.pos); p.place(a.x, a.y, a.z, Math.atan2(-S.fwd.x, -S.fwd.z), p.spec.vmax * .75); return; }
      // Startplatz mit freier Sicht auf das Luftschiff: erst Richtung probieren, dann nebeneinander aufreihen
      const y = S.pos.y + 260, R = first ? 2500 : 2200; let w = first ? 1.35 : rand(0, 6.283); for (let k = 0; k < 24; k++, w += .262) { a.set(S.pos.x + Math.cos(w) * R, y, S.pos.z + Math.sin(w) * R); if (WR.surfaceAt(a.x, a.z) < y - 350 && WR.cloudBetween(a, S.pos) < 60 && WR.sees(a, S.pos) && !WR.cloudAt(a)) break; }
      const side = first ? [0, -140, 140, -280, 280][i] : 0; p.place(a.x - Math.sin(w) * side + Math.cos(w) * Math.abs(side) * .7, y + (first ? i % 2 * 40 : rand(-60, 200)), a.z + Math.cos(w) * side + Math.sin(w) * Math.abs(side) * .7, Math.atan2(Math.cos(w), Math.sin(w)), p.spec.vmax * .85);
    }
    respawnPlane(p, type) { p.set(type || this.kind(p.slot + (Math.random() * 5 | 0))); this.spawn(p, false); this.emit('spawn', p); }
    radio(p, text, prio) { if (p.isPlayer) return; if (this.t - this.lastRadio[p.team] < (prio ? 1.2 : 4)) return; this.lastRadio[p.team] = this.t; this.emit('radio', p, text); }
    step(dt) {
      this.t += dt; if (!this.over) { this.left -= dt; if (this.left <= 0 && !(this.ship && !this.ship.alive) || (this.ship ? this.ship.fall > WR.SHIP.FALL : Math.max(...this.score) >= this.o.goal)) { this.left = Math.max(0, this.left); this.over = true; this.emit('over'); } }
      const S = this.ship; if (S) { S.pose(this.t); if (S.alive && !this.over) { S.think(dt); S.fire(dt, false); } } if (this.o.sturm) this.stepStorm(dt);
      for (const p of this.planes) {
        if (!p.alive) { if (!p.isPlayer && p.respawn > 0 && (p.respawn -= dt) <= 0 && !this.over && !(p.team && S && !S.alive)) this.respawnPlane(p); if (!p.wreck) continue; }
        if (p.net && p.alive) { p.net.drive(p, dt); p.inCloud = WR.cloudAt(p.pos); if (p.dmg.hull <= 0) this.kill(p, 'shot'); else this.guns(p, dt); continue; } // Flugzeug eines Mitspielers
        if (p.alive && (!p.isPlayer || p.auto)) this.pilot(p, dt);
        p.inCloud = WR.cloudAt(p.pos);
        if (this.o.sturm) this.gusts(p); const n = Math.max(1, Math.ceil(dt / .012)); for (let i = 0; i < n; i++) p.step(dt / n);
        const g = WR.surfaceAt(p.pos.x, p.pos.z);
        if (p.pos.y < g + 1.6) { this.emit('crash', p, g > .5); if (p.alive) this.kill(p, 'crash'); p.wreck = false; continue; }
        if (S && p.alive && S.alive && S.inside(p.pos, 1.5)) { if (!p.team) { p.lastHitBy = S; p.lastHitT = this.t; } this.emit('crash', p, true); this.kill(p, 'crash'); p.wreck = false; continue; }
        if (p.wreck) { p.wreck -= dt; if (p.wreck <= 0) { this.emit('explode', p); p.wreck = false; } continue; }
        if (p.dmg.hull <= 0) { this.kill(p, 'shot'); continue; }
        this.guns(p, dt);
      }
      // Zusammenstöße
      for (let i = 0; i < 10; i++) for (let j = i + 1; j < 10; j++) { const p = this.planes[i], q = this.planes[j]; if (p.alive && q.alive && !p.net && !q.net && p.pos.distanceToSquared(q.pos) < 30 && this.t > 4) this.ram(p, q); }
      this.stepBullets(dt); this.stepChutes(dt);
    }
    ram(p, q) { if (p.team !== q.team) { p.lastHitBy = q; q.lastHitBy = p; p.lastHitT = q.lastHitT = this.t; } this.kill(p, 'ram'); this.kill(q, 'ram'); }
    strike(p, part, amount, by) { p.damage(part, amount * p.hurt * (by === this.ship && by && !p.isPlayer ? .65 : 1), by, this.t); if (by) (p.hitters ||= new Map).set(by, this.t); }
    // Treffer eines Geschosses; beim Mitspieler wird daraus eine Meldung an den Gastgeber
    land(p, part, amount, at, x) { this.strike(p, part, amount, x.by); this.emit('hit', p, part, at, x); }
    // Treffer am Luftschiff: x.part = Teil oder null (Panzer, richtet nichts an)
    landShip(part, amount, at, x) { if (part) this.ship.damage(part, amount * (x.by.isPlayer ? 1 : .15), x.by); this.emit('shiphit', part, at, x); }
    // ---------- Gewitter ----------
    /** Böen: überall leicht, in und unter Wolken kräftig */
    gusts(p) { const t = this.t, k = 1 + 1.6 * p.inCloud, x = p.pos.x / 420, z = p.pos.z / 420; (p.gust ||= new V3).set(WR.noise(x + t * .35, z), .15 + WR.noise(x - 40, z + t * .5) * 1.5, WR.noise(z + 90, x - t * .3)).multiplyScalar(6.5 * k); p.gustR = WR.noise(t * .9 + p.slot * 7, x) * 1.9 * k; }
    stepStorm(dt) {
      for (const p of this.planes) {
        if (!p.alive) { p.charge = 0; continue; } p.charge = clamp(p.charge + (p.inCloud > .4 ? dt / 9 : -dt / 3), 0, 1); if (p.charge < 1) continue; p.charge = 0;
        a.set(rand(-160, 160), rand(260, 420), rand(-160, 160)).add(p.pos); this.emit('bolt', a.clone(), p.pos.clone(), p); this.strike(p, 'hull', 13, null); this.strike(p, WR.pick(['wingL', 'wingR', 'tail', 'engine']), 12, null); p.heat = 1; p.jam = true;
      }
      if ((this.boltT -= dt) > 0) return; this.boltT = rand(4, 9); const men = this.planes.filter(p => p.isPlayer), o = (men.length ? pick(men) : this.planes[0]).pos, near = WR.CLOUDS.filter(c => Math.hypot(c.x - o.x, c.z - o.z) < 4200); if (!near.length) return; const c = pick(near); a.set(c.x + rand(-.4, .4) * c.rx, c.y - c.ry * .3, c.z + rand(-.4, .4) * c.rz); b.set(a.x + rand(-260, 260), 0, a.z + rand(-260, 260)); b.y = WR.surfaceAt(b.x, b.z); this.emit('bolt', a.clone(), b.clone(), null);
    }
    pilot(p, dt) { p.assist = true; p.pilot.update(dt); if (p.isPlayer) p.ctl.fire = false; }
    guns(p, dt) {
      const g = p.spec.guns; p.shotT -= dt;
      if (p.net) p.jam = false; else if (p.ctl.fire && !p.jam) { p.heat += dt / 6; if (p.heat >= 1) { p.jam = true; this.emit('jam', p); } } else { p.heat = Math.max(0, p.heat - dt / 3); if (p.heat < .25) p.jam = false; }
      p.firing = p.ctl.fire && !p.jam; if (!p.firing) { p.shotT = Math.max(p.shotT, 0); return; }
      while (p.shotT <= 0) {
        p.shotT += 1 / g.rate; const k = p.gunIx++ % g.n; a.set(g.x[k], g.y, g.z).applyQuaternion(p.quat).add(p.pos);
        // Rohre auf 350 m zusammengeführt
        d.copy(p.pos).addScaledVector(p.fwd, 350).sub(a).normalize();
        if (p.assist && p.isPlayer && p.target && p.target.alive) { WR.lead(a, p.vel, g.v, p.target, l); l.sub(a).normalize(); const w = d.angleTo(l); if (w < .035) d.lerp(l, .6 * (1 - w / .035) + .1).normalize(); }
        const sp = .0028; d.x += rand(-sp, sp); d.y += rand(-sp, sp); d.z += rand(-sp, sp);
        const B = { pos: a.clone(), prev: a.clone(), vel: d.clone().multiplyScalar(g.v).add(p.vel), by: p, life: 1.25, dmg: g.dmg, tr: p.gunIx % 2 === 0, big: p.type === 'keiler', ghost: !!p.net }; this.bullets.push(B); this.emit('shot', p, B, k);
      }
    }
    stepBullets(dt) {
      const B = this.bullets; let w = 0;
      for (const x of B) {
        x.life -= dt; if (x.life <= 0) { this.emit('gone', x); continue; } x.prev.copy(x.pos); x.vel.y -= 9.81 * dt; x.pos.addScaledVector(x.vel, dt); let hit = false;
        for (const p of this.planes) {
          if (!p.alive || p.team === x.by.team) continue; const r = p.hitTest(x.prev, x.pos, x.by.isPlayer ? .75 : .55); if (!r) continue;
          a.copy(x.prev).lerp(x.pos, r.t); const fall = clamp(1.15 - .35 * (1.25 - x.life), .7, 1.1); if (!x.ghost) this.land(p, r.part, x.dmg * fall, a, x); hit = true; break;
        }
        if (!hit && this.ship && !x.by.team && this.ship.alive) { const r = this.ship.hitTest(x.prev, x.pos); if (r) { hit = true; a.copy(x.prev).lerp(x.pos, r.t); if (!x.ghost) this.landShip(r.part, x.dmg, a.clone(), x); else this.emit('shiphit', null, a.clone(), x); } }
        if (!hit && x.pos.y < 900) { const g = WR.surfaceAt(x.pos.x, x.pos.z); if (x.pos.y < g) { hit = true; x.pos.y = g; this.emit('ground', x, g > .5); } }
        if (hit) this.emit('gone', x); else B[w++] = x;
      }
      B.length = w;
    }
    kill(p, how) {
      if (!p.alive) return; p.alive = false; p.deaths++; p.ctl.fire = false; p.firing = false; p.respawn = (how === 'bail' ? 5 : 8) + (this.ship && p.team ? 16 : 0); p.how = how;
      const by = p.lastHitBy && this.t - p.lastHitT < 18 ? p.lastHitBy : null; p.killer = by; const pts = how === 'bail' ? 50 : 100;
      if (!this.over) { if (by) { by.kills++; this.score[by.team] += pts; for (const [h, t] of p.hitters || []) if (h && h !== by && this.t - t < 25) h.assists++; } else this.score[1 - p.team] += 50; }
      p.hitters = null; p.wreck = how === 'shot' || how === 'bail' ? (how === 'shot' && Math.random() < .55 ? .05 : 14) : false; if (p.wreck) { p.dmg.engine = 0; p.fire = 30; p.assist = false; p.ctl.elev = rand(-.3, .3); p.ctl.ail = rand(-1, 1); p.ctl.rud = rand(-.5, .5); p.ctl.thr = 0; }
      if (how === 'ram') this.emit('explode', p); this.emit('kill', p, by, how); this.stats[how] = (this.stats[how] || 0) + 1;
      if (by && !by.isPlayer) this.radio(by, pick(['Treffer, der geht runter!', p.name + ' ist erledigt.', 'Abschuss bestätigt!']), 1);
    }
    bail(p) {
      if (!p.alive || p.pos.y - WR.surfaceAt(p.pos.x, p.pos.z) < 60) return false;
      p.crewed = false; const c = { pos: p.pos.clone().addScaledVector(p.up, 3), vel: p.vel.clone().multiplyScalar(.75).addScaledVector(p.up, 14), t: 0, open: 0, team: p.team, who: p, sway: rand(0, 6) }; this.chutes.push(c); p.saved++; this.kill(p, 'bail'); this.emit('bail', p, c); return c;
    }
    stepChutes(dt) {
      for (const c of this.chutes) {
        c.t += dt; if (c.t > 1) c.open = Math.min(1, c.open + dt * 1.4); const k = c.open * .9 + .02, v = c.vel.length(); if (!c.down) { c.vel.multiplyScalar(Math.max(0, 1 - k * v * .02 * dt * (1 + c.open * 8))); c.vel.y -= 9.81 * dt; if (c.open > .5) { c.vel.y = Math.max(c.vel.y, -7); c.vel.x = WR.damp(c.vel.x, 3, .6, dt); c.vel.z = WR.damp(c.vel.z, 1.5, .6, dt); } c.pos.addScaledVector(c.vel, dt); const g = WR.surfaceAt(c.pos.x, c.pos.z); if (c.pos.y < g + 1) { c.pos.y = g + 1; c.down = c.t; } }
      }
      this.chutes = this.chutes.filter(c => c.t < 90 && !(c.down && c.t - c.down > 12));
    }
    ask(me = this.player, aim = me.target) { // Funkspruch eines Spielers: Hilfe am Heck oder Ziel zuweisen
      if (aim && !aim.alive) aim = null; const chaser = this.planes.filter(e => e.alive && e.team !== me.team && WR.onTail(e, me)).sort((x, y) => x.pos.distanceTo(me.pos) - y.pos.distanceTo(me.pos))[0], t = chaser || aim; if (!t || !t.alive) return null;
      const mates = this.planes.filter(p => p.team === me.team && !p.isPlayer && p.alive).sort((x, y) => x.pos.distanceTo(t.pos) - y.pos.distanceTo(t.pos)).slice(0, 2);
      mates.forEach(m => m.pilot.order(t, 16)); if (mates[0]) { this.lastRadio[me.team] = -9; this.radio(mates[0], chaser ? 'Halt durch, ich hole ihn von deinem Heck!' : t.part ? 'Verstanden, wir nehmen uns den ' + t.name + ' vor.' : 'Verstanden, greife ' + t.name + ' an.', 1); } return { t, help: !!chaser, n: mates.length };
    }
  };
  // Sitzt e hinter p und zeigt auf ihn?
  WR.onTail = (e, p, range = 950) => { const dx = p.pos.x - e.pos.x, dy = p.pos.y - e.pos.y, dz = p.pos.z - e.pos.z, L = Math.hypot(dx, dy, dz); if (L > range || L < 1) return false; const n = (dx * e.fwd.x + dy * e.fwd.y + dz * e.fwd.z) / L, m = (dx * p.fwd.x + dy * p.fwd.y + dz * p.fwd.z) / L; return n > .9 && m > .15; };
}
