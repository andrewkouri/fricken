export type Named = { id: string; name: string };
export type Account = Named & {
  opening: number;
  kind: "checking" | "savings" | "credit";
};
export type Category = Named & {
  parent: string | null;
  kind: "income" | "expense";
  tax: string;
};
export type Line = {
  category: string | null;
  property: string | null;
  amount: number;
};
export type Entry = {
  id: string;
  account: string;
  other: string | null;
  date: string;
  payee: string;
  memo: string;
  amount: number;
  cleared: boolean;
  other_cleared: boolean;
  lines: Line[];
};
export type Tx = Omit<Entry, "lines" | "cleared" | "other_cleared"> & {
  cleared: number;
  other_cleared: number;
  reconciliation: string | null;
  other_reconciliation: string | null;
};
export type Ledger = Named & {
  sample: boolean;
  revision: number;
  accounts: Account[];
  properties: Named[];
  categories: Category[];
  transactions: Tx[];
  splits: (Line & { txn: string; position: number })[];
  reconciliations: {
    id: string;
    account: string;
    date: string;
    balance: number;
  }[];
  imports: { account: string; fingerprint: string; txn: string }[];
  mappings: { account: string; config: string }[];
  reports: (Named & { config: string })[];
};
export type Change =
  | ({ type: "account" } & Account)
  | ({ type: "category" } & Category)
  | ({ type: "property" } & Named)
  | { type: "save"; entry: Entry; edit?: boolean }
  | { type: "delete"; id: string }
  | { type: "clear"; id: string; reverse: boolean; value: boolean }
  | {
      type: "link_import";
      account: string;
      fingerprint: string;
      txn: string;
      amount: number;
    }
  | { type: "mapping"; account: string; config: unknown }
  | {
      type: "reconcile";
      id: string;
      account: string;
      date: string;
      balance: number;
      selected: string[];
    }
  | ({ type: "report"; config: unknown } & Named)
  | { type: "remove_report"; id: string };
export type Commit = (changes: Change[], notice?: string) => Promise<boolean>;
export const uid = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (v) =>
    v.toString(16).padStart(2, "0"),
  ).join("");
export const today = () => iso(new Date());
export const iso = (d: Date) =>
  [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
export const day = (d: string) => new Date(d + "T12:00:00");
export const displayDate = (date: string) =>
  day(date).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
const usd = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});
export const money = (cents: number) => usd.format(cents / 100);
export const decimal = (cents: number) => (cents / 100).toFixed(2);
export const byId = <T extends Named>(items: T[], id?: string | null) =>
  items.find((i) => i.id === id);
export function cents(input: string) {
  const s = input
    .trim()
    .replace(/^\((.*)\)$/, "-$1")
    .replace(/^([+-]?)\$/, "$1");
  if (!/^[+-]?(?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{0,2})?|\.\d{1,2})$/.test(s))
    return NaN;
  const [whole, part = ""] = s
    .replaceAll(",", "")
    .replace(/^[+-]/, "")
    .split(".");
  const n = Number(whole) * 100 + Number(part.padEnd(2, "0"));
  return Number.isSafeInteger(n) ? (s.startsWith("-") ? -n : n) : NaN;
}
export function allocate(amount: number, points: number[]) {
  if (
    !points.length ||
    points.some((p) => !Number.isInteger(p) || p < 0) ||
    points.reduce((s, p) => s + p, 0) !== 10000 ||
    !Number.isSafeInteger(amount)
  )
    return null;
  const shares = points.map((p) => BigInt(Math.abs(amount)) * BigInt(p));
  const result = shares.map((a) => Number(a / 10000n));
  let extra = Math.abs(amount) - result.reduce((s, v) => s + v, 0);
  const order = shares
    .map((v, i) => ({ i, rest: Number(v % 10000n) }))
    .sort((a, b) => b.rest - a.rest);
  for (let i = 0; i < extra; i++) result[order[i].i]++;
  return result.map((v) => (v === 0 ? 0 : v * Math.sign(amount)));
}
export function categories(db: Ledger) {
  return db.categories
    .map((c) => ({
      ...c,
      label: c.parent
        ? byId(db.categories, c.parent)?.name + " / " + c.name
        : c.name,
    }))
    .sort((a, b) => a.label.localeCompare(b.label));
}
export function register(db: Ledger) {
  const balances = new Map(db.accounts.map((a) => [a.id, a.opening]));
  const splits = new Map<string, Line[]>();
  for (const s of db.splits) {
    if (!splits.has(s.txn)) splits.set(s.txn, []);
    splits.get(s.txn)!.push(s);
  }
  const rows = db.transactions.flatMap((t) =>
    [false, true].flatMap((reverse) => {
      const account = reverse ? t.other : t.account;
      if (!account) return [];
      const amount = reverse ? -t.amount : t.amount;
      const balance = balances.get(account)! + amount;
      balances.set(account, balance);
      const reconciled = reverse ? t.other_reconciliation : t.reconciliation;
      const cleared = reverse ? t.other_cleared : t.cleared;
      const status = reconciled
        ? "Reconciled"
        : cleared
          ? "Cleared"
          : "Uncleared";
      const other = reverse ? t.account : t.other;
      const lines = splits.get(t.id) ?? [];
      const category = other
        ? "Transfer"
        : lines.length > 1
          ? "Split (" + lines.length + ")"
          : byId(db.categories, lines[0]?.category)?.name || "Uncategorized";
      const tags = Array.from(new Set(lines.map((l) => l.property)));
      const property =
        tags.length > 1 ? "Multiple" : byId(db.properties, tags[0])?.name || "";
      return [
        {
          ...t,
          account,
          amount,
          other,
          reverse,
          balance,
          status,
          lines,
          category,
          property,
          original: t,
        },
      ];
    }),
  );
  return { balances, rows };
}
export type Row = ReturnType<typeof register>["rows"][number];
export function range(preset: string, from = "", to = "") {
  const now = new Date(),
    y = now.getFullYear(),
    m = now.getMonth();
  switch (preset) {
    case "This month":
      return [iso(new Date(y, m, 1)), iso(new Date(y, m + 1, 0))];
    case "Last month":
      return [iso(new Date(y, m - 1, 1)), iso(new Date(y, m, 0))];
    case "This year":
      return [y + "-01-01", y + "-12-31"];
    case "Last year":
      return [y - 1 + "-01-01", y - 1 + "-12-31"];
    case "Custom":
      return [from, to];
    default:
      return ["", ""];
  }
}
export const periods = [
  "All dates",
  "This month",
  "Last month",
  "This year",
  "Last year",
  "Custom",
];
export function sample(): Change[] {
  const changes: Change[] = [
    {
      type: "account",
      id: "checking",
      name: "Main checking",
      kind: "checking",
      opening: 1250000,
    },
    {
      type: "account",
      id: "savings",
      name: "Reserves",
      kind: "savings",
      opening: 800000,
    },
    {
      type: "account",
      id: "card",
      name: "Business Visa",
      kind: "credit",
      opening: 0,
    },
    ...["Oak Street", "Pine Avenue", "Lakeview"].map((name, i) => ({
      type: "property" as const,
      id: "p" + i,
      name,
    })),
  ];
  const now = new Date();
  for (let month = 4; month >= 0; month--) {
    const add = (
      date: number,
      payee: string,
      amount: number,
      category: string,
      property: number,
      account = "checking",
      memo = "",
    ) => {
      const when = iso(
        new Date(now.getFullYear(), now.getMonth() - month, date),
      );
      if (when > today()) return;
      const lines =
        category === "split"
          ? [
              { category: "repairs", property: "p0", amount: -18000 },
              { category: "repairs", property: "p1", amount: -12000 },
            ]
          : category === "transfer"
            ? []
            : [{ category, property: "p" + property, amount }];
      changes.push({
        type: "save",
        entry: {
          id: uid(),
          date: when,
          payee,
          amount,
          account,
          lines,
          memo,
          other: category === "transfer" ? "savings" : null,
          cleared: month > 0 || date < 9,
          other_cleared: true,
        },
      });
    };
    add(1, "Martin Reed", 200000, "rent", 0, "checking", "Monthly rent");
    add(2, "Taylor Brooks", 180000, "rent", 1);
    add(2, "Linden Rental Group", 245000, "rent", 2);
    add(3, "Northstar Insurance", -18422, "insurance", 1);
    add(4, "City Water Works", -8340, "water", 2);
    add(5, "Evergreen Landscaping", -15500, "maintenance", 0, "card");
    add(6, "Monthly reserve", -75000, "transfer", 0);
    add(8, "Oak & Iron Plumbing", -30000, "split", 0, "card", "Shared repair");
    add(9, "Harbor Hardware", -6745, "supplies", 1, "card");
    add(10, "Metro Electric", -12988, "electric", 2);
    add(11, "Summit Property Services", -24000, "management", 1);
    add(12, "Westside Supply", -8642, "supplies", 0, "card");
    add(16, "Maple Maintenance", -12000, "maintenance", 2);
    add(20, "Evergreen Landscaping", -15500, "maintenance", 1);
    add(26, "City Water Works", -4680, "water", 0);
  }
  return changes;
}
