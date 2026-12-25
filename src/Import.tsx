import { useState, useMemo } from "react";
import { FileUp } from "lucide-react";
import { Options, Actions, Dialog, Field, type Props } from "./ui";
import { money, displayDate } from "./model";
import {
  csv,
  ofx,
  mapped,
  review,
  importChanges,
  type Mapping,
  type RecordRow,
} from "./statements";

export function Import({
  db,
  commit,
  close,
  initial,
}: Props & { initial: string }) {
  const [account, choose] = useState(initial),
    [source, set] = useState<ReturnType<typeof csv>>(),
    [records, load] = useState<RecordRow[]>([]);
  const [mapping, update] = useState<Mapping>(),
    [actions, select] = useState<Record<number, string>>({}),
    [error, fail] = useState("");
  function restore(id: string, defaults: Mapping) {
    const saved = db.mappings.find((m) => m.account === id);
    const previous = saved && JSON.parse(saved.config);
    update(
      previous &&
        JSON.stringify(previous.headers) === JSON.stringify(defaults.headers)
        ? previous
        : defaults,
    );
  }
  async function read(f?: File) {
    fail("");
    set(undefined);
    update(undefined);
    load([]);
    select({});
    if (!f) return;
    try {
      const bytes = await f.arrayBuffer();
      let text: string;
      try {
        text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      } catch {
        text = new TextDecoder("windows-1252").decode(bytes);
      }
      if (/\.csv$/i.test(f.name)) {
        const parsed = csv(text);
        set(parsed);
        restore(account, parsed.config);
      } else load(ofx(text));
    } catch (e) {
      fail(String(e));
    }
  }
  const preview = useMemo(
    () =>
      review(
        db,
        account,
        source && mapping ? mapped(source, mapping) : records,
      ),
    [db, account, source, mapping, records],
  );
  const rows = preview.map((r, i) => ({
    ...r,
    action: actions[i] ?? r.action,
  }));
  const adds = rows.filter((r) => r.action === "new").length,
    matches = rows.filter(
      (r) => !["new", "review", "skip"].includes(r.action),
    ).length;
  const skipped = rows.filter((r) => r.action === "skip").length;
  const column = (
    label: string,
    k: "date" | "payee" | "amount" | "debit" | "credit" | "memo",
  ) =>
    mapping &&
    source && (
      <Field label={label}>
        <select
          value={mapping[k]}
          onChange={(e) => {
            update({ ...mapping, [k]: Number(e.target.value) });
            select({});
          }}
        >
          <option value="-1">Choose column</option>
          {source.headers.map((h, i) => (
            <option key={i} value={i}>
              {h}
            </option>
          ))}
        </select>
      </Field>
    );
  return (
    <Dialog title="Import statement" close={close} wide>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (
            await commit(
              importChanges(rows, account, mapping),
              adds + " added · " + matches + " matched",
            )
          )
            close();
        }}
      >
        <div className="pad stack">
          <div className="fields">
            <Field label="Destination account">
              <select
                value={account}
                onChange={(e) => {
                  choose(e.target.value);
                  if (source) restore(e.target.value, source.config);
                  select({});
                }}
              >
                <Options items={db.accounts} />
              </select>
            </Field>
            <Field label="Statement · QFX, QBO, OFX or CSV">
              <input
                data-initial
                type="file"
                onKeyDown={(e) => {
                  if (
                    e.key === "Enter" &&
                    !e.metaKey &&
                    !e.ctrlKey &&
                    !e.altKey &&
                    !e.shiftKey
                  ) {
                    e.preventDefault();
                    if (!e.repeat) e.currentTarget.click();
                  }
                }}
                accept=".qfx,.qbo,.ofx,.csv"
                onChange={(e) => read(e.target.files?.[0])}
              />
            </Field>
          </div>
          {source && mapping && (
            <>
              <div className="flex">
                {(["separate", "invert", "dayFirst"] as const).map((key, i) => (
                  <label key={key}>
                    <input
                      type="checkbox"
                      checked={mapping[key]}
                      onChange={() => {
                        update({ ...mapping, [key]: !mapping[key] });
                        select({});
                      }}
                    />
                    {
                      [
                        "Separate debit and credit",
                        "Reverse signs",
                        "Day first",
                      ][i]
                    }
                  </label>
                ))}
              </div>
              <div className="fields">
                {column("Date", "date")}
                {column("Payee", "payee")}
                {mapping.separate ? (
                  <>
                    {column("Debit", "debit")}
                    {column("Credit", "credit")}
                  </>
                ) : (
                  column("Amount", "amount")
                )}
                {column("Memo (optional)", "memo")}
              </div>
            </>
          )}
          {error && <div className="danger">{error}</div>}
          {!!rows.length && (
            <small>
              {adds} new · {matches} matches · {skipped} skipped ·{" "}
              {rows.length - adds - matches - skipped} need review. Matching
              preserves the original categories and splits.
            </small>
          )}
        </div>
        {!rows.length ? (
          <div className="empty">
            <FileUp />
            <h3>Choose a bank or credit card statement</h3>
            <p>Review transactions here before saving anything.</p>
          </div>
        ) : (
          <div
            className="scroll short"
            tabIndex={0}
            aria-label="Review statement"
          >
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Payee</th>
                  <th className="num">Amount</th>
                  <th>Import as</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={i}>
                    <td>{r.date || "—"}</td>
                    <td>{r.payee || "—"}</td>
                    <td className="num">
                      {Number.isFinite(r.amount) ? money(r.amount) : "—"}
                    </td>
                    <td>
                      {r.error ? (
                        <span className="danger">{r.error} · Skip</span>
                      ) : r.duplicate ? (
                        "Duplicate · Skip"
                      ) : (
                        <select
                          aria-label={"Review " + r.payee}
                          value={r.action}
                          onChange={(e) =>
                            select({ ...actions, [i]: e.target.value })
                          }
                        >
                          {r.action === "review" && (
                            <option value="review">Review match…</option>
                          )}
                          <option value="new">New transaction</option>
                          <option value="skip">Skip</option>
                          {r.possible.map((p) => (
                            <option value={p.id} key={p.id}>
                              Match · {p.payee} · {displayDate(p.date)}
                            </option>
                          ))}
                        </select>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Actions
          close={close}
          disabled={
            (!adds && !matches) ||
            rows.some((r) => r.action === "review") ||
            (!!mapping &&
              (mapping.payee < 0 ||
                mapping.date < 0 ||
                (mapping.separate
                  ? mapping.credit < 0 || mapping.debit < 0
                  : mapping.amount < 0)))
          }
          label={"Confirm import (" + (adds + matches) + ")"}
        />
      </form>
    </Dialog>
  );
}
