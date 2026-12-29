// Mehrspieler im echten Browser über den lokalen Vermittler (npm run dev muss laufen).
// Aufruf: node tests/browser.mjs [ws|http|poll|gemischt] [Adresse] [Ordner für Bilder]
import { createRequire } from 'node:module';
import { join } from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const [way = 'ws', base = 'http://localhost:8787', shots = ''] = process.argv.slice(2);
let bad = 0;
const check = (ok, msg) => { console.log(ok ? '  ok    ' : '  FEHLER', msg); if (!ok) { bad++; process.exitCode = 1; } };
// Weg je Person: Gastgeber, Mitspieler 1–3
const ways = { ws: ['ws', 'ws', 'ws', 'ws'], http: ['http', 'http', 'http', 'http'], poll: ['poll', 'poll'], gemischt: ['http', 'ws', 'poll', 'http'] }[way];
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const open = async (kind, path = '/') => {
  const ctx = await browser.newContext({ viewport: { width: 640, height: 400 } }), page = await ctx.newPage();
  await page.route(/fonts\.g/, (r) => r.abort());
  if (kind !== 'ws') await page.addInitScript(() => { window.WebSocket = class { constructor() { throw new Error('gesperrt'); } }; });
  if (kind === 'poll') await page.route('**/h/stream*', (r) => r.abort());
  await page.addInitScript(() => {
    try { localStorage.setItem('wolkenritter1', JSON.stringify({ gfx: 'fluessig' })); } catch { return; }
    // Ohne Grafikkarte zeichnet der Testrechner sehr langsam: nur jedes 40. Bild zeichnen, sonst misst der Test die Grafik
    const wait = setInterval(() => {
      const R = window.WR?.G?.R;
      if (!R) return;
      clearInterval(wait);
      const draw = R.render.bind(R);
      let n = 0;
      R.render = (...a) => { if (n++ % 40 === 0) draw(...a); };
      R.compile = () => {};
    }, 1);
  });
  page.on('pageerror', (e) => check(false, `Skriptfehler: ${e.stack.slice(0, 400)}`));
  await page.goto(base + path);
  await page.waitForFunction(() => window.WR?.G?.ready && WR.G.party, null, { timeout: 90000 });
  return page;
};
const until = async (page, fn, msg, arg = null, timeout = 25000) => {
  const ok = await page.waitForFunction(fn, arg, { timeout }).then(() => true, () => false);
  check(ok, msg);
  return ok;
};
/** Verlässt die Seite wie beim Schließen des Tabs; context.close() allein löst kein pagehide aus. */
const quit = async (page) => { await page.goto('about:blank'); await page.context().close(); };
const snap = async (page, name) => { if (shots) await page.screenshot({ path: join(shots, `${way}_${name}.png`) }); };

const host = await open(ways[0]);
await host.click('#bMulti');
await host.fill('#mName', '');
await host.type('#mName', 'Pampam Cj');
check(await host.inputValue('#mName') === 'Pampam Cj', 'Tippen im Namensfeld löst keine Tastenbefehle aus');
await host.click('#mHost');
await until(host, () => WR.G.party.role === 'host' && WR.G.party.me, 'Raum ist offen');
const code = await host.evaluate(() => WR.G.party.code);
check(/^[A-Z0-9]{4}$/.test(code), `Raumcode ${code}`);
check(await host.evaluate(() => WR.G.party.link) === `${base}/?room=${code}`, 'Einladungslink');

const clients = await Promise.all(ways.slice(1).map((kind, i) => open(kind, i === 1 ? '/' : `/?room=${code}`)));
if (clients[1]) {                                                       // einer tippt den Code
  await clients[1].click('#bMulti');
  await clients[1].fill('#mCode', code.toLowerCase());
  await clients[1].click('#mForm button');
}
const people = clients.length + 1;
for (const [i, c] of clients.entries()) await until(c, (n) => WR.G.party.players.length === n, `Mitspieler ${i + 1} sieht alle ${people}`, people);
const got = await Promise.all([host, ...clients].map((p) => p.evaluate(() => WR.G.party.room.socket.receiving)));
check(got.every((g, i) => g === { ws: 'ws', http: 'stream', poll: 'poll' }[ways[i]]), `Empfangswege: ${got.join(', ')}`);
if (people === 4) {
  const fifth = await open('ws', `/?room=${code}`);
  await until(fifth, () => /Raum ist voll/.test(document.getElementById('mError').textContent), 'Der Fünfte bekommt „Raum ist voll“');
  await fifth.context().close();
}
await host.click('#mMode [data-k=gegen]');
await clients[0].click('#mPlanes [data-k=keiler]');
const id0 = await clients[0].evaluate(() => WR.G.party.id);           // alle treten gleichzeitig bei, die Nummern sind zufällig verteilt
await until(host, (id) => WR.G.party.players.find((p) => p.id === id).type === 'keiler', 'Flugzeugwahl kommt beim Gastgeber an', id0);
await until(clients[0], () => WR.G.party.options.mode === 'gegen', 'Spielart kommt beim Mitspieler an');
const side = await clients[0].evaluate(() => WR.G.party.me.side);
await clients[0].click('#mList button');
await until(host, ([id, was]) => WR.G.party.players.find((p) => p.id === id).side === 1 - was, 'Seitenwechsel kommt beim Gastgeber an', [id0, side]);
if (side === 1) { await until(clients[0], () => WR.G.party.me.side === 0, 'und ist beim Mitspieler zu sehen'); await clients[0].click('#mList button'); await until(host, (id) => WR.G.party.players.find((p) => p.id === id).side === 1, 'und wieder zurück', id0); }
await snap(host, 'lobby');
await snap(clients[0], 'lobby_gast');

await host.click('#mStart');
for (const [i, c] of clients.entries()) await until(c, () => WR.G.state === 'play' && WR.G.b, `Mitspieler ${i + 1} ist im Gefecht`);
const c0 = clients[0], s0 = await c0.evaluate(() => WR.G.b.player.slot);
check(s0 >= 5, 'Mitspieler 1 fliegt für die Krähen');
await host.waitForTimeout(4000);
const pos = (page, slot) => page.evaluate((n) => { const p = WR.G.b.planes[n]; return { x: p.pos.x, y: p.pos.y, z: p.pos.z, V: p.V, alive: p.alive }; }, slot);
for (const slot of [0, s0, 3, 8]) {
  const [a, b] = await Promise.all([pos(host, slot), pos(c0, slot)]);
  const gap = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) / Math.max(a.V, 50);
  check(a.alive !== b.alive || gap < 1.6, `Platz ${slot}: Abstand der Bilder ${gap.toFixed(2)} s`);
}
// Aktionen vom Mitspieler zum Gastgeber
await c0.keyboard.down('Space');
await until(host, (n) => WR.G.b.planes[n].firing, 'Gastgeber sieht den Mitspieler feuern', s0);
await c0.keyboard.up('Space');
if (clients[1]) await until(clients[1], (n) => WR.G.b.planes[n].isPlayer, 'Mitspieler 2 kennt Mitspieler 1', s0);
// und zurück
await host.keyboard.down('Space');
await until(c0, () => WR.G.b.planes[0].firing, 'Mitspieler sieht den Gastgeber feuern');
await host.keyboard.up('Space');
// Schaden vergibt der Gastgeber
await host.evaluate((n) => WR.G.b.strike(WR.G.b.planes[n], 'tail', 15, WR.G.b.planes[0]), s0);
await until(c0, () => WR.G.b.player.dmg.tail < 1, 'Schaden kommt beim Mitspieler an');
await snap(c0, 'kampf_gast');
await snap(host, 'kampf');
// Das Menü hält nichts an
await host.keyboard.press('KeyP');
const t = await c0.evaluate(() => WR.G.b.t);
check(await host.evaluate(() => !document.getElementById('pause').hidden && WR.G.b.player.auto !== undefined), 'Menü beim Gastgeber offen');
await until(c0, (t0) => WR.G.b.t > t0 + 1.5, 'Gefecht läuft bei offenem Menü weiter', t);
await snap(host, 'menue');
await host.keyboard.press('KeyP');
// Ausstieg und Wiedereinstieg
await c0.evaluate(() => { const p = WR.G.b.player; if (p.alive) { p.pos.y = Math.max(p.pos.y, 1500); } });
await c0.keyboard.down('KeyJ');
await until(host, (n) => !WR.G.b.planes[n].alive, 'Ausstieg kommt beim Gastgeber an', s0);
await c0.keyboard.up('KeyJ');
await until(c0, () => !document.getElementById('again').hidden, 'Mitspieler darf neu wählen');
await c0.click('#agPlanes [data-k=hecht]');
await c0.click('#agGo');
await until(host, (n) => WR.G.b.planes[n].alive && WR.G.b.planes[n].type === 'hecht', 'Wiedereinstieg mit neuem Flugzeug', s0);
await until(c0, () => WR.G.phase === 'fly' && WR.G.b.player.alive, 'Mitspieler fliegt wieder');
// Gehen und kommen
if (clients[2]) {
  const n = await clients[2].evaluate(() => WR.G.b.player.slot);
  await quit(clients[2]);
  await until(host, (k) => !WR.G.b.planes[k].isPlayer && WR.G.party.players.length === 3, 'Geschlossene Seite: KI-Pilot übernimmt', n);
  await until(c0, (k) => !WR.G.b.planes[k].isPlayer, 'auch beim Mitspieler sichtbar', n);
  const late = await open(ways[3], `/?room=${code}`);
  await until(late, () => WR.G.state === 'play' && WR.G.b.player.alive, 'Einstieg in das laufende Gefecht');
  await quit(late);
  clients.pop();
}
// Ende nach Punkten, danach geht es im selben Raum weiter
await host.evaluate(() => { WR.G.b.left = 0.2; });
for (const p of [host, ...clients]) await until(p, () => !document.getElementById('result').hidden, 'Ergebnis erscheint');
const ends = await Promise.all([host, c0].map((p) => p.evaluate(() => WR.G.b.score.join(':'))));
check(ends[0] === ends[1], `gleicher Endstand ${ends.join(' und ')}`);
await snap(c0, 'ergebnis_gast');
await host.click('#rGo');
await until(c0, () => WR.G.state === 'play' && !WR.G.b.over, 'Zweites Gefecht startet im selben Raum');
const stored = await c0.evaluate(() => JSON.parse(localStorage.getItem('wolkenritter1')));
check(!stored.type && !stored.name, 'Im Mehrspieler wird nichts gespeichert');
// Der Gastgeber geht: normal (Seite verlassen) oder, im Weg „poll“, durch harten Abriss ohne Abmeldung
if (way === 'poll') await host.context().close(); else await quit(host);
for (const c of clients) await until(c, (re) => WR.G.state === 'menu' && new RegExp(re).test(document.getElementById('mError').textContent), 'Gastgeber weg: Gefecht endet mit Hinweis', way === 'poll' ? 'Verbindung zum Gastgeber ist abgerissen' : 'Gastgeber hat den Raum verlassen', 40000);
await snap(c0, 'gastgeber_weg');
await browser.close();
console.log(bad ? `${way}: ${bad} Fehler` : `${way}: Alle Prüfungen bestanden.`);
