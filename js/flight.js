// Flugphysik. Körperachsen: Nase -Z, rechts +X, oben +Y. p = Rollen nach rechts, q = Nase hoch, r = Gieren nach rechts.
WR.TYPES = {
  segler: { id: 'segler', name: 'Mauersegler', role: 'Wendig', text: 'Leichter Doppeldecker. Kurvt jeden aus, verträgt wenig.',
    m: 2150, S: 20, b: 8.8, cd0: .036, k: .062, clMax: 1.55, aS: .285, vmax: 122, roll: 2.9, hp: 100, arm: 1, guns: { n: 4, rate: 26, dmg: 3.7, v: 800, x: [-.35, .35, -1.6, 1.6], y: .35, z: -3 }, bars: [.95, .5, .35, .55] },
  hecht: { id: 'hecht', name: 'Pfeilhecht', role: 'Schnell', text: 'Schlanker Tiefdecker. Zuschlagen, wegsteigen, wiederkommen.',
    m: 3300, S: 18, b: 9.6, cd0: .0215, k: .064, clMax: 1.45, aS: .27, vmax: 176, roll: 2.5, hp: 118, arm: 1, guns: { n: 4, rate: 24, dmg: 4.7, v: 860, x: [-2, 2, -2.4, 2.4], y: -.25, z: -1.4 }, bars: [.6, .97, .5, .7] },
  keiler: { id: 'keiler', name: 'Eisenkeiler', role: 'Stark gepanzert', text: 'Schwerer Brocken mit vier Kanonen. Träge, aber kaum kleinzukriegen.',
    m: 5000, S: 28, b: 12.6, cd0: .027, k: .058, clMax: 1.5, aS: .275, vmax: 146, roll: 1.75, hp: 150, arm: .62, guns: { n: 4, rate: 15, dmg: 10, v: 740, x: [-2.7, 2.7, -3.1, 3.1], y: -.5, z: -1.8 }, bars: [.35, .68, .97, .95] }
};
for (const t of Object.values(WR.TYPES)) t.P = .5 * 1.225 * t.vmax ** 3 * t.S * t.cd0; // Leistung aus der Höchstgeschwindigkeit
// Trefferzonen im Körpersystem [Mitte x,y,z, halbe Maße], Reihenfolge = Priorität
WR.ZONES = {
  segler: { engine: [0, 0, -2.8, .8, .8, .9], tail: [0, .3, 3.1, 1.6, .9, .9], wingL: [-2.6, .4, -.7, 1.9, 1, .9], wingR: [2.6, .4, -.7, 1.9, 1, .9], hull: [0, 0, 0, .7, .8, 3] },
  hecht: { engine: [0, 0, -3.2, .7, .7, 1.5], tail: [0, .4, 4.1, 1.8, 1, .9], wingL: [-2.8, -.2, -.3, 2.1, .4, 1.1], wingR: [2.8, -.2, -.3, 2.1, .4, 1.1], hull: [0, .1, .6, .7, .8, 3.2] },
  keiler: { engine: [0, 0, -3.5, 1, 1, 1.2], tail: [0, .5, 4.6, 2.5, 1.1, .9], wingL: [-3.9, -.2, -.5, 2.6, .7, 1.4], wingR: [3.9, -.2, -.5, 2.6, .7, 1.4], hull: [0, 0, .6, .9, 1.1, 3.6] }
};
WR.PARTS = ['wingL', 'wingR', 'engine', 'tail', 'hull'];
{
  const { clamp, smooth } = WR, V3 = THREE.Vector3, Q = THREE.Quaternion;
  const vb = new V3, f = new V3, tmp = new V3, dq = new Q, qi = new Q, up = new V3;
  const cl = (a, aS, m) => {
    const s = a < 0 ? -.85 : 1, x = Math.abs(a) / aS;
    if (x < 1) return s * m * (1.5 * x - .5 * x * x * x);
    const post = m * (1 - .48 * smooth(1, 1.45, x)), fl = Math.cos(Math.min(Math.abs(a), 1.57));
    return s * post * Math.min(1, fl * 1.35);
  };
  WR.Plane = class {
    constructor(type, team, slot) {
      this.slot = slot; this.team = team; this.pos = new V3; this.vel = new V3; this.quat = new Q; this.acc = new V3; this.fwd = new V3(0, 0, -1); this.up = new V3(0, 1, 0); this.right = new V3(1, 0, 0);
      this.ctl = { ail: 0, elev: 0, rud: 0, thr: .9, boost: false, fire: false }; this.gen = 0; this.set(type);
    }
    set(type) {
      this.type = type; this.spec = WR.TYPES[type]; this.dmg = { wingL: 1, wingR: 1, engine: 1, tail: 1, hull: 1 };
      this.qS = 1e5; this.vs = Math.sqrt(2 * this.spec.m * 9.81 / (1.15 * this.spec.S * this.spec.clMax)); this.p = this.q = this.r = 0; this.alpha = this.beta = 0; this.G = 1; this.stall = 0; this.V = 100; this.alive = true; this.crewed = true; this.fire = 0; this.heat = 0; this.jam = false; this.boost = 1;
      this.lastHitBy = null; this.lastHitT = -99; this.shotT = 0; this.gunIx = 0; this.assist = false; this.gen++; this.fuelTrail = 0; this.power = .9; this.broken = 0; this.hitDir = null; this.inCloud = 0; this.gust = null; this.gustR = 0;
    }
    place(x, y, z, heading, speed) {
      this.pos.set(x, y, z); this.quat.setFromAxisAngle(tmp.set(0, 1, 0), heading); this.axes(); this.qS = .6 * speed * speed * this.spec.S; this.vel.copy(this.fwd).multiplyScalar(speed); this.V = speed; this.acc.set(0, 0, 0);
    }
    axes() { this.fwd.set(0, 0, -1).applyQuaternion(this.quat); this.up.set(0, 1, 0).applyQuaternion(this.quat); this.right.set(1, 0, 0).applyQuaternion(this.quat); }
    // Anstellwinkel, der bei jetzigem Tempo n g bringt
    alphaFor(n) { const c = n * this.spec.m * 9.81 / Math.max(1, this.qS), s = this.spec, x = clamp(c / s.clMax, -1, 1); return s.aS * x / (1.5 - .5 * x * x) * (1 + .08 * x * x); }
    step(dt) {
      const s = this.spec, d = this.dmg, c = this.ctl, rho = 1.225 * Math.exp(-Math.max(0, this.pos.y) / 9500);
      qi.copy(this.quat).conjugate(); vb.copy(this.vel).applyQuaternion(qi);
      const V = Math.max(this.vel.length(), 1), qd = .5 * rho * V * V, qS = this.qS = qd * s.S; this.V = V;
      const al = this.alpha = Math.atan2(-vb.y, -vb.z), be = this.beta = Math.asin(clamp(vb.x / V, -1, 1));
      const eff = clamp(qd / 2200, .06, 1), hL = d.wingL, hR = d.wingR, tail = d.tail;
      // Flügel getrennt rechnen: beschädigte tragen weniger, reißen früher ab
      const arm = s.b * .25, dA = this.p * arm / Math.max(V, 25);
      const fL = hL > 0 ? .55 + .45 * hL : .3, fR = hR > 0 ? .55 + .45 * hR : .3, aSL = s.aS * (.84 + .16 * hL), aSR = s.aS * (.84 + .16 * hR);
      const cL = cl(al - dA, aSL, s.clMax) * fL, cR = cl(al + dA, aSR, s.clMax) * fR, CL = (cL + cR) / 2;
      const xs = Math.abs(al) / Math.min(aSL, aSR); this.stall = V < 12 ? 1 : smooth(.96, 1.12, xs);
      const dam = 2 - hL - hR, CD = s.cd0 + s.k * CL * CL + .018 * dam + .02 * (1 - d.hull) + .012 * (1 - this.power) + 1.5 * Math.sin(al) ** 2 * smooth(1, 1.3, xs) + .5 * be * be;
      const eng = d.engine <= 0 ? 0 : (.3 + .7 * d.engine) * (d.engine < .4 && Math.sin(performance.now() * .013 + this.slot * 9) + Math.sin(performance.now() * .031) > .9 ? .15 : 1);
      const want = c.thr * (c.boost && this.boost > 0 && !this.boostCut ? 1.22 : 1); this.power = WR.damp(this.power, want * eng, 2.5, dt);
      const T = s.P * this.power * Math.min(1, Math.exp(-(this.pos.y - 2600) / 7500)) / Math.max(V, 48);
      const L = qS * CL, D = qS * CD, Y = -qS * 1.1 * be;
      // Kräfte im Weltsystem
      const iv = 1 / V; tmp.copy(this.vel).multiplyScalar(iv);
      f.crossVectors(this.right, tmp); const fl = f.length() || 1; f.multiplyScalar(L / fl);
      f.addScaledVector(tmp, -D).addScaledVector(this.right, Y).addScaledVector(this.fwd, T).multiplyScalar(1 / s.m);
      this.G = WR.damp(this.G, f.dot(this.up) / 9.81, 12, dt);
      f.y -= 9.81; if (this.gust) f.add(this.gust); this.acc.lerp(f, 1 - Math.exp(-6 * dt));
      // Drehung: Ruder geben Anstellwinkel vor, die Maschine stabilisiert sich über die Luft
      const nMax = 8.2, aLim = Math.min(s.aS * (!this.assist ? 1.22 : this.isPlayer ? WR.lerp(1.16, .93, smooth(this.vs * 1.02, this.vs * 1.22, V)) : .93), Math.max(.02, this.alphaFor(nMax) * (qS * s.clMax / (s.m * 9.81) > nMax ? 1 : 9)));
      const trim = clamp(this.alphaFor(this.up.y), -.06, s.aS * .8), tf = tail > 0 ? .3 + .7 * tail : .1;
      const aCmd = c.elev >= 0 ? trim + c.elev * Math.max(0, aLim - trim) * tf : trim + c.elev * (.6 * aLim + trim) * tf;
      const Vq = Math.max(V, 28), qPath = f.dot(this.up) / Vq, rPath = f.dot(this.right) / Vq, stab = .35 + .65 * tf;
      let qd1 = ((aCmd - al) * 4.6 * stab + qPath - this.q) * 6.5 * eff - this.stall * 1.1 * (al > 0 ? 1 : -1);
      let rd = ((be + c.rud * .2 * tf) * 3.2 * stab + rPath - this.r) * 4 * eff;
      const hi = 1 - .45 * smooth(s.vmax * .95, s.vmax * 1.5, V), pMax = s.roll * clamp(V / (s.vmax * .55), .25, 1) * hi, au = (Math.min(1, .25 + hL) + Math.min(1, .25 + hR)) / 2 * (1 - .6 * this.stall);
      const lin = 3 * s.clMax / s.aS * dA, asym = (cL - cR) + (this.stall < .02 ? lin * Math.min(fL, fR) : lin * (1 - this.stall)), Ix = s.m * (s.b * .17) ** 2;
      let pd = (c.ail * pMax * au - this.p) * 5.5 * Math.max(eff, .25) + clamp(asym * qS * .5 * arm / Ix, -16, 16) - be * 1.4 * eff - .35 * this.power * (1 - eff);
      if (tail <= 0) { const t = performance.now() * .001 + this.slot; qd1 += Math.sin(t * 2.3) * .9 - .35; rd += Math.sin(t * 1.7) * .7; }
      if (this.stall > .1) { const j = this.stall * 3.2; qd1 += (Math.random() - .5) * j; pd += (Math.random() - .5) * j * 2.2; }
      if (this.gust) { pd += this.gustR * eff; qd1 += this.gustR * .22 * eff; }
      if (this.inCloud > .3) { pd += (Math.random() - .5) * 3; qd1 += (Math.random() - .5) * 1.1; }
      this.p = clamp(this.p + pd * dt, -5, 5); this.q = clamp(this.q + qd1 * dt, -2.5, 2.5); this.r = clamp(this.r + rd * dt, -2, 2);
      // angeschlagene Flügel brechen unter Last
      if (this.G > 5.6 && this.alive) { if (hL > 0 && hL < .22) this.breakWing('wingL'); else if (hR > 0 && hR < .22) this.breakWing('wingR'); }
      dq.set(this.q * dt / 2, -this.r * dt / 2, -this.p * dt / 2, 1); this.quat.multiply(dq).normalize(); this.axes();
      this.vel.addScaledVector(f, dt); this.pos.addScaledVector(this.vel, dt);
      // Notleistung, Waffenhitze, Brand
      if (c.boost && !this.boostCut && this.boost > 0) { this.boost -= dt / 11; if (this.boost <= 0) this.boostCut = true; } else { this.boost = Math.min(1, this.boost + dt / 18); if (this.boost > .3) this.boostCut = false; }
      this.burn(dt);
    }
    burn(dt) { const d = this.dmg; if (this.fire > 0) { this.fire -= dt; d.hull -= dt * .028; d.engine = Math.max(0, d.engine - dt * .02); } }
    breakWing(k) { this.dmg[k] = 0; this.broken |= k === 'wingL' ? 1 : 2; if (this.onBreak) this.onBreak(this, k); }
    // Trefferprüfung: Strecke a→b im Weltsystem, grow vergrößert die Zonen
    hitTest(a, b, grow) {
      tmp.copy(b).sub(a); const L2 = tmp.lengthSq(), t = clamp(f.copy(this.pos).sub(a).dot(tmp) / L2, 0, 1);
      f.copy(a).addScaledVector(tmp, t).sub(this.pos); const R = this.spec.b * .62 + grow; if (f.lengthSq() > R * R) return null;
      qi.copy(this.quat).conjugate(); const o = up.copy(a).sub(this.pos).applyQuaternion(qi), e = vb.copy(b).sub(this.pos).applyQuaternion(qi).sub(o); let best = null, bt = 2;
      for (const k in WR.ZONES[this.type]) {
        const z = WR.ZONES[this.type][k]; if ((k === 'wingL' && this.broken & 1) || (k === 'wingR' && this.broken & 2)) continue; let t0 = 0, t1 = 1, ok = true;
        for (let i = 0; i < 3; i++) {
          const oo = o.getComponent(i) - z[i], ee = e.getComponent(i), h = z[i + 3] + grow;
          if (Math.abs(ee) < 1e-6) { if (Math.abs(oo) > h) { ok = false; break; } continue; }
          let u = (-h - oo) / ee, v = (h - oo) / ee; if (u > v) { const w = u; u = v; v = w; } t0 = Math.max(t0, u); t1 = Math.min(t1, v); if (t0 > t1) { ok = false; break; }
        }
        if (ok && t0 < bt - 1e-4) { bt = t0; best = k; }
      }
      return best && { part: best, t: bt };
    }
    damage(part, amount, by, now) {
      const d = this.dmg, a = amount * this.spec.arm / this.spec.hp; if (!this.alive) return;
      if (part === 'hull') d.hull -= a * 1.15; else { const was = d[part]; d[part] = Math.max(0, was - a * 1.9); d.hull -= a * .5; if (was > 0 && d[part] === 0 && part.startsWith('wing')) this.breakWing(part); }
      if (part === 'engine' && d.engine < .35 && this.fire <= 0 && Math.random() < .12) this.fire = 9;
      if (by) { this.lastHitBy = by; this.lastHitT = now; }
    }
    health() { return Math.max(0, this.dmg.hull); }
  };
  // Lenkhilfe: legt den Auftrieb in Richtung Ziel. Nutzen KI und einfache Steuerung.
  const dir = new V3, a = new V3, ax = new V3;
  WR.steerTo = (pl, D, o = {}) => {
    const c = pl.ctl, s = pl.spec, dot = clamp(pl.fwd.dot(D), -1, 1), ang = Math.acos(dot);
    dir.copy(D).addScaledVector(pl.fwd, -dot); if (dir.lengthSq() < 1e-9) dir.copy(pl.up).multiplyScalar(1e-4); if (ang > .002) dir.normalize(); else dir.multiplyScalar(0);
    const maxG = o.g || 8, w = Math.min(ang * (o.gain || 2.6), maxG * 9.81 / Math.max(pl.V, 30));
    a.copy(dir).multiplyScalar(w * pl.V); ax.set(0, 1, 0).addScaledVector(pl.fwd, -pl.fwd.y); a.addScaledVector(ax, 9.81);
    const x = a.dot(pl.right), y = a.dot(pl.up), mag = Math.hypot(x, y), av = a.dot(ax); let n, re;
    // leicht unterhalb: drücken statt auf den Rücken rollen
    if (av < 0 && ang < (o.flat ? 1.4 : .3) && pl.up.y > 0 && mag * mag < (o.flat ? 9 : 2.5) * av * av) re = Math.atan2(pl.right.y, pl.up.y);
    else re = mag < .4 ? 0 : Math.atan2(x, y);
    c.ail = clamp(re * 2.4 - pl.p * .32, -1, 1);
    const align = Math.max(0, Math.cos(re)); n = y >= 0 ? mag / 9.81 * align : y / 9.81;
    const pe = D.dot(pl.up), ye = D.dot(pl.right);
    if (ang < .3) n += clamp(pe, -.12, .12) * 9; // Feinzielen
    n = clamp(n, o.flat ? -4.5 : -2.5, maxG);
    const trim = clamp(pl.alphaFor(pl.up.y), -.06, s.aS * .8), an = pl.alphaFor(n), lim = s.aS * .93;
    c.elev = an >= trim ? clamp((an - trim) / Math.max(.02, Math.min(lim, pl.alphaFor(8.2) || lim) - trim), 0, 1) : clamp((an - trim) / (.6 * lim + trim), -1, 0);
    c.rud = ang < .35 ? clamp(ye * 4.5, -1, 1) : 0;
    return ang;
  };
  // Vorhaltepunkt: wohin zielen, damit die Geschosse das Ziel treffen
  WR.lead = (from, vel, vBullet, tgt, out) => {
    let t = 0; const T = tgt.pos || tgt, tv = tgt.vel, ta = tgt.acc;
    for (let i = 0; i < 4; i++) {
      out.copy(T).addScaledVector(tv, t).addScaledVector(vel, -t); if (ta) out.addScaledVector(ta, .5 * t * t); out.y += 4.9 * t * t;
      t = out.distanceTo(from) / vBullet;
    }
    out.t = t; return out;
  };
}
