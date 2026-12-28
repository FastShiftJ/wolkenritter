// Lädt die Spiellogik (einfache Skripte) in Node und danach die Netzmodule. Kein Browser nötig.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
for (const f of ['three.min', 'core', 'world', 'flight', 'ai', 'ship', 'battle']) vm.runInThisContext(readFileSync(join(ROOT, 'js', `${f}.js`), 'utf8'), { filename: f });
for (const I of WR.ISLANDS) WR.buildIsland(I);
WR.buildClouds();
export const { HostSession } = await import('../js/net/hostSession.js');
export const { RemoteSession } = await import('../js/net/remoteSession.js');
export const codec = await import('../js/net/codec.js');

export const checks = { bad: 0 };
export const check = (ok, msg) => { console.log(ok ? '  ok    ' : '  FEHLER', msg); if (!ok) { checks.bad++; process.exitCode = 1; } };

/** Leitung zwischen Gastgeber und Mitspielern mit unregelmäßiger Laufzeit; die Reihenfolge bleibt erhalten. */
export class Wire {
  constructor(min = 0.04, max = 0.12) { Object.assign(this, { min, max, now: 0, list: [], bytes: 0, sent: 0, last: new Map() }); }

  post(to, from, text) {
    const key = `${from}>${to}`, at = Math.max(this.now + this.min + Math.random() * (this.max - this.min), this.last.get(key) || 0);
    this.last.set(key, at);
    this.bytes += text.length;
    this.sent++;
    this.list.push({ to, from, at, text });
  }

  run(dt, host, clients) {
    this.now += dt;
    host.advance(dt);
    for (const c of clients.values()) c.advance(dt);
    const due = this.list.filter((w) => w.at <= this.now).sort((a, b) => a.at - b.at);
    this.list = this.list.filter((w) => w.at > this.now);
    for (const { to, from, text } of due) {
      const msg = JSON.parse(text);
      if (to === 0) host.peers.get(from)?.receive(msg);
      else clients.get(to)?.receive(msg);
    }
  }
}
