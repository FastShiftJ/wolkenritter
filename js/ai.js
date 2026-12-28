// KI-Pilot: nimmt wahr (keine Sicht durch Wolken), wählt ein Vorhaben, fliegt es über WR.steerTo.
{
  const V3 = THREE.Vector3, { clamp, rand, pick } = WR, D = new V3, L = new V3, T = new V3, H = new V3, UP = new V3(0, 1, 0);
  WR.Pilot = class {
    constructor(p, battle, skill) { this.p = p; this.b = battle; this.skill = skill; this.reset(); }
    reset() { this.mode = 'patrol'; this.modeT = 0; this.target = null; this.think = rand(0, .3); this.threat = null; this.orderT = 0; this.seed = rand(0, 99); this.cloud = null; this.burst = 0; this.rest = rand(0, .5); this.way = new V3(rand(-1500, 1500), rand(1200, 2000), rand(-1500, 1500)); this.jink = 1; this.bailT = 0; this.inside = 0; this.part = null; this.leg = 'in'; this.legT = 0; }
    order(t, s) { if (t.part) { this.part = t; this.orderT = s + 20; this.leg = 'in'; this.set('raid'); return; } this.target = t; this.orderT = s; this.set('attack'); }
    set(m) { if (this.mode !== m) { this.mode = m; this.modeT = 0; } }
    perceive() {
      const p = this.p, seen = this.b.seen[p.team], now = this.b.t; this.threat = null; let td = 1e9;
      for (const e of this.b.planes) {
        if (e.team === p.team || !e.alive) { if (e.team !== p.team) seen.delete(e); continue; }
        const d = p.pos.distanceTo(e.pos); if (d > (this.b.o.sturm ? 3600 : 5200)) continue;
        const cos = H.copy(e.pos).sub(p.pos).dot(p.fwd) / d; if (cos < -.55 && d > 500 && Math.random() > .25 + this.skill * .4) continue; // toter Winkel
        if (d > 150 && !WR.sees(p.pos, e.pos)) continue;
        seen.set(e, { t: now, pos: e.pos.clone(), vel: e.vel.clone() });
        if (d < td && WR.onTail(e, p, 520 + this.skill * 420)) { td = d; this.threat = e; }
      }
    }
    choose() {
      const p = this.p, b = this.b, seen = b.seen[p.team], now = b.t; let best = null, bs = -1e9, why = null;
      for (const [e, m] of seen) {
        if (!e.alive || now - m.t > 9) { seen.delete(e); continue; }
        const d = p.pos.distanceTo(m.pos), cos = H.copy(m.pos).sub(p.pos).dot(p.fwd) / Math.max(d, 1); let s = -d / 900 + cos * 1.6 + (1 - e.dmg.hull) * 1.2; if (e === this.target) s += .9;
        for (const q of b.planes) if (q !== p && q.team === p.team && q.alive) { if (q.pilot.target === e && !q.isPlayer) s -= .75; if (d < 2600 && WR.onTail(e, q, 900)) { s += 2.4; if (s > bs) why = q; } } // Kameraden in Not zuerst
        if (e.isPlayer) s -= .35 * (1 - this.skill); if (s > bs) { bs = s; best = e; if (why && !WR.onTail(e, why, 900)) why = null; }
      }
      if (best !== this.target && why && best) b.radio(p, why.isPlayer ? (b.humans > 1 ? why.name + ', einer an deinem Heck! Ich komme.' : 'Einer an deinem Heck! Ich komme.') : why.name + ', dreh weg, ich übernehme!', 1);
      this.target = best;
    }
    findCloud(max) { const p = this.p; let best = null, bs = max; for (const c of WR.CLOUDS) { D.set(c.x, c.y, c.z).sub(p.pos); const d = D.length() - c.rx * .7, s = d + (1 - D.normalize().dot(p.fwd)) * 500; if (s < bs) { bs = s; best = c; } } return best; }
    /** Anflug auf ein Teil des Luftschiffs: schießen, abdrehen, Abstand holen, wieder anfliegen */
    pickPart() { const p = this.p, S = this.b.ship; let best = null, bs = 1e9; for (const x of S.parts) { if (!x.alive) continue; const s = x.pos.distanceTo(p.pos) * (1.25 - .5 * H.copy(p.pos).sub(x.pos).normalize().dot(x.out)) * (x.kind === 'turm' ? 1.5 : 1) * rand(.7, 1.3); if (s < bs) { bs = s; best = x; } } return best; }
    raid(dt) {
      const p = this.p, c = p.ctl; if (!this.part || !this.part.alive) this.part = this.pickPart(); const x = this.part; if (!x) { this.set('patrol'); D.copy(p.fwd); return false; } this.legT += dt; const d = x.pos.distanceTo(p.pos);
      if (this.leg === 'in') {
        const side = H.copy(p.pos).sub(x.pos).normalize().dot(x.out); if (d > 900 || side < .1) D.copy(x.pos).addScaledVector(x.out, side < .1 ? 520 : 260).sub(p.pos).normalize(); else { WR.lead(p.pos, p.vel, p.spec.guns.v, x, D); const off = d * ((1 - this.skill) * .012 + .003), t = this.b.t + this.seed; D.x += Math.sin(t * 1.3) * off; D.y += Math.sin(t * 1.7) * off; D.sub(p.pos).normalize(); }
        if (d < 230 || this.legT > 26) { this.leg = 'out'; this.legT = 0; this.jink = Math.random() < .5 ? -1 : 1; } c.boost = d > 1100; return d < 800 && side > .05 && p.fwd.angleTo(D) < .02 + 5 / d;
      }
      D.copy(p.fwd).setY(0).normalize().multiplyScalar(.7).addScaledVector(x.out, 1).addScaledVector(p.right, .3 * this.jink); D.y += .12; D.normalize(); c.boost = true; if (d > 950 || this.legT > 11) { this.leg = 'in'; this.legT = 0; if (Math.random() < .5 && this.orderT <= 0) this.part = null; } return false;
    }
    decide() {
      const p = this.p, b = this.b, d = p.dmg, hurt = Math.min(d.hull, d.engine + .1, d.tail + .1, d.wingL + .15, d.wingR + .15); this.perceive();
      // Aussteigen, wenn die Maschine verloren ist
      const lost = d.engine <= 0 && p.pos.y < 700 || d.tail <= 0 || p.broken || d.hull < .07; this.bailT = lost ? this.bailT + .2 : 0; if (this.bailT > 1.8 + this.seed % 3 && b.bail(p)) return;
      if (this.threat && this.mode !== 'cloud') {
        const recent = b.t - p.lastHitT < 2, c = (hurt < .65 || recent || Math.random() < .08) && !(b.o.sturm && Math.random() < .6) && this.findCloud(1300);
        if (c && Math.random() < .25 + this.skill * .3) { this.cloud = c; this.inside = 0; this.set('cloud'); b.radio(p, pick(['Tauche in die Wolke ab.', 'Verschwinde in den Wolken!'])); }
        else if (this.mode !== 'evade' && (recent || p.pos.distanceTo(this.threat.pos) < 650)) { this.set('evade'); this.jink = Math.random() < .5 ? -1 : 1; this.move = pick(['break', 'break', 'scissor', 'spiral', 'climb']); b.radio(p, pick(['Habe einen am Heck!', 'Brauche Hilfe, ' + this.threat.name + ' klebt an mir!'])); }
        return;
      }
      if (this.mode === 'evade' && (!this.threat && this.modeT > 2.2 || this.modeT > 9)) this.set('patrol');
      if (this.mode === 'cloud') { if (this.modeT > 15 || this.inside > 2.5 + this.seed % 4) { this.set('patrol'); this.target = null; } else return; }
      if (this.mode === 'evade') return;
      if (this.mode === 'rest' && this.modeT < 7) return;
      if (hurt < .35 && this.mode !== 'attack' && Math.random() < .2) { const c = this.findCloud(2500); if (c) { this.cloud = c; this.inside = 0; this.set('cloud'); return; } }
      const S = b.ship; if (S && S.alive && !p.team && (this.mode === 'raid' ? this.orderT > 0 || this.modeT < 45 : p.slot % 5 !== 1 && Math.random() < .3)) { if (this.mode !== 'raid') { this.part = null; this.leg = 'in'; this.legT = 0; this.set('raid'); } return; }
      if (this.orderT <= 0 || !this.target || !this.target.alive) this.choose();
      if (this.target) { if (this.mode !== 'attack') this.set('attack'); if (p.V < p.spec.vmax * .38 && p.pos.distanceTo(this.target.pos) > 450) this.set('rest'); } else this.set('patrol');
    }
    update(dt) {
      const p = this.p, b = this.b, c = p.ctl, s = p.spec; this.modeT += dt; this.orderT -= dt; if ((this.think -= dt) <= 0) { this.think = .2; this.decide(); if (!p.alive) return; }
      c.boost = false; c.thr = 1; c.fire = false; let g = 5 + this.skill * 2.4, fire = false; const t = b.t + this.seed;
      const flat = H.copy(p.fwd).setY(0).normalize();
      if (this.mode === 'attack' && this.target) {
        const e = this.target, m = b.seen[p.team].get(e), fresh = m && b.t - m.t < .5;
        if (!m) { this.target = null; D.copy(p.fwd); } else {
          T.copy(m.pos).addScaledVector(m.vel, b.t - m.t); const d = T.distanceTo(p.pos), rel = p.vel.dot(L.copy(T).sub(p.pos).normalize()) - m.vel.dot(L), tail = L.dot(e.fwd);
          WR.lead(p.pos, p.vel, s.guns.v, { pos: T, vel: m.vel, acc: fresh ? e.acc : null }, D);
          const err = (1 - this.skill) * .017 + .003, off = d * err; D.x += Math.sin(t * 1.3) * off; D.y += Math.sin(t * 1.7 + 2) * off; D.z += Math.cos(t * 1.1) * off;
          if (d > 900) D.copy(T).addScaledVector(m.vel, Math.min(2.5, d / 500));
          else if (d < 380 && rel > 25 && tail > .2) { D.y += Math.min(160, rel * 2.2); c.thr = .25; } // Yo-Yo statt Überschießen
          else if (d < 260 && rel > 5 && tail > .5) c.thr = .5;
          else if (rel < 0 && d > 500) c.boost = p.boost > .4;
          D.sub(p.pos).normalize(); const aim = p.fwd.angleTo(D); 
          if (d < 180 && tail < -.3) { D.copy(p.fwd).addScaledVector(p.right, .35 * this.jink).addScaledVector(p.up, .25).normalize(); } // frontal: ausweichen
          if (fresh && d < 420 + this.skill * 330 && aim < .02 + 6 / d) fire = true;
          if (fire) for (const q of b.planes) if (q !== p && q.team === p.team && q.alive) { L.copy(q.pos).sub(p.pos); const z = L.dot(p.fwd); if (z > 0 && z < d && L.addScaledVector(p.fwd, -z).length() < 14) fire = false; }
        }
      } else if (this.mode === 'raid') { fire = this.raid(dt); g = 6.2;
      } else if (this.mode === 'evade') {
        const e = this.threat; L.copy(p.right).setY(0).normalize();
        if (this.move === 'scissor') { if (Math.floor(this.modeT / 1.7) % 2) L.negate(); c.thr = .55; D.copy(p.fwd).multiplyScalar(.4).addScaledVector(L, this.jink); D.y += .1; }
        else if (this.move === 'spiral') { D.copy(p.fwd).setY(0).normalize().addScaledVector(L, 1.1 * this.jink); D.y = p.pos.y > 800 ? -.55 : .1; }
        else if (this.move === 'climb') { D.copy(p.fwd).multiplyScalar(.7).addScaledVector(L, .5 * this.jink); D.y += .75; c.boost = true; }
        else { if (e) { const side = Math.sign(H.copy(e.pos).sub(p.pos).dot(p.right)) || 1; if (this.modeT < .4) this.jink = side; } D.copy(p.fwd).multiplyScalar(.25).addScaledVector(L, this.jink); D.y += .12; c.boost = true; }
        g = 5.6 + this.skill * 2.4; if (p.V < 55) D.y -= .5; D.normalize();
      } else if (this.mode === 'cloud' && this.cloud) {
        const k = this.cloud; c.boost = p.inCloud < .2;
        if (p.charge > .5 + this.skill * .2) this.inside = 99; // Gewitterwolke lädt sich auf
        if (p.inCloud > .45) { this.inside += dt; const w = t * .22; D.set(k.x + Math.sin(w) * k.rx * .45, k.y + k.ry * .1, k.z + Math.cos(w) * k.rz * .45).sub(p.pos).normalize(); g = 4.5; c.thr = .8; } // in der Wolke kreisen
        else D.set(k.x, k.y, k.z).sub(p.pos).normalize();
      } else if (this.mode === 'rest') { D.copy(p.fwd).setY(0).normalize(); D.y = p.pos.y > 900 ? -.18 : .05; c.boost = true; g = 3; D.normalize(); }
      else { if (b.ship && b.ship.alive && p.pos.distanceTo(this.way) < 700) this.way.copy(b.ship.pos).add(L.set(rand(-700, 700), rand(80, 420), rand(-700, 700)));
        // Patrouille Richtung letzter Feindmeldung oder Kampfmitte
        if (p.pos.distanceTo(this.way) < 500 || this.modeT > 25) { this.way.set(rand(-2600, 2600), rand(1100, 2100), rand(-2600, 2600)); this.modeT = 0; }
        D.copy(this.way).sub(p.pos).normalize(); g = 4;
      }
      // Ring um das Kampfgebiet
      const r = Math.hypot(p.pos.x, p.pos.z); if (r > WR.ARENA - 700) { D.set(-p.pos.x / r, 0, -p.pos.z / r); D.y = (1500 - p.pos.y) / 3000; D.normalize(); fire = false; }
      if (p.pos.y > 3800) D.y = Math.min(D.y, -.1);
      if (b.o.sturm && p.charge > .3 + this.skill * .2 && p.pos.y > 700) { D.copy(flat).setY(-.3).normalize(); c.boost = true; } // raus aus der geladenen Wolke
      // Zusammenstöße vermeiden
      for (const q of b.planes) if (q !== p && q.alive) { L.copy(q.pos).sub(p.pos); const d = L.length(); if (d > 260) continue; T.copy(q.vel).sub(p.vel); const tc = clamp(-L.dot(T) / Math.max(1, T.lengthSq()), 0, 1.6); L.addScaledVector(T, tc); const miss = L.length(); if (miss < 16 && (tc > 0 || d < 30)) { L.multiplyScalar(-1 / Math.max(miss, .1)); if (miss < 1) L.copy(p.up); D.addScaledVector(L, 1.1).normalize(); if (q.team === p.team) fire = false; } }
      // Boden: Ausleitradius gegen Gelände in Flugrichtung prüfen
      const vy = p.vel.y, gam = Math.asin(clamp(-vy / p.V, -1, 1)), rad = p.V * p.V / (9.81 * 4.2), need = gam > 0 ? rad * (1 - Math.cos(gam)) + p.V * .9 * Math.sin(gam) : 0; let floor = 0;
      for (const k of [0, 1.2, 2.5, 4, 6]) floor = Math.max(floor, WR.surfaceAt(p.pos.x + p.vel.x * k, p.pos.z + p.vel.z * k) - Math.max(0, vy) * k * .8);
      const free = p.pos.y - floor - need; if (free < 110) { const u = clamp((150 - free) / 110, .25, 1.3); flat.copy(p.fwd).setY(0).normalize(); D.copy(flat); D.y = u; D.normalize(); g = 8; fire = fire && free > 60; c.boost = true; c.thr = 1; }
      if (b.ship && b.ship.phase < 3 && b.ship.steer(p, D) > .5) { fire = fire && this.mode === 'raid'; g = 8; }
      if (p.V < 42) { D.y = Math.min(D.y, -.1); D.normalize(); }
      WR.steerTo(p, D, { g });
      // Feuerstöße
      if (fire) { this.rest -= dt; if (this.rest <= 0) { c.fire = true; this.burst += dt; if (this.burst > .7 + this.skill * .7) { this.burst = 0; this.rest = .25 + (1 - this.skill) * .9; } } } else { this.burst = 0; this.rest = Math.min(this.rest, .05 + (1 - this.skill) * .5); }
    }
  };
}
