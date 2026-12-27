// Nachgeführte Flugzeuge: Netzuhr mit anpassungsfähigem Puffer und gekrümmte Überblendung zwischen zwei Lagemeldungen.
const { WR, THREE } = globalThis;
const { clamp, damp } = WR;
const REACH = 1;                 // so viele Sekunden fliegt ein Flugzeug ohne neue Meldung geradeaus weiter

/**
 * Schätzt die Zeit der Gegenstelle und läuft ihr mit einem kleinen Rückstand hinterher, damit immer zwei
 * Lagemeldungen zum Überblenden vorliegen. Unregelmäßige Leitungen (HTTP) vergrößern den Rückstand von selbst.
 */
export class NetClock {
  constructor() {
    this.t = null;
    this.latest = 0;
    this.since = 0;
    this.gap = 0.1;
    this.delay = 0.2;
  }

  receive(t) {
    if (this.t === null) this.t = t - this.delay;
    else if (this.since > 0) this.gap = Math.max(Math.min(this.since, 1.2), this.gap * 0.985);
    this.latest = Math.max(this.latest, t);
    this.since = 0;
  }

  advance(dt) {
    if (this.t === null) return 0;
    this.since += dt;
    this.delay = damp(this.delay, clamp(this.gap * 1.2 + 0.04, 0.14, 0.9), 1.5, dt);
    const err = this.latest + Math.min(this.since, this.gap) - this.delay - this.t;
    this.t = Math.abs(err) > 1.5 ? this.t + err : this.t + dt * (1 + clamp(err * 2, -0.7, 0.7));
    return this.t;
  }
}

/** Zeitreihe von Lagemeldungen eines Flugzeugs. */
export class Track {
  constructor() {
    this.list = [];
  }

  push(t, s) {
    const last = this.list[this.list.length - 1];
    if (last && t <= last.t) return;
    s.t = t;
    this.list.push(s);
    if (this.list.length > 40) this.list.shift();
  }

  clear() {
    this.list.length = 0;
  }

  /** Setzt p auf den Zustand zum Zeitpunkt t; false ohne Meldung. */
  pose(p, t) {
    const { list } = this;
    if (!list.length) return false;
    while (list.length > 2 && list[1].t <= t) list.shift();
    let a = list[0], b = list[1];
    if (b && b.t <= t) { a = b; b = null; }
    const { ctl } = p;
    if (b && t > a.t) {
      const h = b.t - a.t, k = (t - a.t) / h, k2 = k * k, k3 = k2 * k;
      if (a.pos.distanceTo(b.pos) > 60 + h * 320) p.pos.copy(b.pos);
      else {
        // Hermite-Kurve: Ort und Tempo stimmen an beiden Enden, dadurch fliegen Kurven rund
        p.pos.copy(a.pos).multiplyScalar(2 * k3 - 3 * k2 + 1).addScaledVector(a.vel, (k3 - 2 * k2 + k) * h)
          .addScaledVector(b.pos, 3 * k2 - 2 * k3).addScaledVector(b.vel, (k3 - k2) * h);
      }
      p.vel.copy(a.vel).lerp(b.vel, k);
      p.acc.copy(b.vel).sub(a.vel).multiplyScalar(1 / Math.max(h, 0.05)).clampLength(0, 90);
      p.quat.copy(a.quat).slerp(b.quat, k);
      for (const c of ['ail', 'elev', 'rud']) ctl[c] = a[c] + (b[c] - a[c]) * k;
      p.power = a.power + (b.power - a.power) * k;
    } else {
      p.pos.copy(a.pos).addScaledVector(a.vel, clamp(t - a.t, -0.3, REACH));
      p.vel.copy(a.vel);
      p.quat.copy(a.quat);
      for (const c of ['ail', 'elev', 'rud']) ctl[c] = a[c];
      p.power = a.power;
    }
    p.axes();
    p.V = Math.max(1, p.vel.length());
    p.G = a.G;
    p.stall = a.stall ? 0.5 : 0;
    ctl.fire = a.firing && t - a.t < 0.6;
    ctl.boost = a.boost;
    this.now = a;
    return true;
  }
}
