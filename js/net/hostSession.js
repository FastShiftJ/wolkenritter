// Sitzung des Gastgebers: rechnet das maßgebliche Gefecht, führt die Flugzeuge der Mitspieler nach und verteilt
// Lagemeldungen (etwa 10 je Sekunde) und Ereignisse. Mitspieler melden die Lage ihrer Maschine und stellen Anfragen;
// über Schaden, Abschüsse, Punkte, KI-Piloten und Wiedereinstieg entscheidet allein dieser Rechner.
import { cleanPaint, cleanType, packChute, packDamage, packPlane, packStats, packVec, unpackPlane } from './codec.js';
import { NetClock, Track } from './puppet.js';

const { WR } = globalThis;
const SEND = 0.1;                // Sekunden zwischen zwei Lagemeldungen
const URGENT = 0.045;            // schneller, wenn etwas passiert ist
const HIT_RANGE = 1700;          // weiter kommt kein Geschoss, Laufzeit der Meldungen eingerechnet
const RAM_RANGE = 320;
const REENTER = 1.5;             // so lange nach dem Verlust gibt es frühestens eine neue Maschine

/** Ein Mitspieler aus Sicht des Gastgebers; bewegt dessen Flugzeug im Gefecht. */
class Peer {
  constructor(session, id, plane) {
    this.session = session;
    this.id = id;
    this.plane = plane;
    this.clock = new NetClock();
    this.track = new Track();
    this.ammo = 10;
    this.seen = performance.now();
    plane.net = this;
  }

  receive([, t, gen, state, acts]) {
    this.seen = performance.now();
    if (!Number.isFinite(t)) return;
    this.clock.receive(t);
    const p = this.plane, fresh = gen === p.gen;
    const s = fresh && p.alive && unpackPlane(state);
    if (s) this.track.push(t, s);
    if (Array.isArray(acts)) for (const act of acts.slice(0, 200)) if (Array.isArray(act)) this.session.request(this, act, fresh);
  }

  /** Vom Gefecht je Schritt aufgerufen, solange die Maschine fliegt. */
  drive(p, dt) {
    if (!this.track.pose(p, this.clock.t ?? 0)) p.pos.addScaledVector(p.vel, dt);
    p.burn(dt);
  }
}

export class HostSession {
  /** links: [{ id, slot }] der Mitspieler. send(id, text) verschickt. */
  constructor(battle, links, send, scene = {}) {
    this.b = battle;
    this.sendText = send;
    this.scene = scene;
    this.peers = new Map();
    this.events = [];
    this.origin = null;
    this.sent = new Map();
    this.sinceSend = 0;
    this.seenT = 0;
    this._listen();
    for (const { id, slot } of links) this.peers.set(id, new Peer(this, id, battle.planes[slot]));
  }

  // ---------------------------------------------------------------- Teilnehmer

  /** Nimmt jemanden in das laufende Gefecht auf; dafür macht ein KI-Pilot Platz. */
  add(id, name, type, team, paint) {
    const { b } = this;
    if (b.over || this.peers.has(id)) return false;
    const plane = b.planes.find((p) => p.team === team && !p.isPlayer) || b.planes.find((p) => !p.isPlayer);
    if (!plane) return false;
    b.adopt(plane, name, cleanType(type), cleanPaint(paint));
    this._distribute();                       // die anderen erfahren es sofort, der Neue bekommt den Gesamtzustand
    this.peers.set(id, new Peer(this, id, plane));
    return true;
  }

  /** Ein KI-Pilot fliegt für jemanden weiter, der gegangen ist. */
  remove(id) {
    const peer = this.peers.get(id);
    if (!peer) return;
    this.peers.delete(id);
    peer.plane.net = null;
    this.b.release(peer.plane);
  }

  /** Vollständiger Zustand für einen Mitspieler, der gerade beitritt. */
  snapshot(id) {
    const { b } = this;
    const { level, time, goal, duel, schiff, sturm } = b.o, S = b.ship;
    return {
      scene: this.scene, options: { level, time, goal, duel, schiff, sturm }, you: this.peers.get(id).plane.slot, t: b.t, left: b.left, score: b.score,
      planes: b.planes.map((p) => [p.type, p.name, p.isPlayer ? 1 : 0, p.gen, p.alive ? 1 : 0, packPlane(p, this._spotted(p)), packDamage(p), packStats(p), p.paint || '']),
      ship: S ? { phase: S.phase, t2: S.t2, t3: S.t3, parts: S.pack() } : null,
      chutes: b.chutes.map(packChute),
    };
  }

  // ---------------------------------------------------------------- Anfragen der Mitspieler

  /** Prüft und erledigt eine Anfrage. fresh: Sie stammt aus dem laufenden Flug, nicht aus einem früheren. */
  request(peer, [type, ...q], fresh) {
    const { b } = this, p = peer.plane;
    if (type === 'hit') {
      // Geschosse fliegen auch nach dem Verlust der eigenen Maschine weiter
      const [slot, part, amount, off] = q, target = b.planes[slot];
      if (!target?.alive || target.team === p.team || !WR.PARTS.includes(part) || !(amount > 0) || !Array.isArray(off) || !off.every(Number.isFinite)) return;
      if (p.pos.distanceTo(target.pos) > HIT_RANGE || peer.ammo < 1) return;
      peer.ammo--;
      b.strike(target, part, Math.min(amount, p.spec.guns.dmg * 1.1), p);
      this.origin = peer;
      const [x, y, z] = off.map((v) => WR.clamp(v, -12, 12));
      b.emit('hit', target, part, target.pos.clone().add({ x, y, z }), { by: p });
      this.origin = null;
      return;
    }
    if (type === 'ship') {
      const [k, amount, off] = q, S = b.ship, part = S?.parts[k];
      if (!part?.alive || p.team !== 0 || !(amount > 0) || !Array.isArray(off) || !off.every(Number.isFinite)) return;
      if (p.pos.distanceTo(part.pos) > HIT_RANGE || peer.ammo < 1) return;
      peer.ammo--;
      this.origin = peer;
      const [x, y, z] = off.map((v) => WR.clamp(v, -12, 12));
      b.landShip(part, Math.min(amount, p.spec.guns.dmg * 1.1), part.pos.clone().add({ x, y, z }), { by: p });
      this.origin = null;
      return;
    }
    if (type === 'spawn') {
      if (p.alive || b.over || b.t - (peer.lostAt ?? -9) < REENTER) return;
      b.respawnPlane(p, cleanType(q[0]));
      return;
    }
    if (type === 'radio') {
      if (p.alive) { const aim = Number.isInteger(q[0]) ? b.unit(q[0]) : null; b.ask(p, !aim || aim.team === p.team || aim === b.ship ? null : aim); }
      return;
    }
    if (!fresh || !p.alive) return;
    // Für das Ende eines Flugs zählt die neueste gemeldete Lage, nicht die geglättete
    const { list } = peer.track;
    if (list.length && type !== 'break') { peer.track.pose(p, list[list.length - 1].t); p.ctl.fire = false; }
    if (type === 'crash') {
      this.origin = peer;
      b.emit('crash', p, WR.surfaceAt(p.pos.x, p.pos.z) > 0.5);
      this.origin = null;
      b.kill(p, 'crash');
      p.wreck = false;
    } else if (type === 'bail') b.bail(p);
    else if (type === 'break') {
      const k = q[0];
      if ((k !== 'wingL' && k !== 'wingR') || p.dmg[k] <= 0 || p.dmg[k] > 0.3) return;
      this.origin = peer;
      p.breakWing(k);
      this.origin = null;
    } else if (type === 'ram') {
      const other = b.planes[q[0]];
      if (other?.alive && other !== p && other.pos.distanceTo(p.pos) < RAM_RANGE) b.ram(p, other);
    }
  }

  // ---------------------------------------------------------------- Verteilung

  _listen() {
    const { b } = this;
    // skip: Wer das Ereignis selbst ausgelöst und schon gezeigt hat, bekommt es nicht noch einmal
    const push = (item, { skip = null, team = null, soon = false } = {}) => {
      if (!this.peers.size) return;
      this.events.push({ skip, team, item });
      if (soon) this.sinceSend = Math.max(this.sinceSend, SEND - URGENT);
    };
    b.on('hit', (p, part, at, x) => push(['hit', p.slot, part, x.by.slot, packVec(at.clone().sub(p.pos))], { skip: this.origin, soon: !!(p.net || x.by.net) }));
    b.on('break', (p, part) => push(['break', p.slot, part], { skip: this.origin?.plane === p ? this.origin : null, soon: true }));
    // Das eigene Wrack fällt beim Mitspieler auf dessen Rechner zu Ende
    b.on('explode', (p) => push(['explode', p.slot], { skip: p.wreck === false ? null : p.net, soon: true }));
    b.on('crash', (p) => push(['crash', p.slot, packVec(p.pos)], { skip: p.net, soon: true }));
    b.on('kill', (p, by, how) => {
      if (p.net) p.net.lostAt = b.t;
      const chute = how === 'bail' ? b.chutes.find((c) => c.who === p) : null;
      push(['kill', p.slot, by ? by.slot : -1, how, p.wreck || 0, [p.ctl.ail, p.ctl.elev, p.ctl.rud].map((v) => Math.round(v * 100) / 100), chute ? packChute(chute) : 0], { soon: true });
    });
    b.on('spawn', (p) => {
      if (p.net) { p.net.track.clear(); p.net.ammo = 10; }
      push(['spawn', p.slot, p.type, p.gen, packPlane(p)], { soon: true });
    });
    b.on('shiphit', (part, at, x) => { if (part) push(['ship', 'hit', part.i, x.by.slot, packVec(at.clone().sub(part.pos))], { skip: this.origin }); });
    b.on('part', (part, by) => push(['ship', 'part', part.i, by ? by.slot : -1], { soon: true }));
    b.on('phase', (n) => push(['ship', 'phase', n, n === 2 ? b.ship.t2 : b.ship.t3], { soon: true }));
    b.on('flak', (pos) => push(['flak', packVec(pos)], { soon: true }));
    b.on('bolt', (from, to, p) => push(['bolt', packVec(from), packVec(to), p ? p.slot : -1], { soon: true }));
    b.on('radio', (p, text) => push(['radio', p.slot, text], { team: p.team }));
    b.on('roster', (p) => push(['roster', p.slot, p.name, p.isPlayer ? 1 : 0, p.paint || ''], { soon: true }));
    b.on('over', () => push(['over'], { soon: true }));
  }

  /** Hat das gegnerische Team dieses Flugzeug gerade im Blick? */
  _spotted(p) {
    const m = this.b.seen[1 - p.team].get(p);
    return !!m && this.b.t - m.t < 0.6;
  }

  advance(dt) {
    const { b } = this;
    for (const p of this.peers.values()) {
      p.clock.advance(dt);
      const { rate } = p.plane.spec.guns;
      p.ammo = Math.min(rate * 1.6, p.ammo + rate * 1.15 * dt);
    }
    // Was ein Mitspieler sieht, melden auch seine Kameraden auf dem Radar
    if ((this.seenT -= dt) <= 0) {
      this.seenT = 0.25;
      for (const { plane: p } of this.peers.values()) {
        if (p.alive) for (const e of b.planes) if (e.alive && e.team !== p.team && e.pos.distanceTo(p.pos) < 5200 && WR.sees(p.pos, e.pos)) b.seen[p.team].set(e, { t: b.t, pos: e.pos.clone(), vel: e.vel.clone() });
      }
    }
    b.step(dt);
    this.sinceSend += dt;
    if (this.sinceSend >= SEND) this._distribute();
  }

  _distribute() {
    this.sinceSend = 0;
    const { b, events } = this;
    this.events = [];
    if (!this.peers.size) return;
    const news = (key, value) => {
      const s = JSON.stringify(value);
      if (this.sent.get(key) === s) return false;
      this.sent.set(key, s);
      return true;
    };
    const planes = [], damage = [], stats = [];
    for (const p of b.planes) {
      const lage = [p.slot, p.gen, ...packPlane(p, this._spotted(p))], schaden = [p.slot, p.gen, ...packDamage(p)], bilanz = [p.slot, ...packStats(p)];
      if ((p.alive || p.wreck || this.sent.get(`on${p.slot}`)) && news(`p${p.slot}`, lage)) planes.push(lage);
      this.sent.set(`on${p.slot}`, p.alive || !!p.wreck);
      if (news(`d${p.slot}`, schaden)) damage.push(schaden);
      if (news(`s${p.slot}`, bilanz)) stats.push(bilanz);
    }
    const lage = b.ship ? b.ship.pack() : 0, ship = lage && news('ship', lage) ? lage : 0;
    const table = [Math.ceil(b.left * 2) / 2, ...b.score];
    const shared = JSON.stringify([Math.round(b.t * 1000) / 1000, planes, damage, stats, news('table', table) ? table : 0, ship]).slice(1, -1);
    for (const p of this.peers.values()) {
      const own = events.filter((e) => e.skip !== p && (e.team === null || e.team === p.plane.team)).map((e) => e.item);
      this.sendText(p.id, `["u",${shared},${JSON.stringify(own)}]`);
    }
  }
}
