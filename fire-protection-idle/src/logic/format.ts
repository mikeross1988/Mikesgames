const NAMED = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx', 'Sp', 'Oc', 'No', 'Dc'];
function suffix(tier: number): string {
  if (tier < NAMED.length) return NAMED[tier];
  const n = tier - NAMED.length;
  return String.fromCharCode(97 + Math.floor(n / 26)) + String.fromCharCode(97 + (n % 26));
}
/** Big-number formatting. Always short (<= 9 chars), never NaN/Infinity or e-notation. */
export function fmt(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '0';
  if (n < 1000) return Number.isInteger(n) ? String(n) : String(Math.round(n * 10) / 10);
  let t = Math.floor(Math.log10(n) / 3);
  let v = n / 1000 ** t;
  if (v >= 999.95) { v /= 1000; t++; }
  const digits = v >= 100 ? 1 : 2;
  return v.toFixed(digits) + suffix(t);
}
export function fmtDuration(sec: number): string {
  sec = Math.max(0, Math.floor(sec));
  if (sec < 60) return sec + 's';
  if (sec < 3600) return Math.floor(sec / 60) + 'm ' + (sec % 60) + 's';
  return Math.floor(sec / 3600) + 'h ' + Math.floor((sec % 3600) / 60) + 'm';
}
