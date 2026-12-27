// Weltdaten: Inseln (Höhenfelder) und Wolken (Ellipsoide). Ohne Grafik, damit die Simulation allein laufen kann.
WR.ARENA = 8600;
WR.ISLANDS = [
  { x: 500, z: -700, r: 2900, peak: 960, n: 200, s: 3 }, { x: -4900, z: -2700, r: 1750, peak: 640, n: 128, s: 11 },
  { x: -3400, z: 3500, r: 2150, peak: 560, n: 144, s: 23 }, { x: 5000, z: 2500, r: 1900, peak: 720, n: 128, s: 37 },
  { x: 2700, z: 6300, r: 1250, peak: 320, n: 88, s: 41 }, { x: 6500, z: -3300, r: 1500, peak: 470, n: 104, s: 53 },
  { x: 1700, z: -6500, r: 1550, peak: 580, n: 104, s: 61 }, { x: -7300, z: 1300, r: 1050, peak: 280, n: 80, s: 71 },
  { x: -900, z: 6900, r: 950, peak: 380, n: 72, s: 83 }, { x: -2500, z: -6500, r: 950, peak: 240, n: 72, s: 97 },
  { x: 3300, z: 900, r: 420, peak: 210, n: 48, s: 5 }, { x: -2900, z: -500, r: 380, peak: 170, n: 48, s: 7 }
];
WR.buildIsland = I => {
  const { x: cx, z: cz, r, peak, n, s } = I, half = r * 1.36, H = new Float32Array((n + 1) * (n + 1));
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
    const x = (i / n * 2 - 1) * half, z = (j / n * 2 - 1) * half, u = x / r, v = z / r;
    const k = Math.max(1, r / 900);
    const d = Math.hypot(u, v) + WR.fbm(u * 1.5 + s, v * 1.5 - s, 5) * .85;
    const base = WR.smooth(1, .05, d);
    const wx = WR.fbm(u * 2 + s * 2, v * 2, 3) * .35, wz = WR.fbm(u * 2, v * 2 + s * 3, 3) * .35;
    const ridge = WR.ridge((u + wx) * 1.15 * Math.sqrt(k) + s, (v + wz) * 1.15 * Math.sqrt(k) - s, 6);
    let h = peak * Math.pow(base, 1.7) * (.18 + 1.12 * ridge);
    h += 26 * WR.smooth(0, .22, base) + WR.fbm(x / 160, z / 160, 3) * 16 * base; // flaches Land hinter dem Strand
    h -= 34 * WR.smooth(.10, 0, base) + 1.5;
    const e = Math.max(Math.abs(u), Math.abs(v)) / 1.36; if (e > .9) h = WR.lerp(h, -36, WR.smooth(.9, .99, e));
    H[j * (n + 1) + i] = h;
  }
  I.H = H; I.half = half; I.cell = half * 2 / n;
};
WR.heightAt = (x, z) => {
  let m = -40;
  for (const I of WR.ISLANDS) {
    const fx = (x - I.x + I.half) / I.cell, fz = (z - I.z + I.half) / I.cell;
    if (fx < 0 || fz < 0 || fx >= I.n || fz >= I.n) continue;
    const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, w = I.n + 1, a = j * w + i, H = I.H;
    const h = (H[a] * (1 - u) + H[a + 1] * u) * (1 - v) + (H[a + w] * (1 - u) + H[a + w + 1] * u) * v;
    if (h > m) m = h;
  }
  return m;
};
WR.surfaceAt = (x, z) => Math.max(0, WR.heightAt(x, z));

WR.buildClouds = () => {
  const r = WR.rng(2024), C = [];
  const add = (x, y, z, rx, ry, rz) => {
    const c = { x, y, z, rx, ry, rz, puffs: [] }, big = rx > 650, n = Math.round((big ? 46 : 20) + rx / 55);
    for (let i = 0; i < n; i++) {
      // Kuppel mit flacher Unterseite: viele Ballen auf der Hülle, wenige im Kern
      const a = r() * 6.283, el = Math.pow(r(), .75) * 1.45, k = i % 4 ? .62 + r() * .25 : r() * .5;
      const nx = Math.cos(a) * Math.cos(el), ny = Math.sin(el), nz = Math.sin(a) * Math.cos(el);
      const size = (.52 + r() * .4) * Math.min(rx, rz) * (big ? .62 : .85) * (1 - ny * .25);
      c.puffs.push({ x: x + nx * k * rx, y: y + (ny * k * 1.05 - .28) * ry, z: z + nz * k * rz, s: size, nx, ny: ny - .15, nz, v: r() * 4 | 0, rot: (r() - .5) * .9 });
    }
    C.push(c);
  };
  for (const [x, z, k] of [[-2100, -3900, 1], [3300, -2700, 1.1], [2700, 3700, .9], [-5400, 5600, 1.1], [-900, 1900, .8]]) add(x, 1750 * k, z, 900 * k, 760 * k, 820 * k);
  let guard = 0;
  while (C.length < 46 && guard++ < 4000) {
    const a = r() * 6.283, d = Math.sqrt(r()) * 10500, x = Math.cos(a) * d, z = Math.sin(a) * d, rx = 260 + r() * r() * 520;
    if (C.some(c => Math.hypot(c.x - x, c.z - z) < c.rx + rx + 160)) continue;
    add(x, 1150 + r() * 1150, z, rx, rx * (.42 + r() * .16), rx * (.7 + r() * .5));
  }
  WR.CLOUDS = C;
};
// Dichte 0..1 an einem Ort
WR.cloudAt = p => {
  let m = 0;
  for (const c of WR.CLOUDS) {
    const dx = (p.x - c.x) / c.rx, dy = (p.y - c.y) / c.ry, dz = (p.z - c.z) / c.rz, q = 1 - dx * dx - dy * dy - dz * dz;
    if (q > 0 && p.y > c.y - c.ry * .62) m = Math.max(m, Math.min(1, q * 2.6));
  }
  return m;
};
// Wie viele Meter Wolke liegen zwischen zwei Punkten?
WR.cloudBetween = (a, b) => {
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, L = Math.hypot(dx, dy, dz); let sum = 0;
  for (const c of WR.CLOUDS) {
    const ex = c.rx * .86, ey = c.ry * .86, ez = c.rz * .86;
    const ox = (a.x - c.x) / ex, oy = (a.y - c.y) / ey, oz = (a.z - c.z) / ez, ux = dx / ex, uy = dy / ey, uz = dz / ez;
    const A = ux * ux + uy * uy + uz * uz, B = ox * ux + oy * uy + oz * uz, D = B * B - A * (ox * ox + oy * oy + oz * oz - 1);
    if (D <= 0) continue; const s = Math.sqrt(D), t0 = Math.max(0, (-B - s) / A), t1 = Math.min(1, (-B + s) / A);
    if (t1 > t0) sum += (t1 - t0) * L;
  }
  return sum;
};
WR.sees = (a, b) => {
  if (WR.cloudBetween(a, b) > 110) return false;
  for (let i = 1; i < 6; i++) { const t = i / 6; if (WR.heightAt(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t) > a.y + (b.y - a.y) * t) return false; }
  return true;
};
