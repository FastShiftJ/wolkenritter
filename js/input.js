// Eingaben: Tastatur, Maus, Finger. cur = Zeiger im Bild (-1..1), stick = Knüppel, dazu Schub, Feuer und Aktionen.
{
  const { clamp, damp } = WR;
  WR.Input = class {
    constructor(el, act) {
      this.el = el; this.act = act; this.keys = {}; this.cur = { x: 0, y: 0 }; this.mouse = { x: 0, y: 0, on: false }; this.stick = { x: 0, y: 0 }; this.rud = 0; this.thr = .9; this.fireM = this.fireT = this.boostT = false; this.mode = 'einfach'; this.active = false; this.touch = matchMedia('(pointer:coarse)').matches; this.finger = null; this.stickId = null; this.src = 'mouse'; this.hold = null; this.sens = 1; this.invert = false; this.kx = this.ky = this.kr = 0;
      addEventListener('keydown', e => { if (e.target.matches?.('input[type=text]')) return; if (!this.active) { if (e.code === 'Escape' || e.code === 'KeyP') { act('pause'); e.preventDefault(); } return; } if (e.ctrlKey || e.metaKey || e.altKey) return; const c = e.code; if (/^(Space|Arrow|Tab)/.test(c)) e.preventDefault(); if (e.repeat) return; this.keys[c] = true; const m = { Escape: 'pause', KeyP: 'pause', KeyC: 'view', KeyT: 'target', Tab: 'target', KeyG: 'radio', KeyM: 'mute', Enter: 'enter' }[c]; if (m) act(m); if (c === 'Space') act('skip'); if (c === 'KeyJ') this.startHold(); });
      addEventListener('keyup', e => { this.keys[e.code] = false; if (e.code === 'KeyJ') this.hold = null; }); addEventListener('blur', () => { this.release(); act('blur'); });
      el.addEventListener('pointerdown', e => { if (!this.active) return; e.preventDefault(); try { el.setPointerCapture(e.pointerId); } catch (x) { } if (e.pointerType === 'mouse') { this.setTouch(false); if (e.button === 0) this.fireM = true; if (e.button === 2) act('target'); this.move(e); } else { this.setTouch(true); act('skip'); if (this.mode === 'einfach' && this.finger === null) { this.finger = e.pointerId; this.move(e); } } });
      el.addEventListener('pointermove', e => { if (this.active) this.move(e); }); const up = e => { if (e.pointerType === 'mouse') { if (e.button === 0 || e.type !== 'pointerup') this.fireM = false; } else if (e.pointerId === this.finger) { this.finger = null; } }; el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
      addEventListener('contextmenu', e => { if (this.active) e.preventDefault(); }); el.addEventListener('wheel', e => { if (!this.active) return; e.preventDefault(); this.thr = clamp(this.thr - Math.sign(e.deltaY) * .06, 0, 1); }, { passive: false });
      for (const t of ['gesturestart', 'dblclick']) document.addEventListener(t, e => e.preventDefault()); document.addEventListener('touchmove', e => { if (this.active && e.cancelable) e.preventDefault(); }, { passive: false });
    }
    setTouch(v) { if (this.touch !== v) { this.touch = v; this.act('touch'); } }
    startHold() { this.hold = 0; }
    release() { this.keys = {}; this.fireM = this.fireT = this.boostT = false; this.finger = null; this.hold = null; this.stick.x = this.stick.y = this.rud = 0; this.stickId = null; this.act('release'); }
    move(e) { const w = innerWidth, h = innerHeight, m = Math.min(w, h) / 2; if (e.pointerType === 'mouse') { this.mouse.x = clamp((e.clientX - w / 2) / m, -1.6, 1.6); this.mouse.y = clamp((e.clientY - h / 2) / m, -1, 1); this.src = 'mouse'; } else if (e.pointerId === this.finger) { this.src = 'touch'; this.mouse.x = clamp((e.clientX - w / 2) / m, -1.6, 1.6); this.mouse.y = clamp((e.clientY - 58 - h / 2) / m, -1, 1); } }
    get fire() { return this.keys.Space || this.fireM || this.fireT; }
    get boost() { return this.keys.ShiftLeft || this.keys.ShiftRight || this.boostT; }
    update(dt) {
      const k = this.keys, x = (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0), y = (k.KeyS || k.ArrowDown ? 1 : 0) - (k.KeyW || k.ArrowUp ? 1 : 0), r = (k.KeyE ? 1 : 0) - (k.KeyQ ? 1 : 0); if (x || y) this.src = 'keys';
      this.kx = damp(this.kx, x, x ? 5 : 11, dt); this.ky = damp(this.ky, y, y ? 5 : 11, dt); this.kr = damp(this.kr, r, 7, dt); this.held = y > 0 ? (this.held || 0) + dt : 0; if (k.KeyR) this.thr = Math.min(1, this.thr + dt * .7); if (k.KeyF) this.thr = Math.max(0, this.thr - dt * .7);
      const c = this.cur; if (this.src === 'keys') { c.x = this.kx * .8; c.y = -this.ky * .7; } // wie am Steuerknüppel: S zieht hoch, W drückt runter
      else if (this.src === 'touch') { if (this.finger === null) { c.x = damp(c.x, 0, 7, dt); c.y = damp(c.y, 0, 7, dt); } else { c.x = damp(c.x, this.mouse.x, 16, dt); c.y = damp(c.y, this.mouse.y, 16, dt); } } else { c.x = this.mouse.x; c.y = this.mouse.y; }
      if (this.hold !== null) { this.hold += dt; if (this.hold > .75) { this.hold = null; this.act('eject'); } }
    }
    // Knüppel für die echte Steuerung: x Rollen, y Ziehen
    axes() {
      let x, y; const curve = v => Math.sign(v) * Math.abs(v) ** 1.45; if (this.stickId !== null || (this.touch && this.src !== 'keys')) { x = curve(this.stick.x); y = curve(this.stick.y); } else if (this.src === 'keys') { x = this.kx; y = this.ky * (this.ky > 0 ? .8 + .2 * WR.smooth(1.1, 1.8, this.held) : 1); } else { const d = v => Math.abs(v) < .04 ? 0 : clamp((Math.abs(v) - .04) / .7, 0, 1) * Math.sign(v); x = curve(d(this.mouse.x)) * this.sens; y = curve(d(this.mouse.y)) * this.sens; }
      return { x: clamp(x, -1, 1), y: clamp(this.invert ? -y : y, -1, 1), r: clamp(this.kr + this.rud, -1, 1) };
    }
    bindButton(el, down, up) { const s = new Set; el.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); if (e.pointerType !== 'mouse') this.setTouch(true); try { el.setPointerCapture(e.pointerId); } catch (x) { } s.add(e.pointerId); el.classList.add('on'); down(e); }); const f = e => { if (!s.delete(e.pointerId)) return; el.classList.remove('on'); up && up(e); }; el.addEventListener('pointerup', f); el.addEventListener('pointercancel', f); el.addEventListener('lostpointercapture', f); }
    bindStick(el, knob, set, axis) { let id = null; const mv = e => { const r = el.getBoundingClientRect(), R = r.width / 2, H = r.height / 2; let x = (e.clientX - r.left - R) / (R * .72), y = (e.clientY - r.top - H) / (H * .72); if (axis === 'x') y = 0; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } knob.style.transform = `translate(${x * R * .62}px,${y * H * .62}px)`; set(x, y); }; el.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); if (id !== null) return; id = e.pointerId; try { el.setPointerCapture(id); } catch (x) { } this.setTouch(true); if (!axis) { this.stickId = id; this.src = 'touch'; } mv(e); }); el.addEventListener('pointermove', e => { if (e.pointerId === id) mv(e); }); const f = e => { if (e.pointerId !== id) return; id = null; if (!axis) this.stickId = null; knob.style.transform = ''; set(0, 0); }; el.addEventListener('pointerup', f); el.addEventListener('pointercancel', f); el.addEventListener('lostpointercapture', f); }
  };
}
