import { useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { statement, register } from "./cardSample";
import { ArrowRight, ArrowDownToLine, LockKeyhole, Check } from "lucide-react";
import * as XLSX from "xlsx";
import { saveTable } from "../../lib/files";
import { grid, prepare, read, setup, chooseSheets, type Side } from "./input";
import { scopeError } from "./engine";
import { sampleBank, sampleBooks, addSheet, type SavedMark } from "./report";
import { Upload, type Slot } from "./Upload";
import { checkSetup, multipleCards } from "./preflight";
import { CheckSetup } from "./CheckSetup";
import { Results } from "./Results";
import { embed } from "../../theme";
import "../../style.css";
import "./bank.css";

const params = new URLSearchParams(location.search);

const cta = new URL("https://www.dutifly.com/en#start");
for (const k of ["utm_source", "utm_medium"])
  if (params.get(k)) cta.searchParams.set(k, params.get(k)!);
cta.searchParams.set("utm_campaign", "micro_tool");
cta.searchParams.set("utm_content", "quickbooks-bank-reconciliation-checker");

const cardExample = params.get("example") === "cards";
const cardDemo = (): Record<Side, Slot> => ({
  bank: {
    config: {
      ...setup(grid("Sample card statement.csv", "CSV", statement), "bank"),
      flip: true,
      combine: true,
    },
  },
  books: {
    config: setup(
      grid("Sample card register.xlsx", "Credit card", register),
      "books",
    ),
  },
});
const empty = (): Record<Side, Slot> => ({ bank: {}, books: {} });
function exportScore(name: string, role: number) {
  if (/\.(ofx|qfx|qbo)$/i.test(name)) return 1000;
  const hint = /quickbooks|qbo|register|ledger|账簿|明细账/i.test(name)
    ? -1
    : /bank|statement|activity|流水|银行/i.test(name)
      ? 1
      : 0;
  // A filename contradicting the sheet structure merits a check before comparing.
  return hint && role && Math.sign(role) !== hint ? 0 : role || hint;
}
function App() {
  const [files, setFiles] = useState(cardExample ? cardDemo : empty);
  const [editing, edit] = useState(false);
  const [sample, setSample] = useState(cardExample);
  const [days, setDays] = useState(3);
  const [unit, setUnit] = useState("USD");
  const [history, setHistory] = useState(new Map<string, SavedMark>());
  const combined = useRef<HTMLInputElement>(null);
  const pairInput = useRef<HTMLInputElement>(null);
  const [pairError, setPairError] = useState("");
  const [selectSheets, select] = useState(false);
  useEffect(() => {
    if (!history.size) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [history.size]);
  const activeFiles = useRef<Record<Side, boolean>>({
    bank: false,
    books: false,
  });
  // Chrome suppresses window.confirm in cross-origin article frames.
  const discard = useRef<HTMLDialogElement>(null);
  async function clearReview() {
    if (history.size) {
      const prompt = discard.current;
      if (prompt) {
        if (prompt.open) return false;
        const ok = await new Promise<boolean>((resolve) => {
          prompt.returnValue = "";
          prompt.onclose = () => resolve(prompt.returnValue === "discard");
          prompt.showModal();
          prompt.scrollIntoView({ block: "center" });
        });
        if (!ok) return false;
      } else if (
        !window.confirm(
          "Replacing or clearing the source files clears your review notes and marks. Continue?",
        )
      )
        return false;
    }
    setHistory(new Map());
    return true;
  }
  const [approved, approve] = useState(cardExample);
  const [confirmed, confirm] = useState(false);
  const tokens = useRef({ bank: 0, books: 0 });
  const panel = useRef<HTMLDivElement>(null);
  async function reset() {
    if (!(await clearReview())) return false;
    setPairError("");
    activeFiles.current = { bank: false, books: false };
    select(false);
    tokens.current.bank++;
    tokens.current.books++;
    setFiles(empty());
    approve(false);
    confirm(false);
    edit(false);
    setSample(false);
    setDays(3);
    setUnit("USD");
    return true;
  }
  function update(id: Side, slot: Slot) {
    approve(false);
    confirm(false);
    setFiles((prev) => ({ ...prev, [id]: slot }));
  }
  async function load(id: Side, file: File, both = false) {
    if (sample || both) {
      if (!(await reset())) return;
    } else if (!(await clearReview())) return;
    setPairError("");
    const other = id === "bank" ? "books" : "bank";
    activeFiles.current[id] = true;
    const seq = ++tokens.current[id];
    update(id, { pending: true });
    try {
      if (id === "books" && /\.(?:qbo|qfx|ofx)$/i.test(file.name))
        throw Error(
          "Web Connect files contain bank activity. Use the bank box for this file, and export the posted QuickBooks register here.",
        );
      const sheets = await read(file);
      if (tokens.current[id] !== seq) return;
      const choice = chooseSheets(sheets);
      if (both && sheets.length === 1) {
        if (
          exportScore(file.name, choice.role) < 0 &&
          !activeFiles.current[other]
        ) {
          activeFiles.current[id] = false;
          activeFiles.current[other] = true;
          update(id, {});
          update(other, { sheets, config: setup(sheets[0], other) });
          return;
        }
        both = false;
      }
      if ((both || choice.clear) && !activeFiles.current[other]) {
        const second = choice.distinct
          ? choice[other]
          : sheets.find((s) => s !== choice[id])!;
        activeFiles.current[other] = true;
        update(other, { sheets, config: setup(second, other) });
        select(!choice.clear);
      }
      if (!choice.clear && sheets.length > 1 && choice.ambiguous) select(true);
      update(id, { sheets, config: setup(choice[id], id) });
    } catch (e) {
      if (tokens.current[id] === seq) {
        activeFiles.current[id] = false;
        update(id, {
          error:
            (e as Error).message ||
            "Could not read this file. Try a CSV export.",
        });
      }
    }
  }
  async function loadPair(pair: File[]) {
    if (pair.length !== 2) {
      setPairError(
        "Choose two files together, or drop one export in each box.",
      );
      return;
    }
    if (!(await reset())) return;
    activeFiles.current = { bank: true, books: true };
    const a = ++tokens.current.bank,
      b = ++tokens.current.books;
    const current = () =>
      a === tokens.current.bank && b === tokens.current.books;
    setFiles({ bank: { pending: true }, books: { pending: true } });
    try {
      const parts = await Promise.all(
        pair.map(async (file) => {
          const sheets = await read(file);
          const choice = chooseSheets(sheets);
          return { sheets, choice, score: exportScore(file.name, choice.role) };
        }),
      );
      if (!current()) return;
      const [left, right] = parts.sort((a, b) => b.score - a.score);
      if (right.score >= 1000)
        throw Error(
          "Both files are bank feeds. Add a QuickBooks register export.",
        );
      select(
        left.score === right.score ||
          left.score <= 0 ||
          right.score >= 0 ||
          parts.some((x) => x.choice.ambiguous),
      );
      setFiles({
        bank: { sheets: left.sheets, config: setup(left.choice.bank, "bank") },
        books: {
          sheets: right.sheets,
          config: setup(right.choice.books, "books"),
        },
      });
    } catch (e) {
      if (current()) {
        await reset();
        setPairError((e as Error).message);
      }
    }
  }
  async function tryCards() {
    if (!(await reset())) return;
    setSample(true);
    approve(true);
    setFiles(cardDemo());
  }
  async function demo() {
    if (!(await reset())) return;
    setSample(true);
    setFiles({
      bank: {
        config: setup(grid("sample-bank.csv", "CSV", sampleBank), "bank"),
      },
      books: {
        config: setup(
          grid("sample-quickbooks.xlsx", "Checking", sampleBooks),
          "books",
        ),
      },
    });
  }
  function downloadSample() {
    const book = XLSX.utils.book_new();
    addSheet(book, "Checking", sampleBooks, false);
    XLSX.writeFile(book, "sample-quickbooks.xlsx");
  }
  const bank = useMemo(
    () => files.bank.config && prepare(files.bank.config),
    [files.bank.config],
  );
  const books = useMemo(
    () => files.books.config && prepare(files.books.config),
    [files.books.config],
  );
  const setupCheck = useMemo(
    () =>
      bank && books && !approved ? checkSetup(bank, books, days) : undefined,
    [bank, books, days, approved],
  );

  const cards = !!bank && multipleCards(bank, books);
  const error =
    bank && books && !bank.error && !books.error ? scopeError(bank, books) : "";
  const bankAccount = bank?.config.combine
      ? ""
      : bank?.config.account || bank?.accounts[0],
    booksAccount = books?.config.account || books?.accounts[0];
  const different =
    !bank?.error &&
    !books?.error &&
    bankAccount &&
    booksAccount &&
    bankAccount.toLowerCase() !== booksAccount.toLowerCase();
  const needsAccountCheck = different && !setupCheck?.multi && !confirmed;
  const checkNow =
    setupCheck &&
    bank &&
    books &&
    !editing &&
    !selectSheets &&
    !needsAccountCheck;
  const ready = !!(
    bank &&
    books &&
    !bank.error &&
    !books.error &&
    !error &&
    (!different || confirmed)
  );
  const currency = bank?.currency || books?.currency;
  const canContinue = ready || (!!setupCheck && !needsAccountCheck);
  const show = ready && !editing && !selectSheets && !setupCheck;
  const hasFiles = !!(
    Object.keys(files.bank).length + Object.keys(files.books).length
  );
  useEffect(() => {
    if (!embed || window.parent === window) return;
    const observer = new ResizeObserver(() =>
      parent.postMessage(
        {
          type: "dutifly:resize",
          height: Math.ceil(document.body.getBoundingClientRect().height),
        },
        "*",
      ),
    );
    observer.observe(document.body);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (
      (show || checkNow) &&
      panel.current &&
      !embed &&
      window.innerWidth < 701
    )
      panel.current.scrollIntoView({ block: "start" });
  }, [show, checkNow]);
  return (
    <>
      <div className="surface qb-panel" ref={panel}>
        {embed && (
          <dialog
            className="qb-discard"
            ref={discard}
            aria-label="Clear review?"
          >
            <p>
              Changing files clears your review notes and marks. Save them first
              if you need a copy.
            </p>
            <div className="qb-bar">
              <button onClick={() => discard.current?.close()}>
                Keep reviewing
              </button>
              <button onClick={() => discard.current?.close("discard")}>
                Discard notes and continue
              </button>
            </div>
          </dialog>
        )}
        {checkNow ? (
          <CheckSetup
            proposal={setupCheck}
            bank={bank}
            books={books}
            days={days}
            ccy={currency || unit}
            reset={reset}
            edit={() => edit(true)}
            accept={(config) => {
              setFiles((f) => ({ ...f, bank: { ...f.bank, config } }));
              approve(true);
              confirm(true);
            }}
          />
        ) : !show ? (
          <>
            <div className="work-intro">
              {editing ? (
                <div>
                  <h2>Files &amp; matching rules</h2>
                  <p>
                    Changing rules keeps notes on unchanged groups. Replacing
                    files clears this review.
                  </p>
                </div>
              ) : (
                <>
                  <span className="eyebrow">01 / ADD YOUR FILES</span>
                  <span className="formats">CSV · XLSX · OFX / QBO</span>
                </>
              )}
              {hasFiles && <button onClick={reset}>Reset</button>}
            </div>
            {pairError && <p role="alert">{pairError}</p>}
            {selectSheets && (
              <div className="qb-warning">
                Check that each file and worksheet is on the right side before
                continuing.{" "}
                {bank && books && files.bank.sheets !== files.books.sheets && (
                  <button
                    onClick={async () => {
                      if (!(await clearReview())) return;
                      update("bank", {
                        sheets: files.books.sheets,
                        config: setup(books.config.grid, "bank"),
                      });
                      update("books", {
                        sheets: files.bank.sheets,
                        config: setup(bank.config.grid, "books"),
                      });
                    }}
                  >
                    Swap files
                  </button>
                )}
              </div>
            )}
            <div className="slots qb-slots">
              {(["bank", "books"] as const).map((id) => (
                <Upload
                  key={id}
                  side={id}
                  slot={files[id]}
                  cardScope={id === "bank" && cards}
                  compact={!editing && !selectSheets && (!bank || !books)}
                  prepared={id === "bank" ? bank : books}
                  onPair={(pair) => void loadPair(pair)}
                  onLoad={(f) => void load(id, f)}
                  setConfig={(config) => update(id, { ...files[id], config })}
                  remove={async () => {
                    if (sample) reset();
                    else {
                      if (!(await clearReview())) return;
                      activeFiles.current[id] = false;
                      select(false);
                      tokens.current[id]++;
                      update(id, {});
                    }
                  }}
                />
              ))}
            </div>
            {error && <p role="alert">{error}</p>}
            {different && !setupCheck?.multi && !error && (
              <label className="qb-confirm">
                <input
                  type="checkbox"
                  checked={confirmed}
                  onChange={(e) => confirm(e.target.checked)}
                />{" "}
                I verified that <strong>{bankAccount}</strong> and{" "}
                <strong>{booksAccount}</strong> are the same account.
              </label>
            )}
            {!hasFiles && (
              <div
                className="qb-combined"
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const inputs = Array.from(e.dataTransfer.files);
                  if (inputs.length === 1) void load("bank", inputs[0], true);
                  else void loadPair(inputs);
                }}
              >
                <input
                  ref={pairInput}
                  type="file"
                  hidden
                  multiple
                  aria-label="Both exports"
                  onChange={(e) => {
                    const inputs = Array.from(e.target.files ?? []);
                    if (inputs.length === 1) void load("bank", inputs[0], true);
                    else if (inputs.length) void loadPair(inputs);
                    e.target.value = "";
                  }}
                />
                <button
                  className="qb-link"
                  onClick={() => pairInput.current?.click()}
                >
                  Drop or choose both files
                </button>
                <input
                  type="file"
                  hidden
                  aria-label="One workbook with both sheets"
                  ref={combined}
                  accept=".xlsx,.xls,.xlsm"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void load("bank", f, true);
                    e.target.value = "";
                  }}
                />
                <button
                  className="qb-link"
                  onClick={() => combined.current?.click()}
                >
                  One Excel with two sheets
                </button>{" "}
              </div>
            )}

            {!hasFiles && (
              <div className="sample-row">
                <div>
                  <b>No files handy?</b>
                  <small>
                    Find a duplicate and a missing entry even when totals match.
                  </small>
                </div>
                <div className="actions">
                  <button className="qb-link" onClick={tryCards}>
                    Try company card example
                  </button>
                  <button className="primary" onClick={demo}>
                    Try sample data <ArrowRight />
                  </button>
                </div>
              </div>
            )}
            <div className="privacy">
              <LockKeyhole size={15} />
              <span>
                Processed in your browser · <b>0 bytes uploaded</b>
              </span>
            </div>
            {!editing && (
              <details className="templates">
                <summary>
                  <ArrowDownToLine size={14} /> Download sample files
                </summary>
                <button onClick={() => saveTable("sample-bank", sampleBank)}>
                  Bank CSV
                </button>
                <button onClick={downloadSample}>QuickBooks Excel</button>
              </details>
            )}
            {hasFiles && (editing || selectSheets || (bank && books)) && (
              <div className="qb-bar qb-rules">
                <label>
                  Posting window
                  <select
                    value={days}
                    onChange={(e) => {
                      approve(false);
                      setDays(+e.target.value);
                    }}
                  >
                    {[0, 1, 2, 3, 5, 7, 10, 14, 21, 31].map((d) => (
                      <option value={d} key={d}>
                        {d ? "±" + d + " days" : "Same day"}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Currency
                  <select
                    disabled={!!currency}
                    value={currency || unit}
                    onChange={(e) => setUnit(e.target.value)}
                  >
                    {Array.from(
                      new Set([
                        currency || unit,
                        "USD",
                        "CAD",
                        "GBP",
                        "EUR",
                        "AUD",
                        "NZD",
                        "INR",
                        "SGD",
                        "HKD",
                        "ZAR",
                        "PHP",
                        "MXN",
                        "CHF",
                        "JPY",
                        "CNY",
                      ]),
                    ).map((u) => (
                      <option key={u}>{u}</option>
                    ))}
                  </select>
                </label>
                {(editing || selectSheets) && (
                  <button
                    className="primary"
                    disabled={!canContinue}
                    onClick={() => {
                      select(false);
                      edit(false);
                    }}
                  >
                    {setupCheck ? "Confirm setup" : "View results"}{" "}
                    <ArrowRight />
                  </button>
                )}
              </div>
            )}
          </>
        ) : (
          <div className="filebar">
            <span>
              <Check size={16} />{" "}
              {sample
                ? "Sample files"
                : files.bank.sheets === files.books.sheets
                  ? "2 worksheets loaded"
                  : "2 files loaded"}{" "}
              <span className="qb-filenames">
                · {bank?.config.grid.file} · {books?.config.grid.file}
              </span>
            </span>
            <div>
              <button onClick={() => edit(true)}>Change files</button>
              <button className="qb-link" onClick={reset}>
                {sample ? "Use my files" : "Start over"}
              </button>
            </div>
          </div>
        )}
        {show && bank && books && (
          <Results
            embedded={embed}
            product={cta.href}
            history={history}
            setHistory={setHistory}
            bank={bank}
            books={books}
            days={days}
            ccy={currency || unit}
            sample={sample}
            edit={() => edit(true)}
          />
        )}
      </div>
    </>
  );
}
createRoot(document.getElementById("qb-root")!).render(<App />);
