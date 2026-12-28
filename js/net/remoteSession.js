// Sitzung eines Mitspielers: Die eigene Maschine fliegt und schießt sofort auf diesem Rechner. Alles andere
// – KI-Piloten, Mitspieler, Schaden, Punkte – kommt vom Gastgeber und wird leicht verzögert flüssig nachgeführt.
import { applyDamage, applyStats, packPlane, packVec, unpackChute, unpackPlane } from './codec.js';
import { NetClock, Track } from './puppet.js';

const { WR, THREE } = globalThis;
const SEND = 0.1;
const URGENT = 0.045;
const RETRY = 1.2;               // Sekunden, nach denen eine unbeantwortete Anfrage wiederholt werden darf

class RemoteBattle extends WR.Battle {
  constructor(snap) {
    const people = snap.planes.map(([type, name, human, , , , , , paint], slot) => ({ slot, name, type, human, paint })).filter((h) => h.human);
    super({ ...snap.options, people, me: snap.you });
    this.acts = [];
    this.urgent = false;
    this.queue = [];
    this.asked = {};
    this.clock = new NetClock();
    this.clock.receive(snap.t);
    this.t = this.clock.t;
    this.left = snap.left;
    this.score = [...snap.score];
    this.seenT = 0;
    snap.planes.forEach(([type, name, , gen, alive, state, damage, stats], slot) => {
      const p = this.planes[slot], s = unpackPlane(state);
      p.set(type);
      p.gen = gen;
      p.name = name;
      this._place(p, s);
      applyDamage(p, damage);
      applyStats(p, stats);
      p.alive = !!alive;
      p.wreck = !p.alive && s.wreck ? 14 : false;
      p.crewed = s.crewed;
      if (p === this.player) return;
      p.track = new Track();
      p.track.push(snap.t, s);
      p.net = p.track;                                   // nachgeführt: Geschosse nur zum Ansehen
    });
    this.chutes = snap.chutes.map((c) => unpackChute(c, this.planes));
    if (this.ship && snap.ship) {
      const { parts, ...rest } = snap.ship;
      this.ship.unpack(parts);
      Object.assign(this.ship, rest);
      this.ship.pose(this.t);
    }
  }

  _place(p, s) {
    p.pos.copy(s.pos);
    p.vel.copy(s.vel);
    p.quat.copy(s.quat);
    p.acc.set(0, 0, 0);
    p.axes();
    p.V = Math.max(1, p.vel.length());
    p.qS = 0.6 * p.V * p.V * p.spec.S;
    p.power = s.power;
    p.ctl.fire = p.ctl.boost = false;
  }

  // ---------------------------------------------------------------- Meldungen an den Gastgeber

  tell(type, ...data) {
    this.acts.push([type, ...data]);
    this.urgent = true;
  }

  /** Anfrage, die bis zur Antwort nicht in jedem Bild neu gestellt wird. */
  _once(type, ...data) {
    if (this.asked[type] > this.time) return;
    this.asked[type] = this.time + RETRY;
    this.tell(type, ...data);
  }

  wantSpawn(type) {
    this._once('spawn', type);
  }

  bail(p) {
    if (p !== this.player || !p.alive || p.down || p.pos.y - WR.surfaceAt(p.pos.x, p.pos.z) < 60) return false;
    this._once('bail');
    return true;
  }

  ask(me = this.player, aim = me.target) {
    const by = (t) => (x, y) => x.pos.distanceTo(t.pos) - y.pos.distanceTo(t.pos);
    const chaser = this.planes.filter((e) => e.alive && e.team !== me.team && WR.onTail(e, me)).sort(by(me))[0], t = chaser || aim;
    if (!t?.alive) return null;
    this.tell('radio', t.slot);
    return { t, help: !!chaser, n: Math.min(2, this.planes.filter((p) => p.team === me.team && !p.isPlayer && p.alive).length) };
  }

  /** Eigener Treffer: sofort zeigen, über den Schaden entscheidet der Gastgeber. */
  land(p, part, amount, at, x) {
    this.tell('hit', p.slot, part, Math.round(amount * 100) / 100, packVec(at.clone().sub(p.pos)));
    this.emit('hit', p, part, at, x);
  }

  landShip(part, amount, at, x) {
    if (part) this.tell('ship', part.i, Math.round(amount * 100) / 100, packVec(at.clone().sub(part.pos)));
    this.emit('shiphit', part, at, x);
  }

  radio() {}

  kill() {}

  respawnPlane() {}

  // ---------------------------------------------------------------- Zustand vom Gastgeber

  receive([, t, planes, damage, stats, table, ship, events]) {
    if (ship && this.ship) this.ship.unpack(ship);
    this.clock.receive(t);
    for (const [slot, gen, ...state] of planes) {
      const p = this.planes[slot], s = unpackPlane(state);
      if (!p || !s) continue;
      p.spotted = s.seen;
      if (p !== this.player && gen >= p.gen) p.track.push(t, Object.assign(s, { gen }));
    }
    for (const d of damage) this._damage(this.planes[d[0]], d);
    for (const [slot, ...s] of stats) applyStats(this.planes[slot], s);
    if (table) [this.left, ...this.score] = table;
    for (const e of events) this.queue.push({ t, e });
  }

  /** Schadensstand; kommt er vor dem Wiedereinstieg an, zu dem er gehört, wartet er auf ihn. */
  _damage(p, d) {
    p.news = d;
    if (d[1] === p.gen && p.alive) applyDamage(p, d.slice(2));
  }

  _apply([type, slot, ...q]) {
    if (type === 'flak') { this.emit('flak', new THREE.Vector3(...slot)); return; }
    if (type === 'bolt') { this.emit('bolt', new THREE.Vector3(...slot), new THREE.Vector3(...q[0]), this.planes[q[1]] || null); return; }
    if (type === 'ship') { this._ship(slot, ...q); return; }
    const p = this.planes[slot], me = this.player;
    switch (type) {
      case 'hit': {
        const [part, by, off] = q;
        const at = p.pos.clone().add(new THREE.Vector3(...off));
        if (this.planes[by] === me && p === me) return;
        this.emit('hit', p, part, at, { by: this.unit(by) || p });
        break;
      }
      case 'break':
        p.dmg[q[0]] = 0;
        p.broken |= q[0] === 'wingL' ? 1 : 2;
        this.emit('break', p, q[0]);
        break;
      case 'explode':
        this.emit('explode', p);
        p.wreck = false;
        break;
      case 'crash':
        p.pos.set(...q[0]);
        this.emit('crash', p, WR.surfaceAt(p.pos.x, p.pos.z) > 0.5);
        if (!p.alive) p.wreck = false;
        break;
      case 'kill': {
        const [by, how, wreck, ctl, chute] = q;
        p.alive = false;
        p.ctl.fire = p.firing = p.auto = false;
        p.how = how;
        p.killer = this.unit(by);
        p.wreck = p.down ? false : wreck || false;
        if (p.wreck) {
          p.dmg.engine = 0;
          p.fire = 30;
          p.assist = false;
          [p.ctl.ail, p.ctl.elev, p.ctl.rud] = ctl;
          p.ctl.thr = 0;
        }
        if (chute) { p.crewed = false; this.chutes.push(unpackChute(chute, this.planes)); }
        this.emit('kill', p, p.killer, how);
        break;
      }
      case 'spawn': {
        const [kind, gen, state] = q, s = unpackPlane(state);
        p.set(kind);
        p.gen = gen;
        p.wreck = p.down = false;
        this._place(p, s);
        if (p.news?.[1] === gen) applyDamage(p, p.news.slice(2));
        this.asked = {};
        if (p.track) p.track.list = p.track.list.filter((x) => x.gen === gen);
        this.emit('spawn', p);
        break;
      }
      case 'radio': this.emit('radio', p, q[0]); break;
      case 'roster':
        p.name = q[0];
        p.isPlayer = !!q[1];
        p.paint = q[2] || '';
        this.emit('roster', p);
        break;
      case 'over':
        this.over = true;
        this.emit('over');
        break;
      default:
    }
  }

  /** Ereignisse am Luftschiff */
  _ship(what, k, x, off) {
    const S = this.ship;
    if (!S) return;
    if (what === 'hit') this.emit('shiphit', S.parts[k], S.parts[k].pos.clone().add(new THREE.Vector3(...off)), { by: this.unit(x) || S });
    else if (what === 'part') { S.parts[k].hp = 0; this.emit('part', S.parts[k], this.unit(x)); }
    else if (what === 'phase' && k > S.phase) S.enter(k, x);
  }

  // ---------------------------------------------------------------- Ein Schritt

  step(dt) {
    this.time = (this.time || 0) + dt;
    this.t = Math.max(this.t, this.clock.advance(dt));
    if (!this.over) this.left = Math.max(0, this.left - dt);
    if (this.ship) { this.ship.pose(this.t); if (this.ship.alive && !this.over) this.ship.fire(dt, true); }
    for (const p of this.planes) {
      if (p === this.player) { this._own(p, dt); continue; }
      if (!p.alive && !p.wreck) continue;
      p.track.pose(p, this.t);
      p.inCloud = WR.cloudAt(p.pos);
      if (p.alive) this.guns(p, dt);
      else if (p.track.now && !p.track.now.wreck && p.track.now.t > (p.wreckT ??= this.t) + 0.3) p.wreck = false;
      if (p.alive) p.wreckT = undefined;
    }
    if ((this.seenT -= dt) <= 0) {
      this.seenT = 0.2;
      for (const e of this.planes) {
        if (e.team === this.player.team) continue;
        if (!e.alive) this.seen[1 - e.team].delete(e);
        else if (e.spotted) this.seen[1 - e.team].set(e, { t: this.t, pos: e.pos.clone(), vel: e.vel.clone() });
      }
    }
    this.stepBullets(dt);
    this.stepChutes(dt);
    while (this.queue.length && this.queue[0].t <= this.t) this._apply(this.queue.shift().e);
  }

  _own(p, dt) {
    if ((!p.alive && !p.wreck) || p.down) return;
    if (p.alive && p.auto) this.pilot(p, dt);
    p.inCloud = WR.cloudAt(p.pos);
    if (this.o.sturm) { this.gusts(p); p.charge = p.alive ? WR.clamp(p.charge + (p.inCloud > 0.4 ? dt / 9 : -dt / 3), 0, 1) : 0; }
    const n = Math.max(1, Math.ceil(dt / 0.012));
    for (let i = 0; i < n; i++) p.step(dt / n);
    const g = WR.surfaceAt(p.pos.x, p.pos.z);
    if (p.pos.y < g + 1.6 || (p.alive && this.ship?.alive && this.ship.inside(p.pos, 1.5))) {
      this.emit('crash', p, p.pos.y >= g + 1.6 || g > 0.5);
      if (p.alive) {
        // Aufschlag gleich zeigen; das Ende des Flugs bestätigt der Gastgeber
        p.down = true;
        p.firing = false;
        this.tell('crash');
      } else p.wreck = false;
      return;
    }
    if (!p.alive) {
      p.wreck -= dt;
      if (p.wreck <= 0) { this.emit('explode', p); p.wreck = false; }
      return;
    }
    this.guns(p, dt);
    for (const q of this.planes) if (q !== p && q.alive && p.pos.distanceToSquared(q.pos) < 30) this._once('ram', q.slot);
  }
}

export class RemoteSession {
  /** send(msg) verschickt eine Nachricht an den Gastgeber. */
  constructor(snap, send) {
    this.b = new RemoteBattle(snap);
    this.send = send;
    this.scene = snap.scene;
    this.time = 0;
    this.sinceSend = 0;
    this.heard = performance.now();
    // Bricht ein Flügel unter Last, geschieht das auf dem eigenen Rechner
    this.b.player.onBreak = (p, k) => { this.b.emit('break', p, k); this.b.tell('break', k); };
  }

  /** Sekunden seit der letzten Nachricht des Gastgebers. */
  get silence() {
    return this.b.over ? 0 : (performance.now() - this.heard) / 1000;
  }

  receive(msg) {
    this.heard = performance.now();
    this.b.receive(msg);
  }

  advance(dt) {
    this.b.step(dt);
    this.time += dt;
    this.sinceSend += dt;
    if (this.sinceSend >= SEND || (this.b.urgent && this.sinceSend >= URGENT)) this._report();
  }

  /** Lage und Anfragen der eigenen Maschine an den Gastgeber. */
  _report() {
    this.sinceSend = 0;
    const { b } = this, p = b.player;
    b.urgent = false;
    // Auch ohne Maschine im Takt melden: Lücken würden den Zeitpuffer beim Gastgeber unnötig vergrößern
    this.send(['c', Math.round(this.time * 1000) / 1000, p.gen, p.alive ? packPlane(p) : 0, b.acts.splice(0)]);
  }
}
