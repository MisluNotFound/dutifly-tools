import React, { useEffect, useRef, useState } from "react";
import {
  FileText,
  PackageCheck,
  ReceiptText,
  Upload,
  Check,
} from "lucide-react";
import { readFile } from "../lib/files";
import {
  autoMap,
  namedWorksheet,
  fields,
  label,
  required,
  missingColumns,
  titles,
  type Sheet,
  type Slot,
  type MapCols,
} from "../tools/three-way-match/schema";
export type Source = { sheet: Sheet; map: MapCols; available?: Sheet[] };
export const source = (
  slot: Slot,
  sheet: Sheet,
  available?: Sheet[],
): Source => ({ sheet, map: autoMap(slot, sheet.headers), available });
const hints = {
  po: "What you agreed to buy",
  receipts: "What actually arrived",
  bills: "What the vendor charged",
};
export function FileSlot({
  slot,
  value,
  onChange,
  issue,
  block,
}: {
  slot: Slot;
  value?: Source;
  onChange: (s?: Source, initial?: boolean) => void;
  block: (blocked: boolean) => void;
  issue?: string;
}) {
  const ref = useRef<HTMLInputElement>(null),
    ticket = useRef(0);
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [drag, setDrag] = useState(false),
    [adjust, setAdjust] = useState(false);
  const Icon = { po: FileText, receipts: PackageCheck, bills: ReceiptText }[
    slot
  ];
  useEffect(
    () => () => {
      ticket.current++;
    },
    [],
  );
  async function load(file?: File) {
    if (!file) return;
    const id = ++ticket.current;
    block(true);
    setBusy(true);
    setError("");
    try {
      const sheets = await readFile(file);
      if (id === ticket.current) {
        onChange(
          source(slot, namedWorksheet(slot, sheets) ?? sheets[0], sheets),
          true,
        );
        block(false);
        setAdjust(false);
      }
    } catch (e) {
      if (id === ticket.current) {
        onChange(undefined);
        setError((e as Error).message);
      }
    } finally {
      if (id === ticket.current) setBusy(false);
    }
  }
  const missing = value ? missingColumns(slot, value.map) : [];
  const show = !!value && (adjust || !!issue);
  const visibleFields = !adjust && missing.length ? missing : fields[slot];
  return (
    <div
      className={"slot " + (drag ? "drag " : "") + (value ? "loaded" : "")}
      onDragOver={(e) => {
        e.preventDefault();
        setDrag(true);
      }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDrag(false);
        void load(e.dataTransfer.files[0]);
      }}
    >
      <button
        className="slot-main"
        type="button"
        onClick={() => ref.current?.click()}
        aria-label={`Choose ${titles[slot].toLowerCase()} file`}
      >
        <span className="slot-top">
          <span className="doc-icon">
            <Icon size={23} />
          </span>
          <small>{slot === "receipts" ? "Optional" : "Required"}</small>
        </span>
        <strong>{titles[slot]}</strong>
        <span className="hint">{hints[slot]}</span>
        <span className="slot-action">
          {value ? <Check size={14} /> : <Upload size={14} />}{" "}
          {busy
            ? "Reading…"
            : value
              ? `${value.sheet.rows.length} rows · Replace file`
              : "Choose or drop file"}
        </span>
      </button>
      <input
        hidden
        aria-label={`${titles[slot]} file`}
        type="file"
        accept=".csv,.xlsx,.xls"
        ref={ref}
        onChange={(e) => {
          void load(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      {error && (
        <div>
          <p role="alert">{error}</p>
          <button
            onClick={() => {
              setError("");
              block(false);
            }}
          >
            Discard this file
          </button>
        </div>
      )}
      {value && (
        <div className="file-options">
          <small>{value.sheet.name}</small>
          {(value.available?.length || 0) > 1 && (
            <label>
              Worksheet
              <select
                value={value.sheet.name}
                onChange={(e) =>
                  onChange(
                    source(
                      slot,
                      value.available!.find((s) => s.name === e.target.value)!,
                      value.available,
                    ),
                  )
                }
              >
                {value.available!.map((s) => (
                  <option key={s.name}>{s.name}</option>
                ))}
              </select>
            </label>
          )}
          <div>
            <button onClick={() => setAdjust(!adjust)}>Columns</button> ·{" "}
            <button
              onClick={() => {
                onChange(undefined);
                setError("");
              }}
            >
              Remove
            </button>
          </div>
          {issue && <p role="alert">{issue}</p>}
          {show &&
            visibleFields.map((f) => (
              <label key={f}>
                {label(f)}
                {required[slot].includes(f) ? " *" : ""}
                <select
                  value={value.map[f]}
                  onChange={(e) =>
                    onChange({
                      ...value,
                      map: { ...value.map, [f]: e.target.value },
                    })
                  }
                >
                  <option value="">Choose column</option>
                  {value.sheet.headers.map((h) => (
                    <option key={h}>{h}</option>
                  ))}
                </select>
              </label>
            ))}
        </div>
      )}
    </div>
  );
}
