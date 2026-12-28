// Gruppe: verbindet den Raum im Netz mit Lobby und Gefecht. Der Gastgeber verwaltet Teilnehmer, Vorgaben und Start,
// Mitspieler folgen ihm. Die Vorgaben eines Raums gelten nur für diesen und werden nicht gespeichert.
//   Mitspieler → Gastgeber: hi {v,name,type} · me {name,type,side} · in · out · c … (Lage)
//   Gastgeber → Mitspieler: lobby {players,options,running} · start Zustand · stop · no Text · u … (Lage)
import { Emitter } from '../core/emitter.js';
import { cleanName, cleanPaint, cleanType, worldMark } from './codec.js';
import { HostSession } from './hostSession.js';
import { RemoteSession } from './remoteSession.js';
import { ClientRoom, HostRoom } from './room.js';

const { WR } = globalThis;
const SILENT_PEER = 25;          // Sekunden ohne Lebenszeichen, nach denen ein Mitspieler als gegangen gilt
const SILENT_HOST = 20;
const VERSION_TEXT = 'Eure Spielversionen unterscheiden sich. Ladet beide die Seite neu und versucht es noch einmal.';

/** Ereignisse: change · start {session} · stop · notice {text} · lost {text, host} */
export class Party extends Emitter {
  constructor() {
    super();
    this._reset();
    this.error = '';
    this.lastCode = '';
  }

  _reset() {
    this.role = null;            // null | 'host' | 'client'
    this.busy = null;            // 'host' | 'join' während des Verbindungsaufbaus
    this.room = null;
    this.players = [];           // [{ id, name, type, side }], Gastgeber zuerst; side zählt nur gegeneinander
    this.options = null;         // { mode: 'zusammen' | 'gegen' | 'schiff', level, mood }
    this.running = false;
    this.session = null;
  }

  get active() { return !!this.role; }
  get code() { return this.room?.code || ''; }
  get id() { return this.room?.id ?? 0; }
  get link() { return `${location.origin}${location.pathname}?room=${this.code}`; }
  get me() { return this.players.find((p) => p.id === this.id); }

  // ---------------------------------------------------------------- Verbindung

  /** me: { name, type }, options: Vorgaben des Raums. */
  async host(me, options) {
    const room = await this._connect('host', () => HostRoom.create());
    if (!room) return;
    this.options = { ...options };
    this.players = [{ id: 0, name: cleanName(me.name), type: cleanType(me.type), paint: cleanPaint(me.paint), side: 0 }];
    room.on('close', ({ id }) => this._gone(id));
    room.on('message', ({ id, msg }) => this._fromClient(id, msg));
    this.emit('change');
  }

  async join(code, me) {
    const room = await this._connect('join', () => ClientRoom.join(code));
    if (!room) return;
    room.on('message', ({ msg }) => this._fromHost(msg));
    room.send(['hi', { v: worldMark(), name: me.name, type: me.type, paint: me.paint }]);
    this.emit('change');
  }

  async _connect(kind, open) {
    this.leave();
    this.error = '';
    this.busy = kind;
    const ticket = this.ticket = {};
    this.emit('change');
    let room = null, error = '';
    try {
      room = await open();
    } catch (err) {
      error = err.message;
    }
    // Zwischendurch abgebrochen: die späte Verbindung gleich wieder schließen
    if (this.ticket !== ticket) { room?.destroy(); return null; }
    this.busy = null;
    if (!room) {
      this.error = error;
      this.emit('change');
      return null;
    }
    this.role = kind === 'host' ? 'host' : 'client';
    this.room = room;
    this.lastCode = room.code;
    room.on('lost', ({ reason }) => this._lost(reason));
    return room;
  }

  /** Raum verlassen oder schließen; bricht auch einen laufenden Verbindungsaufbau ab. */
  leave() {
    this.ticket = null;
    clearTimeout(this.meTimer);
    this.room?.destroy();
    this._reset();
  }

  _lost(reason) {
    const host = this.role === 'host';
    const text = reason === 'hostleft' ? 'Der Gastgeber hat den Raum verlassen.'
      : host ? 'Die Verbindung zum Vermittler ist abgerissen, der Raum ist geschlossen.' : 'Die Verbindung zum Gastgeber ist abgerissen.';
    // Der Gastgeber fliegt ein laufendes Gefecht allein weiter, für die anderen übernehmen KI-Piloten
    if (host && this.session) for (const id of [...this.session.peers.keys()]) this.session.remove(id);
    this.leave();
    this.error = text;
    this.emit('lost', { text, host });
  }

  // ---------------------------------------------------------------- Eigene Angaben

  /** Name, Flugzeug oder Seite geändert; kurz warten, damit nicht jeder Buchstabe verschickt wird. */
  updateMe(me) {
    if (!this.active || !this.me) return;
    this.wish = { ...this.wish, ...me };
    // Seite und Flugzeug sofort anzeigen; schnelles zweites Tippen geht dann vom neuen Stand aus
    const { name, ...seen } = me;
    Object.assign(this.me, seen);
    this.emit('change');
    clearTimeout(this.meTimer);
    this.meTimer = setTimeout(() => {
      const { wish } = this;
      this.wish = null;
      if (!this.active) return;
      if (this.role === 'client') this.room.send(['me', wish]);
      else this._person(0, wish);
    }, 200);
  }

  setOption(name, value) {
    if (this.role !== 'host') return;
    this.options[name] = value;
    this._share();
  }

  // ---------------------------------------------------------------- Gastgeber

  _person(id, data) {
    let p = this.players.find((q) => q.id === id);
    if (!p) {
      // Neue kommen auf die schwächer besetzte Seite
      const n = [0, 1].map((s) => this.players.filter((q) => q.side === s).length);
      p = { id, name: '', type: 'segler', paint: '', side: n[1] < n[0] ? 1 : 0 };
      this.players.push(p);
    }
    if (data.name !== undefined || !p.name) {
      let wish = cleanName(data.name);
      // Gleiche Namen unterscheidbar machen
      for (let n = 2; this.players.some((q) => q !== p && q.name === wish); n++) wish = `${cleanName(data.name).slice(0, 12)} ${n}`;
      p.name = wish;
    }
    if (data.type !== undefined) p.type = cleanType(data.type);
    if (data.paint !== undefined) p.paint = cleanPaint(data.paint);
    if (data.side === 0 || data.side === 1) p.side = data.side;
    this._share();
  }

  _share() {
    this.room.broadcast(['lobby', { players: this.players, options: this.options, running: this.running }]);
    this.emit('change');
  }

  _fromClient(id, msg) {
    if (!Array.isArray(msg)) return;
    const [type, data] = msg;
    const known = this.players.some((p) => p.id === id);
    if (type === 'c') this.session?.peers.get(id)?.receive(msg);
    else if (type === 'hi' && !known) {
      if (data?.v !== worldMark()) {
        this.room.send(id, ['no', VERSION_TEXT]);
        setTimeout(() => this.room?.kick(id), 600);
        return;
      }
      this._person(id, { name: data.name ?? '', type: data.type, paint: data.paint });
      this._admit(id);
    } else if (!known) return;
    else if (type === 'me' && data && typeof data === 'object') this._person(id, data);
    else if (type === 'in') this._admit(id);
    else if (type === 'out') this.session?.remove(id);
  }

  _gone(id) {
    if (!this.players.some((p) => p.id === id)) return;
    this.session?.remove(id);
    this.players = this.players.filter((p) => p.id !== id);
    this._share();
  }

  /** Nimmt jemanden in das laufende Gefecht auf. */
  _admit(id) {
    const { name, type, side, paint } = this.players.find((p) => p.id === id);
    if (this.running && this.session?.add(id, name, type, this.options.mode === 'gegen' ? side : 0, paint)) this._sendStart(id);
  }

  _sendStart(id) {
    this.room.send(id, ['start', this.session.snapshot(id)]);
  }

  /** Verteilt die Menschen auf die Plätze: zusammen alle bei den Wolkenrittern, sonst nach Seite. */
  seats() {
    const next = [0, 5];
    return this.players.map(({ id, name, type, side, paint }) => ({ id, name, type, paint, slot: next[this.options.mode === 'gegen' ? side : 0]++ }));
  }

  /** Startet ein Gefecht für alle im Raum. */
  launch() {
    const seats = this.seats(), { mode, level, mood } = this.options, { room } = this;
    const battle = new WR.Battle({ level, duel: mode === 'gegen', schiff: mode === 'schiff', sturm: mood === 'gewitter', people: seats, me: seats[0].slot });
    this.running = true;
    this.session = new HostSession(battle, seats.slice(1), (id, text) => room.sendText(id, text), { mood });
    for (const id of this.session.peers.keys()) this._sendStart(id);
    this._share();
    return this.session;
  }

  // ---------------------------------------------------------------- Mitspieler

  _fromHost(msg) {
    if (!Array.isArray(msg)) return;
    const [type, data] = msg;
    if (type === 'u') this.session?.receive(msg);
    else if (type === 'lobby') {
      Object.assign(this, { players: data.players, options: data.options, running: data.running });
      this.emit('change');
    } else if (type === 'start') {
      const { room } = this;
      this.session = new RemoteSession(data, (m) => room.send(m));
      this.running = true;
      this.emit('start', { session: this.session });
    } else if (type === 'stop') {
      this.running = false;
      this.session = null;
      this.emit('stop');
    } else if (type === 'no') {
      this.leave();
      this.error = String(data);
      this.emit('lost', { text: this.error });
    }
  }

  /** In das laufende Gefecht einsteigen. */
  enter() {
    if (this.role === 'client') this.room.send(['in']);
  }

  // ---------------------------------------------------------------- Gefecht

  /** Zeit ist um oder Punkteziel erreicht: Alle sehen ihr Ergebnis, der Raum bleibt bestehen. */
  finish() {
    if (!this.session) return;
    this.session = null;
    if (this.role !== 'host') return;
    this.running = false;
    this._share();
  }

  /** Gefecht abbrechen: Beim Gastgeber ist es für alle vorbei, Mitspieler verlassen nur es, nicht den Raum. */
  quit() {
    if (!this.session) return;
    this.session = null;
    if (this.role === 'client') { this.room.send(['out']); return; }
    this.running = false;
    this.room.broadcast(['stop']);
    this._share();
  }

  /** Überwacht während des Gefechts, ob alle noch antworten. */
  watch() {
    const s = this.session;
    if (!s) return;
    if (this.role === 'client') {
      if (s.silence > SILENT_HOST) this._lost('silent');
      else if (s.silence > 2) this.emit('notice', { text: 'Verbindung zum Gastgeber stockt' });
      return;
    }
    for (const [id, p] of s.peers) {
      if (performance.now() - p.seen < SILENT_PEER * 1000) continue;
      this.room.kick(id);
      this._gone(id);
    }
  }
}
