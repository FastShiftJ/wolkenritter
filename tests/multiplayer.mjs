// Mehrspielertest ohne Browser: ein Gastgeber und drei Mitspieler, deren Maschinen KI-Piloten steuern.
// Aufruf: node tests/multiplayer.mjs [zusammen|gegen]
import { check, checks, codec, HostSession, RemoteSession, Wire } from './load.mjs';

const mode = process.argv[2] || 'zusammen', DT = 1 / 60;
const slots = mode === 'gegen' ? [0, 5, 1, 6] : [0, 1, 2, 3];
const people = ['Anna', 'Ben', 'Cem', 'Dora'].map((name, i) => ({ name, slot: slots[i], type: ['segler', 'hecht', 'keiler', 'segler'][i] }));
const wire = new Wire(0.05, 0.16);
// Der Mensch schießt selbst: Die Steuer-KI der Tests darf anders als der Vertreter im Menü feuern
const fight = (b) => { b.pilot = (p, dt) => { p.assist = true; p.pilot.update(dt); }; b.player.auto = true; };
const battle = new WR.Battle({ level: 'flieger', duel: mode === 'gegen', people, me: slots[0], time: 200, goal: 3000 });
const host = new HostSession(battle, [1, 2, 3].map((id) => ({ id, slot: slots[id] })), (id, text) => wire.post(id, 0, text), { mood: 'tag' });
fight(battle);
const clients = new Map(), seen = {};
const join = (id) => {
  const s = new RemoteSession(JSON.parse(JSON.stringify(host.snapshot(id))), (msg) => wire.post(0, id, JSON.stringify(msg)));
  fight(s.b);
  for (const t of ['shot', 'hit', 'kill', 'break', 'crash', 'explode', 'spawn', 'radio', 'over']) s.b.on(t, () => { seen[t] = (seen[t] || 0) + 1; });
  clients.set(id, s);
};
for (const id of [1, 2, 3]) join(id);

const err = [], own = [], turn = [], jump = [];
let left = false, back = false, hostHits = 0;
battle.on('hit', (p, part, at, x) => { if (x.by.net) hostHits++; });
const t0 = performance.now();
while (!battle.over && wire.now < 230) {
  const before = new Map([...clients].map(([id, s]) => [id, s.b.planes.map((p) => [p.gen, p.alive, p.pos.clone(), p.vel.clone()])]));
  wire.run(DT, host, clients);
  if (!battle.player.alive && battle.player.respawn < 6) battle.wantSpawn('hecht');
  for (const s of clients.values()) { s.b.player.auto = true; if (!s.b.player.alive) s.b.wantSpawn('segler'); }
  if (!left && wire.now > 60) { left = true; host.remove(3); clients.delete(3); check(!battle.planes[slots[3]].isPlayer, 'Weggang: KI-Pilot übernimmt'); }
  if (!back && wire.now > 80) { back = true; if (host.add(3, 'Emil', 'keiler', 1)) join(3); check(clients.has(3), 'Beitritt mitten im Gefecht'); }
  if (Math.round(wire.now * 60) % 30) continue;
  for (const [id, s] of clients) {
    const was = before.get(id), me = s.b.player, h = host.peers.get(id)?.plane;
    if (!Number.isFinite(me.pos.x + me.pos.y + me.quat.w)) check(false, 'NaN beim Mitspieler');
    if (h && me.alive && h.alive && h.gen === me.gen && !me.down) own.push(h.pos.distanceTo(me.pos) / me.V);
    for (const p of s.b.planes) {
      const q = battle.planes[p.slot], w = was?.[p.slot];
      if (p === me || !p.alive || !q.alive || p.gen !== q.gen) continue;
      err.push(q.pos.distanceTo(p.pos) / Math.max(q.V, 30));
      turn.push(q.fwd.angleTo(p.fwd));
      if (w && w[1] && w[0] === p.gen) jump.push(p.pos.distanceTo(w[2].addScaledVector(w[3], DT)));
    }
  }
}
for (let i = 0; i < 120; i++) wire.run(DT, host, clients);
const q = (l, p) => { const s = [...l].sort((a, b) => a - b); return s.length ? s[Math.floor((s.length - 1) * p)] : NaN; };
console.log(`${mode}: ${wire.now.toFixed(0)} s gerechnet in ${((performance.now() - t0) / 1000).toFixed(0)} s, Stand ${battle.score.join(':')}`);
console.log(`  Rückstand fremder Flugzeuge Median ${q(err, 0.5).toFixed(2)} s, 95 % ${q(err, 0.95).toFixed(2)} s; Mitspieler beim Gastgeber ${q(own, 0.5).toFixed(2)} s, 95 % ${q(own, 0.95).toFixed(2)} s`);
console.log(`  Ruck je Bild Median ${q(jump, 0.5).toFixed(2)} m, 99 % ${q(jump, 0.99).toFixed(2)} m`);
console.log(`  Daten ${(wire.bytes / 1024 / wire.now).toFixed(1)} kB/s bei ${(wire.sent / wire.now).toFixed(0)} Nachrichten/s für alle zusammen; Ereignisse ${JSON.stringify(seen)}`);
check(battle.over, 'Gefecht endet');
check(q(err, 0.95) < 0.6 && q(own, 0.95) < 0.6, 'Rückstand bleibt klein');
check(q(jump, 0.99) < 2.5, 'fremde Flugzeuge fliegen ohne Sprünge');
check(hostHits > 0, `Treffer von Mitspielern kommen an (${hostHits})`);
for (const [id, s] of clients) {
  const name = s.b.player.name;
  check(s.b.over && s.b.score.join() === battle.score.join(), `${name}: Endstand ${s.b.score.join(':')}`);
  check(s.b.planes.every((p) => { const h = battle.planes[p.slot]; return p.name === h.name && codec.packStats(p).join() === codec.packStats(h).join(); }), `${name}: Bilanz aller Piloten stimmt`);
  check(s.b.planes.every((p) => p.alive === battle.planes[p.slot].alive && p.gen === battle.planes[p.slot].gen && p.type === battle.planes[p.slot].type), `${name}: gleiche Maschinen in der Luft`);
}
console.log(checks.bad ? `${checks.bad} Fehler` : 'Alle Prüfungen bestanden.');
