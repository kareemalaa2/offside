// Core: one shared clock for every device.
// Timers and bills compare timestamps written by different devices, so a device whose
// clock or time zone is wrong would show wrong times (e.g. +10 hours). We correct the
// local clock with the web server's time (HTTP Date header) and show times in the shop's
// time zone, whatever the device is set to.

export const SHOP_TZ = 'Africa/Cairo';
const KEY = 'offside:clockOffset';
const MAX_TRUSTED_SKEW = 90 * 24 * 3600e3; // ignore absurd answers

let offset = 0;
try {
  offset = +localStorage.getItem(KEY) || 0; // last known correction, for offline starts
} catch {
  /* ignore */
}

/** Corrected "now" in ms. Use this instead of Date.now() everywhere. */
export const now = () => Date.now() + offset;
export const clockOffset = () => offset;

/** Ask the server for the real time. HEAD requests skip the service worker cache. */
export async function syncClock() {
  try {
    const sent = Date.now();
    const res = await fetch(`./manifest.webmanifest?clock=${sent}`, { method: 'HEAD', cache: 'no-store' });
    const got = Date.now();
    const server = Date.parse(res.headers.get('Date') || '');
    if (!server) return offset;
    // The Date header has 1-second resolution: aim for the middle of that second.
    const next = server + 500 - (sent + got) / 2;
    if (Math.abs(next) > MAX_TRUSTED_SKEW) return offset;
    offset = Math.abs(next) < 1500 ? 0 : Math.round(next); // ignore sub-second noise
    try {
      localStorage.setItem(KEY, String(offset));
    } catch {
      /* ignore */
    }
  } catch {
    /* offline: keep the last known correction */
  }
  return offset;
}

/** Minutes the device's time zone differs from the shop's at this moment. */
export function zoneDiffMinutes(t = now()) {
  const parts = (tz) => {
    const p = Object.fromEntries(
      new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' })
        .formatToParts(new Date(t))
        .map((x) => [x.type, +x.value]),
    );
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
  };
  try {
    return Math.round((parts(Intl.DateTimeFormat().resolvedOptions().timeZone) - parts(SHOP_TZ)) / 6e4);
  } catch {
    return 0;
  }
}
