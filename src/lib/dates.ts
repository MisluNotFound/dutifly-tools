const slash = /^(\d{1,2})\/(\d{1,2})\/(\d{4}|\d{2})$/;
const months = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ");
const day = 86400000;
export const dayFirst = (values: string[]) =>
  values.some((s) => Number(slash.exec(s)?.[1]) > 12);

export function dateValue(text = "", dmy = false): number {
  if (/^\d{5}(?:\.\d+)?$/.test(text)) {
    const serial = Math.floor(Number(text));
    return serial <= 99999 ? Date.UTC(1899, 11, 30) + serial * day : NaN;
  }
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text);
  const sl = slash.exec(text);
  const named = /^([A-Za-z]{3,9})\s+(\d{1,2}),?\s+(\d{4})$/.exec(text);
  let y: number, m: number, d: number;
  if (iso) [y, m, d] = iso.slice(1).map(Number);
  else if (sl) {
    y = +sl[3] + (sl[3].length === 2 ? 2000 : 0);
    [m, d] = dmy ? [+sl[2], +sl[1]] : [+sl[1], +sl[2]];
  } else if (named) {
    [y, m, d] = [+named[3], months.indexOf(named[1].slice(0, 3).toLowerCase()) + 1, +named[2]];
  } else return NaN;
  const t = Date.UTC(y, m - 1, d), dt = new Date(t);
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d ? t : NaN;
}
