import { byId, range, day, iso, type Ledger } from "./model";

export const types = [
  "Income & expenses",
  "Spending by category",
  "Spending by payee",
  "Spending by property",
  "Tax summary",
  "Tax detail",
  "Schedule E by property",
] as const;
export const axes = ["Property", "Month", "Quarter", "Year"] as const;
export type Config = {
  type: (typeof types)[number];
  axis: (typeof axes)[number];
  period: string;
  from: string;
  to: string;
  account: string;
  property: string;
  category: string;
  payee: string;
  excluded: string[];
  compare: boolean;
  percent: boolean;
};
export const defaults: Config = {
  type: types[0],
  axis: "Property",
  period: "All dates",
  from: "",
  to: "",
  account: "",
  property: "",
  category: "",
  payee: "",
  excluded: [],
  compare: false,
  percent: false,
};
export function report(db: Ledger, c: Config) {
  const [from, to] = range(c.period, c.from, c.to);
  const incomeExpense = c.type === types[0],
    spending = c.type.startsWith("Spending"),
    tax = !incomeExpense && !spending;
  const transactions = new Map(db.transactions.map((t) => [t.id, t]));
  const excluded = new Set(c.excluded);
  const schedule = c.type === types[6];
  const lines = db.splits.flatMap((line) => {
    const t = transactions.get(line.txn);
    if (!t || t.other || excluded.has(t.id)) return [];
    const cat = byId(db.categories, line.category),
      parent = byId(db.categories, cat?.parent);
    const kind = cat?.kind ?? (line.amount > 0 ? "income" : "expense");
    if (
      (spending && kind === "income") ||
      (c.account && t.account !== c.account) ||
      (c.property && (line.property || "-") !== c.property) ||
      (c.category &&
        line.category !== c.category &&
        parent?.id !== c.category) ||
      (c.payee && c.payee !== t.payee)
    )
      return [];
    const mapping = cat?.tax || parent?.tax || "";
    if (schedule && mapping && !/^schedule e\b/i.test(mapping)) return [];
    const property = byId(db.properties, line.property)?.name || "Untagged";
    const category = cat?.name || "Uncategorized";
    const group = tax
      ? mapping || "Unmapped"
      : c.type === types[2]
        ? t.payee
        : c.type === types[3]
          ? property
          : parent?.name || category;
    const child = tax
      ? c.type === types[5]
        ? t.date + " · " + t.payee
        : category
      : c.type === types[2] || c.type === types[3]
        ? category
        : parent
          ? category
          : "";
    return [
      {
        ...line,
        date: t.date,
        payee: t.payee,
        account: byId(db.accounts, t.account)?.name,
        whole: t.amount,
        memo: t.memo,
        kind,
        category,
        tag: property,
        group,
        child,
        mapping,
      },
    ];
  });
  type Item = (typeof lines)[number];
  const within = lines.filter(
    (l) => (!from || l.date >= from) && (!to || l.date <= to),
  );
  const compare = c.compare && !!from && !!to && to >= from;
  let prior: Item[] = [],
    comparison = "";
  if (compare) {
    const prevEnd = day(from);
    prevEnd.setDate(prevEnd.getDate() - 1);
    const prevStart = new Date(prevEnd);
    if (c.period === "This month" || c.period === "Last month")
      prevStart.setDate(1);
    else if (c.period === "This year" || c.period === "Last year")
      prevStart.setMonth(0, 1);
    else
      prevStart.setDate(
        prevEnd.getDate() -
          Math.round((day(to).getTime() - day(from).getTime()) / 86400000),
      );
    comparison = iso(prevStart) + " – " + iso(prevEnd);
    prior = lines.filter(
      (l) => l.date >= iso(prevStart) && l.date <= iso(prevEnd),
    );
  }
  const visible = [...within, ...prior];
  const axis = schedule ? "Property" : c.axis;
  function period(l: Item) {
    if (axis === "Property") return l.tag;
    if (axis === "Month") return l.date.slice(0, 7);
    if (axis === "Quarter")
      return (
        l.date.slice(0, 4) + " Q" + Math.ceil(Number(l.date.slice(5, 7)) / 3)
      );
    return l.date.slice(0, 4);
  }
  const buckets = Array.from(new Set(within.map(period))).sort((a, b) =>
    a === "Untagged" ? 1 : b === "Untagged" ? -1 : a.localeCompare(b),
  );
  const columns = buckets.map((k) =>
    axis === "Month"
      ? day(k + "-01").toLocaleDateString("en-US", {
          month: "short",
          year: "numeric",
        })
      : k,
  );
  const index = new Map(buckets.map((k, i) => [k, i]));
  const total = columns.length;
  columns.push("Total");
  if (compare) columns.push("Prior period", "Change");
  const current = new Set(within);
  function row(
    label: string,
    members: Item[],
    style: string,
    sign: number,
    group = "",
    id = "",
  ) {
    const values = columns.map(() => 0);
    const details = columns.map(() => [] as Item[]);
    for (const item of members) {
      const targets = current.has(item)
        ? [index.get(period(item))!, total]
        : [total + 1];
      if (compare) targets.push(total + 2);
      for (const col of targets) {
        values[col] +=
          sign *
          item.amount *
          (col === total + 2 && !current.has(item) ? -1 : 1);
        details[col].push(item);
      }
    }
    return { label, style, values, details, group, id };
  }
  const rows: ReturnType<typeof row>[] = [];
  for (const kind of ["income", "expense"]) {
    if (spending && kind === "income") continue;
    const section = visible.filter((l) => l.kind === kind);
    const title = kind === "income" ? "Income" : "Expenses",
      sign = kind === "income" ? 1 : -1;
    if (!spending) rows.push(row(title, section, "section", sign));
    const groups = [...new Set(section.map((l) => l.group))].sort((a, b) =>
      a.localeCompare(b, undefined, { numeric: true }),
    );
    for (const group of groups) {
      const matching = section.filter((l) => l.group === group);
      const children = [...new Set(matching.map((l) => l.child))].sort();
      const expand = children.some(Boolean),
        id = kind + ":" + group;
      rows.push(row(group, matching, "group-row", sign, "", expand ? id : ""));
      if (expand)
        for (const child of children)
          rows.push(
            row(
              child || "Other " + group,
              matching.filter((l) => l.child === child),
              "child",
              sign,
              id,
            ),
          );
    }
    rows.push(
      row(
        spending ? "Total spending" : "Total " + title.toLowerCase(),
        section,
        "subtotal",
        sign,
      ),
    );
  }
  if (!spending) rows.push(row("Net income", visible, "net", 1));
  return {
    columns,
    rows,
    within,
    total,
    comparison,
    issues: tax ? within.filter((l) => !l.mapping || !l.property).length : 0,
  };
}
export type ReportRow = ReturnType<typeof report>["rows"][number];
