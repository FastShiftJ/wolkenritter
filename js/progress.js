// Fortschritt: Lackierungen, Erfolge und Tagesaufgabe. Zählt nur, wenn man allein fliegt; im Mehrspieler wird nichts gespeichert.
{
  const KEY = 'wolkenritter1_fortschritt'; // eigener Eintrag, die bisherigen Einstellungen bleiben unberührt
  // col: base Rumpf, acc Bug und Flügelspitzen, dark Unterkante und Ruder, belly Bauch, band Ringe hinten am Rumpf
  WR.PAINTS = {
    '': { name: 'Wolkenritter' },
    himmel: { name: 'Himmelblau', goal: 'erster', col: { base: '#7cc4e8', acc: '#fff6e6', dark: '#1f5f96', belly: '#d8eef6' } },
    hornisse: { name: 'Hornisse', goal: 'ass5', col: { base: '#f4b81c', acc: '#1d1b1a', dark: '#1d1b1a', belly: '#e8dfc2', band: '#1d1b1a' } },
    flamingo: { name: 'Flamingo', goal: 'tage3', col: { base: '#f58fae', acc: '#fff1ea', dark: '#8e2f63', belly: '#fbd3da' } },
    wald: { name: 'Waldläufer', goal: 'alle3', col: { base: '#6f8a45', acc: '#f0c14b', dark: '#2f4a2c', belly: '#c5cba0', band: '#58743a' } },
    donner: { name: 'Donnerkeil', goal: 'sturm', col: { base: '#39455c', acc: '#f7e14a', dark: '#161c2b', belly: '#8fa3bd', band: '#f7e14a' } },
    silber: { name: 'Quecksilber', goal: 'heil', col: { base: '#c9d1d6', acc: '#ff7a1a', dark: '#5b6770', belly: '#9aa7ae' } },
    wal: { name: 'Walfänger', goal: 'wal', col: { base: '#f3ead9', acc: '#c81f44', dark: '#4a2d52', belly: '#b9a5bf', band: '#4a2d52' } },
    gold: { name: 'Goldstück', goal: 'tage10', col: { base: '#e2b13c', acc: '#fff3c9', dark: '#8a5a12', belly: '#f1d98c' } }
  };
  // sum: Zähler über alle Gefechte, sonst wird der Erfolg im Gefecht gemeldet
  WR.GOALS = {
    erster: { name: 'Erster Luftsieg', text: 'Schieße ein Flugzeug ab.', sum: 'kills', n: 1 },
    doppel: { name: 'Doppelschlag', text: 'Zwei Abschüsse in 15 Sekunden.' },
    ass5: { name: 'Fliegerass', text: 'Fünf Abschüsse in einem Gefecht.' },
    heil: { name: 'Ohne Kratzer', text: 'Gewinne ein Gefecht, ohne deine Maschine zu verlieren.' },
    schirm: { name: 'Sanfte Landung', text: 'Rette dich dreimal mit dem Fallschirm.', sum: 'chutes', n: 3 },
    echt: { name: 'Alles im Griff', text: 'Gewinne ein Gefecht mit der echten Steuerung.' },
    sturm: { name: 'Sturmreiter', text: 'Gewinne ein Gefecht im Gewitter.' },
    blitz: { name: 'Blitzableiter', text: 'Überstehe einen Blitzeinschlag.' },
    turm: { name: 'Entwaffnet', text: 'Zerstört alle acht Geschütztürme des Donnerwals in einem Einsatz.' },
    wal: { name: 'Walfänger', text: 'Bezwinge den Donnerwal.' },
    alle3: { name: 'Drei Handschriften', text: 'Zehn Abschüsse mit jedem der drei Flugzeuge.', sum: 'three', n: 30 },
    hundert: { name: 'Altmeister', text: '100 Abschüsse insgesamt.', sum: 'kills', n: 100 },
    tage3: { name: 'Drei gute Tage', text: 'Erfülle drei Tagesaufgaben.', sum: 'days', n: 3 },
    tage10: { name: 'Stammpilot', text: 'Erfülle zehn Tagesaufgaben.', sum: 'days', n: 10 }
  };
  // on(Ereignis, Angaben) liefert, wie viel dazukommt
  const T = [
    { text: 'Schieße 3 Gegner mit dem Mauersegler ab', n: 3, on: (e, x) => e === 'kill' && x.type === 'segler' },
    { text: 'Schieße 3 Gegner mit dem Pfeilhecht ab', n: 3, on: (e, x) => e === 'kill' && x.type === 'hecht' },
    { text: 'Schieße 3 Gegner mit dem Eisenkeiler ab', n: 3, on: (e, x) => e === 'kill' && x.type === 'keiler' },
    { text: 'Zerstöre 4 Geschütztürme des Donnerwals', n: 4, on: (e, x) => e === 'part' && x.kind === 'turm' },
    { text: 'Zerstöre 2 Motoren des Donnerwals', n: 2, on: (e, x) => e === 'part' && x.kind === 'motor' },
    { text: 'Schieße 2 Gegner im Gewitter ab', n: 2, on: (e, x) => e === 'kill' && x.mood === 'gewitter' },
    { text: 'Schieße 3 Gegner im Abendlicht ab', n: 3, on: (e, x) => e === 'kill' && x.mood === 'abend' },
    { text: 'Hilf bei 3 Abschüssen deiner Kameraden mit', n: 3, on: e => e === 'assist' },
    { text: 'Triff 80-mal', n: 80, on: e => e === 'hit' },
    { text: 'Beende ein Gefecht mit einem Sieg', n: 1, on: e => e === 'win' },
    { text: 'Fliege insgesamt 60 Sekunden durch Wolken', n: 60, on: (e, x) => e === 'cloud' ? x.dt : 0 }
  ];
  const day = (d = new Date) => d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
  const num = v => Number.isFinite(v) && v > 0 ? v : 0;
  WR.Progress = class {
    constructor(store) {
      if (!store) try { store = window.localStorage; } catch (e) { /* gesperrt: dann ohne Sichern */ }
      this.store = store; this.listeners = []; let d = {}; try { d = JSON.parse(store.getItem(KEY) || '{}') || {}; } catch (e) { } const s = d.sum || {}, t = d.today || {};
      this.sum = { kills: num(s.kills), chutes: num(s.chutes), days: num(s.days), segler: num(s.segler), hecht: num(s.hecht), keiler: num(s.keiler) }; this.done = {}; for (const k in WR.GOALS) if (d.done && d.done[k]) this.done[k] = 1; this.today = { day: t.day | 0, n: num(t.n), ok: !!t.ok }; this.daily();
    }
    save() { try { this.store.setItem(KEY, JSON.stringify({ sum: this.sum, done: this.done, today: this.today })); } catch (e) { } }
    /** Aufgabe des Tages; um Mitternacht kommt eine neue */
    daily() { const t = day(); if (this.today.day !== t) this.today = { day: t, n: 0, ok: false }; const n = Math.round(Date.UTC(t / 10000 | 0, (t / 100 | 0) % 100 - 1, t % 100) / 864e5); return { ...T[n * 5 % T.length], n: T[n * 5 % T.length].n, have: Math.min(T[n * 5 % T.length].n, Math.floor(this.today.n)), ok: this.today.ok }; }
    count(k) { return k === 'three' ? ['segler', 'hecht', 'keiler'].reduce((a, t) => a + Math.min(10, this.sum[t]), 0) : this.sum[k]; }
    has(goal) { return !!this.done[goal]; }
    open(paint) { const P = Object.hasOwn(WR.PAINTS, paint) && WR.PAINTS[paint]; return !!P && (!P.goal || this.has(P.goal)); }
    onNews(f) { this.listeners.push(f); }
    tell(title, text) { for (const f of this.listeners) f(title, text); }
    reach(goal) { if (this.done[goal]) return; this.done[goal] = 1; const p = Object.values(WR.PAINTS).find(q => q.goal === goal); this.tell('Erfolg: ' + WR.GOALS[goal].name, p ? 'Neue Lackierung „' + p.name + '“ im Hangar' : WR.GOALS[goal].text); this.save(); }
    /** Ein Ereignis aus dem Gefecht zählen */
    note(e, x = {}) {
      if (e === 'kill') { this.sum.kills++; if (Object.hasOwn(this.sum, x.type)) this.sum[x.type]++; } if (e === 'chute') this.sum.chutes++;
      let keep = e !== 'cloud' && e !== 'hit'; this.daily(); const t = this.today; if (!t.ok) { const q = this.daily(), add = +q.on(e, x) || 0; if (add) { t.n += add; if (t.n >= q.n) { t.ok = keep = true; this.sum.days++; this.tell('Tagesaufgabe geschafft', q.text); } } }
      for (const k in WR.GOALS) { const g = WR.GOALS[k]; if (g.sum && !this.done[k] && this.count(g.sum) >= g.n) this.reach(k); } if (keep) this.save();
    }
  };
}
