import { prepare, type Prepared } from "./input";
import { directionEvidence, scopeError } from "./engine";

const member =
  /^(?:card\s*(?:member|holder|user)|employee|持卡人)(?:\s*name)?$/i;
export function cardFile(p: Prepared) {
  const { grid: g } = p.config;
  return (
    g.rows[g.header].some(
      (h) =>
        member.test(h) ||
        /^(card(?:\s*(?:#|no\.?|ending|number|last 4))?|last 4|卡号|信用卡号|appears on your statement as)$/i.test(
          h,
        ),
    ) ||
    /credit[ _-]?card|business[ _-]?card|corporate[ _-]?card|信用卡/i.test(
      [g.file, g.sheet, ...g.rows.slice(0, g.header).flat()].join(" "),
    )
  );
}
export function multipleCards(bank: Prepared, books?: Prepared) {
  if (bank.accounts.length < 2) return false;
  if (cardFile(bank)) return true;
  if (!books) return false;
  const { grid, map } = books.config;
  return (
    (cardFile(books) ||
      /^charges?$/i.test(grid.rows[grid.header][map.out] || "")) &&
    bank.accounts.every((id) =>
      /^(?:[-*x •]*\d{3,}|.*\b(?:visa|amex|card|mastercard)\b.*)$/i.test(id),
    )
  );
}
export function cardRows(bank: Prepared) {
  const { grid: g } = bank.config;
  const holder = g.rows[g.header].findIndex((h) => member.test(h));
  const rows = new Map<string, { id: string; member: string; count: number }>();
  for (const l of bank.valid) {
    const info = rows.get(l.account) ?? {
      id: l.account,
      member: l.raw[holder] || "",
      count: 0,
    };
    info.count++;
    rows.set(l.account, info);
  }
  return [...rows.values()];
}
export function checkSetup(bank: Prepared, books: Prepared, days: number) {
  if (books.error) return;
  const together = multipleCards(bank, books)
    ? prepare({ ...bank.config, combine: true, account: "" })
    : undefined;
  const multi = !!together && !together.error;
  // A single selected card still needs a sign check when currencies block combining.
  const all = multi ? together! : bank;
  if (all.error || scopeError(all, books)) return;
  const direction = directionEvidence(all.valid, books.valid, days);
  if (!multi && !direction.reverse) return;
  return { multi, all, direction };
}
