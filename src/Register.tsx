import {
  useState,
  useMemo,
  useRef,
  useLayoutEffect,
  type ReactNode,
} from "react";
import {
  ArrowDown,
  ArrowUp,
  ArrowLeftRight,
  BadgeCheck,
  Check,
  Circle,
  CircleCheck,
  FileInput,
  Plus,
  Search,
  SlidersHorizontal,
  Split,
  Trash2,
  X,
  Pencil,
  Rows3,
  Landmark,
} from "lucide-react";
import {
  type Ledger,
  type Row,
  type Commit,
  type Entry,
  byId,
  register,
  categories,
  cents,
  decimal,
  allocate,
  uid,
  today,
  displayDate,
  money,
  range,
} from "./model";
import { useCommands, modified, focusAt, hint, keysFor } from "./keyboard";
import { Options, Field, Dates, Dialog } from "./ui";

export function Tag({ name, index }: { name: string; index: number }) {
  return name ? (
    <span className={"tag tone" + (index < 0 ? "x" : index % 5)}>{name}</span>
  ) : (
    <span className="muted">—</span>
  );
}
type EditorProps = {
  db: Ledger;
  commit: Commit;
  close: (savedId?: string) => void;
  split: boolean;
  onDelete: () => void;
  row?: Row;
  account: string;
};
function Editor({
  db,
  commit,
  close,
  row,
  account,
  split,
  onDelete,
}: EditorProps) {
  const [base, set] = useState({
    account: row?.account || account || db.accounts[0].id,
    date: row?.date || today(),
    payee: row?.payee || "",
    memo: row?.memo || "",
    amount: row ? decimal(row.amount) : "",
    other: row?.other || "",
    cleared: row?.status === "Cleared",
  });
  const blank = { category: "", property: "", value: "" };
  const [parts, update] = useState(
    split && row?.lines.length === 1
      ? [
          {
            category: row.lines[0].category || "",
            property: row.lines[0].property || "",
            value: "",
          },
          blank,
        ]
      : row?.lines.length
        ? row.lines.map((l) => ({
            category: l.category || "",
            property: l.property || "",
            value: decimal(Math.abs(l.amount)),
          }))
        : [blank],
  );
  const [mode, changeMode] = useState(
    row?.other ? "Transfer" : parts.length > 1 ? "Split" : "Standard",
  );
  const [percent, toggle] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  function setMode(m: string) {
    changeMode(m);
    if (m === "Split" && parts.length === 1)
      update([{ ...parts[0], value: "" }, blank]);
  }
  useCommands(
    {
      save: () => form.current?.requestSubmit(),
      split: () => {
        setMode("Split");
        requestAnimationFrame(() =>
          focusAt(form.current?.querySelector<HTMLElement>(".share input")),
        );
      },
    },
    "editor",
  );
  const amount = cents(base.amount),
    values = parts.map((p) => cents(p.value));
  const shares = percent
    ? allocate(amount, values)
    : values.map((n) => n * Math.sign(amount));
  const remaining =
    (percent ? 10000 : Math.abs(amount)) - values.reduce((s, n) => s + n, 0);
  const valid =
    !!base.date &&
    !!base.payee.trim() &&
    !!amount &&
    (mode === "Transfer"
      ? !!base.other && base.account !== base.other
      : mode === "Standard" ||
        (remaining === 0 && values.every((n) => n >= 0) && !!shares));
  const cats = categories(db);
  const input = (
    i: number,
    field: "category" | "property" | "value",
    value: string,
  ) => update(parts.map((p, j) => (i === j ? { ...p, [field]: value } : p)));
  const line = (i: number) => (
    <>
      <Field label="Category">
        <select
          value={parts[i].category}
          onChange={(e) => input(i, "category", e.target.value)}
        >
          <option value="">Uncategorized</option>
          {cats.map((c) => (
            <option value={c.id} key={c.id}>
              {c.label}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Property">
        <select
          value={parts[i].property}
          onChange={(e) => input(i, "property", e.target.value)}
        >
          <option value="">Untagged</option>
          <Options items={db.properties} />
        </select>
      </Field>
    </>
  );
  async function save() {
    if (!valid) return;
    const other = mode === "Transfer" ? base.other : null;
    const linked =
      !!other &&
      row?.other === other &&
      (row.reverse ? !!row.original.cleared : !!row.original.other_cleared);
    const lines = other
      ? []
      : parts.slice(0, mode === "Split" ? parts.length : 1).map((p, i) => ({
          category: p.category || null,
          property: p.property || null,
          amount: mode === "Split" ? shares![i] : amount,
        }));
    let entry: Entry = {
      ...base,
      id: row?.id || uid(),
      amount,
      other,
      other_cleared: linked,
      lines,
    };
    if (row?.reverse && other)
      entry = {
        ...entry,
        amount: -amount,
        account: other,
        other: base.account,
        cleared: linked,
        other_cleared: base.cleared,
      };
    if (
      await commit(
        [{ type: "save", entry, edit: !!row }],
        row ? "Transaction updated" : "Transaction added",
      )
    )
      close(entry.id);
  }
  return (
    <form
      ref={form}
      aria-label={row ? "Edit transaction" : "New transaction"}
      className="editor stack"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return;
        if (e.key === "Escape") {
          e.preventDefault();
          if (!e.repeat) close();
        }
        if (
          e.key === "Enter" &&
          modified(e.nativeEvent) &&
          !e.shiftKey &&
          !e.altKey
        ) {
          e.preventDefault();
          if (!e.repeat) e.currentTarget.requestSubmit();
        }
      }}
    >
      <div className="fields">
        <Field label="Date">
          <input
            type="date"
            required
            value={base.date}
            onChange={(e) => set({ ...base, date: e.target.value })}
          />
        </Field>
        <Field label="Account">
          <select
            value={base.account}
            onChange={(e) => set({ ...base, account: e.target.value })}
          >
            <Options items={db.accounts} />
          </select>
        </Field>
        <Field label="Payee">
          <input
            autoFocus
            required
            list="payees"
            placeholder="Payee name"
            value={base.payee}
            onChange={(e) => set({ ...base, payee: e.target.value })}
          />
        </Field>
        <datalist id="payees">
          {Array.from(new Set(db.transactions.map((t) => t.payee))).map((n) => (
            <option key={n}>{n}</option>
          ))}
        </datalist>
        <Field label="Amount (− for expense)">
          <input
            required
            placeholder="-0.00"
            value={base.amount}
            onChange={(e) => set({ ...base, amount: e.target.value })}
          />
        </Field>
      </div>
      <div className="flex">
        <div className="segments">
          {["Standard", "Split", "Transfer"].map((m) => (
            <button
              type="button"
              key={m}
              className={mode === m ? "selected" : ""}
              aria-pressed={mode === m}
              title={m === "Split" ? hint("split").title : m}
              onClick={() => setMode(m)}
            >
              {m === "Transfer" ? (
                <ArrowLeftRight />
              ) : m === "Split" ? (
                <Split />
              ) : null}
              {m}
            </button>
          ))}
        </div>
        {mode === "Split" && (
          <div className="segments">
            {["Dollars", "Percentages"].map((m, i) => (
              <button
                key={m}
                type="button"
                aria-pressed={percent === !!i}
                className={percent === !!i ? "selected" : ""}
                onClick={() => {
                  if (percent !== !!i) {
                    toggle(!!i);
                    update(parts.map((p) => ({ ...p, value: "" })));
                  }
                }}
              >
                {m}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="fields">
        {mode === "Standard" ? (
          line(0)
        ) : mode === "Transfer" ? (
          <Field label="Linked account">
            <select
              required
              value={base.other}
              onChange={(e) => set({ ...base, other: e.target.value })}
            >
              <option value="">Choose another account</option>
              <Options
                items={db.accounts.filter((a) => a.id !== base.account)}
              />
            </select>
          </Field>
        ) : null}
        <Field label="Memo">
          <input
            placeholder="Optional note"
            value={base.memo}
            onChange={(e) => set({ ...base, memo: e.target.value })}
          />
        </Field>
      </div>
      {mode === "Split" && (
        <>
          {parts.map((p, i) => (
            <div className="fields share" key={i}>
              {line(i)}
              <Field label={percent ? "Share (%)" : "Share ($)"}>
                <input
                  value={p.value}
                  placeholder="0.00"
                  onChange={(e) => input(i, "value", e.target.value)}
                />
              </Field>
              {percent && <strong>{shares ? money(shares[i]) : "—"}</strong>}
              <button
                aria-label="Remove split"
                type="button"
                className="icon"
                disabled={parts.length === 2}
                onClick={() => update(parts.filter((_, j) => i !== j))}
              >
                <X />
              </button>
            </div>
          ))}
          <div className="flex">
            <button type="button" onClick={() => update([...parts, blank])}>
              <Plus />
              Add line
            </button>
            {Number.isFinite(remaining)
              ? (percent ? decimal(remaining) + "%" : money(remaining)) +
                " remaining"
              : "Enter positive shares for every line"}
          </div>
        </>
      )}
      <div className="flex">
        <label>
          <input
            type="checkbox"
            checked={base.cleared}
            onChange={(e) => set({ ...base, cleared: e.target.checked })}
          />{" "}
          Cleared
        </label>
        <div className="push" />
        <small>Esc to cancel · {keysFor("save")} to save</small>
        {row && (
          <button type="button" className="danger" onClick={onDelete}>
            <Trash2 />
            Delete
          </button>
        )}
        <button type="button" onClick={() => close()}>
          Cancel
        </button>
        <button disabled={!valid} {...hint("save")} className="primary">
          <Check />
          Save
        </button>
      </div>
    </form>
  );
}

type Props = {
  db: Ledger;
  commit: Commit;
  account: string;
  show: (view: "import" | "reconcile" | "account") => void;
};
type Sort =
  | "date"
  | "account"
  | "payee"
  | "category"
  | "property"
  | "status"
  | "amount"
  | "balance";
export function Register({ db, commit, account, show }: Props) {
  const [search, q] = useState(""),
    [property, tag] = useState(""),
    [status, filter] = useState(""),
    [cat, category] = useState(""),
    [more, expand] = useState(false);
  const [dates, setDates] = useState({ period: "All dates", from: "", to: "" });
  const [selected, select] = useState(""),
    [editing, edit] = useState(""),
    [sort, order] = useState<Sort>("date"),
    [desc, flip] = useState(true);
  const [startSplit, setSplit] = useState(false);
  const [deleting, confirmDelete] = useState<Row | null>(null);
  const table = useRef<HTMLTableElement>(null);
  const searchBox = useRef<HTMLInputElement>(null);
  const restore = useRef(false);
  const [from, to] = range(dates.period, dates.from, dates.to);
  const { balances, rows } = useMemo(() => register(db), [db]);
  const a = byId(db.accounts, account);
  const name = (id?: string | null) => byId(db.accounts, id)?.name || "";
  const key = (r: Row) => r.id + Number(r.reverse);
  const visible = rows.filter(
    (r) =>
      (!account || r.account === account) &&
      (!from || r.date >= from) &&
      (!to || r.date <= to) &&
      (!status || r.status === status) &&
      ((!property && !cat) ||
        r.lines.some(
          (l) =>
            (!property || (l.property || "-") === property) &&
            (!cat ||
              cat === (l.category || "-") ||
              byId(db.categories, l.category)?.parent === cat),
        )) &&
      (!search ||
        [
          r.payee,
          r.memo,
          r.category,
          r.property,
          name(r.account),
          name(r.other),
          decimal(r.amount),
          r.date,
          ...r.lines.flatMap((l) => [
            byId(db.categories, l.category)?.name,
            byId(db.properties, l.property)?.name,
          ]),
        ]
          .join(" ")
          .toLowerCase()
          .includes(search.toLowerCase())),
  );
  const value = (r: Row) => (sort === "account" ? name(r.account) : r[sort]);
  if (desc) visible.reverse();
  visible.sort((a, b) => {
    const x = value(a),
      y = value(b);
    return (
      (desc ? -1 : 1) *
      (typeof x === "number" ? x - Number(y) : x.localeCompare(String(y)))
    );
  });
  const net = visible.reduce((s, r) => s + r.amount, 0);
  const locked = (r: Row) => !!(r.reconciliation || r.other_reconciliation);
  function start(r: Row, split = false) {
    if (!locked(r) && !editing) {
      select(key(r));
      setSplit(split);
      edit(key(r));
    }
  }
  const picked = visible.find((r) => key(r) === selected);
  const current = picked || visible[0];
  function focusRow(index: number) {
    const el = table.current?.tBodies[0]?.rows.item(
      Math.max(0, Math.min(visible.length - 1, index)),
    );
    focusAt(el || searchBox.current);
  }
  useLayoutEffect(() => {
    if (
      !editing &&
      (restore.current || document.activeElement === document.body)
    ) {
      restore.current = false;
      if (current) focusRow(visible.indexOf(current));
      else
        focusAt(
          searchBox.current ||
            document.querySelector<HTMLElement>("main .empty button"),
        );
    }
  }, [editing, db]);
  function finish(savedId?: string) {
    if (savedId)
      select(savedId + Number(!!picked?.reverse && editing !== "new"));
    restore.current = true;
    edit("");
  }
  function create() {
    if (!db.accounts.length) {
      show("account");
      return;
    }
    setSplit(false);
    edit("new");
    table.current?.parentElement?.scrollTo(0, 0);
  }
  function mark(r: Row) {
    if (r.status !== "Reconciled" && !editing)
      void commit([
        {
          type: "clear",
          id: r.id,
          reverse: r.reverse,
          value: r.status !== "Cleared",
        },
      ]);
  }
  function rowKeys(e: React.KeyboardEvent<HTMLTableRowElement>, r: Row) {
    if (
      e.target !== e.currentTarget ||
      e.altKey ||
      e.ctrlKey ||
      e.metaKey ||
      e.shiftKey ||
      e.nativeEvent.isComposing ||
      editing
    )
      return;
    const i = e.currentTarget.sectionRowIndex;
    const size = Math.max(
      1,
      Math.floor(
        (table.current?.parentElement?.clientHeight || 400) /
          e.currentTarget.offsetHeight,
      ) - 1,
    );
    const positions: Record<string, number> = {
      ArrowDown: i + 1,
      ArrowUp: i - 1,
      Home: 0,
      End: visible.length - 1,
      PageDown: i + size,
      PageUp: i - size,
    };
    if (e.key in positions) {
      e.preventDefault();
      focusRow(positions[e.key]);
      return;
    }
    if (!["Enter", " ", "Delete", "Backspace"].includes(e.key)) return;
    e.preventDefault();
    if (e.repeat) return;
    if (e.key === "Enter") start(r);
    else if (e.key === " ") mark(r);
    else if (!locked(r)) confirmDelete(r);
  }
  useCommands({
    newEntry: create,
    jump: current ? () => focusRow(visible.indexOf(current)) : undefined,
    find: db.accounts.length
      ? () => {
          searchBox.current?.focus();
          searchBox.current?.select();
        }
      : undefined,
    edit: current && !locked(current) ? () => start(current) : undefined,
    split:
      current && !locked(current) && !current.other
        ? () => start(current, true)
        : undefined,
    import: db.accounts.length ? () => show("import") : undefined,
    reconcile: account ? () => show("reconcile") : undefined,
  });
  const header = (field: Sort, label: string, cls = "") => (
    <th
      className={cls}
      aria-sort={field === sort ? (desc ? "descending" : "ascending") : "none"}
    >
      <button
        disabled={!!editing}
        onClick={() => {
          order(field);
          flip(field === sort ? !desc : field === "date");
        }}
      >
        {label}
        {field === sort && (desc ? <ArrowDown /> : <ArrowUp />)}
      </button>
    </th>
  );
  const editor = (row?: Row) => (
    <tr className="editing">
      <td colSpan={7}>
        <Editor
          {...{ db, commit, account, row }}
          split={startSplit}
          close={finish}
          onDelete={() => confirmDelete(row || null)}
        />
      </td>
    </tr>
  );
  const filters = !!(
    search ||
    property ||
    status ||
    cat ||
    dates.period !== "All dates"
  );
  function clear() {
    q("");
    tag("");
    filter("");
    category("");
    setDates({ period: "All dates", from: "", to: "" });
  }
  const tr = (r: Row): ReactNode =>
    editing === key(r) ? (
      editor(r)
    ) : (
      <tr
        className={!editing && selected === key(r) ? "focus" : ""}
        tabIndex={!editing && r === current ? 0 : -1}
        aria-selected={!editing && selected === key(r)}
        onFocus={() => {
          if (!editing) select(key(r));
        }}
        onKeyDown={(e) => rowKeys(e, r)}
        onClick={(e) => {
          if (!editing) e.currentTarget.focus({ preventScroll: true });
        }}
        onDoubleClick={() => start(r)}
      >
        <td className="date">{displayDate(r.date)}</td>
        <td title={r.memo || r.payee} className="payee">
          {r.payee}
        </td>
        {!a && <td title={name(r.account)}>{name(r.account)}</td>}
        <td
          title={r.other ? "Transfer with " + name(r.other) : r.category}
          className={r.category === "Uncategorized" ? "muted" : ""}
        >
          {r.other ? <ArrowLeftRight /> : r.lines.length > 1 ? <Split /> : null}
          {r.category}
        </td>
        <td>
          <Tag
            name={r.property}
            index={db.properties.findIndex((p) => p.name === r.property)}
          />
        </td>
        <td className="center">
          <button
            className={"icon state " + r.status}
            tabIndex={-1}
            aria-label={r.status}
            disabled={r.status === "Reconciled" || !!editing}
            title={r.status}
            onDoubleClick={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              e.currentTarget.closest("tr")?.focus({ preventScroll: true });
              mark(r);
            }}
          >
            {r.status === "Reconciled" ? (
              <BadgeCheck />
            ) : r.status === "Cleared" ? (
              <CircleCheck />
            ) : (
              <Circle />
            )}
          </button>
        </td>
        <td className={"num amount " + (r.amount > 0 ? "green" : "")}>
          {r.amount > 0 ? "+" : ""}
          {money(r.amount)}
        </td>
        {a && <td className="num">{money(r.balance)}</td>}
      </tr>
    );

  return (
    <>
      {deleting && (
        <Dialog title="Delete transaction?" close={() => confirmDelete(null)}>
          <p className="pad">
            Remove {deleting.payee} for {money(deleting.amount)}
            {deleting.other ? " from both accounts" : ""}?
          </p>
          <footer>
            <button type="button" onClick={() => confirmDelete(null)}>
              Cancel
            </button>
            <button
              type="button"
              className="danger"
              onClick={async () => {
                const next = visible.filter((r) => r.id !== deleting.id);
                const target =
                  next[Math.min(visible.indexOf(deleting), next.length - 1)];
                if (
                  await commit(
                    [{ type: "delete", id: deleting.id }],
                    "Transaction deleted",
                  )
                ) {
                  confirmDelete(null);
                  select(target ? key(target) : "");
                  finish();
                }
              }}
            >
              Delete
            </button>
          </footer>
        </Dialog>
      )}
      <header className="title">
        <div>
          <h1>{a?.name || "All Transactions"}</h1>
          {a && (
            <small>
              Current balance <b>{money(balances.get(account)!)}</b>
            </small>
          )}
        </div>
        <div className="push" />
        {a && (
          <button
            {...hint("reconcile")}
            disabled={!!editing}
            onClick={() => show("reconcile")}
          >
            <BadgeCheck />
            Reconcile
          </button>
        )}
        {!!db.accounts.length && (
          <>
            <button
              {...hint("import")}
              disabled={!!editing}
              onClick={() => show("import")}
            >
              <FileInput />
              Import
            </button>
            <button
              className="primary"
              disabled={!!editing}
              {...hint("newEntry")}
              onClick={create}
            >
              <Plus />
              New transaction
            </button>
          </>
        )}
      </header>
      {!!db.accounts.length ? (
        <>
          <fieldset disabled={!!editing} className="filters">
            <label className="search">
              <Search />
              <input
                type="search"
                aria-label="Search transactions"
                ref={searchBox}
                {...hint("find")}
                onKeyDown={(e) => {
                  if (
                    e.nativeEvent.isComposing ||
                    e.altKey ||
                    e.metaKey ||
                    e.ctrlKey ||
                    e.shiftKey
                  )
                    return;
                  if (e.key === "ArrowDown" || e.key === "Enter") {
                    e.preventDefault();
                    if (visible.length) focusRow(0);
                  }
                  if (e.key === "Escape") {
                    e.preventDefault();
                    if (search) q("");
                    else if (current) focusRow(visible.indexOf(current));
                  }
                }}
                placeholder="Search transactions"
                value={search}
                onChange={(e) => q(e.target.value)}
              />
              {!search && <kbd aria-hidden="true">{keysFor("find")}</kbd>}
            </label>
            <Dates value={dates} onChange={setDates} />
            <select
              aria-label="Filter property"
              value={property}
              onChange={(e) => tag(e.target.value)}
            >
              <option value="">All properties</option>
              <option value="-">Untagged</option>
              <Options items={db.properties} />
            </select>
            <button
              className={more || cat || status ? "highlight" : ""}
              onClick={() => expand(!more)}
            >
              <SlidersHorizontal />
              Filters
            </button>
            {filters && (
              <button className="link" onClick={clear}>
                Reset
              </button>
            )}
            {more && (
              <div className="flex full">
                <select
                  aria-label="Filter status"
                  value={status}
                  onChange={(e) => filter(e.target.value)}
                >
                  <option value="">All statuses</option>
                  <option>Uncleared</option>
                  <option>Cleared</option>
                  <option>Reconciled</option>
                </select>
                <select
                  aria-label="Filter category"
                  value={cat}
                  onChange={(e) => category(e.target.value)}
                >
                  <option value="">All categories</option>
                  <option value="-">Uncategorized</option>
                  {categories(db).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </fieldset>
          <div className="scroll register">
            <table
              ref={table}
              className="ledger"
              aria-label="Transaction register"
            >
              <thead>
                <tr>
                  {header("date", "Date", "date")}
                  {header("payee", "Payee", "payee")}
                  {!a && header("account", "Account")}
                  {header("category", "Category")}
                  {header("property", "Property", "property")}
                  {header("status", "Status", "center")}
                  {header("amount", "Amount", "num")}
                  {a && header("balance", "Balance", "num")}
                </tr>
              </thead>
              <tbody>
                {editing === "new" && editor()}
                {visible.map((r) => (
                  <RowWrap key={key(r)}>{tr(r)}</RowWrap>
                ))}
              </tbody>
            </table>
            {!visible.length && !editing && (
              <div className="empty">
                <Rows3 />
                <h3>
                  {filters
                    ? "No matching transactions"
                    : "Your register is ready"}
                </h3>
                <p>
                  {filters
                    ? "Try another search or clear the filters."
                    : "Import a statement or enter your first transaction above."}
                </p>
                {filters && <button onClick={clear}>Clear filters</button>}
              </div>
            )}
          </div>
          <div className="bottom">
            <span aria-live="polite">
              {visible.length}{" "}
              {visible.length === 1 ? "transaction" : "transactions"}
            </span>
            {picked &&
              !editing &&
              (locked(picked) ? (
                <small>Reconciled · Locked</small>
              ) : (
                <button
                  {...hint("edit")}
                  className="link"
                  onClick={() => start(picked)}
                >
                  <Pencil />
                  Edit selected
                </button>
              ))}
            <div className="push" />
            Net amount <strong>{money(net)}</strong>
          </div>
        </>
      ) : (
        <div className="empty">
          <Landmark />
          <h2>Add your first account</h2>
          <p>Start with a checking, savings or credit card balance.</p>
          <button className="primary" onClick={() => show("account")}>
            <Plus />
            Add account
          </button>
        </div>
      )}
    </>
  );
}
function RowWrap({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
