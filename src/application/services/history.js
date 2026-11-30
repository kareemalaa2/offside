// Application: password-protected deletion of history / data.
// The deletion is synced: it removes the records from the cloud and every device.
import { ok, fail, hash } from '../../core/utils.js';
import { countToDelete, deleteHistory } from '../../domain/history.js';

export const historyService = (store) => ({
  preview: (keys, before) => countToDelete(store.state, keys, before),

  /** Always re-checks the admin password, even if the admin area is unlocked. */
  delete({ keys, before, password }) {
    if (!keys.length) return fail('اختار نوع البيانات اللي عايز تمسحها');
    if (hash(password || '') !== store.state.pw) return fail('الباسورد غلط – ماتمسحش حاجة');
    const total = Object.values(countToDelete(store.state, keys, before)).reduce((a, b) => a + b, 0);
    if (!total) return fail('مفيش بيانات مطابقة للمسح');
    const r = store.commit((S) => deleteHistory(S, keys, before));
    if (r && r.ok === false) return r; // view-only account
    return ok(total);
  },
});
