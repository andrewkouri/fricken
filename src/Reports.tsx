import { useState, useMemo, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import Papa from "papaparse";
import {
  ChevronDown,
  ChevronRight,
  Download,
  Save,
  SlidersHorizontal,
  Trash2,
  Printer,
  Check,
} from "lucide-react";
import {
  type Ledger,
  type Commit,
  uid,
  displayDate,
  byId,
  categories,
  money,
} from "./model";
import {
  defaults,
  report,
  types,
  axes,
  type Config,
  type ReportRow,
} from "./report";
import { useCommands, hint, focusAt, moveCheck, checkFocus } from "./keyboard";
import { Field, Dialog, Dates, Options, Actions } from "./ui";

type Cell = string | number;
async function exportFile(ext: string, rows: Cell[][]) {
  let bytes = new Uint8Array();
  if (ext === "csv") {
    const text = Papa.unparse(
      rows.map((r) =>
        r.map((c) =>
          typeof c === "string" && /^[=+@\t\r-]/.test(c) ? "'" + c : c,
        ),
      ),
    );
    bytes = new TextEncoder().encode("\uFEFF" + text);
  } else if (ext === "pdf") {
    const [{ jsPDF }, { autoTable }] = await Promise.all([
      import("jspdf"),
      import("jspdf-autotable"),
    ]);
    const pdf = new jsPDF({ orientation: "landscape" });
    pdf.setFontSize(14);
    pdf.text(String(rows[0][0]), 14, 13);
    autoTable(pdf, {
      head: [rows[1]],
      body: rows
        .slice(2)
        .map((row) =>
          row.map((v) =>
            typeof v === "number" ? money(Math.round(v * 100)) : v,
          ),
        ),
      startY: 18,
      headStyles: { fillColor: [10, 105, 86] },
      horizontalPageBreak: true,
      horizontalPageBreakRepeat: 0,
    });
    bytes = new Uint8Array(pdf.output("arraybuffer"));
  }
  return invoke<boolean>("export_report", {
    ext,
    rows: ext === "xlsx" ? rows : [],
    bytes: [...bytes],
  });
}

export function Reports({
  db,
  commit,
  manage,
}: {
  db: Ledger;
  commit: Commit;
  manage: () => void;
}) {
  const [c, set] = useState<Config>(defaults),
    [id, select] = useState(""),
    [name, rename] = useState("");
  const [collapsed, toggle] = useState<string[]>([]),
    [filter, show] = useState(false),
    [dialog, open] = useState(""),
    [error, fail] = useState("");
  const [detail, inspect] = useState<{
    title: string;
    items: ReportRow["details"][number];
  } | null>(null);
  const { columns, rows, within, total, comparison, issues } = useMemo(
    () => report(db, c),
    [db, c],
  );
  const update = (v: Partial<Config>) => set({ ...c, ...v });
  const saved = byId(db.reports, id);
  const title = saved?.name || c.type;
  const visible = rows.filter((r) => !r.group || !collapsed.includes(r.group));
  const share = (r: ReportRow, i: number) =>
    c.percent && i < total && r.values[total]
      ? " (" + ((r.values[i] / r.values[total]) * 100).toFixed(1) + "%)"
      : "";
  const subtitle = [
    c.period === "Custom"
      ? [c.from, c.to].filter(Boolean).join(" – ")
      : c.period,
    byId(db.accounts, c.account)?.name,
    c.property === "-" ? "Untagged" : byId(db.properties, c.property)?.name,
    byId(db.categories, c.category)?.name,
    c.payee,
    comparison && "vs " + comparison,
  ]
    .filter(Boolean)
    .join(" · ");
  function output() {
    const heads = columns.flatMap((s, i) =>
      c.percent && i < total ? [s, s + " %"] : [s],
    );
    return [
      [title + " · " + subtitle],
      [c.type, ...heads],
      ...visible.map((r) =>
        r.style === "section"
          ? [r.label]
          : [
              (r.group ? "    " : "") + r.label,
              ...r.values.flatMap((n, i) =>
                c.percent && i < total
                  ? [n / 100, share(r, i).replace(/[ ()]/g, "")]
                  : [n / 100],
              ),
            ],
      ),
    ];
  }
  function load(value: string) {
    const saved = byId(db.reports, value);
    select(saved?.id || "");
    set(
      saved
        ? { ...defaults, ...JSON.parse(saved.config) }
        : {
            ...defaults,
            type: value as Config["type"],
            axis: value === types[3] ? "Month" : "Property",
          },
    );
    toggle([]);
  }
  const payees = Array.from(
    new Set(db.transactions.filter((t) => !t.other).map((t) => t.payee)),
  ).sort();
  const opts = categories(db);
  const expanded = rows.filter((r) => r.id).map((r) => r.id);
  const candidates = db.transactions.filter((t) => !t.other);
  function saveReport() {
    rename(title);
    open("Save report");
  }
  function exportReport() {
    fail("");
    open("Export report");
  }
  const grid = useRef<HTMLTableElement>(null);
  const [cursor, setCursor] = useState<[number, number]>([0, 0]);
  const hasCell = (n: number, i: number) =>
    i === -1
      ? !!visible[n]?.id
      : visible[n]?.style !== "section" && !!visible[n]?.details[i]?.length;
  const first = visible.findIndex(
    (r) => r.style !== "section" && r.details.some((d) => d.length),
  );
  const [activeRow, activeColumn] = hasCell(...cursor)
    ? cursor
    : [first, visible[first]?.details.findIndex((d) => d.length)];
  function cell(n: number, i: number) {
    return {
      tabIndex: n === activeRow && i === activeColumn ? 0 : -1,
      onFocus: () => setCursor([n, i]),
      onKeyDown: (e: React.KeyboardEvent<HTMLButtonElement>) => {
        if (e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return;
        const rowStep =
          e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
        const colStep =
          e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
        if (!rowStep && !colStep && e.key !== "Home" && e.key !== "End") return;
        e.preventDefault();
        let row = n,
          col = i;
        if (e.key === "Home" || e.key === "End") {
          const end = e.key === "End";
          col = end ? columns.length - 1 : -1;
          while (col >= -1 && col < columns.length && !hasCell(row, col))
            col += end ? -1 : 1;
        } else {
          do {
            row += rowStep;
            col += colStep;
          } while (
            row >= 0 &&
            row < visible.length &&
            col >= -1 &&
            col < columns.length &&
            !hasCell(row, col)
          );
        }
        if (hasCell(row, col))
          focusAt(
            grid.current?.tBodies[0]?.rows[row]?.cells[col + 1]?.querySelector(
              "button",
            ),
          );
      },
    };
  }
  useCommands({
    save: saveReport,
    export: exportReport,
    print: () => window.print(),
    jump: () =>
      focusAt(grid.current?.querySelector<HTMLElement>('button[tabindex="0"]')),
  });
  return (
    <>
      <header className="title">
        <h1>Reports</h1>
        <div className="push" />
        <button {...hint("save")} onClick={saveReport}>
          <Save />
          Save report
        </button>
        <button className="primary" {...hint("export")} onClick={exportReport}>
          <Download />
          Export
        </button>
      </header>
      <div className="filters">
        <select
          aria-label="Report"
          className="report-type"
          value={id || c.type}
          onChange={(e) => load(e.target.value)}
        >
          {!!db.reports.length && (
            <optgroup label="Saved reports">
              <Options items={db.reports} />
            </optgroup>
          )}
          <optgroup label="Standard reports">
            {types.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </optgroup>
        </select>
        <Dates
          value={{ period: c.period, from: c.from, to: c.to }}
          onChange={(v) =>
            update({ ...v, compare: v.period !== "All dates" && c.compare })
          }
        />
        <select
          aria-label="Columns"
          value={c.axis}
          disabled={c.type === types[6]}
          onChange={(e) => update({ axis: e.target.value as Config["axis"] })}
        >
          {axes.map((a) => (
            <option key={a} value={a}>
              By {a.toLowerCase()}
            </option>
          ))}
        </select>
        <button
          className={
            filter ||
            c.category ||
            c.property ||
            c.payee ||
            c.account ||
            c.excluded.length
              ? "highlight"
              : ""
          }
          onClick={() => show(!filter)}
        >
          <SlidersHorizontal />
          Filters
        </button>
      </div>
      {filter && (
        <div className="filters extras">
          <select
            aria-label="Account"
            value={c.account}
            onChange={(e) => update({ account: e.target.value })}
          >
            <option value="">All accounts</option>
            <Options items={db.accounts} />
          </select>
          <select
            aria-label="Property"
            value={c.property}
            onChange={(e) => update({ property: e.target.value })}
          >
            <option value="">All properties</option>
            <option value="-">Untagged</option>
            <Options items={db.properties} />
          </select>
          <select
            aria-label="Category"
            value={c.category}
            onChange={(e) => update({ category: e.target.value })}
          >
            <option value="">All categories</option>
            <option value="-">Uncategorized</option>
            {opts.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
          <select
            aria-label="Payee"
            value={c.payee}
            onChange={(e) => update({ payee: e.target.value })}
          >
            <option value="">All payees</option>
            {payees.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
          <button onClick={() => open("Include transactions")}>
            Excluded ({c.excluded.length})
          </button>
          <button
            className="link"
            onClick={() => set({ ...defaults, type: c.type, axis: c.axis })}
          >
            Reset
          </button>
        </div>
      )}
      <div className="report-head">
        <div>
          <h2>{title}</h2>
          <small>{subtitle}</small>
        </div>
        <div className="push" />
        <label title="Choose a bounded date range to compare">
          <input
            type="checkbox"
            disabled={
              c.period === "All dates" ||
              (c.period === "Custom" && (!c.from || !c.to))
            }
            checked={c.compare}
            onChange={(e) => update({ compare: e.target.checked })}
          />
          Compare prior
        </label>
        <label>
          <input
            type="checkbox"
            checked={c.percent}
            onChange={(e) => update({ percent: e.target.checked })}
          />
          Show %
        </label>
        {!!expanded.length && (
          <button
            className="link"
            onClick={() => toggle(collapsed.length ? [] : expanded)}
          >
            {collapsed.length ? "Expand all" : "Collapse all"}
          </button>
        )}
      </div>
      {types.indexOf(c.type) >= 4 && (
        <div className="tax-note">
          {issues} {issues === 1 ? "line needs" : "lines need"} a property or
          tax mapping.{" "}
          <button className="link" onClick={manage}>
            Manage tax lines
          </button>
        </div>
      )}
      <div className="scroll report">
        <table ref={grid} aria-label={title}>
          <thead>
            <tr>
              <th>
                {types.indexOf(c.type) >= 4
                  ? "Tax line"
                  : c.type === types[2]
                    ? "Payee"
                    : c.type === types[3]
                      ? "Property"
                      : "Category"}
              </th>
              {columns.map((col, i) => (
                <th className="num" key={i}>
                  {col}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visible.map((r, n) => (
              <tr className={r.style} key={n}>
                <td>
                  {r.id ? (
                    <button
                      className="link"
                      {...cell(n, -1)}
                      aria-expanded={!collapsed.includes(r.id)}
                      onClick={() =>
                        toggle(
                          collapsed.includes(r.id)
                            ? collapsed.filter((s) => s !== r.id)
                            : [...collapsed, r.id],
                        )
                      }
                    >
                      {collapsed.includes(r.id) ? (
                        <ChevronRight />
                      ) : (
                        <ChevronDown />
                      )}
                      {r.label}
                    </button>
                  ) : (
                    r.label
                  )}
                </td>
                {columns.map((col, i) => (
                  <td key={i} className={"num " + (i === total ? "total" : "")}>
                    {r.style !== "section" &&
                      (r.details[i].length ? (
                        <button
                          {...cell(n, i)}
                          aria-label={
                            r.label + " · " + col + " · " + money(r.values[i])
                          }
                          onClick={() =>
                            inspect({
                              title:
                                r.label +
                                " · " +
                                col +
                                " · " +
                                money(r.values[i]),
                              items: r.details[i],
                            })
                          }
                        >
                          {money(r.values[i])}
                          <small>{share(r, i)}</small>
                        </button>
                      ) : (
                        "—"
                      ))}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {!within.length && (
          <div className="empty">No transactions match this report.</div>
        )}
      </div>
      <div className="bottom">
        <span>{new Set(within.map((l) => l.txn)).size} transactions</span>
        <div className="push" />
        Arrow keys to move · Enter to view transactions
      </div>
      {detail && (
        <Dialog wide title={detail.title} close={() => inspect(null)}>
          <div className="scroll short">
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Payee</th>
                  <th>Category</th>
                  <th>Property</th>
                  <th className="num">Entry</th>
                  <th className="num">Allocation</th>
                </tr>
              </thead>
              <tbody>
                {detail.items.map((l) => (
                  <tr key={l.txn + l.position}>
                    <td>{displayDate(l.date)}</td>
                    <td>
                      {l.payee}
                      <small className="block">{l.account}</small>
                    </td>
                    <td>{l.category}</td>
                    <td>{l.tag}</td>
                    <td className="num">{money(l.whole)}</td>
                    <td className="num green">
                      <strong>{money(l.amount)}</strong>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <footer>
            <button onClick={() => inspect(null)}>Back to report</button>
          </footer>
        </Dialog>
      )}
      {dialog && (
        <Dialog
          key={dialog}
          title={dialog}
          wide={dialog === "Include transactions"}
          close={() => open("")}
        >
          {dialog === "Include transactions" ? (
            <>
              <div className="scroll short">
                <table>
                  <tbody onKeyDown={moveCheck} onFocus={checkFocus}>
                    {candidates.map((t, index) => (
                      <tr key={t.id}>
                        <td>
                          <input
                            type="checkbox"
                            tabIndex={index === 0 ? 0 : -1}
                            aria-label={
                              "Include " +
                              t.payee +
                              " · " +
                              t.date +
                              " · " +
                              money(t.amount)
                            }
                            checked={!c.excluded.includes(t.id)}
                            onChange={(e) =>
                              update({
                                excluded: e.target.checked
                                  ? c.excluded.filter((s) => s !== t.id)
                                  : [...c.excluded, t.id],
                              })
                            }
                          />
                        </td>
                        <td>{t.date}</td>
                        <td>{t.payee}</td>
                        <td className="num">{money(t.amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <footer>
                <button onClick={() => update({ excluded: [] })}>
                  Include all
                </button>
                <button className="primary" onClick={() => open("")}>
                  Done
                </button>
              </footer>
            </>
          ) : dialog === "Save report" ? (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const key = id || uid();
                if (
                  await commit(
                    [{ type: "report", name, id: key, config: c }],
                    "Report saved",
                  )
                ) {
                  select(key);
                  open("");
                }
              }}
            >
              <div className="pad stack">
                <Field label="Report name">
                  <input
                    autoFocus
                    onFocus={(e) => e.target.select()}
                    value={name}
                    onChange={(e) => rename(e.target.value)}
                  />
                </Field>
                {saved && (
                  <button
                    type="button"
                    onClick={async () => {
                      const key = uid();
                      if (
                        await commit(
                          [
                            {
                              type: "report",
                              id: key,
                              name: name === title ? title + " copy" : name,
                              config: c,
                            },
                          ],
                          "Report duplicated",
                        )
                      ) {
                        select(key);
                        open("");
                      }
                    }}
                  >
                    Save as a copy
                  </button>
                )}
              </div>
              <Actions
                close={() => open("")}
                disabled={!name.trim()}
                label="Save"
              >
                {saved && (
                  <button
                    type="button"
                    className="danger"
                    onClick={() => open("Delete saved report?")}
                  >
                    <Trash2 />
                    Delete
                  </button>
                )}
              </Actions>
            </form>
          ) : dialog === "Delete saved report?" ? (
            <footer>
              <button onClick={() => open("")}>Cancel</button>
              <button
                className="danger"
                onClick={async () => {
                  if (await commit([{ type: "remove_report", id }])) {
                    load(c.type);
                    open("");
                  }
                }}
              >
                Delete report
              </button>
            </footer>
          ) : (
            <div className="pad stack">
              {["csv", "xlsx", "pdf"].map((ext, i) => (
                <button
                  key={ext}
                  onClick={async () => {
                    try {
                      if (await exportFile(ext, output())) open("");
                    } catch (e) {
                      fail(String(e));
                    }
                  }}
                >
                  <Download />
                  {["CSV", "Excel workbook", "PDF"][i]}
                </button>
              ))}
              <button
                onClick={() => {
                  open("");
                  setTimeout(() => window.print(), 150);
                }}
              >
                <Printer />
                Print
              </button>
              {error && <p className="danger">{error}</p>}
              <small>
                <Check />
                Exports follow the currently expanded rows.
              </small>
            </div>
          )}
        </Dialog>
      )}
    </>
  );
}
