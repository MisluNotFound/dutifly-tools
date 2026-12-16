import { useState, useRef } from "react";
import { Download, Copy, SlidersHorizontal, ChevronDown } from "lucide-react";
import * as XLSX from "xlsx";
import { forExcel } from "./report";

const filename = "quickbooks-bank-review.xlsx";
const mime =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
type Picker = (options: {
  suggestedName: string;
  types: { description: string; accept: Record<string, string[]> }[];
}) => Promise<{ createWritable: () => Promise<FileSystemWritableFileStream> }>;
const picker = (window as Window & { showSaveFilePicker?: Picker })
  .showSaveFilePicker;
export function Export({
  make,
  edit,
}: {
  make: () => XLSX.WorkBook;
  edit: () => void;
}) {
  const [open, toggle] = useState(false);
  const [status, message] = useState("");
  const [tab, choose] = useState("Review");
  const area = useRef<HTMLTextAreaElement>(null);
  const failure =
    "Could not create the workbook. Check for unusually long fields or export a shorter period.";
  function data() {
    return new Blob(
      [
        XLSX.write(make(), {
          type: "array",
          bookType: "xlsx",
          compression: true,
        }),
      ],
      { type: mime },
    );
  }
  function download() {
    try {
      const url = URL.createObjectURL(data());
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.append(link);
      try {
        link.click();
      } finally {
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 60000);
      }
      message("If the download is blocked, use Copy to Excel.");
    } catch {
      message(failure);
    }
  }
  async function save() {
    try {
      const target = await picker!.call(window, {
        suggestedName: filename,
        types: [
          { description: "Excel workbook", accept: { [mime]: [".xlsx"] } },
        ],
      });
      const blob = data();
      const stream = await target.createWritable();
      try {
        await stream.write(blob);
        await stream.close();
      } catch (e) {
        await stream.abort().catch(() => {});
        throw e;
      }
      message("Workbook saved.");
    } catch (e) {
      if ((e as Error).name !== "AbortError")
        message(
          "Save unavailable here. Download the workbook or copy to Excel.",
        );
    }
  }
  async function copy(value: string, selected: string) {
    if (!value) {
      message(failure);
      return;
    }
    let copied = false;
    const temp = document.createElement("textarea");
    temp.value = value;
    temp.readOnly = true;
    temp.style.cssText =
      "position:fixed;top:0;left:0;opacity:0;pointer-events:none";
    document.body.append(temp);
    try {
      temp.focus({ preventScroll: true });
      temp.select();
      copied = document.execCommand("copy");
    } catch {
    } finally {
      temp.remove();
    }
    if (!copied && navigator.clipboard?.writeText)
      try {
        await navigator.clipboard.writeText(value);
        copied = true;
      } catch {}
    if (copied) {
      message("Copied. Paste " + selected + " into cell A1 in Excel.");
      return;
    }
    toggle(true);
    choose(selected);
    requestAnimationFrame(() => {
      area.current?.focus();
      area.current?.select();
    });
    message("Text selected. Press Ctrl+C or ⌘C, then paste into Excel.");
  }
  function copyReview() {
    try {
      const book = make();
      const first =
        book.SheetNames.find(
          (s) =>
            ["Review", "Likely matches", "Matched"].includes(s) &&
            book.Sheets[s]["!autofilter"],
        ) || "Review";
      choose(first);
      void copy(forExcel(book, first), first);
    } catch {
      message(failure);
    }
  }
  let text = "",
    sheets: string[] = [];
  if (open)
    try {
      const wb = make();
      sheets = wb.SheetNames;
      text = forExcel(wb, sheets.includes(tab) ? tab : "Review");
    } catch {
      text = "";
    }
  return (
    <>
      <div className="actions qb-export">
        <button onClick={edit}>
          <SlidersHorizontal /> Rules
        </button>
        <div className="qb-copy-actions">
          <button onClick={copyReview}>
            <Copy /> Copy to Excel
          </button>
          <button
            aria-label="Copy another tab"
            title="Copy another tab"
            aria-expanded={open}
            aria-controls="qb-copy"
            onClick={() => {
              toggle(!open);
              message("");
            }}
          >
            <ChevronDown />
          </button>
        </div>
        <button className="primary" onClick={download}>
          <Download /> Download review Excel
        </button>
      </div>
      {status && <p role="status">{status}</p>}
      {open && (
        <div id="qb-copy" className="qb-copy">
          <div className="qb-bar">
            <strong>Copy another tab</strong>
            <button
              className="qb-link"
              onClick={() => {
                toggle(false);
                message("");
              }}
            >
              Close
            </button>
          </div>
          <label>
            Workbook tab
            <select
              value={sheets.includes(tab) ? tab : "Review"}
              onChange={(e) => {
                choose(e.target.value);
                message("");
              }}
            >
              {sheets.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          <textarea
            ref={area}
            aria-label="Excel-ready rows"
            readOnly
            value={text}
            onFocus={(e) => e.target.select()}
          />
          <button
            disabled={!text}
            onClick={() =>
              void copy(text, sheets.includes(tab) ? tab : "Review")
            }
          >
            Copy rows with headers
          </button>
          {picker && window.self === window.top && (
            <button className="qb-link" onClick={save}>
              Save Excel as…
            </button>
          )}
          {!text && <p role="alert">{failure}</p>}
        </div>
      )}
    </>
  );
}
