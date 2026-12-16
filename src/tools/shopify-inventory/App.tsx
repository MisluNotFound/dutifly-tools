import React, { useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { ArrowDownToLine, ArrowRight, Check, ClipboardCheck, FileSpreadsheet, Search, LockKeyhole, RotateCcw, Upload, Warehouse as WarehouseIcon, X } from "lucide-react";
import { auditCsv, availableLocations, importCsv, locKey, preflight, retryRows, shopItems, verify, warehouseLocations, type ResultRow, type VerificationRow } from "./engine";
import { autoWarehouse, readInventoryFile, warehouseMapIssue, whLabels, type Grid, type WhField, type WhMap } from "./input";
import { sampleFresh, sampleShop, sampleWarehouse, samples } from "./sample";
import { embed } from "../../theme";
import "../../style.css";
import "./inventory.css";

const query = new URLSearchParams(window.location.search);
const cta = new URL("https://www.dutifly.com/en#start");
for (const k of ["utm_source", "utm_medium"]) if (query.get(k)) cta.searchParams.set(k, query.get(k)!);
cta.searchParams.set("utm_campaign", "micro_tool");
cta.searchParams.set("utm_content", "shopify-inventory-csv-checker");

function saveCsv(name: string, csv: string, bom = true) {
  const url = URL.createObjectURL(new Blob([bom ? "\uFEFF" : "", csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

type SlotId = "shop" | "warehouse" | "fresh";
const slotInfo = {
  shop: { title: "Shopify inventory CSV", caption: "Inventory → Export → All states", icon: FileSpreadsheet, tag: "Required" },
  warehouse: { title: "Warehouse count sheet", caption: "SKU, location and on-hand count", icon: WarehouseIcon, tag: "Optional" },
  fresh: { title: "Fresh Shopify export", caption: "After import · Export All states again", icon: ClipboardCheck, tag: "Optional" },
};
type UploadState = { pending?: boolean; error?: string; sheets?: Grid[]; sheet?: Grid };
function UploadSlot({ id, value, onFile, onSelect, onRemove }: {
  id: SlotId; value: UploadState; onFile: (f?: File) => void;
  onSelect: (g: Grid) => void; onRemove: () => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const { title, caption, icon: Icon, tag } = slotInfo[id];
  return <div className={`slot ${over ? "drag" : ""} ${value.sheet ? "loaded" : ""}`}
    onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; setOver(true); }}
    onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false); }}
    onDrop={(e) => { e.preventDefault(); setOver(false); onFile(e.dataTransfer.files[0]); }}>
    <button className="slot-main" type="button" aria-label={`Choose ${title} file`} onClick={() => ref.current?.click()}>
      <span className="slot-top"><span className="doc-icon"><Icon size={20} /></span><small>{tag}</small></span>
      <strong>{title}</strong><span className="hint">{caption}</span>
      <span className="slot-action">{value.sheet ? <Check /> : <Upload />} {value.pending ? "Reading locally…" : value.sheet ? `${format(value.sheet.rows.length)} rows · Replace` : "Choose or drop file"}</span>
    </button>
    <input hidden ref={ref} aria-label={`${title} file`} type="file" accept={id === "warehouse" ? ".csv,.xlsx" : ".csv"}
      onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ""; }} />
    {value.error && <p role="alert" className="inv-error">{value.error}</p>}
    {(value.sheet || value.error || value.pending) && <div className="file-options">
      {value.sheet && <small title={value.sheet.name}>{value.sheet.name}</small>}
      <button type="button" aria-label={`Remove ${title} file`} className="inv-remove" onClick={onRemove}><X /> Remove</button>
    {(value.sheets?.length ?? 0) > 1 && <label className="inv-sheet-select">Worksheet
      <select value={value.sheet?.name} onChange={(e) => onSelect(value.sheets!.find((g) => g.name === e.target.value)!)}>
        {value.sheets!.map((g) => <option key={g.name}>{g.name}</option>)}
      </select>
    </label>}
    </div>}
  </div>;
}

const format = (n: number) => n.toLocaleString("en-US");
const rowCount = (count: number) => `${format(count)} ${count === 1 ? "row" : "rows"}`;
const pageSize = 50;
const fieldKeys = Object.keys(whLabels) as WhField[];
const emptyFiles = (): Record<SlotId, UploadState> => ({ shop: {}, warehouse: {}, fresh: {} });
const loaderKeys = (): Record<SlotId, number> => ({ shop: 0, warehouse: 0, fresh: 0 });
const stateName: Record<ResultRow["status"], string> = { ready: "Ready", blocked: "Blocked", unchanged: "No update" };
const verifyName: Record<VerificationRow["status"], string> = { matched: "Matched", different: "Different", missing: "Missing", unreadable: "Unreadable" };
const hasText = (parts: (string | undefined)[], q: string) => !q || parts.some((v) => v?.toLowerCase().includes(q));
function App() {
  const [files, setFiles] = useState(emptyFiles);
  const active = useRef(loaderKeys());
  const [editing, setEditing] = useState(false);
  const [sample, setSample] = useState(false);
  const [map, setMap] = useState<WhMap>({ sku: -1, location: -1, qty: -1, bin: -1 });
  const [locationMap, setLocationMap] = useState<ReadonlyMap<string, string>>(new Map());
  const [showMap, setShowMap] = useState<boolean>();
  const [edits, setEdits] = useState<ReadonlyMap<number, string>>(new Map());
  const [filter, setFilter] = useState<"exceptions" | "ready" | "all">("exceptions");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const [verifyAll, setVerifyAll] = useState(false);
  const [verifyPage, setVerifyPage] = useState(0);
  const shop = files.shop.sheet, wh = files.warehouse.sheet, fresh = files.fresh.sheet;
  function put(id: SlotId, value: UploadState) { setFiles((f) => ({ ...f, [id]: value })); }
  function setupWarehouse(g?: Grid) {
    if (g) setMap(autoWarehouse(g));
    setLocationMap(new Map()); setShowMap(undefined);
  }
  function setSlot(id: SlotId, value: UploadState) {
    if (id === "warehouse") setupWarehouse(value.sheet);
    if (id === "shop") {
      setEdits(new Map()); setShowMap(undefined);
      if (!value.pending && !value.sheet) setLocationMap(new Map());
      if (shop) { active.current.fresh++; put("fresh", {}); }
    }
    put(id, value);
  }
  function clear() {
    for (const id of Object.keys(active.current) as SlotId[]) active.current[id]++;
    setFiles(emptyFiles()); setSample(false); setEdits(new Map());
    setupWarehouse(); setEditing(false); setFilter("exceptions"); setSearch("");
  }
  async function load(id: SlotId, file?: File) {
    if (!file) return;
    const token = ++active.current[id];
    setSample(false);
    setSlot(id, { pending: true });
    try {
      const sheets = await readInventoryFile(file, id !== "warehouse");
      const inventory = id !== "warehouse" ? shopItems(sheets[0]) : [];
      const score = (g: Grid) => { const m = autoWarehouse(g); return [m.sku, m.location, m.qty].filter((v) => v >= 0).length; };
      const sheet = id === "warehouse" ? [...sheets].sort((a, b) => score(b) - score(a))[0] : sheets[0];
      if (active.current[id] !== token) return;
      if (id === "shop") {
        const targets = new Map(availableLocations(inventory).map(name => [locKey(name), name]));
        setLocationMap(previous => new Map([...previous].flatMap(([source, target]) => {
          const current = targets.get(locKey(target));
          return current && !targets.has(locKey(source)) ? [[source, current] as const] : [];
        })));
      }
      put(id, { sheets, sheet });
      if (id === "warehouse") setupWarehouse(sheet);
      setEditing(false);
    } catch (e) {
      if (active.current[id] === token) setSlot(id, { error: (e as Error).message });
    }
  }
  function loadSample() {
    clear();
    const g = samples.warehouse();
    setFiles({ shop: { sheet: samples.shop() }, warehouse: { sheet: g }, fresh: {} });
    setupWarehouse(g); setSample(true);
  }
  const mappingIssue = wh ? warehouseMapIssue(map) : "";
  const items = useMemo(() => shop ? shopItems(shop) : [], [shop]);
  const editedItems = useMemo(() => edits.size ? items.map((i) => edits.has(i.row) ? { ...i, draft: edits.get(i.row)!.trim() } : i) : items, [edits, items]);
  const locations = useMemo(() => availableLocations(items), [items]);
  const sourceLocs = useMemo(() => wh && !mappingIssue ? warehouseLocations(wh, map) : [], [wh, mappingIssue, map]);
  const locKeys = useMemo(() => new Set(locations.map(locKey)), [locations]);
  const unmapped = useMemo(() => sourceLocs.filter((l) => !(locKeys.has(locKey(l)) || locationMap.has(l))), [sourceLocs, locKeys, locationMap]);
  const blockedByInput = !!files.warehouse.pending || !!files.warehouse.error || (!!wh && !!mappingIssue);
  const result = useMemo(() => shop && !blockedByInput ? preflight(editedItems, wh ? { grid: wh, map, locations: locationMap } : undefined) : undefined,
    [shop, blockedByInput, editedItems, wh, map, locationMap]);
  const counts = useMemo(() => {
    const tally = { ready: 0, blocked: 0, unchanged: 0 };
    for (const r of result ?? []) tally[r.status]++;
    return tally;
  }, [result]);
  const checks = useMemo(() => result && fresh ? verify(result, shopItems(fresh)) : undefined, [result, fresh]);
  const matchCount = useMemo(() => checks?.filter((r) => r.status === "matched").length ?? 0, [checks]);
  const q = search.toLowerCase().trim();
  const selected = useMemo(() => {
    const rows = result?.filter((r) => (filter === "all" || (filter === "ready" ? r.status === "ready" : r.status === "blocked")) &&
      hasText([r.item?.handle, r.item?.options.join(" "), r.sku, r.location, r.reason], q)) ?? [];
    return rows;
  }, [result, filter, q]);
  const verifySelected = useMemo(() => verifyAll ? (checks ?? []) : (checks?.filter((r) => r.status !== "matched") ?? []), [checks, verifyAll]);
  useEffect(() => { setFilter(wh ? "exceptions" : "all"); setSearch(""); }, [shop, wh]);
  useEffect(() => { setPage(0); }, [filter, q, shop, wh]);
  useEffect(() => { setVerifyAll(false); setVerifyPage(0); }, [fresh, shop, wh]);
  useEffect(() => {
    if (!embed || window.parent === window) return;
    const observer = new ResizeObserver(() => parent.postMessage({ type: "dutifly:resize", height: document.body.scrollHeight }, "*"));
    observer.observe(document.body);
    return () => observer.disconnect();
  }, []);
  const retries = useMemo(() => retryRows(checks ?? []), [checks]);
  const reviewCount = (checks?.length ?? 0) - matchCount;
  const fileCount = Object.values(files).filter(file => file.sheet).length;
  const uploading = Object.values(files).some(file => file.pending || file.error);
  const showFiles = editing || !shop || uploading;
  function setTarget(row: number, value: string) { setEdits((prev) => new Map(prev).set(row, value)); }
  function slot(id: SlotId) {
    return <UploadSlot id={id} value={files[id]} onFile={(f) => void load(id, f)}
      onSelect={(g) => setSlot(id, { ...files[id], sheet: g })}
      onRemove={() => { active.current[id]++; setSlot(id, {}); }} />;
  }
  return <div className="surface inv-app">
    {showFiles ? <>
      <div className="work-intro">
        <div><span className="eyebrow">01 / ADD YOUR FILES</span><p>Start with a Shopify All states export.</p></div>
        <span className="formats">CSV / XLSX</span>
      </div>
      <div className="slots">{slot("shop")}{slot("warehouse")}{slot("fresh")}</div>
      <div className="sample-row">
        {!fileCount && !uploading ? <>
          <div><b>No files handy?</b><small>Try a stock count across two locations.</small></div>
          <button className="primary" onClick={loadSample}>Try sample data <ArrowRight /></button>
        </> : <>
          <span role="status">{uploading ? "Check the files above." : shop ? "Ready to review." : "Next: add your Shopify inventory CSV."}</span>
          <div className="actions">
            {shop && !uploading && <button className="primary" onClick={() => setEditing(false)}>View results <ArrowRight /></button>}
            <button onClick={clear}>Start over</button>
          </div>
        </>}
      </div>
    </> : <>
      <div className="filebar">
        <span><Check size={15} /> {sample && "Sample data · "}{fileCount} {fileCount === 1 ? "file" : "files"} loaded</span>
        <div>
          {!wh && <button onClick={() => setEditing(true)}>Add counts</button>}
          {!fresh && counts.ready > 0 && (sample
            ? <button onClick={() => put("fresh", { sheet: samples.fresh() })}>Try post-import sample</button>
            : <button onClick={() => setEditing(true)}>Add fresh export</button>)}
          <button onClick={() => setEditing(true)}>Change files</button>
          <button onClick={clear}><RotateCcw /> Start over</button>
        </div>
      </div>
      {wh && <>
        <details className="inv-mapping" open={showMap ?? (!!mappingIssue || unmapped.length > 0)}>
          <summary onClick={event => { event.preventDefault(); setShowMap(!event.currentTarget.parentElement?.hasAttribute("open")); }}>
            Columns &amp; locations{unmapped.length > 0 && ' · ' + unmapped.length + ' unmatched'}
          </summary>
          <div className="inv-mapping-grid">
            {fieldKeys.map(field => <label key={field}>{whLabels[field]}<select value={map[field]} onChange={event => {
              setMap({ ...map, [field]: Number(event.target.value) });
              if (field === "location") setLocationMap(new Map());
              setShowMap(undefined);
            }}><option value={-1}>Choose column</option>{wh.headers.map((header, index) => <option key={index} value={index}>{header || 'Column ' + (index + 1)}</option>)}</select></label>)}
          </div>
          {mappingIssue && <p role="status">{mappingIssue}</p>}
          <div className="inv-mapping-grid">{sourceLocs.filter(source => !locKeys.has(locKey(source))).map(source => <label key={source}>{source}<select value={locationMap.get(source) ?? ""}
            onChange={event => {
              const updated = new Map(locationMap);
              if (event.target.value) updated.set(source, event.target.value); else updated.delete(source);
              setLocationMap(updated);
            }}>
            <option value="">Leave unmatched</option>{locations.map(name => <option key={name}>{name}</option>)}
          </select></label>)}</div>
        </details>
        {/available|delta|change|movement/i.test(wh.headers[map.qty] ?? "") && <p className="inv-note" role="status">Check that “{wh.headers[map.qty]}” contains physical on-hand counts.</p>}
      </>}
      {result && <>
        <div className="report-head">
          <div><span className="eyebrow">PREFLIGHT RESULTS</span>
            <h2 aria-live="polite">{format(counts.blocked)} blocked · {format(counts.ready)} ready to update · {format(counts.unchanged)} unchanged</h2>
          </div>
          <div className="actions">
            <button onClick={() => saveCsv("shopify-inventory-check-report.csv", auditCsv(result))}>Download check report</button>
            <button className={fresh ? "" : "primary"} disabled={!counts.ready} onClick={() => saveCsv("shopify-inventory-update.csv", importCsv(result), false)}>
              <ArrowDownToLine /> {fresh ? 'Original update CSV (' + rowCount(counts.ready) + ')' : 'Download Shopify update CSV'}
            </button>
          </div>
        </div>
        {!wh && <p className="inv-note">Edit targets in All rows. Blank skips a row; 0 clears stock.</p>}
        <div className="inv-filters"><div role="group" aria-label="Filter inventory rows" className="tabs">
          {([["exceptions", "Blocked", counts.blocked], ["ready", "Ready", counts.ready], ["all", "All rows", result.length]] as const).map(([key, label, count]) =>
            <button key={key} aria-pressed={filter === key} onClick={() => setFilter(key)}>{label} <b>{format(count)}</b></button>)}
        </div><label className="inv-search"><Search size={16} /><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search SKU or location" aria-label="Search inventory rows" /></label></div>
        {selected.length ? <div className="inv-table" tabIndex={0} role="region" aria-label="Inventory check results"><table><thead><tr><th scope="col">Variant / location</th><th scope="col">Current</th><th scope="col">{wh ? "Target" : "New on-hand"}</th><th scope="col">Result</th></tr></thead>
          <tbody>{getPage(selected, page).map((r) => <tr key={`${r.source}-${r.sku}`}>
            <td><strong>{r.sku || "Missing SKU"}</strong><span>{r.location || "No location"}</span>{r.item && <small>{r.item.handle} · {r.item.options.filter(Boolean).join(" / ")}</small>}</td>
            <td>{r.from || "—"}</td><td>{!wh && filter === "all" && r.item ? <input type="text" className="inv-target" inputMode="text" maxLength={14} value={edits.get(r.item.row) ?? r.item.draft}
              aria-label={`New on-hand for ${r.sku} at ${r.location}, row ${r.item.row}`} onChange={(e) => setTarget(r.item!.row, e.target.value)} /> : r.proposed || "—"}</td>
            <td><span className={`inv-chip ${r.status}`}>{stateName[r.status]}</span><span>{r.reason}</span><small>{r.source}</small></td>
          </tr>)}</tbody></table></div> : <p className="inv-empty">{q ? "No rows match your search." : filter === "exceptions" ? "No blocked rows. Open All rows to review or set new quantities." : "No rows in this view."}</p>}
        <Pager count={selected.length} page={page} setPage={setPage} />
      {checks && checks.length > 0 && <section aria-label="After import">
        <div className="report-head">
          <div><span className="eyebrow">AFTER IMPORT</span><h2>{format(matchCount)} matched · {format(reviewCount)} to review</h2></div>
          <div className="actions">
            <button onClick={() => saveCsv("shopify-inventory-verification.csv", auditCsv([], checks))}><ArrowDownToLine /> Download verification report</button>
            {retries.length > 0 && <button className="primary" onClick={() => saveCsv("shopify-inventory-retry.csv", importCsv(retries), false)}>
              <ArrowDownToLine /> Download retry CSV ({rowCount(retries.length)})
            </button>}
          </div>
        </div>
        {retries.length > 0 && <p className="inv-note">Before retrying, confirm sales and transfers since the count and check any zero targets.</p>}
        <div className="tabs" role="group" aria-label="Filter verification rows">
          <button aria-pressed={!verifyAll} onClick={() => { setVerifyAll(false); setVerifyPage(0); }}>Needs review</button><button aria-pressed={verifyAll} onClick={() => { setVerifyAll(true); setVerifyPage(0); }}>All checked</button>
        </div>
        {verifySelected.length ? <div className="inv-table" tabIndex={0} role="region" aria-label="Post-import verification results"><table className="inv-verify-table"><thead><tr><th scope="col">Variant / location</th><th scope="col">Expected</th><th scope="col">Observed</th><th scope="col">Result</th></tr></thead>
          <tbody>{getPage(verifySelected, verifyPage).map(({ plan, status, observed, reason }) => <tr key={plan.item!.key}>
            <td><strong>{plan.sku}</strong><span>{plan.location}</span><small>{plan.item?.handle} · {plan.item?.options.filter(Boolean).join(" / ")}</small></td>
            <td>{plan.proposed}</td><td>{observed || "—"}</td><td><span className={`inv-chip ${status === "matched" ? "ready" : "blocked"}`}>{verifyName[status]}</span><span>{reason}</span></td>
          </tr>)}</tbody></table></div> : <p className="inv-empty">All planned targets match the fresh export.</p>}
        <Pager count={verifySelected.length} page={verifyPage} setPage={setVerifyPage} />
      </section>}
      <aside className="cta">
        <span><b>{checks ? rowCount(reviewCount) + " to review" : rowCount(counts.ready) + " ready to update"}.</b> Run this check every week with dutifly.</span>
        <a href={cta.href} target="_blank" rel="noopener noreferrer">Explore Dutifly <ArrowRight size={17} /></a>
      </aside>
      </>}
    </>}
    <div className="privacy"><LockKeyhole size={15} /><span>Processed in your browser · <b>0 bytes uploaded</b></span></div>
    <details className="templates"><summary><ArrowDownToLine size={14} /> Download sample files</summary><div>
      <button onClick={() => saveCsv("sample-shopify-all-states.csv", sampleShop)}>Shopify export</button>
      <button onClick={() => saveCsv("sample-warehouse-counts.csv", sampleWarehouse)}>Warehouse counts</button>
      <button onClick={() => saveCsv("sample-shopify-after-import.csv", sampleFresh)}>Fresh export</button>
    </div></details>
  </div>;
}
function getPage<T>(rows: T[], current: number) {
  const start = Math.min(current, Math.max(0, Math.ceil(rows.length / pageSize) - 1)) * pageSize;
  return rows.slice(start, start + pageSize);
}
function Pager({ count, page, setPage }: { count: number; page: number; setPage: (page: number) => void }) {
  const total = Math.ceil(count / pageSize), current = Math.min(page, total - 1);
  return total > 1 ? <div className="inv-pager">
    <span>Page {current + 1} of {total}</span><button disabled={current <= 0} onClick={() => setPage(current - 1)}>Previous</button>
    <button disabled={current >= total - 1} onClick={() => setPage(current + 1)}>Next</button>
  </div> : null;
}
createRoot(document.getElementById("inventory-workbench")!).render(<App />);
