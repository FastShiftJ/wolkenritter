// Luftschiff und Gewitter zu dritt im echten Browser (npm run dev muss laufen).
// Aufruf: node tests/browser-ship.mjs [ws|http|gemischt] [Adresse] [Ordner für Bilder]
import { createRequire } from 'node:module';
import { join } from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const [way = 'ws', base = 'http://localhost:8787', shots = ''] = process.argv.slice(2);
let bad = 0;
const check = (ok, msg) => { console.log(ok ? '  ok    ' : '  FEHLER', msg); if (!ok) { bad++; process.exitCode = 1; } };
const ways = { ws: ['ws', 'ws', 'ws'], http: ['http', 'http', 'http'], gemischt: ['http', 'ws', 'poll'] }[way];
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
await host.fill('#mName', 'Anna');
await host.click('#mHost');
await until(host, () => WR.G.party.role === 'host' && WR.G.party.me, 'Raum ist offen');
const code = await host.evaluate(() => WR.G.party.code), guests = await Promise.all(ways.slice(1, 2).map((k) => open(k, `/?room=${code}`))), c = guests[0];
await until(host, () => WR.G.party.players.length === 2, 'Mitspieler ist da');
await host.click('#mMode [data-k=schiff]');
await host.click('#mMood [data-k=gewitter]');
await until(c, () => WR.G.party.options?.mode === 'schiff' && WR.G.party.options.mood === 'gewitter', 'Einsatz und Wetter kommen beim Mitspieler an');
await snap(host, 'schiff_lobby');
const before = await c.evaluate(() => localStorage.getItem('wolkenritter1_fortschritt'));
await host.click('#mStart');
for (const p of [host, c]) await until(p, () => WR.G.state === 'play' && WR.G.b.ship && WR.G.whale && WR.G.b.o.sturm, 'Gefecht mit Luftschiff im Gewitter');
for (const p of [host, c]) await until(p, () => WR.G.phase === 'fly', 'nach dem Vorspann wird geflogen');
const slot = await c.evaluate(() => WR.G.b.player.slot);
check(slot > 0 && slot < 5, 'alle fliegen zusammen');
for (const p of [host, c]) await p.evaluate(() => { window.LOG = {}; for (const e of ['part', 'phase', 'bolt', 'shiphit', 'flak']) WR.G.b.on(e, () => { LOG[e] = (LOG[e] || 0) + 1; }); });
const pose = () => Promise.all([host, c].map((p) => p.evaluate(() => { const s = WR.G.b.ship; return [s.pos.x, s.pos.y, s.pos.z, WR.G.b.t]; })));
const [m, n] = await pose();
check(Math.hypot(m[0] - n[0], m[1] - n[1], m[2] - n[2]) < 60, `Luftschiff an derselben Stelle (${Math.hypot(m[0] - n[0], m[1] - n[1], m[2] - n[2]).toFixed(0)} m)`);
// Der Mitspieler zerstört selbst einen Motor
await c.evaluate(() => {
  const b = WR.G.b, P = b.player, x = b.ship.parts.find((q) => q.kind === 'motor'), step = b.step.bind(b);
  window.hunt = x;
  b.step = (d) => {
    if (window.hunt && P.alive) { P.pos.copy(x.pos).addScaledVector(x.out, 240); P.quat.setFromUnitVectors(new THREE.Vector3(0, 0, -1), x.pos.clone().sub(P.pos).normalize()); P.vel.set(0, 0, -30).applyQuaternion(P.quat); P.axes(); P.heat = 0; P.jam = false; P.target = x; }
    step(d);
  };
});
await host.evaluate((k) => { const b = WR.G.b, step = b.step.bind(b); b.step = (d) => { b.planes[k].dmg.hull = 1; b.player.dmg.hull = 1; b.planes[k].hurt = 1; step(d); }; }, slot);
await c.keyboard.down('Space');
await until(host, () => !WR.G.b.ship.parts.find((q) => q.kind === 'motor').alive, 'Mitspieler zerstört einen Motor beim Gastgeber', null, 45000);
await until(c, () => !WR.G.b.ship.parts.find((q) => q.kind === 'motor').alive && LOG.part, 'und sieht ihn selbst zerstört');
await c.keyboard.up('Space');
await c.evaluate(() => { window.hunt = null; });
await snap(c, 'schiff_gast');
await until(c, () => LOG.bolt, 'Blitze sind beim Mitspieler zu sehen', null, 45000);
// Ein Dritter steigt mitten im Kampf ein
const late = await open(ways[2], `/?room=${code}`);
await until(late, () => WR.G.state === 'play' && WR.G.b.ship && WR.G.b.ship.count('motor') === 3 && WR.G.phase === 'fly', 'Späteinsteiger sieht den richtigen Stand ohne Vorspann');
await host.evaluate(() => { const s = WR.G.b.ship; for (const x of s.parts) if (x.kind === 'motor') s.damage(x, 1e6, WR.G.b.player); });
for (const p of [host, c, late]) await until(p, () => WR.G.b.ship.phase === 2, 'Luken sind offen');
await host.evaluate(() => { const s = WR.G.b.ship; for (const x of s.parts) if (x.kind === 'kessel') s.damage(x, 1e6, WR.G.b.player); });
for (const p of [host, c, late]) await until(p, () => WR.G.phase === 'finale', 'Absturz ist zu sehen');
await snap(c, 'schiff_finale');
for (const p of [host, c, late]) await until(p, () => /Hafen ist gerettet/.test(document.getElementById('rTitle').textContent) && !document.getElementById('result').hidden, 'gemeinsamer Sieg', null, 40000);
check(await c.evaluate(() => localStorage.getItem('wolkenritter1_fortschritt')) === before, 'im Mehrspieler wird kein Fortschritt gespeichert');
await snap(c, 'schiff_ende');
await browser.close();
console.log(bad ? `${bad} Fehler` : 'alles in Ordnung');
