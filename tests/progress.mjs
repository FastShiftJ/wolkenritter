// Fortschritt: Tagesaufgabe, Erfolge, Lackierungen, Speichern (npm test)
globalThis.window ??= globalThis;
globalThis.WR ??= {};
await import('../js/progress.js');
let bad = 0;
const check = (ok, msg) => { console.log(ok ? '  ok    ' : '  FEHLER', msg); if (!ok) { bad++; process.exitCode = 1; } };
const KEY = 'wolkenritter1_fortschritt';
const store = (text) => { const m = new Map(text === undefined ? [] : [[KEY, text]]); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), m }; };

const s = store(), a = new WR.Progress(s), news = [];
a.onNews((t) => news.push(t));
check(a.open('') && !a.open('gold') && !a.open('gibtsnicht') && !a.open('__proto__'), 'am Anfang ist nur die normale Lackierung frei');
a.note('kill', { type: 'segler', mood: 'tag' });
check(a.has('erster') && a.open('himmel') && news.includes('Erfolg: Erster Luftsieg'), 'erster Abschuss schaltet Himmelblau frei');
a.note('kill', { type: 'segler', mood: 'tag' });
check(news.filter((n) => n === 'Erfolg: Erster Luftsieg').length === 1, 'jeder Erfolg wird nur einmal gemeldet');
for (const type of ['segler', 'hecht', 'keiler']) for (let i = 0; i < 10; i++) a.note('kill', { type, mood: 'tag' });
check(a.has('alle3') && a.open('wald') && !a.has('hundert'), 'zehn Abschüsse mit jedem Flugzeug');
check(new WR.Progress(s).has('alle3'), 'nach dem Neuladen noch da');

// Alle Aufgaben müssen lösbar sein, jeden Tag eine andere
const RealDate = Date, seen = new Set();
for (let d = 1; d <= 11; d++) {
  globalThis.Date = class extends RealDate { constructor(...x) { super(...(x.length ? x : [2027, 0, d, 12])); } };
  const p = new WR.Progress(store()), q = p.daily();
  seen.add(q.text);
  for (let i = 0; i < 200 && !p.daily().ok; i++) {
    for (const type of ['segler', 'hecht', 'keiler']) for (const mood of ['tag', 'abend', 'gewitter']) p.note('kill', { type, mood });
    for (const kind of ['turm', 'motor', 'kessel']) p.note('part', { kind });
    for (const e of ['assist', 'hit', 'win']) p.note(e);
    p.note('cloud', { dt: 1 });
  }
  if (!p.daily().ok || p.sum.days !== 1) check(false, `nicht lösbar: ${q.text}`);
}
check(seen.size === 11, `elf verschiedene Tagesaufgaben (${seen.size})`);
{
  const at = (d) => { globalThis.Date = class extends RealDate { constructor(...x) { super(...(x.length ? x : [2027, 0, d, 12])); } }; };
  at(3); const p = new WR.Progress(store()); p.daily(); p.today.ok = true; at(4);
  check(!p.daily().ok && p.daily().have === 0, 'um Mitternacht kommt eine neue Aufgabe');
}
globalThis.Date = RealDate;

for (const text of ['kaputt', 'null', '[]', '{"sum":{"kills":"x","days":-4},"done":7,"today":null}']) check(new WR.Progress(store(text)).sum.kills === 0, `beschädigter Spielstand stört nicht: ${text.slice(0, 20)}`);
const shut = { getItem() { throw new Error('gesperrt'); }, setItem() { throw new Error('gesperrt'); } }, z = new WR.Progress(shut);
z.note('kill', { type: 'segler' });
check(z.has('erster'), 'läuft auch bei gesperrtem Speicher');
console.log(bad ? `${bad} Fehler` : 'alles in Ordnung');
