// Jede Aktion muss beim Gastgeber und bei allen Mitspielern ankommen. Aufruf: node tests/actions.mjs
import { check, checks, codec, HostSession, RemoteSession, Wire } from './load.mjs';

const DT = 1 / 60, wire = new Wire();
// Gegeneinander: Anna (0) und Cem (1) gegen Ben (5)
const people = [['Anna', 0], ['Ben', 5], ['Cem', 1]].map(([name, slot]) => ({ name, slot, type: 'segler' }));
const battle = new WR.Battle({ level: 'flieger', duel: true, people, me: 0 });
battle.pilot = () => {};                                  // Statisten statt KI
const host = new HostSession(battle, [{ id: 1, slot: 5 }, { id: 2, slot: 1 }], (id, text) => wire.post(id, 0, text), { mood: 'abend' });
const clients = new Map([1, 2].map((id) => [id, new RemoteSession(JSON.parse(JSON.stringify(host.snapshot(id))), (m) => wire.post(0, id, JSON.stringify(m)))]));
const H = battle, B = clients.get(1).b, C = clients.get(2).b;
const log = [H, B, C].map((b) => { const l = []; for (const t of ['shot', 'hit', 'kill', 'break', 'crash', 'explode', 'spawn', 'radio', 'roster', 'over']) b.on(t, (...e) => l.push([t, ...e])); return l; });
const saw = (i, t, f = () => true) => log[i].filter(([k, ...e]) => k === t && f(...e)).length;
const level = (b) => { const p = b.player; if (p.alive && !p.down) WR.steerTo(p, p.fwd.clone().setY(0.02).normalize(), { g: 3 }); };
let each = () => {};
const run = (s) => { for (const end = wire.now + s; wire.now < end;) { for (const p of H.planes) if (!p.net && p.alive) WR.steerTo(p, p.fwd.clone().setY(0.02).normalize(), { g: 3 }); level(B); level(C); each(); wire.run(DT, host, clients); } };
const slot = (p) => p.slot;
const put = (p, x, y, z, heading) => { p.place(x, y, z, heading, 100); p.assist = true; };

check(B.player.slot === 5 && B.player.team === 1 && B.player.name === 'Ben' && C.player.slot === 1, 'Plätze und Seiten stimmen');
check(clients.get(1).scene.mood === 'abend', 'Licht des Raums kommt an');
H.planes.forEach((p, i) => { if (!p.net) put(p, -6000 + i * 400, 2500, 0, 0); });
put(B.player, 0, 2000, 0, 0); put(C.player, 60, 2000, 400, 0);
run(1.5);
const gap = (a, b) => a.pos.distanceTo(b.pos) / b.V;
check(gap(H.planes[5], B.player) < 0.7 && gap(C.planes[5], B.player) < 1.2, `Bens Lage beim Gastgeber (${gap(H.planes[5], B.player).toFixed(2)} s) und bei Cem (${gap(C.planes[5], B.player).toFixed(2)} s)`);

// Mitspieler schießt auf Mitspieler
each = () => { C.player.pos.copy(B.planes[1].pos).addScaledVector(B.player.vel, 0); const t = C.planes[5], p = C.player; p.pos.copy(t.pos).addScaledVector(t.fwd, -200); p.quat.copy(t.quat); p.vel.copy(t.vel); p.axes(); p.ctl.fire = true; };
run(2.5);
each = () => { C.player.ctl.fire = false; }; run(1);
check(saw(0, 'hit', (p, k, at, x) => slot(p) === 5 && slot(x.by) === 1) > 3, 'Cem trifft Ben: beim Gastgeber');
check(saw(1, 'hit', (p, k, at, x) => p === B.player && slot(x.by) === 1) > 3, 'Cem trifft Ben: Ben spürt es');
check(saw(1, 'shot', (p) => slot(p) === 1) > 10, 'Ben sieht Cems Schüsse');
const same = () => WR.PARTS.every((k) => Math.abs(B.player.dmg[k] - H.planes[5].dmg[k]) < 0.03 && Math.abs(C.planes[5].dmg[k] - H.planes[5].dmg[k]) < 0.03);
check(H.planes[5].dmg.hull < 1 && same(), 'Bens Schaden ist überall gleich');

// Gastgeber schießt auf Mitspieler
if (!H.planes[5].alive) { run(1.6); B.wantSpawn('segler'); run(0.6); }
H.planes[5].dmg.hull = 1;
const before = saw(1, 'hit', (p, k, at, x) => slot(x.by) === 0);
each = () => { const t = H.planes[5], p = H.player; p.pos.copy(t.pos).addScaledVector(t.fwd, -150); p.quat.copy(t.quat); p.vel.copy(t.vel); p.axes(); p.ctl.fire = true; };
H.planes[5].spec = { ...H.planes[5].spec, hp: 2000 }; run(1); H.planes[5].spec = WR.TYPES.segler;
each = () => { H.player.ctl.fire = false; }; run(0.6);
check(saw(1, 'hit', (p, k, at, x) => p === B.player && slot(x.by) === 0) > before, 'Gastgeber trifft Ben');

// Unzulässige Anfragen
const hull = H.planes[7].dmg.hull;
B.tell('hit', 7, 'hull', 50, [0, 0, 0]); B.tell('hit', 0, 'hull', 1e9, [0, 0, 0]); B.tell('hit', 99, 'x', 'y'); B.tell('spawn', 'segler'); B.tell('bail2'); B.tell('hit', 0, '__proto__', 5, [0, 0, 0]);
const h0 = H.planes[0].dmg.hull;
run(0.6);
check(H.planes[7].dmg.hull === hull, 'Treffer auf eigene Leute wird abgelehnt');
check(H.planes[0].dmg.hull > h0 - 0.2, 'übertriebener Schaden wird begrenzt');
check(H.planes[5].alive, 'Wiedereinstieg im Flug wird abgelehnt');

// Flügelbruch unter Last auf dem Gerät des Mitspielers
H.planes[1].dmg.wingR = 0.1; run(0.5);
C.player.breakWing('wingR'); run(0.6);
check(H.planes[1].broken === 2 && B.planes[1].broken === 2, 'Cems Flügel bricht überall');
check(saw(2, 'break', (p) => p === C.player) === 1, 'Cem sieht den Bruch genau einmal');

// Ausstieg, Fallschirm, Wrack
put(C.player, 0, 2000, 3000, 0); run(0.5);
C.bail(C.player); run(1);
check([H, B, C].every((b) => !b.planes[1].alive && b.chutes.some((c) => slot(c.who) === 1)), 'Cems Fallschirm überall');
check([0, 1, 2].every((i) => saw(i, 'kill', (p, by, how) => slot(p) === 1 && how === 'bail') === 1), 'Ausstieg überall genau einmal gemeldet');
run(1); C.wantSpawn('keiler'); run(1);
check([H, B, C].every((b) => b.planes[1].alive && b.planes[1].type === 'keiler' && b.planes[1].dmg.hull === 1 && !b.planes[1].broken), 'Cem steigt mit neuem Flugzeug wieder ein');
check(gap(H.planes[1], C.player) < 0.8, 'neue Lage stimmt überein');

// Aufschlag
const s0 = H.score[0]; B.player.lastHitBy = null; H.planes[5].lastHitT = -99;
B.player.pos.set(7000, 3, 7000); B.player.vel.y = -20; run(1);
check(!H.planes[5].alive && H.planes[5].how === 'crash' && !C.planes[5].alive, 'Bens Absturz zählt überall');
check([0, 1, 2].every((i) => saw(i, 'crash', (p) => slot(p) === 5) === 1), 'Aufschlag überall genau einmal');
check(H.score[0] === s0 + 50, 'Punkte für den Absturz');
run(1.5); B.wantSpawn('hecht'); run(1); check(H.planes[5].alive && B.player.alive && !B.player.down, 'Ben fliegt wieder');

// Zusammenstoß, vom Mitspieler gemeldet
each = () => { const t = B.planes[2]; if (B.player.alive) { B.player.pos.copy(t.pos); B.player.vel.copy(t.vel); } }; run(1.2); each = () => {};
check([H, B, C].every((b) => !b.planes[5].alive && !b.planes[2].alive), 'Zusammenstoß zerstört beide überall');

// Hilferuf
let order = null; for (const p of H.planes) p.pilot.order = (t) => { order = t; };
B.over = false; C.player.target = C.planes[7]; put(C.player, -3200, 2500, 200, 0); run(0.4); C.ask(); run(0.6);
check(order === H.planes[7], 'Cems Hilferuf erreicht die KI-Kameraden');
check(saw(2, 'radio') > 0 && saw(1, 'radio') === 0, 'Funk hört nur das eigene Team');

// Weggang, Beitritt, Ende
host.remove(2); clients.delete(2); run(0.6);
check(!B.planes[1].isPlayer && B.planes[1].name !== 'Cem' && H.planes[1].name === B.planes[1].name, 'Weggang: KI-Pilot mit eigenem Namen überall');
check(host.add(3, 'Emil', 'hecht', 1), 'Emil kommt dazu'); clients.set(3, new RemoteSession(JSON.parse(JSON.stringify(host.snapshot(3))), (m) => wire.post(0, 3, JSON.stringify(m)))); run(0.8);
const E = clients.get(3).b;
check(E.player.team === 1 && B.planes[E.player.slot].name === 'Emil' && B.planes[E.player.slot].isPlayer, 'Emil fliegt auf der gewünschten Seite');
H.left = 0.1; run(1);
check([H, B, E].every((b) => b.over) && codec.packStats(B.player).join() === codec.packStats(H.planes[5]).join(), 'Ende kommt überall an');
console.log(checks.bad ? `${checks.bad} Fehler` : 'Alle Prüfungen bestanden.');
