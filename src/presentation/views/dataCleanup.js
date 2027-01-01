// Presentation: "delete history / data" (Settings). Always asks for the admin password.
import { HISTORY_KINDS } from '../../domain/history.js';
import { CONFIRM_WORD } from '../../application/services/history.js';
import { ctx } from '../context.js';
import { $, $$, toast, openModal, hideModal } from '../ui.js';
import { now as nowMs } from '../../core/clock.js';

export const cleanupBox = () => `<div class="box danger-box"><b>🗑 حذف السجلات والبيانات</b>
  <p class="sm mut">مسح السجل القديم أو أي بيانات (جلسات منتهية، مبيعات، مصروفات، خزنة، مخزون، حجوزات، عملاء) – كله أو اللي أقدم من تاريخ معيّن. بيطلب باسورد الإدارة، والمسح بيتشال من كل الأجهزة.</p>
  <div class="row"><button class="btn danger" data-act="openCleanup">🗑 حذف السجلات…</button>
    <button class="btn danger" data-act="openWipe">☢ مسح كل البيانات…</button></div></div>`;

const selectedKeys = () => $$('.clean-kind:checked').map((x) => x.value);
const beforeTs = () => {
  if ($('#cleanRange')?.value !== 'before') return 0;
  const d = $('#cleanBefore')?.value;
  return d ? new Date(d + 'T00:00:00').getTime() : -1; // -1 = date not chosen yet
};

function refreshCounts() {
  const before = beforeTs();
  $('#cleanBeforeWrap').hidden = $('#cleanRange').value !== 'before';
  const counts = before < 0 ? {} : ctx.svc.history.preview(HISTORY_KINDS.map((k) => k.key), before);
  for (const k of HISTORY_KINDS) $('#cnt-' + k.key).textContent = before < 0 ? '' : `(${counts[k.key] || 0})`;
  const keys = selectedKeys();
  const total = keys.reduce((n, k) => n + (counts[k] || 0), 0);
  const el = $('#cleanTotal');
  el.textContent =
    before < 0 ? 'اختار التاريخ' : !keys.length ? 'اختار نوع البيانات' : total ? `هيتمسح ${total} سجل نهائياً` : 'مفيش سجلات مطابقة';
  el.className = total && keys.length && before >= 0 ? 'red' : 'mut';
  $('#cleanGo').disabled = !(total && keys.length && before >= 0);
}

export const cleanupActions = {
  openCleanup() {
    openModal(`<h3>🗑 حذف السجلات والبيانات</h3>
      <p class="warn sm">⚠ المسح نهائي ومش بيرجع، وبيتشال من السحابة وكل الأجهزة. يُفضّل تعمل نسخة احتياطية الأول. الجلسات الشغالة دلوقتي مش بتتمسح.</p>
      <label>إيه اللي يتمسح؟</label>
      <div class="clean-list">
        ${HISTORY_KINDS.map((k) => `<label class="check"><input type="checkbox" class="clean-kind" value="${k.key}" data-change="cleanPreview"> ${k.label} <small class="mut" id="cnt-${k.key}"></small></label>`).join('')}
        <label class="check"><input type="checkbox" id="cleanAll" data-change="cleanSelectAll"> <b>تحديد الكل</b></label>
      </div>
      <label>المدة</label>
      <select id="cleanRange" class="w100" data-change="cleanPreview">
        <option value="before">السجلات الأقدم من تاريخ…</option>
        <option value="all">كل السجلات (من الأول للآخر)</option>
      </select>
      <div id="cleanBeforeWrap"><label>امسح اللي قبل يوم</label><input id="cleanBefore" type="date" class="w100" data-change="cleanPreview"></div>
      <p><b id="cleanTotal" class="mut"></b></p>
      <label>باسورد الإدارة للتأكيد</label>
      <input id="cleanPw" type="password" inputmode="numeric" autocomplete="off" class="w100">
      <div class="row">
        <button class="btn" data-act="exportFile">💾 نسخة احتياطية الأول</button>
        <button class="btn danger grow" id="cleanGo" data-act="doCleanup" disabled>🗑 حذف نهائي</button>
        <button class="btn g" data-act="closeModal">إلغاء</button>
      </div>`);
    // default date: start of this month
    const d = new Date(nowMs());
    $('#cleanBefore').value = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
    refreshCounts();
  },
  cleanPreview: refreshCounts,
  cleanSelectAll(d, el) {
    $$('.clean-kind').forEach((x) => (x.checked = el.checked));
    refreshCounts();
  },
  openWipe() {
    const n = ctx.svc.history.recordCount();
    openModal(`<h3>☢ مسح كل البيانات</h3>
      <p class="warn sm">⚠ ده بيمسح كل حاجة نهائياً من السحابة ومن كل الأجهزة – ومش بيرجع. اعمل نسخة احتياطية الأول.</p>
      <label class="check wipe-opt"><input type="radio" name="wipeMode" value="records" checked>
        <span><b>مسح كل السجلات</b> (${n} سجل)<br><small class="mut">الجلسات (حتى الشغالة)، المبيعات، المصروفات، الخزنة والتقفيلات، المشتريات وحركة المخزون، الحجوزات، العملاء. الأجهزة والأسعار وقائمة المشروبات وبيانات المحل بتفضل.</small></span></label>
      <label class="check wipe-opt"><input type="radio" name="wipeMode" value="factory">
        <span><b>إعادة ضبط كاملة (زي تطبيق جديد)</b><br><small class="mut">كل السجلات + الأجهزة والأسعار والمشروبات وبيانات المحل يرجعوا للإعدادات الأصلية. باسورد الإدارة وحسابات الدخول بيفضلوا زي ما هم.</small></span></label>
      <label>اكتب كلمة <b class="red">${CONFIRM_WORD}</b> للتأكيد</label>
      <input id="wipeConfirm" class="w100" autocomplete="off">
      <label>باسورد الإدارة</label>
      <input id="wipePw" type="password" inputmode="numeric" autocomplete="off" class="w100">
      <div class="row">
        <button class="btn" data-act="exportFile">💾 نسخة احتياطية الأول</button>
        <button class="btn danger grow" data-act="doWipe">☢ مسح نهائي</button>
        <button class="btn g" data-act="closeModal">إلغاء</button>
      </div>`);
  },
  doWipe() {
    const mode = $('[name=wipeMode]:checked')?.value || 'records';
    const r = ctx.svc.history.wipe({ mode, password: $('#wipePw').value, confirm: $('#wipeConfirm').value });
    if (!r.ok) {
      $('#wipePw').value = '';
      return toast(r.error);
    }
    hideModal();
    ctx.render();
    toast(mode === 'factory' ? 'تمت إعادة الضبط بالكامل ✔' : `تم مسح ${r.value} سجل ✔`);
  },
  doCleanup() {
    const before = beforeTs();
    if (before < 0) return toast('اختار التاريخ');
    const r = ctx.svc.history.delete({ keys: selectedKeys(), before, password: $('#cleanPw').value });
    if (!r.ok) {
      $('#cleanPw').value = '';
      return toast(r.error);
    }
    hideModal();
    ctx.render();
    toast(`تم حذف ${r.value} سجل ✔`);
  },
};
