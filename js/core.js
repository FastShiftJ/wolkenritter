// Wolkenritter – gemeinsame Hilfen. Alle Dateien sind einfache Skripte und hängen sich an WR.
var WR = {};
WR.clamp = (v, a, b) => v < a ? a : v > b ? b : v;
WR.lerp = (a, b, t) => a + (b - a) * t;
WR.smooth = (a, b, x) => { const t = WR.clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
WR.damp = (a, b, rate, dt) => a + (b - a) * (1 - Math.exp(-rate * dt));
WR.rng = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
WR.rand = (a, b) => a + Math.random() * (b - a);
WR.pick = a => a[Math.random() * a.length | 0];

// Wertrauschen, 2D, -1..1
{
  const r = WR.rng(77), P = new Uint8Array(512), G = new Float32Array(256);
  const p = [...Array(256).keys()];
  for (let i = 255; i > 0; i--) { const j = r() * (i + 1) | 0;[p[i], p[j]] = [p[j], p[i]]; }
  for (let i = 0; i < 512; i++) P[i] = p[i & 255];
  for (let i = 0; i < 256; i++) G[i] = r() * 2 - 1;
  WR.noise = (x, y) => {
    const X = Math.floor(x), Y = Math.floor(y), fx = x - X, fy = y - Y;
    const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
    const xi = X & 255, yi = Y & 255, a = P[xi] + yi, b = P[xi + 1] + yi;
    const n00 = G[P[a]], n10 = G[P[b]], n01 = G[P[a + 1]], n11 = G[P[b + 1]];
    return (n00 + (n10 - n00) * u) * (1 - v) + (n01 + (n11 - n01) * u) * v;
  };
  WR.fbm = (x, y, o) => { let s = 0, a = .5; for (let i = 0; i < o; i++) { s += a * WR.noise(x, y); x = x * 2.03 + 17.1; y = y * 2.03 - 9.7; a *= .5; } return s; };
  WR.ridge = (x, y, o) => { let s = 0, a = .5, w = 1; for (let i = 0; i < o; i++) { let n = 1 - Math.abs(WR.noise(x, y)); n *= n * w; w = WR.clamp(n * 1.6, 0, 1); s += a * n; x = x * 2.07 + 5.3; y = y * 2.07 + 31.7; a *= .5; } return s; };
}
