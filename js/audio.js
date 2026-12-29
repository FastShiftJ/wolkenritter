// Ton: alles wird live erzeugt, keine Dateien.
{
  const { clamp, rand } = WR;
  WR.Sound = class {
    constructor() { this.vol = .7; this.muted = false; this.ctx = null; }
    unlock() {
      if (this.ctx) { if (this.ctx.state !== 'running') this.ctx.resume().catch(() => { }); return; } const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      try { const c = this.ctx = new AC, n = this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = n.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; this.out = c.createGain(); const cp = c.createDynamicsCompressor(); cp.threshold.value = -16; cp.ratio.value = 5; this.out.connect(cp).connect(c.destination); this.world = c.createGain(); this.world.connect(this.out); this.world.gain.value = 0; this.apply();
        const loop = (type, f, q) => { const s = c.createBufferSource(); s.buffer = n; s.loop = true; const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const g = c.createGain(); g.gain.value = 0; s.connect(fl).connect(g).connect(this.world); s.start(rand(0, 1)); return { fl, g, s }; };
        const engine = () => { const g = c.createGain(), lp = c.createBiquadFilter(), pan = c.createStereoPanner ? c.createStereoPanner() : c.createGain(); g.gain.value = 0; lp.type = 'lowpass'; lp.frequency.value = 700; lp.Q.value = 1.2; const o = [['sawtooth', 1, .34], ['square', .5, .3], ['sawtooth', 1.503, .13], ['triangle', 2.01, .2]].map(([t, m, v]) => { const x = c.createOscillator(), h = c.createGain(); x.type = t; h.gain.value = v; x.connect(h).connect(lp); x.start(); return { x, m }; }); const am = c.createOscillator(), ag = c.createGain(), mg = c.createGain(); am.type = 'sine'; ag.gain.value = .32; mg.gain.value = .75; am.connect(ag).connect(mg.gain); am.start(); lp.connect(mg).connect(g).connect(pan).connect(this.world); return { g, lp, o, am, pan }; };
        this.eng = engine(); this.oth = [engine(), engine(), engine()]; this.wind = loop('bandpass', 600, .5); this.rattle = loop('lowpass', 95, 2); this.fireN = loop('bandpass', 420, .6); this.rainN = loop('highpass', 2400, .4); this.drone = engine(); this.drone.lp.Q.value = 3; const h = this.horn = { o: c.createOscillator(), g: c.createGain() }; h.o.type = 'square'; h.o.frequency.value = 510; h.g.gain.value = 0; const hf = c.createBiquadFilter(); hf.type = 'lowpass'; hf.frequency.value = 1500; h.o.connect(hf).connect(h.g).connect(this.world); h.o.start(); } catch (e) { this.ctx = null; }
    }
    apply() { if (this.ctx) this.out.gain.setTargetAtTime(this.muted ? 0 : this.vol * this.vol * 1.3, this.ctx.currentTime, .03); }
    hush(on) { if (this.ctx) this.world.gain.setTargetAtTime(on ? 0 : 1, this.ctx.currentTime, .08); }
    burst(f0, f1, len, vol, type = 'lowpass', pan = 0, q = .7) { const c = this.ctx; if (!c || c.state !== 'running' || vol < .004) return; const t = c.currentTime, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + len); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0008, t + len); let o = g; if (pan && c.createStereoPanner) { o = c.createStereoPanner(); o.pan.value = clamp(pan, -1, 1); g.connect(o); } s.connect(f).connect(g); o.connect(this.world); s.start(t, rand(0, 1.5), len + .05); }
    tone(f0, f1, len, vol, type = 'sine', at = 0, ui) { const c = this.ctx; if (!c || c.state !== 'running') return; const t = c.currentTime + at, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + len); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(vol, t + .008); g.gain.exponentialRampToValueAtTime(.0006, t + len); o.connect(g).connect(ui ? this.out : this.world); o.start(t); o.stop(t + len + .02); }
    shot(big, vol, pan) { if (big) { this.burst(1500, 180, .16, .5 * vol, 'lowpass', pan); this.tone(150, 48, .12, .42 * vol, 'triangle'); } else { this.burst(2600, 500, .075, .36 * vol, 'lowpass', pan); this.tone(210, 80, .055, .2 * vol, 'triangle'); } }
    /** Verzögerter Ton: Schall braucht für 340 m eine Sekunde */
    later(d, f) { if (d < 120) f(); else setTimeout(() => { if (this.ctx && this.world.gain.value > .1) f(); }, Math.min(4000, d / 340 * 1000)); }
    thunder(near) { if (near > .75) { this.burst(5200, 900, .22, .9 * near, 'highpass', 0, .5); this.burst(2600, 120, .7, .9 * near); } const v = .25 + .6 * near; this.burst(260, 45, 3.4, 1.1 * v); for (let i = 0; i < 3; i++) setTimeout(() => this.burst(rand(140, 260), 40, rand(1, 2), rand(.4, .8) * v), rand(180, 1100)); this.tone(52, 26, 2.2, .35 * v); }
    flak(vol, pan) { this.burst(700, 90, .5, .8 * vol, 'lowpass', pan); this.tone(120, 40, .28, .5 * vol, 'triangle'); }
    whizz(pan) { this.burst(rand(2600, 3800), rand(700, 1100), .13, .22, 'bandpass', pan, 3); }
    clank(vol, pan) { this.burst(3400, 1500, .06, .22 * vol, 'bandpass', pan, 5); this.tone(rand(900, 1500), 500, .05, .06 * vol, 'square'); }
    whale() { const n = [[146, 92, 0, 1.9], [98, 73, .15, 2.4], [220, 130, .5, 1.5]]; for (const [a, b, t, l] of n) { this.tone(a, b, l, .16, 'sawtooth', t); this.tone(a * 1.01, b * .99, l, .12, 'triangle', t); } }
    reward() { [659, 784, 988, 1319].forEach((f, i) => this.tone(f, f, .34, .09, 'triangle', i * .09, 1)); }
    boom(vol, pan) { this.burst(900, 60, 1.6, 1.1 * vol, 'lowpass', pan); this.burst(3200, 300, .3, .4 * vol, 'lowpass', pan); this.tone(95, 28, .9, .8 * vol, 'sine'); }
    hitMe() { this.burst(1900, 300, .12, .55, 'bandpass', rand(-.6, .6), 1.4); this.tone(rand(300, 420), 120, .1, .22, 'square'); }
    hitFoe() { this.tone(1500, 1100, .05, .1, 'triangle'); }
    beep() { this.tone(880, 880, .09, .09, 'sine', 0, 1); this.tone(1320, 1320, .12, .08, 'sine', .1, 1); }
    click() { this.tone(540, 700, .05, .08, 'triangle', 0, 1); }
    warn() { this.tone(760, 560, .16, .13, 'square', 0, 1); }
    fanfare(win) { (win ? [392, 523, 659, 784, 1047] : [440, 392, 330, 262]).forEach((f, i) => { this.tone(f, f, i === (win ? 4 : 3) ? 1.1 : .28, .16, 'triangle', i * .17, 1); this.tone(f / 2, f / 2, .3, .08, 'sawtooth', i * .17, 1); }); }
    // me: Flugzeug an der Kamera (oder null), others: [{d, pan, power, type, dop}]
    update(me, others, dt, air = {}) {
      const c = this.ctx; if (!c || c.state !== 'running') return; const t = c.currentTime, S = (p, v, k = .05) => p.setTargetAtTime(v, t, k), base = { segler: 74, hecht: 92, keiler: 58 };
      const set = (E, type, pw, v, vol, dop) => { const f = base[type] * (.55 + .5 * pw + v / 900) * dop; for (const o of E.o) S(o.x.frequency, f * o.m); S(E.am.frequency, f / 4); S(E.lp.frequency, 260 + pw * 900 + v * 1.6); S(E.g.gain, vol); };
      if (me) { set(this.eng, me.type, me.power, me.V, .09 + .17 * me.power, 1); const v = me.V / 160; S(this.wind.g.gain, clamp(v * v * .2 + Math.abs(me.G - 1) * .012, 0, .42)); S(this.wind.fl.frequency, 380 + me.V * 5); S(this.rattle.g.gain, clamp(me.stall * 1.3 + Math.max(0, me.G - 6) * .12, 0, 1.3)); S(this.fireN.g.gain, me.fire > 0 ? .16 : 0); const on = me.stall > .3 && t * 5 % 1 < .55; S(this.horn.g.gain, on ? .05 : 0, .008); } else { S(this.eng.g.gain, 0, .2); S(this.wind.g.gain, .05, .3); S(this.rattle.g.gain, 0); S(this.fireN.g.gain, 0); S(this.horn.g.gain, 0, .01); }
      S(this.rainN.g.gain, (air.rain || 0) * (.05 + (me ? me.V / 2600 : 0)), .3); const Z = air.ship; if (Z) { for (const o of this.drone.o) S(o.x.frequency, 31 * o.m * Z.k); S(this.drone.am.frequency, 4.2 * Z.k); S(this.drone.lp.frequency, 210); S(this.drone.g.gain, .5 * Math.exp(-Z.d / 420) * Z.k, .15); if (this.drone.pan.pan) S(this.drone.pan.pan, clamp(Z.pan, -1, 1)); } else S(this.drone.g.gain, 0, .3);
      this.oth.forEach((E, i) => { const o = others[i]; if (!o) { S(E.g.gain, 0, .15); return; } set(E, o.type, o.power, 100, .34 * Math.exp(-o.d / 170), clamp(o.dop, .6, 1.6)); if (E.pan.pan) S(E.pan.pan, clamp(o.pan, -1, 1)); });
    }
  };
}
