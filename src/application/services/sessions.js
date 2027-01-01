// Application: session use-cases (start, pause, switch, end, pay, edit, drinks).
import { ok, fail, uid } from '../../core/utils.js';
import { elapsed, rateFor, sessionTotal, remaining } from '../../domain/pricing.js';
import { findSession, findDevice, sessionNo } from '../../domain/period.js';
import { findProduct, canTake, applyMove } from '../../domain/inventory.js';
import { now as nowMs } from '../../core/clock.js';

export const MAX_AGO_MIN = 240;
/** A running session can be cancelled without the admin password during its first minutes. */
export const FREE_DISCARD_MIN = 5;

function closeSession(S, s, at) {
  if (!s || s.end) return;
  if (s.status === 'paused') s.paused += at - s.pauseAt;
  s.end = at;
  s.status = 'done';
  s.pay = 'cash';
  s.paidAt = at;
  s.amount = sessionTotal(s, S.settings);
}

function dropSession(S, s, note) {
  if (!s) return;
  for (const i of s.items || []) {
    const d = findProduct(S, i.id);
    if (d) applyMove(S, d, i.q, 'ret', note + sessionNo(s));
  }
  S.sessions = S.sessions.filter((x) => x.id !== s.id);
}

export const sessionService = (store) => ({
  /** `ago` = minutes the customer has already been playing (forgot to start the timer). */
  start({ deviceId, mode, tier, plan, customer, ago = 0 }) {
    const late = Math.min(Math.max(+ago || 0, 0), MAX_AGO_MIN) * 6e4;
    return store.commit((S) => {
      const d = findDevice(S, deviceId);
      if (!d) return fail('الجهاز غير موجود');
      if (S.sessions.some((s) => !s.end && s.dev === deviceId)) return fail('الجهاز مشغول بالفعل');
      const s = {
        id: uid(), no: S.seq++, dev: d.id, dn: d.name, dt: d.type, mode, tier: tier === 'vip' ? 'vip' : 'normal',
        rate: rateFor(S.settings, d.type, mode, tier), plan: plan > 0 ? plan : 0,
        customer: (customer || '').trim(), start: nowMs() - late, paused: 0,
        status: 'running', pay: 'unpaid', amount: 0, adj: 0,
      };
      S.sessions.push(s);
      return ok(s);
    });
  },

  pause(id) {
    store.commit((S) => {
      const s = findSession(S, id);
      if (!s || s.status !== 'running') return;
      s.status = 'paused';
      s.pauseAt = nowMs();
    });
  },

  resume(id) {
    store.commit((S) => {
      const s = findSession(S, id);
      if (!s || s.status !== 'paused') return;
      s.paused += nowMs() - s.pauseAt;
      s.status = 'running';
      s.pauseAt = 0;
    });
  },

  /** Close the current billing segment and continue in the other mode. */
  switchMode(id) {
    store.commit((S) => {
      const s = findSession(S, id);
      if (!s || s.end) return;
      const t = elapsed(s);
      const next = s.mode === 'single' ? 'multi' : 'single';
      (s.segs = s.segs || []).push({ mode: s.mode, rate: s.rate, ms: t - (s.segBase || 0) });
      s.segBase = t;
      s.mode = next;
      s.rate = rateFor(S.settings, s.dt, next, s.tier);
    });
  },

  end(id) {
    store.commit((S) => closeSession(S, findSession(S, id), nowMs()));
  },

  /**
   * Close every running timed session whose time is up, at the exact planned minute
   * (so it's billed for exactly its time, even if no device was open at that moment).
   * Returns the sessions it closed. Off when Settings → autoEnd is false.
   */
  autoEndDue(now = nowMs()) {
    const S = store.state;
    if (S.settings.autoEnd === false || store.readOnly) return [];
    const due = S.sessions.filter((s) => !s.end && s.plan && s.status === 'running' && remaining(s, now) <= 0);
    if (!due.length) return [];
    store.commit((T) => {
      for (const d of due) {
        const s = findSession(T, d.id);
        if (!s || s.end) continue;
        closeSession(T, s, now + remaining(s, now)); // remaining <= 0 → the planned end moment
        s.auto = true;
      }
    });
    return due;
  },

  setPayment(id, pay) {
    store.commit((S) => {
      const s = findSession(S, id);
      if (!s) return;
      s.pay = pay;
      s.paidAt = pay === 'unpaid' ? null : nowMs();
    });
  },

  edit(id, { customer, mode, tier, adj, pay }) {
    store.commit((S) => {
      const s = findSession(S, id);
      if (!s) return;
      s.customer = customer.trim();
      const newTier = tier === 'vip' ? 'vip' : tier === 'normal' ? 'normal' : s.tier || 'normal';
      if (mode !== s.mode || newTier !== (s.tier || 'normal')) {
        s.mode = mode;
        s.tier = newTier;
        s.rate = rateFor(S.settings, s.dt, mode, newTier);
      }
      s.adj = adj;
      if (s.end) {
        if (pay && pay !== s.pay) {
          s.pay = pay;
          s.paidAt = pay === 'unpaid' ? null : nowMs();
        }
        s.amount = sessionTotal(s, S.settings);
      }
    });
  },

  /** Delete a finished session and return its drinks to stock. */
  remove(id) {
    store.commit((S) => dropSession(S, findSession(S, id), 'حذف جلسة #'));
  },

  /** Cancel a running session (opened by mistake): nothing is recorded, drinks go back to stock. */
  discard(id) {
    return store.commit((S) => {
      const s = findSession(S, id);
      if (!s || s.end) return fail('الجلسة مش شغالة');
      dropSession(S, s, 'إلغاء جلسة #');
      return ok();
    });
  },

  changeDrink(id, drinkId, delta) {
    return store.commit((S) => {
      const s = findSession(S, id);
      const k = findProduct(S, drinkId);
      if (!s || !k || s.end) return ok();
      const items = (s.items = s.items || []);
      let line = items.find((x) => x.id === drinkId);
      if (delta > 0 && !canTake(k, delta)) return fail('نفد المخزون: ' + k.name);
      if (!line) {
        if (delta < 0) return ok();
        line = { id: drinkId, n: k.name, p: k.price, c: k.cost || 0, q: 0 };
        items.push(line);
      }
      line.q += delta;
      applyMove(S, k, -delta, 'sess', 'جلسة #' + sessionNo(s));
      if (line.q <= 0) s.items = items.filter((x) => x !== line);
      return ok();
    });
  },

  /**
   * Running timed sessions that are "almost over" or "time's up" right now.
   * Pure read: nothing is saved, so every device (and every app open) gets its own reminder.
   */
  dueAlerts(now = nowMs()) {
    const S = store.state;
    const before = (+S.settings.alert || 0) * 6e4;
    const out = [];
    for (const s of S.sessions) {
      if (s.end || !s.plan || s.status !== 'running') continue;
      const left = remaining(s, now);
      if (left <= 0) out.push({ s, kind: 'over', left });
      else if (left <= before) out.push({ s, kind: 'soon', left });
    }
    return out;
  },
});
