import { useState, useLayoutEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  updateCommands,
  modified,
  moveCheck,
  checkFocus,
  focusAt,
  tabStops,
  keysFor,
  shortcuts,
  type Command,
} from "./keyboard";
import { X, Pencil, Plus, BadgeCheck } from "lucide-react";
import {
  type Ledger,
  type Commit,
  type Row,
  type Named,
  uid,
  byId,
  categories,
  today,
  displayDate,
  money,
  cents,
  periods,
} from "./model";

export type Props = { db: Ledger; commit: Commit; close: () => void };
export function Dialog({
  title,
  children,
  close,
  wide = false,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
  wide?: boolean;
}) {
  const box = useRef<HTMLElement>(null);
  const [trigger] = useState(
    () => document.activeElement as HTMLElement | null,
  );
  useLayoutEffect(() => {
    updateCommands();
    const dialog = box.current!;
    const background = document.querySelector<HTMLElement>(
      ".workspace, .welcome",
    );
    if (background) background.inert = true;
    if (!dialog.contains(document.activeElement)) {
      const first =
        dialog.querySelector<HTMLElement>("[data-initial]") ||
        tabStops(dialog).find((el) => !el.closest("header")) ||
        dialog;
      focusAt(first);
    }
    return () => {
      updateCommands();
      if (background) background.inert = false;
      if (trigger?.isConnected) trigger.focus({ preventScroll: true });
    };
  }, [trigger]);
  return createPortal(
    <div
      className="veil"
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.nativeEvent.isComposing) return;
        if (e.key === "Escape") {
          e.preventDefault();
          if (!e.repeat) close();
        }
        if (
          e.key === "Enter" &&
          modified(e.nativeEvent) &&
          !e.altKey &&
          !e.shiftKey
        ) {
          e.preventDefault();
          const submit = box.current?.querySelector<HTMLButtonElement>(
            "form button.primary:not(:disabled)",
          );
          if (!e.repeat) submit?.click();
        }
      }}
    >
      <section
        ref={box}
        tabIndex={-1}
        className={"dialog " + (wide ? "wide" : "")}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <header>
          <h2>{title}</h2>
          <button
            type="button"
            className="icon"
            onClick={close}
            aria-label="Close"
            title="Close (Esc)"
          >
            <X />
          </button>
        </header>
        {children}
      </section>
    </div>,
    document.body,
  );
}

export function Shortcuts({ close }: { close: () => void }) {
  const group = (
    name: string,
    ids: Command[],
    other: [string, string][] = [],
  ) => (
    <section>
      <h3>{name}</h3>
      {ids.map((id) => (
        <div key={id}>
          <span>{shortcuts[id][1]}</span>
          <kbd>{keysFor(id)}</kbd>
        </div>
      ))}
      {other.map(([action, key]) => (
        <div key={action}>
          <span>{action}</span>
          <kbd>{key}</kbd>
        </div>
      ))}
    </section>
  );
  return (
    <Dialog title="Keyboard shortcuts" wide close={close}>
      <div className="shortcuts">
        <div>
          {group("Navigation", [
            "newFile",
            "openFile",
            "register",
            "reports",
            "previous",
            "next",
            "jump",
            "help",
          ])}
          {group(
            "Reports",
            ["save", "export", "print"],
            [
              ["Move between figures", "← ↑ ↓ →"],
              ["View transactions", "Enter"],
            ],
          )}
        </div>
        <div>
          {group(
            "Register",
            ["newEntry", "find", "edit", "split", "import", "reconcile"],
            [
              ["Move between rows", "↑ ↓"],
              ["First or last row", "Home / End"],
              ["Edit row", "Enter"],
              ["Toggle cleared", "Space"],
              ["Review deletion", "Delete"],
            ],
          )}
          {group(
            "Forms",
            [],
            [
              ["Save or confirm", keysFor("save").replace(/S$/, "Enter")],
              ["Cancel or go back", "Esc"],
            ],
          )}
        </div>
      </div>
      <footer>
        <small>Press ? outside a field for this guide.</small>
        <div className="push" />
        <button className="primary" onClick={close}>
          Done
        </button>
      </footer>
    </Dialog>
  );
}
export function Options({ items }: { items: Named[] }) {
  return (
    <>
      {items.map((i) => (
        <option key={i.id} value={i.id}>
          {i.name}
        </option>
      ))}
    </>
  );
}
export function Field({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  );
}
export function Actions({
  label,
  close,
  disabled = false,
  children,
}: {
  label: string;
  close: () => void;
  disabled?: boolean;
  children?: ReactNode;
}) {
  return (
    <footer>
      {children}
      <div className="push" />
      <button type="button" onClick={close}>
        Cancel
      </button>
      <button className="primary" disabled={disabled}>
        {label}
      </button>
    </footer>
  );
}
export function Dates({
  value,
  onChange,
}: {
  value: { period: string; from: string; to: string };
  onChange: (f: { period: string; from: string; to: string }) => void;
}) {
  return (
    <>
      <select
        aria-label="Date range"
        value={value.period}
        onChange={(e) => onChange({ ...value, period: e.target.value })}
      >
        {periods.map((p) => (
          <option key={p}>{p}</option>
        ))}
      </select>
      {value.period === "Custom" && (
        <>
          <input
            type="date"
            aria-label="Start date"
            value={value.from}
            onChange={(e) => onChange({ ...value, from: e.target.value })}
          />
          <input
            type="date"
            aria-label="End date"
            value={value.to}
            onChange={(e) => onChange({ ...value, to: e.target.value })}
          />
        </>
      )}
    </>
  );
}
export function AddAccount({
  commit,
  close,
  created,
}: Props & { created: (id: string) => void }) {
  const [name, n] = useState(""),
    [opening, o] = useState("0.00"),
    [kind, k] = useState<Ledger["accounts"][number]["kind"]>("checking");
  return (
    <Dialog title="Add account" close={close}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const id = uid();
          if (
            await commit(
              [{ type: "account", id, name, kind, opening: cents(opening) }],
              "Account added",
            )
          ) {
            created(id);
            close();
          }
        }}
      >
        <div className="pad stack">
          <Field label="Account name">
            <input
              autoFocus
              value={name}
              onChange={(e) => n(e.target.value)}
              placeholder="Operating checking"
            />
          </Field>
          <Field label="Account type">
            <select
              value={kind}
              onChange={(e) => k(e.target.value as typeof kind)}
            >
              <option value="checking">Checking</option>
              <option value="savings">Savings</option>
              <option value="credit">Credit card</option>
            </select>
          </Field>
          <Field label="Opening balance">
            <input value={opening} onChange={(e) => o(e.target.value)} />
          </Field>
          <small>
            {kind === "credit"
              ? "Enter money owed as a negative balance. "
              : ""}
            Use the balance before your first transaction.
          </small>
        </div>
        <Actions
          close={close}
          label="Add account"
          disabled={!name.trim() || !Number.isSafeInteger(cents(opening))}
        />
      </form>
    </Dialog>
  );
}
export function Manage({
  db,
  commit,
  close,
  properties,
}: Props & { properties: boolean }) {
  const [id, pick] = useState(""),
    [name, n] = useState(""),
    [parent, p] = useState(""),
    [kind, k] = useState<"income" | "expense">("expense"),
    [tax, t] = useState("");
  const items = properties
    ? db.properties
    : categories(db).map((c) => ({ ...c, name: c.label }));
  function edit(id: string) {
    const cat = properties ? undefined : byId(db.categories, id);
    pick(id);
    n(cat?.name || byId(db.properties, id)?.name || "");
    k(cat?.kind || "expense");
    p(cat?.parent || "");
    t(cat?.tax || "");
  }
  const what = properties ? "property" : "category";
  return (
    <Dialog
      title={properties ? "Property tags" : "Categories & tax lines"}
      close={close}
      wide
    >
      <div className="manage">
        <div className="list">
          <button onClick={() => edit("")} className={!id ? "active" : ""}>
            <Plus />
            New {what}
          </button>
          {items.map((item) => (
            <button
              key={item.id}
              onClick={() => edit(item.id)}
              className={id === item.id ? "active" : ""}
            >
              {item.name}
              <Pencil size={14} />
            </button>
          ))}
        </div>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (
              await commit(
                [
                  properties
                    ? { type: "property", id: id || uid(), name }
                    : {
                        type: "category",
                        id: id || uid(),
                        name,
                        kind,
                        parent: parent || null,
                        tax,
                      },
                ],
                id ? "Changes saved" : "Added " + name,
              )
            )
              edit("");
          }}
        >
          <div className="pad stack">
            <h3>
              {id ? "Edit" : "New"} {what}
            </h3>
            <Field label="Name">
              <input
                key={id}
                autoFocus
                value={name}
                onChange={(e) => n(e.target.value)}
                placeholder={properties ? "Oak Street" : "Landscaping"}
              />
            </Field>
            {!properties && (
              <>
                <Field label="Type">
                  <select
                    disabled={!!id}
                    value={kind}
                    onChange={(e) => {
                      k(e.target.value as typeof kind);
                      p("");
                    }}
                  >
                    <option value="expense">Expense</option>
                    <option value="income">Income</option>
                  </select>
                </Field>
                <Field label="Parent category">
                  <select
                    disabled={
                      !!id && db.categories.some((c) => c.parent === id)
                    }
                    value={parent}
                    onChange={(e) => p(e.target.value)}
                  >
                    <option value="">None</option>
                    <Options
                      items={db.categories.filter(
                        (c) => !c.parent && c.kind === kind && c.id !== id,
                      )}
                    />
                  </select>
                </Field>
                <Field label="Tax form and line (optional)">
                  <input
                    list="forms"
                    placeholder="Schedule E · Line …"
                    value={tax}
                    onChange={(e) => t(e.target.value)}
                  />
                </Field>
                <datalist id="forms">
                  {[
                    ...new Set(db.categories.map((c) => c.tax).filter(Boolean)),
                  ].map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </datalist>
                <small>
                  Begin a mapping with “Schedule E” to include it on the
                  property tax report. Subcategories inherit their parent's
                  mapping.
                </small>
              </>
            )}
            <button className="primary" disabled={!name.trim()}>
              {id ? "Save changes" : "Add " + what}
            </button>
          </div>
        </form>
      </div>
    </Dialog>
  );
}
export function Reconcile({
  db,
  commit,
  close,
  account,
  rows,
}: Props & { account: string; rows: Row[] }) {
  const a = byId(db.accounts, account)!;
  const [date, d] = useState(today()),
    [balance, b] = useState(""),
    [checked, check] = useState(
      () =>
        new Set(rows.filter((r) => r.status === "Cleared").map((r) => r.id)),
    );
  const prior = db.reconciliations.find((r) => r.account === account);
  const start = rows
    .filter((r) => r.status === "Reconciled")
    .reduce((v, r) => v + r.amount, a.opening);
  const pending = rows.filter(
    (r) => r.status !== "Reconciled" && r.date <= date,
  );
  const selected = pending.filter((r) => checked.has(r.id));
  const end = selected.reduce((v, r) => v + r.amount, start);
  const diff = cents(balance) - end;
  return (
    <Dialog wide title={"Reconcile · " + a.name} close={close}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (
            diff === 0 &&
            (await commit(
              [
                {
                  type: "reconcile",
                  id: uid(),
                  date,
                  balance: cents(balance),
                  account,
                  selected: selected.map((r) => r.id),
                },
              ],
              "Statement reconciled",
            ))
          )
            close();
        }}
      >
        <div className="pad stack">
          <div className="fields">
            <Field label="Statement closing date">
              <input
                required
                type="date"
                min={prior?.date}
                value={date}
                onChange={(e) => d(e.target.value)}
              />
            </Field>
            <Field label="Closing balance">
              <input
                autoFocus
                value={balance}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !modified(e.nativeEvent)) {
                    e.preventDefault();
                    focusAt(
                      e.currentTarget.form?.querySelector<HTMLElement>(
                        "tbody input,button.primary:enabled",
                      ),
                    );
                  }
                }}
                onChange={(e) => b(e.target.value)}
                placeholder={
                  a.kind === "credit" ? "Negative for money owed" : "0.00"
                }
              />
            </Field>
          </div>
          <div className="summary" aria-live="polite">
            <span>
              Beginning <b>{money(start)}</b>
            </span>
            <span>
              Checked balance <b>{money(end)}</b>
            </span>
            <span>
              Difference{" "}
              <b className={diff === 0 ? "green" : ""}>
                {Number.isFinite(diff) ? money(diff) : "—"}
              </b>
            </span>
          </div>
        </div>
        <div className="scroll short">
          <table>
            <thead>
              <tr>
                <th>Clear</th>
                <th>Date</th>
                <th>Payee</th>
                <th className="num">Amount</th>
              </tr>
            </thead>
            <tbody onKeyDown={moveCheck} onFocus={checkFocus}>
              {pending.map((r, i) => (
                <tr key={r.id}>
                  <td>
                    <input
                      type="checkbox"
                      tabIndex={i === 0 ? 0 : -1}
                      aria-label={"Clear " + r.payee}
                      checked={checked.has(r.id)}
                      onChange={() => {
                        const next = new Set(checked);
                        if (next.has(r.id)) next.delete(r.id);
                        else next.add(r.id);
                        check(next);
                      }}
                    />
                  </td>
                  <td>{displayDate(r.date)}</td>
                  <td>{r.payee}</td>
                  <td className="num">{money(r.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!pending.length && (
            <p className="empty">
              No outstanding transactions through this date.
            </p>
          )}
        </div>
        <Actions
          close={close}
          label="Finish reconciliation"
          disabled={diff !== 0 || !date}
        >
          <BadgeCheck />
          {selected.length} checked · ↑ ↓ to move, Space to toggle
        </Actions>
      </form>
    </Dialog>
  );
}
