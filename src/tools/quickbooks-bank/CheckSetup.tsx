import { useState } from "react";
import { CreditCard, ArrowRight, ArrowLeftRight } from "lucide-react";
import type { Prepared, Config } from "./input";
import { cardRows, type checkSetup } from "./preflight";
import { directionEvidence, pretty } from "./engine";
import { abs } from "../../lib/money";

export function CheckSetup({
  proposal,
  books,
  bank,
  ccy,
  days,
  accept,
  edit,
  reset,
}: {
  proposal: NonNullable<ReturnType<typeof checkSetup>>;
  books: Prepared;
  bank: Prepared;
  ccy: string;
  days: number;
  accept: (c: Config) => void;
  edit: () => void;
  reset: () => void;
}) {
  const { all, multi } = proposal;
  const [one, setOne] = useState(multi ? bank.config.account : "");
  const [keep, setKeep] = useState(false);
  const cards = cardRows(all);
  const rows = one ? all.valid.filter((l) => l.account === one) : all.valid;
  const { opposite, reverse } = one
    ? directionEvidence(rows, books.valid, days)
    : proposal.direction;
  const flip = reverse && !keep;
  const config = {
    ...all.config,
    account: one || all.config.account,
    combine: multi && !one,
    flip: flip ? !all.config.flip : all.config.flip,
  };
  const example =
    rows.find((l) => (flip ? l.cents > 0n : l.cents < 0n)) ?? rows[0];
  const simple = !config.split && config.map.direction < 0;
  const label = multi
    ? one
      ? "Compare selected card"
      : `Combine ${cards.length} cards & compare`
    : flip
      ? "Reverse bank signs & compare"
      : "Compare as shown";
  return (
    <section className="qb-preflight" aria-label="Confirm comparison">
      <div className="qb-bar">
        <span className="eyebrow">Before comparing · {ccy}</span>
        <button className="qb-link" onClick={reset}>
          Reset
        </button>
      </div>
      <h2>
        {multi
          ? "Do these cards share one company statement?"
          : "How does your bank show purchases?"}
      </h2>
      {!multi && bank.excluded > 0 && (
        <p className="qb-warning">
          {bank.excluded} rows excluded by account selection.
        </p>
      )}
      {multi && (
        <>
          <p>
            QuickBooks has one register with {books.valid.length} entries.
            Include every card billed on that statement.
          </p>
          <div className="qb-cards">
            {cards.map((c) => (
              <div key={c.id} className={one && c.id !== one ? "excluded" : ""}>
                <CreditCard size={18} />
                <div>
                  <strong>Card {c.id.replace(/^-/, "")}</strong>
                  <small>{c.member}</small>
                </div>
                <b>{c.count} rows</b>
              </div>
            ))}
          </div>
        </>
      )}
      <div className="qb-sign">
        <ArrowLeftRight size={18} />
        <div>
          <strong>
            {simple
              ? config.flip
                ? "Positive amounts are purchases"
                : "Negative amounts are purchases"
              : flip
                ? "Swap bank inflows and outflows"
                : "Use the current inflows and outflows"}
          </strong>
          {reverse && (
            <p>
              {opposite} bank rows have opposite signs in QuickBooks.{" "}
              {keep
                ? "Keeping the original signs."
                : simple && config.flip
                  ? "We’ll count negative amounts as refunds or payments."
                  : "We’ll reverse the bank signs for this comparison."}
            </p>
          )}
          {example && (
            <small>
              Example · {example.name || example.date} ·{" "}
              {pretty(abs(example.cents), ccy)}{" "}
              {(flip ? -example.cents : example.cents) < 0n
                ? "spent"
                : "received or credited"}
            </small>
          )}
        </div>
      </div>
      <div className="qb-bar">
        <strong>
          {rows.length} statement rows · {books.valid.length} QuickBooks rows
        </strong>
        {multi && (
          <label>
            Statement scope
            <select
              value={one}
              onChange={(e) => {
                setOne(e.target.value);
                setKeep(false);
              }}
            >
              <option value="">All cards on one statement</option>
              {cards.map((c) => (
                <option value={c.id} key={c.id}>
                  Only card {c.id.replace(/^-/, "")} · {c.count} rows
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {!!one && (
        <p className="qb-warning" role="alert">
          {all.valid.length - rows.length} statement rows will be excluded. Use
          this only if your register covers this card alone.
        </p>
      )}
      <div className="qb-bar qb-next">
        <button className="primary" onClick={() => accept(config)}>
          {label} <ArrowRight />
        </button>
        <button onClick={edit}>Check direction & files</button>
        {reverse && (
          <button className="qb-link" onClick={() => setKeep(!keep)}>
            {keep ? "Use suggested signs" : "Keep current signs"}
          </button>
        )}
      </div>
    </section>
  );
}
