import React, { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { ArrowRight, LockKeyhole, Files, Check, RotateCcw } from "lucide-react";
import "./style.css";
import { FileSlot, source, type Source } from "./components/FileSlot";
import {
  titles,
  slots,
  mapped,
  namedWorksheet,
  type Row,
  type Slot,
} from "./tools/three-way-match/schema";
import { samples } from "./tools/three-way-match/sampleData";
import { reconcile, defaults, type Rules } from "./tools/three-way-match/engine";
import { Results } from "./tools/three-way-match/Results";
import { saveTable, saveWorkbook } from "./lib/files";
import type { Decisions } from "./tools/three-way-match/reports";
import { embed } from "./theme";
type Fileset = Partial<Record<Slot, Source>>;
function App() {
  const [files, setFiles] = useState<Fileset>({}),
    [demo, setDemo] = useState(false),
    [editing, setEditing] = useState(false),
    [rules, updateRules] = useState<Rules>(defaults),
    [decisions, decide] = useState<Decisions>({});
  const [blocked, setBlocked] = useState<Partial<Record<Slot, boolean>>>({}),
    [epoch, setEpoch] = useState(0);
  const prepared = useMemo(() => {
    const issues: Partial<Record<Slot, string>> = {},
      data: Partial<Record<Slot, Row[]>> = {};
    for (const k of slots) {
      const f = files[k];
      if (f)
        try {
          data[k] = mapped(k, f.sheet, f.map);
        } catch (e) {
          issues[k] = (e as Error).message;
        }
    }
    return { issues, data };
  }, [files]);
  const { data, issues } = prepared;
  const ready =
    !Object.values(blocked).some(Boolean) &&
    !!data.po &&
    !!data.bills &&
    !Object.keys(issues).length;
  const { bills, receiptWarnings, unbilledReceipts } = useMemo(
    () =>
      ready
        ? reconcile(data.po!, data.receipts || null, data.bills!, rules)
        : { bills: [], receiptWarnings: [], unbilledReceipts: [] },
    [ready, data, rules],
  );
  const report = ready && !editing;
  function reset() {
    setEpoch((n) => n + 1);
    setBlocked({});
    setFiles({});
    setDemo(false);
    setEditing(false);
    updateRules(defaults);
    decide({});
  }
  function sample() {
    setBlocked({});
    setFiles(Object.fromEntries(slots.map((k) => [k, source(k, samples[k])])));
    setDemo(true);
    setEditing(false);
    decide({});
  }
  function change(k: Slot, s?: Source, initial = false) {
    setFiles((prev) => {
      const next = { ...prev, [k]: s };
      if (initial && s?.available && s.available.length > 1) {
        for (const other of slots) {
          if (next[other] || other === k || blocked[other]) continue;
          const sheet = namedWorksheet(other, s.available);
          if (sheet && sheet !== s.sheet)
            next[other] = source(other, sheet, s.available);
        }
      }
      return next;
    });
    decide({});
    if (s?.available && s.available.length > 1) setEditing(true);
  }
  useEffect(() => {
    if (!embed || parent === window) return;
    let last = 0;
    const notify = () => {
      const height = Math.ceil(document.body.getBoundingClientRect().height);
      if (last !== height) {
        parent.postMessage({ type: "dutifly:resize", height }, "*");
        last = height;
      }
    };
    const o = new ResizeObserver(notify);
    o.observe(document.body);
    notify();
    return () => o.disconnect();
  }, []);
  return (
    <div className="surface">
      {report ? (
        <>
          <div className="filebar">
            <span>
              <Check size={15} /> {demo ? "Sample data" : "Your files"} ·{" "}
              {slots.filter((k) => files[k]).length} sheets loaded
            </span>
            <div>
              {!demo && (
                <button onClick={() => setEditing(true)}>Change files</button>
              )}
              <button onClick={reset}>
                <RotateCcw />
                {demo ? "Use my own files" : "Start over"}
              </button>
            </div>
          </div>
          <Results
            bills={bills}
            receiptWarnings={receiptWarnings}
            unbilledReceipts={unbilledReceipts}
            three={!!data.receipts}
            rules={rules}
            onRules={(r) => {
              updateRules(r);
              decide(
                Object.fromEntries(
                  Object.entries(decisions).map(([k, d]) => [
                    k,
                    {
                      note: d.note,
                      state: d.state === "hold" ? "hold" : undefined,
                    },
                  ]),
                ),
              );
            }}
            decisions={decisions}
            edit={(k, d) => decide((prev) => ({ ...prev, [k]: d }))}
          />
        </>
      ) : (
        <>
          <div className="work-intro">
            <div>
              <span className="eyebrow">01 / Add files</span>
              <h2>Start with your exports</h2>
              <p>
                Add a purchase order file and a bill file. Include receipts to
                check what actually arrived.
              </p>
            </div>
            <span className="formats">CSV / XLSX / XLS</span>
          </div>
          <div className="slots">
            {slots.map((k) => (
              <FileSlot
                key={`${epoch}-${k}`}
                slot={k}
                value={files[k]}
                issue={issues[k]}
                block={(v) => setBlocked((b) => ({ ...b, [k]: v }))}
                onChange={(s, initial) => change(k, s, initial)}
              />
            ))}
          </div>
          <div className="sample-row">
            {!slots.some((k) => files[k]) ? (
              <>
                <div>
                  <b>No files handy?</b>
                  <small>Explore a sample with 8 vendor invoices.</small>
                </div>
                <button className="primary" onClick={sample}>
                  Try sample data <ArrowRight />
                </button>
              </>
            ) : (
              <>
                <span aria-live="polite">
                  {!data.po
                    ? "Next: add or check purchase orders."
                    : !data.bills
                      ? "Next: add or check vendor bills."
                      : !ready
                        ? "Check the highlighted columns."
                        : "Ready to compare your files."}
                </span>
                {editing && (
                  <button
                    className="primary"
                    disabled={!ready}
                    onClick={() => setEditing(false)}
                  >
                    View results <ArrowRight />
                  </button>
                )}
                <button onClick={reset}>Clear files</button>
              </>
            )}
          </div>
        </>
      )}
      <div className="privacy">
        <LockKeyhole size={15} />
        <span>
          Processed in your browser · <b>0 bytes uploaded</b>
        </span>
      </div>
      <details className="templates">
        <summary>
          <Files size={14} /> Download sample files
        </summary>
        <div>
          <button
            onClick={() =>
              saveWorkbook(
                "3-way-match-sample",
                slots.map((k) => [
                  titles[k],
                  [samples[k].headers, ...samples[k].rows],
                ]),
              )
            }
          >
            All three sheets · Excel ↓
          </button>
          {slots.map((k) => (
            <button
              key={k}
              onClick={() =>
                saveTable(samples[k].name.replace(".csv", ""), [
                  samples[k].headers,
                  ...samples[k].rows,
                ])
              }
            >
              {titles[k]} CSV ↓
            </button>
          ))}
        </div>
      </details>
    </div>
  );
}
createRoot(document.getElementById("workbench")!).render(<App />);
