// Luftschiff und Gewitter, allein und gemeinsam. Aufruf: node tests/ship.mjs
import { check, checks, HostSession, RemoteSession, Wire } from './load.mjs';

const DT = 1 / 60;
const level = (p) => { if (p.alive && !p.down) WR.steerTo(p, p.fwd.clone().setY(0.02).normalize(), { g: 3 }); };

// ---------- allein: Regeln des Luftschiffs ----------
{
  const b = new WR.Battle({ level: 'flieger', schiff: true }), S = b.ship, me = b.player, seen = [];
  for (const t of ['part', 'phase', 'flak', 'over']) b.on(t, (x) => seen.push([t, x]));
  b.pilot = (p) => level(p);
  check(b.planes.filter((p) => p.team === 1 && p.alive).length === 3, 'drei Begleitjäger');
  check(b.planes.every((p) => !p.alive || !S.inside(p.pos, 5)), 'niemand startet im Rumpf');
  let low = 1e9;
  for (let t = 0; t < 480; t += 4) { S.pose(t); for (const z of [-120, 0, 120]) { const q = S.pos.clone().addScaledVector(S.fwd, z); low = Math.min(low, q.y - 45 - WR.surfaceAt(q.x, q.z)); } }
  check(low > 150, `Fahrt führt über alle Berge (${low.toFixed(0)} m Luft)`);
  S.pose(b.t);
  const kessel = S.parts.find((p) => p.kind === 'kessel'), from = kessel.pos.clone().addScaledVector(kessel.out, 300);
  const shoot = (x) => S.hitTest(x.pos.clone().addScaledVector(x.out, 40), x.pos.clone().addScaledVector(x.out, -4));
  check(shoot(kessel)?.part === null, 'geschlossene Luke: Panzer hält');
  S.damage(kessel, 1e6, me);
  check(kessel.hp === kessel.max, 'geschlossener Kessel nimmt keinen Schaden');
  for (const p of S.parts.filter((q) => q.kind !== 'kessel')) check(shoot(p)?.part === p, `${p.name} ${p.i} ist von außen zu treffen`);
  for (const p of S.parts.filter((q) => q.kind === 'motor')) S.damage(p, 1e6, me);
  check(S.phase === 2 && kessel.alive && shoot(kessel)?.part === kessel, 'ohne Motoren öffnen sich die Luken');
  check(from.distanceTo(kessel.pos) > 299 && me.parts === 4, 'Teile werden dem Schützen gutgeschrieben');
  for (const p of S.parts.filter((q) => q.kind === 'kessel')) S.damage(p, 1e6, me);
  check(S.phase === 3 && !S.alive && !b.over, 'ohne Kessel stürzt er ab');
  b.left = 1;
  for (let t = 0; t < 14 && !b.over; t += DT) b.step(DT);
  check(b.over && S.fall > WR.SHIP.FALL, 'Sieg erst nach dem Absturz, auch wenn die Zeit abläuft');
}
{
  const b = new WR.Battle({ level: 'ass', schiff: true }); b.pilot = (p) => level(p);
  const p = b.player; p.place(b.ship.pos.x, b.ship.pos.y, b.ship.pos.z + 60, 0, 100); let killer = null; b.on('kill', (q, by) => { if (q === p) killer = by; });
  for (let i = 0; i < 60 && p.alive; i++) b.step(DT);
  check(!p.alive && killer === b.ship, 'Wer in den Rumpf fliegt, zerschellt');
  b.left = 0.1; for (let i = 0; i < 30; i++) b.step(DT);
  check(b.over && b.ship.phase === 1, 'Zeit abgelaufen: Er kommt durch');
}
{
  const b = new WR.Battle({ level: 'flieger', sturm: true }), p = b.player; let hit = 0, far = 0; b.on('bolt', (x, y, q) => (q === p ? hit++ : q || far++)); b.pilot = () => {};
  const c = WR.CLOUDS[0]; let warn = false;
  for (let t = 0; t < 40; t += DT) { p.pos.set(c.x, c.y, c.z); p.vel.set(0, 0, -90); p.dmg.hull = 1; b.step(DT); warn ||= p.charge > 0.55; if (hit) break; }
  check(hit === 1 && warn, 'Gewitterwolke lädt sich auf und schlägt ein');
  for (let t = 0; t < 30; t += DT) b.step(DT);
  check(far > 1, 'Blitze ziehen über die Inseln');
}

// ---------- gemeinsam ----------
const wire = new Wire(), people = [['Anna', 0], ['Ben', 1]].map(([name, slot]) => ({ name, slot, type: 'segler', paint: slot ? 'gold' : '' }));
const H = new WR.Battle({ level: 'flieger', schiff: true, sturm: true, people, me: 0 });
H.pilot = () => {};
const host = new HostSession(H, [{ id: 1, slot: 1 }], (id, text) => wire.post(id, 0, text), { mood: 'gewitter' });
const join = (id) => new RemoteSession(JSON.parse(JSON.stringify(host.snapshot(id))), (m) => wire.post(0, id, JSON.stringify(m)));
const clients = new Map([[1, join(1)]]), B = clients.get(1).b, log = [];
for (const t of ['part', 'phase', 'flak', 'bolt', 'shiphit', 'over', 'shot']) B.on(t, (...e) => log.push([t, ...e]));
const saw = (t, f = () => true) => log.filter(([k, ...e]) => k === t && f(...e)).length;
let each = () => {};
const run = (s) => { for (const end = wire.now + s; wire.now < end;) { for (const p of H.planes) { p.dmg.hull = 1; if (!p.net && p.alive) level(p); } level(B.player); each(); wire.run(DT, host, clients); } };
const S = H.ship, C = B.ship;
check(C && B.o.sturm && B.player.paint === 'gold' && H.planes[1].paint === 'gold', 'Luftschiff, Wetter und Lackierung kommen an');
run(2);
check(C.pos.distanceTo(S.pos) < 25, `gleiche Lage des Luftschiffs (${C.pos.distanceTo(S.pos).toFixed(1)} m)`);
// Ben beschießt einen Motor
const motor = C.parts.find((p) => p.kind === 'motor');
each = () => { const p = B.player; if (!p.alive || p.down) return; p.pos.copy(motor.pos).addScaledVector(motor.out, 260); p.quat.setFromUnitVectors(new THREE.Vector3(0, 0, -1), motor.pos.clone().sub(p.pos).normalize()); p.vel.copy(p.fwd).multiplyScalar(5); p.axes(); p.target = motor; p.assist = true; p.ctl.fire = true; p.heat = 0; p.jam = false; };
run(2);
check(S.parts[motor.i].hp < S.parts[motor.i].max * 0.95, 'Treffer eines Mitspielers schaden dem Motor');
check(Math.abs(S.parts[motor.i].hp - motor.hp) < 40, 'gleicher Zustand auf beiden Geräten');
for (let i = 0; i < 6 && saw('shot', (p) => p === C) <= 5; i++) run(2); // Feuerpausen der Türme abwarten
check(saw('shot', (p) => p === C) > 5, 'Mitspieler sieht die Türme feuern');
each = () => { B.player.ctl.fire = false; };
const k0 = S.parts.find((p) => p.kind === 'kessel');
B.tell('ship', k0.i, 5, [0, 0, 0]); B.tell('ship', 99, 5, [0, 0, 0]); B.tell('ship', 'x'); B.tell('ship', motor.i, 1e9, [0, 0, 0]);
const hp = S.parts[motor.i].hp; run(0.6);
check(k0.hp === k0.max && S.parts[motor.i].hp > hp - 10, 'unzulässige Treffer werden abgelehnt oder begrenzt');
B.player.target = C.turrets[0]; let order = null; for (const p of H.planes) p.pilot.order = (t) => { order = t; }; for (const p of H.planes) if (p.team) p.pos.set(-7000, 3000, 7000);
if (!B.player.alive) { run(1.6); B.wantSpawn('segler'); run(1); }
B.player.target = C.turrets[0]; B.ask(); run(0.6);
check(order === S.turrets[0], 'Kameraden lassen sich auf einen Geschützturm ansetzen');
for (const p of S.parts.filter((q) => q.kind === 'motor')) S.damage(p, 1e6, H.player);
run(0.8);
check(C.phase === 2 && saw('phase') === 1 && saw('part', (x) => x.kind === 'motor') >= 4 && C.parts.find((p) => p.kind === 'kessel').alive, 'zweiter Abschnitt überall');
check(host.add(2, 'Cem', 'hecht', 0, 'x<script>'), 'Cem steigt mitten im Kampf ein'); clients.set(2, join(2)); const D = clients.get(2).b; run(1);
check(D.ship.phase === 2 && D.ship.count('motor') === 0 && D.ship.pos.distanceTo(S.pos) < 25 && D.player.paint === '', 'Späteinsteiger sieht den richtigen Stand');
for (const p of S.parts.filter((q) => q.kind === 'kessel')) S.damage(p, 1e6, H.player);
run(4);
check(C.phase === 3 && D.ship.phase === 3 && C.pos.distanceTo(S.pos) < 40 && !H.over, 'Absturz läuft überall gleich');
run(11);
check(H.over && B.over && D.over, 'Sieg kommt überall an');
check(!H.planes.some((p) => p.team && p.alive && p.reserve), 'keine zusätzlichen Krähen');
console.log(checks.bad ? `${checks.bad} Fehler` : 'Alle Prüfungen bestanden.');
