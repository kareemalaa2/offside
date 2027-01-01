// Presentation: all dialogs that act on a single session.
import { esc, fmt, dur, num, clockHM } from '../../core/utils.js';
import { MODE, PAY, TIER } from '../../core/labels.js';
import { rateFor, playCost, sessionTotal, elapsed, drinksTotal } from '../../domain/pricing.js';
import { findSession, findDevice, sessionNo } from '../../domain/period.js';
import { ctx, ui } from '../context.js';
import { requireAuth } from '../auth.js';
import { FREE_DISCARD_MIN } from '../../application/services/sessions.js';
import { openModal, setModalBody, hideModal, toast, $, $$, shareText } from '../ui.js';
import { invoiceHtml, invoiceText, options } from '../components.js';
import { now as nowMs } from '../../core/clock.js';

const S = () => ctx.S;
const sess = (d) => findSession(S(), +d.id);
const close = () => {
  hideModal();
  ctx.render();
};

/* ---------- start ---------- */
export function openStart(deviceId, customer = '') {
  const d = findDevice(S(), deviceId);
  if (!d) return;
  openModal(`<h3>بدء جلسة – ${esc(d.name)}</h3>
    <label>نوع اللعب</label>
    <div class="seg">${['single', 'multi']
      .map((m, i) => `<label><input type="radio" name="md" value="${m}" ${i ? '' : 'checked'} data-change="startMode" data-type="${d.type}"><span>${MODE[m]}</span></label>`)
      .join('')}</div>
    <label>الفئة</label>
    <div class="seg tier-seg">${['normal', 'vip']
      .map((t, i) => `<label><input type="radio" name="tier" value="${t}" ${i ? '' : 'checked'} data-change="startMode" data-type="${d.type}"><span>${t === 'vip' ? '⭐ VIP' : TIER[t]}</span></label>`)
      .join('')}</div>
    <label>المدة بالدقائق (فارغ = عداد مفتوح)</label>
    <input id="pl" type="number" inputmode="numeric" min="1" placeholder="مفتوح" class="w100" data-input="planInput">
    <div class="ch">${[30, 60, 90, 120].map((x) => `<button class="btn sm chip" data-act="planChip" data-v="${x}">${x} د</button>`).join('')}
      <button class="btn sm chip r" data-act="planChip" data-v="">مفتوح</button></div>
    <label>بدأ اللعب من إمتى؟</label>
    <div class="ch">${[0, 5, 10, 15, 30].map((x) => `<button class="btn sm ago-chip ${x ? '' : 'r'}" data-act="agoChip" data-v="${x}">${x ? `من ${x} د` : 'دلوقتي'}</button>`).join('')}</div>
    <input id="ago" type="number" inputmode="numeric" min="0" max="240" placeholder="أو اكتب عدد الدقائق" class="w100" data-input="agoInput">
    <p id="agoNote" class="mut sm"></p>
    <label>اسم العميل (اختياري)</label>
    <input id="cu" list="cl" class="w100" value="${esc(customer)}" autocomplete="off">
    <datalist id="cl">${S().custs.map((c) => `<option value="${esc(c.name)}">${esc(c.phone)}</option>`).join('')}</datalist>
    <p>السعر: <b id="pp" class="red"></b> ج/ساعة</p>
    <div class="row"><button class="btn r grow" data-act="startSession" data-id="${d.id}">▶ ابدأ الجلسة</button><button class="btn g" data-act="closeModal">إلغاء</button></div>`);
  updatePrice(d.type);
  updateAgo();
}

const chosenMode = () => $('[name=md]:checked')?.value || 'single';
const chosenTier = () => $('[name=tier]:checked')?.value || 'normal';
function updatePrice(type) {
  $('#pp').textContent = rateFor(S().settings, type, chosenMode(), chosenTier());
}
const chosenAgo = () => Math.min(Math.max(num($('#ago')?.value), 0), 240);
function updateAgo() {
  const m = chosenAgo();
  $$('.ago-chip').forEach((b) => b.classList.toggle('r', +b.dataset.v === m));
  const at = clockHM(nowMs() - m * 6e4);
  $('#agoNote').textContent = m ? `العداد هيبدأ من ${m} دقيقة (الساعة ${at}) ويتحسب من وقتها.` : 'العداد هيبدأ من دلوقتي.';
}
function highlightChips() {
  const v = $('#pl').value;
  $$('.chip').forEach((b) => b.classList.toggle('r', b.dataset.v === v));
}

/* ---------- drinks on a session ---------- */
function drinksBody(id) {
  const s = findSession(S(), id);
  const items = s.items || [];
  return `<h3>🥤 مشروبات – ${esc(s.dn)}</h3>
    ${S().drinks
      .map((d) => {
        const q = items.find((i) => i.id === d.id)?.q || 0;
        return `<div class="line"><span>${esc(d.name)} <small class="mut">${fmt(d.price)} ج${d.track ? ` • متاح ${d.qty}` : ''}</small></span>
          <span class="stepper"><button class="btn sm" data-act="changeDrink" data-id="${id}" data-did="${d.id}" data-delta="-1">−</button><b>${q}</b><button class="btn sm r" data-act="changeDrink" data-id="${id}" data-did="${d.id}" data-delta="1">+</button></span></div>`;
      })
      .join('') || '<p class="mut">أضف مشروبات من المخزون</p>'}
    <p>إجمالي المشروبات: <b class="red">${fmt(drinksTotal(s))} ج</b></p>
    <div class="row"><button class="btn r grow" data-act="closeModal">تم</button></div>`;
}

/* ---------- invoice / summary ---------- */
export const liveInvoiceBody = (id) => {
  const s = findSession(S(), id);
  return `<h3>🧾 الحساب الحالي – جلسة #${sessionNo(s)}</h3>${invoiceHtml(S(), s)}
    <p class="mut sm">الجلسة لسه شغالة والعداد مكمل.</p>
    <div class="row"><button class="btn" data-act="shareInvoice" data-id="${id}">📤 مشاركة</button><button class="btn r grow" data-act="closeModal">إغلاق</button></div>`;
};

function summaryBody(id) {
  const s = findSession(S(), id);
  return `<h3>ملخص الحساب #${sessionNo(s)}</h3>${invoiceHtml(S(), s)}
    <label>تسجيل الدفع</label>
    <div class="row">${Object.keys(PAY).map((p) => `<button class="btn ${s.pay === p ? 'r' : ''}" data-act="setPay" data-id="${id}" data-p="${p}">${PAY[p]}</button>`).join('')}</div>
    <div class="row np"><button class="btn" data-act="shareInvoice" data-id="${id}">📤 مشاركة / واتساب</button><button class="btn" data-act="printInvoice">🖨 طباعة</button><button class="btn g" data-act="closeModal">إغلاق</button></div>`;
}
export const openSummary = (id) => openModal(summaryBody(id));

/* ---------- edit ---------- */
export function openEdit(id) {
  const s = findSession(S(), id);
  openModal(`<h3>تعديل الجلسة #${sessionNo(s)}</h3>
    <label>اسم العميل</label><input id="ec" value="${esc(s.customer)}" class="w100">
    <label>نوع اللعب</label><select id="em" class="w100">${options([['single', 'Single'], ['multi', 'Multi']], s.mode)}</select>
    <label>الفئة</label><select id="et" class="w100">${options([['normal', 'عادي'], ['vip', 'VIP']], s.tier || 'normal')}</select>
    <label>خصم (سالب) أو إضافة (موجب) بالجنيه</label><input id="ea" type="number" inputmode="decimal" step="0.5" value="${s.adj || 0}" class="w100">
    ${s.end ? `<label>حالة الدفع</label><select id="ep" class="w100">${options(Object.entries(PAY), s.pay)}</select>` : ''}
    <p class="mut sm">تغيير النوع أو الفئة يعيد حساب السعر بأسعار الإعدادات الحالية.</p>
    <div class="row"><button class="btn r grow" data-act="saveSession" data-id="${id}">حفظ</button>
      ${s.end ? `<button class="btn g" data-act="askDeleteSession" data-id="${id}">🗑 حذف</button>` : `<button class="btn danger" data-act="askDiscard" data-id="${id}">✕ إلغاء الجلسة</button>`}
      <button class="btn g" data-act="closeModal">إلغاء</button></div>`);
}

export const sessionActions = {
  closeModal: close,

  startMode: (d) => updatePrice(d.type),
  planInput: highlightChips,
  agoInput: updateAgo,
  agoChip(d) {
    $('#ago').value = +d.v ? d.v : '';
    updateAgo();
  },
  planChip(d) {
    $('#pl').value = d.v;
    highlightChips();
  },
  startSession(d) {
    const r = ctx.svc.sessions.start({
      deviceId: d.id,
      mode: chosenMode(),
      tier: chosenTier(),
      plan: num($('#pl').value),
      customer: $('#cu').value,
      ago: chosenAgo(),
    });
    if (!r.ok) toast(r.error);
    close();
  },

  pause(d) {
    ctx.svc.sessions.pause(+d.id);
    ctx.render();
  },
  resume(d) {
    ctx.svc.sessions.resume(+d.id);
    ctx.render();
  },

  openDrinks: (d) => openModal(drinksBody(+d.id)),
  changeDrink(d) {
    const r = ctx.svc.sessions.changeDrink(+d.id, d.did, +d.delta);
    if (!r.ok) toast(r.error);
    setModalBody(drinksBody(+d.id));
  },

  askSwitch(d) {
    const s = sess(d);
    const next = s.mode === 'single' ? 'multi' : 'single';
    openModal(`<h3>تحويل إلى ${MODE[next]}؟</h3>
      <p>هيتحسب ${MODE[s.mode]} لحد دلوقتي (الحساب الحالي <b class="red">${fmt(playCost(s, S().settings))} ج</b>)، وبعدها يبدأ ${MODE[next]} بسعر ${rateFor(S().settings, s.dt, next, s.tier)} ج/ساعة.</p>
      <div class="row"><button class="btn r grow" data-act="doSwitch" data-id="${s.id}">تأكيد التحويل</button><button class="btn g" data-act="closeModal">إلغاء</button></div>`);
  },
  doSwitch(d) {
    ctx.svc.sessions.switchMode(+d.id);
    close();
  },

  askEnd(d) {
    const s = sess(d);
    openModal(`<h3>إنهاء الجلسة؟</h3>
      <p>${esc(s.dn)} • المدة ${dur(elapsed(s))} • التكلفة <b class="red">${fmt(sessionTotal(s, S().settings))} ج</b></p>
      <div class="row"><button class="btn r grow" data-act="doEnd" data-id="${s.id}">تأكيد الإنهاء</button><button class="btn g" data-act="closeModal">رجوع</button></div>
      <div class="row"><button class="btn danger grow" data-act="askDiscard" data-id="${s.id}">✕ إلغاء الجلسة بدون تسجيل</button></div>`);
  },
  askDiscard(d) {
    const s = sess(d);
    if (!s || s.end) return close();
    const needPw = elapsed(s) > FREE_DISCARD_MIN * 6e4;
    openModal(`<h3>✕ إلغاء الجلسة؟</h3>
      <p>${esc(s.dn)} • المدة ${dur(elapsed(s))}</p>
      <p>الجلسة هتتقفل ومش هتتسجل خالص: مش هتظهر في السجل ولا الحسابات ولا الإيرادات.${(s.items || []).length ? ' المشروبات اللي عليها هترجع للمخزون.' : ''}</p>
      ${needPw ? `<p class="mut sm">🔒 الجلسة عدّت ${FREE_DISCARD_MIN} دقايق، فالإلغاء محتاج باسورد الإدارة.</p>` : ''}
      <div class="row"><button class="btn danger grow" data-act="doDiscard" data-id="${s.id}">تأكيد الإلغاء</button><button class="btn g" data-act="closeModal">رجوع</button></div>`);
  },
  doDiscard(d) {
    const s = sess(d);
    if (!s || s.end) return close();
    const run = () => {
      const r = ctx.svc.sessions.discard(s.id);
      close();
      toast(r.ok ? 'تم إلغاء الجلسة بدون تسجيل' : r.error);
    };
    if (elapsed(s) > FREE_DISCARD_MIN * 6e4) requireAuth(run);
    else run();
  },
  doEnd(d) {
    ctx.svc.sessions.end(+d.id);
    ctx.render();
    openSummary(+d.id);
  },

  showSummary: (d) => openSummary(+d.id),
  setPay(d) {
    ctx.svc.sessions.setPayment(+d.id, d.p);
    setModalBody(summaryBody(+d.id));
    ctx.render();
  },
  shareInvoice: (d) => shareText('فاتورة', invoiceText(S(), sess(d))),
  printInvoice: () => window.print(),

  liveInvoice(d) {
    openModal(liveInvoiceBody(+d.id));
    ui.liveInvoiceId = +d.id;
  },

  editSession: (d) => openEdit(+d.id),
  saveSession(d) {
    ctx.svc.sessions.edit(+d.id, {
      customer: $('#ec').value,
      mode: $('#em').value,
      tier: $('#et').value,
      adj: num($('#ea').value),
      pay: $('#ep')?.value,
    });
    close();
  },
  askDeleteSession(d) {
    openModal(`<h3>حذف الجلسة #${sessionNo(sess(d))}؟</h3><p>لا يمكن التراجع. المشروبات هترجع للمخزون.</p>
      <div class="row"><button class="btn r grow" data-act="doDeleteSession" data-id="${d.id}">حذف</button><button class="btn g" data-act="closeModal">إلغاء</button></div>`);
  },
  doDeleteSession(d) {
    ctx.svc.sessions.remove(+d.id);
    close();
  },
};
