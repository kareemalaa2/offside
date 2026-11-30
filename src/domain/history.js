// Domain: which stored records can be cleared, and how to pick them by date.
// Running sessions are NEVER deleted (only finished ones).
import { expenseTs } from './period.js';

/** key -> label, list name in the state, record date, extra filter */
export const HISTORY_KINDS = [
  { key: 'sessions', label: 'سجل الجلسات المنتهية (والديون)', list: 'sessions', when: (s) => s.end, only: (s) => !!s.end },
  { key: 'sales', label: 'مبيعات المشروبات المباشرة', list: 'sales', when: (x) => x.ts },
  { key: 'expenses', label: 'المصروفات', list: 'expenses', when: expenseTs },
  { key: 'cash', label: 'حركات الخزنة والتقفيلات', lists: ['cashm', 'closes'], when: (x) => x.ts ?? x.at },
  { key: 'stock', label: 'سجل المشتريات وحركة المخزون (الكميات الحالية تفضل زي ما هي)', lists: ['buys', 'stm'], when: (x) => x.ts },
  { key: 'books', label: 'الحجوزات', list: 'books', when: (b) => b.at },
  { key: 'custs', label: 'قائمة العملاء', list: 'custs', when: (c) => c.ts },
];

const listsOf = (k) => k.lists || [k.list];

/** Should this record be deleted? `before` = timestamp (only older records) or 0 (all). */
const matches = (k, rec, before) => (!k.only || k.only(rec)) && (!before || (+k.when(rec) || 0) < before);

/** How many records each selected kind would delete. */
export function countToDelete(S, keys, before = 0) {
  const out = {};
  for (const k of HISTORY_KINDS) {
    if (!keys.includes(k.key)) continue;
    out[k.key] = listsOf(k).reduce((n, l) => n + (S[l] || []).filter((r) => matches(k, r, before)).length, 0);
  }
  return out;
}

/** Remove the selected records from the state (mutates). Returns the number deleted. */
export function deleteHistory(S, keys, before = 0) {
  let n = 0;
  for (const k of HISTORY_KINDS) {
    if (!keys.includes(k.key)) continue;
    for (const l of listsOf(k)) {
      const keep = (S[l] || []).filter((r) => !matches(k, r, before));
      n += (S[l] || []).length - keep.length;
      S[l] = keep;
    }
    // clearing ALL cash history also ends the open shift
    if (k.key === 'cash' && !before) S.cur = null;
  }
  return n;
}
