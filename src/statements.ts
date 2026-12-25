import Papa from "papaparse";
import {
  type Change,
  type Ledger,
  register,
  uid,
  cents,
  day,
  iso,
} from "./model";

export type Mapping = {
  date: number;
  payee: number;
  amount: number;
  debit: number;
  credit: number;
  memo: number;
  invert: boolean;
  headers: string[];
  dayFirst: boolean;
  separate: boolean;
};
export type RecordRow = {
  date: string;
  payee: string;
  amount: number;
  memo: string;
  bankId?: string;
  error?: string;
};
export function csv(text: string) {
  const { data, errors } = Papa.parse<string[]>(text.replace(/^\uFEFF/, ""), {
    skipEmptyLines: "greedy",
    delimitersToGuess: [",", ";"],
  });
  const headers = data.shift();
  if (!headers || !data.length || headers.length < 2)
    throw Error("Choose a CSV with a header row and at least one transaction.");
  const column = (r: RegExp) => headers.findIndex((h) => r.test(h.trim()));
  const amount = column(/^(transaction )?amount( \(usd\))?$|^value$/i);
  const config: Mapping = {
    headers,
    date: column(/date/i),
    payee: column(/payee|description|merchant|name|details/i),
    memo: column(/memo|note/i),
    amount,
    debit: column(/withdrawal|debit|charge/i),
    credit: column(/deposit|credit|payment/i),
    invert: false,
    dayFirst: false,
    separate: amount === -1,
  };
  return { data, headers, config, errors };
}
function parseDate(input: string, dayFirst: boolean) {
  const s = input.trim();
  const match = /^(\d{1,4})[./-](\d{1,2})[./-](\d{1,4})(?:[ T].*)?$/.exec(s);
  if (!match) return "";
  let [, a, b, c] = match;
  if (a.length === 4)
    return a + "-" + b.padStart(2, "0") + "-" + c.padStart(2, "0");
  if (c.length === 2) c = "20" + c;
  return (
    c +
    "-" +
    (dayFirst ? b : a).padStart(2, "0") +
    "-" +
    (dayFirst ? a : b).padStart(2, "0")
  );
}
export function mapped(
  source: ReturnType<typeof csv>,
  m: Mapping,
): RecordRow[] {
  return source.data.map((r, i) => {
    const value = (k: number) => r[k]?.trim() || "";
    const debit = value(m.debit),
      credit = value(m.credit);
    const amount = m.separate
      ? !!debit && !!credit && cents(debit) !== 0 && cents(credit) !== 0
        ? NaN
        : Math.abs(cents(credit || "0")) - Math.abs(cents(debit || "0"))
      : cents(value(m.amount));
    const error =
      r.length !== source.headers.length ||
      source.errors.some((e) => e.row === i + 1)
        ? "Check CSV columns"
        : undefined;
    return {
      date: parseDate(value(m.date), m.dayFirst),
      payee: value(m.payee),
      memo: value(m.memo),
      amount: m.invert ? -amount : amount,
      error,
    };
  });
}
export function ofx(text: string): RecordRow[] {
  if ((text.match(/<(?:CC)?STMTRS\b/gi)?.length || 0) > 1)
    throw Error("Choose a statement for one account at a time.");
  const blocks = text.split(/<STMTTRN(?:\s[^>]*)?>/i).slice(1);
  if (!blocks.length)
    throw Error("No bank or card transactions were found in this statement.");
  return blocks.map((block) => {
    const section = block.split(/<\/(?:STMTTRN|BANKTRANLIST)>/i)[0];
    const get = (name: string) =>
      (
        new RegExp("<" + name + ">\\s*([^<\\r\\n]*)", "i").exec(section)?.[1] ||
        ""
      )
        .trim()
        .replaceAll("&amp;", "&")
        .replaceAll("&lt;", "<")
        .replaceAll("&gt;", ">")
        .replaceAll("&quot;", '"')
        .replaceAll("&apos;", "'");
    const date = get("DTPOSTED")
      .slice(0, 8)
      .replace(/^(\d{4})(\d\d)(\d\d)$/, "$1-$2-$3");
    const memo = get("MEMO");
    return {
      date,
      amount: cents(get("TRNAMT").replace(/(\.\d\d)0+$/, "$1")),
      bankId: get("FITID"),
      payee: get("NAME") || memo || get("TRNTYPE"),
      memo: get("NAME") ? memo : "",
    };
  });
}
export function review(db: Ledger, account: string, records: RecordRow[]) {
  const occurrences = new Map<string, number>();
  const prior = db.imports.filter((i) => i.account === account);
  const fingerprints = new Set(prior.map((i) => i.fingerprint));
  // Allow matching a CSV entry to the same charge in a later bank-ID export.
  const linked = new Set(
    prior.map((i) => i.fingerprint.split(":")[0] + ":" + i.txn),
  );
  const candidates = new Map<number, ReturnType<typeof register>["rows"]>();
  for (const row of register(db).rows) {
    if (row.account !== account) continue;
    if (!candidates.has(row.amount)) candidates.set(row.amount, []);
    candidates.get(row.amount)!.push(row);
  }
  const used = new Set<string>();
  return records.map((r) => {
    const key = JSON.stringify([
      r.date,
      r.amount,
      r.payee.trim().toLowerCase(),
      r.memo,
    ]);
    const n = (occurrences.get(key) || 0) + 1;
    occurrences.set(key, n);
    const fingerprint = r.bankId ? "bank:" + r.bankId : "row:" + key + ":" + n;
    const error =
      r.error ||
      (!/^\d{4}-\d\d-\d\d$/.test(r.date) || iso(day(r.date)) !== r.date
        ? "Invalid date"
        : !r.payee
          ? "Missing payee"
          : !r.amount
            ? "Invalid amount"
            : "");
    const duplicate = fingerprints.has(fingerprint);
    if (!error) fingerprints.add(fingerprint);
    const possible = (candidates.get(r.amount) ?? []).filter(
      (c) =>
        !linked.has((r.bankId ? "bank:" : "row:") + c.id) &&
        Math.abs(day(c.date).getTime() - day(r.date).getTime()) < 4 * 86400000,
    );
    const exact = possible.filter(
      (c) =>
        c.date === r.date &&
        c.payee.toLowerCase() === r.payee.toLowerCase() &&
        !used.has(c.id),
    );
    let action = "new";
    if (duplicate || error) action = "skip";
    else if (exact.length === 1) {
      action = exact[0].id;
      used.add(action);
    } else if (possible.length) action = "review";
    return { ...r, fingerprint, error, duplicate, possible, action };
  });
}
export function importChanges(
  rows: ReturnType<typeof review>,
  account: string,
  config?: Mapping,
) {
  const changes: Change[] = [];
  for (const r of rows) {
    if (r.action === "skip" || r.error || r.duplicate) continue;
    if (r.action === "review") throw Error("Resolve all matches first.");
    const txn = r.action === "new" ? uid() : r.action;
    if (r.action === "new")
      changes.push({
        type: "save",
        entry: {
          id: txn,
          account,
          date: r.date,
          payee: r.payee,
          memo: r.memo,
          amount: r.amount,
          cleared: true,
          other: null,
          other_cleared: false,
          lines: [{ amount: r.amount, category: null, property: null }],
        },
      });
    changes.push({
      type: "link_import",
      account,
      txn,
      fingerprint: r.fingerprint,
      amount: r.amount,
    });
  }
  if (config) changes.push({ type: "mapping", account, config });
  return changes;
}
