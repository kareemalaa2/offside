// Application: password-protected deletion of history / data.
// Every deletion is synced: it removes the records from the cloud and every device.
import { ok, fail, hash } from '../../core/utils.js';
import { countToDelete, deleteHistory } from '../../domain/history.js';
import { createDefaultState, defaultDrinks } from '../../data/defaults.js';

/** Every list of records the shop keeps. */
const RECORD_LISTS = ['sessions', 'expenses', 'sales', 'buys', 'stm', 'cashm', 'closes', 'custs', 'books'];
export const CONFIRM_WORD = 'مسح';

const checkPassword = (store, password) => hash(password || '') === store.state.pw;

export const historyService = (store) => ({
  preview: (keys, before) => countToDelete(store.state, keys, before),

  /** Always re-checks the admin password, even if the admin area is unlocked. */
  delete({ keys, before, password }) {
    if (!keys.length) return fail('اختار نوع البيانات اللي عايز تمسحها');
    if (!checkPassword(store, password)) return fail('الباسورد غلط – ماتمسحش حاجة');
    const total = Object.values(countToDelete(store.state, keys, before)).reduce((a, b) => a + b, 0);
    if (!total) return fail('مفيش بيانات مطابقة للمسح');
    const r = store.commit((S) => deleteHistory(S, keys, before));
    if (r && r.ok === false) return r; // view-only account
    return ok(total);
  },

  /** Number of records an "erase everything" would remove. */
  recordCount: () => RECORD_LISTS.reduce((n, l) => n + (store.state[l] || []).length, 0),

  /**
   * Erase everything.
   *  mode 'records': all records (incl. running sessions), keep devices / prices / drinks / shop info.
   *  mode 'factory': records + setup back to a brand-new app. The admin password is kept.
   */
  wipe({ mode, password, confirm }) {
    if (!checkPassword(store, password)) return fail('الباسورد غلط – ماتمسحش حاجة');
    if ((confirm || '').trim() !== CONFIRM_WORD) return fail(`اكتب كلمة "${CONFIRM_WORD}" للتأكيد`);
    const total = this.recordCount();
    const r = store.commit((S) => {
      for (const l of RECORD_LISTS) S[l] = [];
      S.cur = null;
      S.seq = 1;
      if (mode === 'factory') {
        const fresh = createDefaultState();
        S.settings = fresh.settings;
        S.devices = fresh.devices;
        S.drinks = defaultDrinks();
      }
    });
    if (r && r.ok === false) return r; // view-only account
    return ok(total);
  },
});
