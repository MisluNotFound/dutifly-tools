import { useRef, useState } from "react";
import { Check, Landmark, BookOpen, UploadCloud, X } from "lucide-react";
import {
  fields,
  labels,
  setup,
  type Grid,
  type Config,
  type Side,
  type Prepared,
} from "./input";
import { dollars } from "../../lib/money";
export type Slot = {
  sheets?: Grid[];
  config?: Config;
  error?: string;
  pending?: boolean;
};
export function Upload({
  side,
  slot,
  prepared: p,
  compact,
  cardScope,
  onPair,
  onLoad,
  setConfig,
  remove,
}: {
  side: Side;
  slot: Slot;
  prepared?: Prepared;
  compact: boolean;
  cardScope: boolean;
  onPair: (files: File[]) => void;
  onLoad: (file: File) => void;
  setConfig: (c: Config) => void;
  remove: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [dropError, setDropError] = useState(false);
  const bank = side === "bank",
    title = bank ? "Bank statement" : "QuickBooks register",
    Icon = bank ? Landmark : BookOpen;
  const c = slot.config,
    g = c?.grid;
  const change = (patch: Partial<Config>) => setConfig({ ...c!, ...patch });
  const mapError = !!p?.error && !p.error.includes("Select one account");
  return (
    <section
      className={"slot qb-slot" + (over ? " drag" : "") + (p ? " loaded" : "")}
      aria-label={title}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        if (e.dataTransfer.files.length === 2) {
          onPair(Array.from(e.dataTransfer.files));
          return;
        }
        const multiple = e.dataTransfer.files.length > 1;
        setDropError(multiple);
        if (multiple) return;
        const file = e.dataTransfer.files[0];
        if (file) onLoad(file);
      }}
    >
      <input
        hidden
        ref={input}
        type="file"
        aria-label={title + " file"}
        accept={
          bank
            ? ".csv,.tsv,.txt,.xlsx,.xls,.xlsm,.ofx,.qfx,.qbo"
            : ".csv,.tsv,.txt,.xlsx,.xls,.xlsm"
        }
        onChange={(e) => {
          setDropError(false);
          const file = e.target.files?.[0];
          if (file) onLoad(file);
          e.target.value = "";
        }}
      />
      <button className="slot-main" onClick={() => input.current?.click()}>
        <span className="slot-top">
          <span className="doc-icon">
            <Icon />
          </span>
          <small>{g ? "Loaded" : "Required"}</small>
        </span>
        <strong>{title}</strong>
        <span className="hint">
          {bank
            ? "Posted bank or card transactions"
            : "Account register or transaction detail report"}
        </span>
        <span className="slot-action">
          {slot.pending ? (
            "Reading locally…"
          ) : g ? (
            <>
              <Check /> {g.file} · Replace
            </>
          ) : (
            <>
              <UploadCloud /> Choose or drop file
            </>
          )}
        </span>
      </button>
      {(p || slot.pending || slot.error) && (
        <button
          className="qb-link"
          onClick={remove}
          aria-label={"Remove " + title}
        >
          <X /> Remove
        </button>
      )}
      {dropError && (
        <p role="alert">
          Drop one export per box. For multiple statements, compare one account
          and period at a time.
        </p>
      )}
      {slot.error && <p role="alert">{slot.error}</p>}
      {p && c && g && (
        <>
          {(slot.sheets?.length ?? 0) > 1 && (
            <label>
              Worksheet
              <select
                aria-label="Worksheet"
                value={g.sheet}
                onChange={(e) =>
                  setConfig(
                    setup(
                      slot.sheets!.find((s) => s.sheet === e.target.value)!,
                      side,
                    ),
                  )
                }
              >
                {slot.sheets!.map((s) => (
                  <option key={s.sheet}>{s.sheet}</option>
                ))}
              </select>
            </label>
          )}
          {!!g.skippedSheets?.length && (
            <p role="alert">
              Oversized tabs skipped: {g.skippedSheets.join(", ")}. Export those
              tabs as CSV if needed.
            </p>
          )}
          {compact && !mapError ? (
            <p className="qb-loadsummary">
              {p.valid.length} transactions{" "}
              {p.accounts.length > 1
                ? " · " +
                  p.accounts.length +
                  (cardScope ? " cards" : " accounts")
                : ""}{" "}
              · Add the other export to compare.
            </p>
          ) : (
            <>
              {p.accounts.length > 1 && (
                <label>
                  Compare account
                  <select
                    value={c.combine ? "__combined" : c.account}
                    onChange={(e) =>
                      change({
                        account:
                          e.target.value === "__combined" ? "" : e.target.value,
                        combine: cardScope && e.target.value === "__combined",
                      })
                    }
                  >
                    <option value="">Choose one account</option>
                    {cardScope && (
                      <option value="__combined">
                        Combine cards on the same statement
                      </option>
                    )}
                    {p.accounts.map((a) => (
                      <option key={a}>{a}</option>
                    ))}
                  </select>
                </label>
              )}
              {p.error && <p role="alert">{p.error}</p>}
              {p.valid.length > 0 && (
                <>
                  <p className="qb-loadsummary">
                    {p.valid.length} transactions · {p.first} – {p.last}
                  </p>
                  <div className="qb-examples">
                    {p.valid.slice(0, 2).map((l) => (
                      <div className="qb-bar" key={l.row}>
                        <span>
                          #{l.row} · {l.name || l.memo || l.date}
                        </span>{" "}
                        <code>{dollars(l.cents)}</code>
                      </div>
                    ))}
                  </div>
                </>
              )}
              <div className="qb-settings">
                <label>
                  Amount direction
                  <select
                    value={Number(c.flip)}
                    onChange={(e) => change({ flip: !!Number(e.target.value) })}
                  >
                    <option value={0}>
                      {c.split
                        ? "As mapped below"
                        : c.map.direction >= 0
                          ? "Debit = out"
                          : "Negative = out"}
                    </option>
                    <option value={1}>
                      {c.split
                        ? "Swap in and out"
                        : c.map.direction >= 0
                          ? "Credit = out"
                          : "Positive = out"}
                    </option>
                  </select>
                </label>
                <label>
                  Date order
                  <select
                    value={Number(c.dmy)}
                    onChange={(e) => change({ dmy: !!Number(e.target.value) })}
                  >
                    <option value={0}>Month / day</option>
                    <option value={1}>Day / month</option>
                  </select>
                </label>
              </div>
              <details open={mapError || undefined}>
                <summary>
                  Map columns ·{" "}
                  {g.synthetic
                    ? "no header detected"
                    : "header row " + (g.header + 1)}
                </summary>
                <div className="qb-settings">
                  {!g.synthetic && (
                    <label>
                      Header row
                      <select
                        value={g.header}
                        onChange={(e) =>
                          setConfig(setup(g, side, Number(e.target.value)))
                        }
                      >
                        {g.rows.slice(0, 60).map((r, i) => (
                          <option key={i} value={i}>
                            {i + 1} ·{" "}
                            {r.filter(Boolean).join(" / ").slice(0, 70)}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  <label>
                    Amount format
                    <select
                      value={Number(c.split)}
                      onChange={(e) =>
                        change({ split: !!Number(e.target.value), flip: false })
                      }
                    >
                      <option value={0}>Single column</option>
                      <option value={1}>Separate in / out</option>
                    </select>
                  </label>
                  {fields
                    .filter((f) =>
                      c.split
                        ? f !== "amount" && f !== "direction"
                        : f !== "in" && f !== "out",
                    )
                    .map((f) => (
                      <label key={f}>
                        {labels[f]}
                        <select
                          value={c.map[f]}
                          onChange={(e) =>
                            change({
                              map: { ...c.map, [f]: Number(e.target.value) },
                              account: "",
                              combine: false,
                            })
                          }
                        >
                          <option value={-1}>
                            {f === "date" || f === "amount"
                              ? "Choose column"
                              : "Unused"}
                          </option>
                          {g.rows[g.header].map((h, i) => (
                            <option key={i} value={i}>
                              {i + 1} · {h || "Untitled"}{" "}
                              {g.rows[g.header + 1]?.[i]?.slice(0, 35)}
                            </option>
                          ))}
                        </select>
                      </label>
                    ))}
                </div>
                <p>
                  Keep bank references and QuickBooks numbers even when they
                  differ. We also check payee, memo and document numbers. Unused
                  references are still checked for repeated entries. ISO and
                  Excel dates retain their order.
                </p>
              </details>
            </>
          )}
          {!!p.invalid.length && (
            <details>
              <summary>{p.invalid.length} unreadable rows</summary>
              {p.invalid.slice(0, 12).map((l) => (
                <p key={l.row}>
                  #{l.row} · {l.why} {l.raw.join(" ")}
                </p>
              ))}
            </details>
          )}
        </>
      )}
    </section>
  );
}
