// Core: pure, framework-free helpers shared by every layer.
import { now as nowMs, SHOP_TZ, zoneDiffMinutes } from './clock.js';

export const round2 = (n) => Math.round(n * 100) / 100;
export const sum = (arr, pick) => arr.reduce((acc, x) => acc + (+pick(x) || 0), 0);
export const fmt = (n) => round2(n).toLocaleString('en-US');

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

const pad = (x) => String(x).padStart(2, '0');

/** ms -> "HH:MM:SS" */
export const dur = (ms) => {
  const s = Math.floor(ms / 1000);
  return [(s / 3600) | 0, ((s % 3600) / 60) | 0, s % 60].map(pad).join(':');
};

/** timestamp -> "YYYY-MM-DD" in the shop's time zone (same day on every device). */
const DAY_FMT = new Intl.DateTimeFormat('en-CA', { timeZone: SHOP_TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
export const dayKey = (t) => DAY_FMT.format(new Date(t));

const TIME_FMT = new Intl.DateTimeFormat('en-GB', { timeZone: SHOP_TZ, dateStyle: 'short', timeStyle: 'short' });
export const fmtTime = (t) => (t ? TIME_FMT.format(new Date(t)) : '—');

/** timestamp -> "HH:MM" / "HH:MM:SS" in the shop's time zone. */
const HM_FMT = new Intl.DateTimeFormat('en-GB', { timeZone: SHOP_TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const HMS_FMT = new Intl.DateTimeFormat('en-GB', { timeZone: SHOP_TZ, hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
export const clockHM = (t) => HM_FMT.format(new Date(t));
export const clockHMS = (t) => HMS_FMT.format(new Date(t));

/** timestamp -> value for <input type="datetime-local"> */
export const toLocalInput = (ts) =>
  new Date(ts - new Date(nowMs()).getTimezoneOffset() * 6e4).toISOString().slice(0, 16);

/** Midnight (shop time zone) of today, as a timestamp. */
export const startOfToday = () => {
  const diff = zoneDiffMinutes() * 6e4; // device zone minus shop zone
  return new Date(nowMs() - diff).setHours(0, 0, 0, 0) + diff;
};

/** Same djb2-xor hash as the desktop version, so existing passwords keep working. */
export const hash = (t) => {
  let h = 5381;
  for (const c of String(t)) h = ((h * 33) ^ c.charCodeAt(0)) >>> 0;
  return '' + h;
};

export const norm = (t) => String(t || '').trim().toLowerCase();

/** Arabic-Indic digits -> Latin, strip spaces. */
export const digits = (t) =>
  String(t || '')
    .replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))
    .replace(/\s+/g, '');

export const PHONE_RE = /^\+?\d{7,15}$/;

/** Monotonic numeric id (Date.now based, never repeats within a session). */
let lastId = 0;
export const uid = () => {
  const n = nowMs();
  lastId = n > lastId ? n : lastId + 1;
  return lastId;
};

export const num = (v, fallback = 0) => {
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : fallback;
};

/** Result helpers used by application services. */
export const ok = (value) => ({ ok: true, value });
export const fail = (error) => ({ ok: false, error });
