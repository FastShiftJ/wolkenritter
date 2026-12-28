// Übertragungsformat: Lage der Flugzeuge als Zahlenliste, Flugzeuge in Ereignissen als Platznummer 0–9.
const { WR, THREE } = globalThis;

/** Muss bei Gastgeber und Mitspielern gleich sein. Bei jeder Änderung am Protokoll erhöhen. */
export const PROTOCOL = 2;

/** Kennung des Spielstands: Protokoll, Landschaft, Wolken und Flugzeugdaten müssen übereinstimmen. */
export function worldMark() {
  let h = 7;
  for (const ch of JSON.stringify([WR.TYPES, WR.ZONES, WR.ARENA, WR.SHIP.PARTS, WR.SHIP.KIND])) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return [PROTOCOL, WR.ISLANDS.length, WR.CLOUDS.length, (h >>> 0).toString(36)].join('.');
}

const BIT = { wreck: 1, crewed: 2, firing: 4, boost: 8, fire: 16, seen: 32, stall: 64, brokenL: 128, brokenR: 256 };
const POS = 20, VEL = 10, ROT = 4000, CTL = 50;
const int = Math.round;

/** [Ort ×3, Tempo ×3, Drehung ×4, Quer-, Höhen-, Seitenruder, Leistung, Last, Merkmale] */
export function packPlane(p, seen = false) {
  const { pos, vel, quat: q, ctl: c } = p;
  const bits = (p.wreck ? BIT.wreck : 0) | (p.crewed ? BIT.crewed : 0) | (p.firing ? BIT.firing : 0) | (c.boost && p.boost > 0 ? BIT.boost : 0)
    | (p.fire > 0 ? BIT.fire : 0) | (seen ? BIT.seen : 0) | (p.stall > 0.3 ? BIT.stall : 0) | (p.broken & 1 ? BIT.brokenL : 0) | (p.broken & 2 ? BIT.brokenR : 0);
  return [int(pos.x * POS), int(pos.y * POS), int(pos.z * POS), int(vel.x * VEL), int(vel.y * VEL), int(vel.z * VEL),
    int(q.x * ROT), int(q.y * ROT), int(q.z * ROT), int(q.w * ROT), int(c.ail * CTL), int(c.elev * CTL), int(c.rud * CTL), int(p.power * CTL), int(p.G * 5), bits];
}

/** Liefert { pos, vel, quat, ail, elev, rud, power, G, Merkmale } oder null bei unbrauchbaren Werten. */
export function unpackPlane(a) {
  if (!Array.isArray(a) || a.length < 16 || !a.every(Number.isFinite)) return null;
  const V3 = THREE.Vector3, bits = a[15];
  const s = {
    pos: new V3(a[0], a[1], a[2]).multiplyScalar(1 / POS), vel: new V3(a[3], a[4], a[5]).multiplyScalar(1 / VEL),
    quat: new THREE.Quaternion(a[6], a[7], a[8], a[9]), ail: a[10] / CTL, elev: a[11] / CTL, rud: a[12] / CTL, power: a[13] / CTL, G: a[14] / 5,
  };
  for (const k in BIT) s[k] = !!(bits & BIT[k]);
  if (s.quat.lengthSq() < 1e6 || Math.abs(s.pos.x) > 40000 || Math.abs(s.pos.z) > 40000 || Math.abs(s.pos.y) > 20000 || s.vel.length() > 500) return null;
  s.quat.normalize();
  return s;
}

/** Schäden: fünf Teile, Restzeit des Brandes, abgebrochene Flügel. */
export const packDamage = (p) => [...WR.PARTS.map((k) => int(p.dmg[k] * 1000)), int(Math.max(0, p.fire) * 10), p.broken];

export function applyDamage(p, d) {
  WR.PARTS.forEach((k, i) => { p.dmg[k] = d[i] / 1000; });
  p.fire = d[5] / 10;
  p.broken = d[6];
}

export const packStats = (p) => [p.kills, p.deaths, p.assists, p.saved];
export const applyStats = (p, [kills, deaths, assists, saved]) => Object.assign(p, { kills, deaths, assists, saved });

const f1 = (v) => int(v * 10) / 10;
export const packVec = (v) => [f1(v.x), f1(v.y), f1(v.z)];
export const packChute = (c) => [c.who.slot, packVec(c.pos), packVec(c.vel), f1(c.t), f1(c.open), c.down ? f1(c.down) : 0, f1(c.sway)];
export function unpackChute([slot, pos, vel, t, open, down, sway], planes) {
  const who = planes[slot];
  return { who, team: who.team, pos: new THREE.Vector3(...pos), vel: new THREE.Vector3(...vel), t, open, down: down || undefined, sway };
}

/** Spielernamen kommen aus dem Netz: Steuerzeichen und Klammern entfernen, Länge begrenzen. */
export const cleanName = (n) => String(n ?? '').replace(/[\p{C}<>&"]/gu, '').trim().slice(0, 14) || 'Pilot';
export const cleanPaint = (k) => (typeof k === 'string' && /^[a-z]{0,12}$/.test(k) ? k : '');
export const cleanType = (t) => (typeof t === 'string' && Object.hasOwn(WR.TYPES, t) ? t : 'segler');
