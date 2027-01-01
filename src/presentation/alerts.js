// Presentation: big "device almost done / time's up" reminder.
//
// - Checked every second on every device that has the app open.
// - Shown again each time the app is opened (nothing is stored in the database),
//   so whoever opens the system sees which devices are about to finish.
// - "soon" (inside the alert window from Settings) and "over" (time's up) are separate:
//   dismissing "soon" still lets "over" pop up later.
// - When the app is in the background, a phone notification is sent (if allowed).
import { esc, dur, fmt, clockHM } from '../core/utils.js';
import { MODE, tierTag } from '../core/labels.js';
import { sessionNo } from '../domain/period.js';
import { ctx } from './context.js';
import { $, beep } from './ui.js';
import { isViewer } from './permissions.js';
import { VAPID_KEY } from '../data/firebaseConfig.js';
import { now as nowMs } from '../core/clock.js';

/** sessionId -> highest level the user has dismissed on this device ('soon' | 'over') */
const dismissed = new Map();
/** sessionId -> level already announced (sound / phone notification) */
const announced = new Map();
const RANK = { soon: 1, over: 2, ended: 3 };
/** An auto-closed session keeps its card this long (or until dismissed). */
const ENDED_SHOW_MS = 15 * 60e3;

let current = [];

export function checkAlerts(now = nowMs()) {
  // viewers don't manage devices: they only get "session ended" pushes (sent by the notifier)
  if (!isViewer()) ctx.svc.sessions.autoEndDue(now); // time's up → close it right away
  const ended = isViewer()
    ? []
    : ctx.S.sessions.filter((s) => s.auto && s.end && now - s.end < ENDED_SHOW_MS).map((s) => ({ s, kind: 'ended', left: 0 }));
  const due = isViewer() ? [] : [...ended, ...ctx.svc.sessions.dueAlerts(now)];
  const ids = new Set(due.map((a) => a.s.id));

  // forget sessions that ended / were paused / extended
  for (const id of [...dismissed.keys()]) if (!ids.has(id)) dismissed.delete(id);
  for (const id of [...announced.keys()]) if (!ids.has(id)) announced.delete(id);

  current = due.filter((a) => (RANK[dismissed.get(a.s.id)] || 0) < RANK[a.kind]);

  const fresh = current.filter((a) => (RANK[announced.get(a.s.id)] || 0) < RANK[a.kind]);
  for (const a of fresh) announced.set(a.s.id, a.kind);
  if (fresh.length) {
    beep();
    setTimeout(beep, 700);
    if (fresh.some((a) => a.kind !== 'soon')) setTimeout(beep, 1400);
    if (document.hidden) notifyPhone(fresh);
  }
  render();
}

function title(a) {
  if (a.kind === 'ended') return `⏰ وقت ${a.s.dn} خلص – الجلسة اتقفلت`;
  return a.kind === 'over' ? `⏰ انتهى وقت ${a.s.dn}` : `⚠ ${a.s.dn} قرب يخلص`;
}

function endedCardHtml(a) {
  const s = a.s;
  return `<div class="alert-card over">
    <div class="alert-title">${esc(title(a))}</div>
    <div class="alert-time">${fmt(s.amount)} ج</div>
    <div class="alert-sub">الحساب المطلوب • اتقفلت تلقائي الساعة ${clockHM(s.end)} • جلسة #${sessionNo(s)} • ${MODE[s.mode]}${tierTag(s) ? ' • VIP' : ''}${s.customer ? ' • ' + esc(s.customer) : ''}</div>
    <div class="row">
      <button class="btn big grow" data-act="dismissAlert" data-id="${s.id}" data-k="ended">✔ تمام</button>
      <button class="btn r big" data-act="alertSummary" data-id="${s.id}">🧾 الحساب</button>
    </div></div>`;
}

function cardHtml(a) {
  if (a.kind === 'ended') return endedCardHtml(a);
  const s = a.s;
  const over = a.kind === 'over';
  return `<div class="alert-card ${over ? 'over' : 'soon'}">
    <div class="alert-title">${esc(title(a))}</div>
    <div class="alert-time">${over ? '+' + dur(-a.left) : dur(a.left)}</div>
    <div class="alert-sub">${over ? 'متجاوز الوقت المحدد' : 'المتبقي على انتهاء الجلسة'} • جلسة #${sessionNo(s)} • ${MODE[s.mode]}${tierTag(s) ? ' • VIP' : ''}${s.customer ? ' • ' + esc(s.customer) : ''}</div>
    <div class="row">
      <button class="btn big grow" data-act="dismissAlert" data-id="${s.id}" data-k="${a.kind}">✔ تمام، شفته</button>
      ${isViewer() ? '' : `<button class="btn r big" data-act="alertEnd" data-id="${s.id}">■ إنهاء الجلسة</button>`}
    </div></div>`;
}

function render() {
  const box = $('#alert');
  if (!box) return;
  if (!current.length) {
    if (box.classList.contains('on')) {
      box.classList.remove('on');
      box.innerHTML = '';
    }
    return;
  }
  box.innerHTML = `<div class="alert-wrap">
      <div class="alert-head">🔔 تنبيه الأجهزة (${current.length})</div>
      ${current.map(cardHtml).join('')}
      ${current.length > 1 ? '<button class="btn w100" data-act="dismissAllAlerts">إخفاء الكل</button>' : ''}
    </div>`;
  box.classList.add('on');
}

/* ---------- phone notifications (app open in background) ---------- */
export const notificationsSupported = () => 'Notification' in window && 'serviceWorker' in navigator;
export const notificationsOn = () => notificationsSupported() && Notification.permission === 'granted';

export async function enableNotifications() {
  if (!notificationsSupported()) return 'unsupported';
  const r = await Notification.requestPermission();
  if (r === 'granted') await registerForPush();
  return r;
}

/** Save this device's push token so reminders arrive even when the app is closed. */
export async function registerForPush() {
  if (!notificationsOn() || !ctx.cloud) return false;
  try {
    const reg = await navigator.serviceWorker.ready;
    return await ctx.cloud.registerPush(reg, VAPID_KEY);
  } catch {
    return false;
  }
}

async function notifyPhone(list) {
  if (!notificationsOn()) return;
  // Windows program (OFFSIDE-Setup.exe): native Windows notifications
  if (/Electron/i.test(navigator.userAgent)) {
    for (const a of list)
      new Notification(title(a), {
        body: a.kind === 'over' ? 'الوقت المحدد خلص' : `المتبقي ${dur(a.left)}`,
        tag: 'offside-' + a.s.id,
        icon: 'icons/icon-192.png',
        requireInteraction: a.kind === 'over',
      });
    return;
  }
  try {
    const reg = await navigator.serviceWorker.ready;
    for (const a of list)
      reg.showNotification(title(a), {
        body: a.kind === 'over' ? 'الوقت المحدد خلص – افتح التطبيق' : `المتبقي ${dur(a.left)}`,
        tag: 'offside-' + a.s.id,
        renotify: true,
        requireInteraction: a.kind === 'over',
        icon: 'icons/icon-192.png',
        badge: 'icons/icon-192.png',
        vibrate: [300, 150, 300, 150, 300],
        dir: 'rtl',
        lang: 'ar',
      });
  } catch {
    /* notifications not available */
  }
}

export const alertActions = {
  dismissAlert(d) {
    dismissed.set(+d.id, d.k);
    checkAlerts();
  },
  dismissAllAlerts() {
    for (const a of current) dismissed.set(a.s.id, a.kind);
    checkAlerts();
  },
};
