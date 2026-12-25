import { test, expect } from "bun:test";
import { allocate, cents, register, type Ledger, type Tx } from "../src/model";
import { ofx, csv, mapped, review, importChanges } from "../src/statements";
import { report, defaults, types } from "../src/report";

function fixture(): Ledger {
  function tx(
    id: string,
    amount: number,
    account: string,
    other: string | null = null,
  ): Tx {
    return {
      id,
      amount,
      account,
      other,
      payee: id,
      memo: "",
      date: "2026-01-02",
      cleared: 0,
      other_cleared: 0,
      reconciliation: null,
      other_reconciliation: null,
    };
  }
  return {
    name: "Example",
    id: "portfolio",
    revision: 0,
    sample: true,
    accounts: [
      { name: "Checking", id: "checking", opening: 1000, kind: "checking" },
      { name: "Visa", id: "card", opening: 0, kind: "credit" },
    ],
    categories: [
      {
        name: "Rent",
        id: "rent",
        kind: "income",
        parent: null,
        tax: "Schedule E · Rent",
      },
      {
        name: "Repairs",
        id: "repairs",
        kind: "expense",
        parent: null,
        tax: "Schedule E · Repairs",
      },
      {
        name: "Plumbing",
        id: "plumbing",
        kind: "expense",
        parent: "repairs",
        tax: "",
      },
    ],
    properties: [
      { name: "Oak", id: "oak" },
      { name: "Pine", id: "pine" },
    ],
    transactions: [
      tx("Rent A", 200000, "checking"),
      tx("Rent B", 180000, "checking"),
      tx("Plumber", -30000, "card"),
      tx("Payment", -30000, "checking", "card"),
    ],
    splits: [
      {
        txn: "Rent A",
        amount: 200000,
        category: "rent",
        property: "oak",
        position: 0,
      },
      {
        txn: "Rent B",
        amount: 180000,
        category: "rent",
        property: "pine",
        position: 0,
      },
      {
        txn: "Plumber",
        amount: -18000,
        category: "plumbing",
        property: "oak",
        position: 0,
      },
      {
        txn: "Plumber",
        amount: -12000,
        category: "repairs",
        property: "pine",
        position: 1,
      },
    ],
    imports: [],
    mappings: [],
    reconciliations: [],
    reports: [],
  };
}
test("currency parser rejects silent rounding and badly grouped amounts", () => {
  expect(cents("($1,240.01)")).toBe(-124001);
  expect(cents("-.07")).toBe(-7);
  for (const s of ["9.999", "1e4", "1,21.00", ""]) expect(cents(s)).toBeNaN();
});
test("fractional cents follow largest remainder, including credits and ties", () => {
  expect(allocate(-30000, [6000, 4000])).toEqual([-18000, -12000]);
  expect(allocate(-10001, [5000, 5000])).toEqual([-5001, -5000]);
  expect(allocate(1, [3333, 3333, 3334])).toEqual([0, 0, 1]);
  expect(allocate(30000, [2000, 7000])).toBeNull();
});
test("card payment balances both registers and leaves property totals intact", () => {
  const db = fixture(),
    { balances, rows } = register(db);
  expect(rows).toHaveLength(5);
  expect(balances.get("checking")).toBe(351000);
  expect(balances.get("card")).toBe(0);
  const view = report(db, defaults);
  expect(view.columns).toEqual(["Oak", "Pine", "Total"]);
  expect(view.rows.at(-1)?.values).toEqual([182000, 168000, 350000]);
  const repair = view.rows.find((r) => r.label === "Repairs")!;
  expect(repair.values).toEqual([18000, 12000, 30000]);
  expect(repair.details[0][0]).toMatchObject({
    whole: -30000,
    amount: -18000,
    txn: "Plumber",
  });
});
test("property, comparison, exclusions and tax lines use allocation amounts", () => {
  const db = fixture();
  const view = report(db, {
    ...defaults,
    axis: "Month",
    property: "pine",
    period: "Custom",
    from: "2026-01-01",
    to: "2026-01-31",
    compare: true,
  });
  expect(view.rows.find((r) => r.label === "Repairs")?.values).toEqual([
    12000, 12000, 0, 12000,
  ]);
  expect(
    report(db, { ...defaults, excluded: ["Plumber"] })
      .rows.at(-1)
      ?.values.at(-1),
  ).toBe(380000);
  expect(
    report(db, { ...defaults, type: types[6] }).rows.find(
      (r) => r.label === "Schedule E · Repairs",
    )?.values,
  ).toEqual([18000, 12000, 30000]);
  for (const type of [types[1], types[2], types[3]])
    expect(
      report(db, { ...defaults, type })
        .rows.at(-1)
        ?.values.at(-1),
    ).toBe(30000);
});
test("SGML and XML bank and card statements preserve posted date and FITID", () => {
  const records = ofx(
    "OFXHEADER:100\n<OFX><STMTTRN><DTPOSTED>20260102120000[-6:CST]\n<TRNAMT>-300.00\n<FITID>xyz\n<NAME>Plumber</STMTTRN></OFX>",
  );
  const xml = ofx(
    "<OFX><STMTTRN><DTPOSTED>20260102</DTPOSTED><TRNAMT>-300.0000</TRNAMT><FITID>xyz</FITID><NAME>Plumber</NAME></STMTTRN></OFX>",
  );
  expect(records).toEqual(xml);
  const db = fixture();
  const draft = review(db, "card", records);
  expect(draft[0].action).toBe("Plumber");
  expect(importChanges(draft, "card")).toEqual([
    {
      type: "link_import",
      account: "card",
      txn: "Plumber",
      amount: -30000,
      fingerprint: "bank:xyz",
    },
  ]);
  db.imports = [{ account: "card", txn: "Plumber", fingerprint: "bank:xyz" }];
  expect(review(db, "card", xml)[0].duplicate).toBe(true);
  expect(review(db, "checking", xml)[0].duplicate).toBe(false);
  expect(
    review(db, "card", [{ ...records[0], bankId: undefined }])[0].action,
  ).toBe("Plumber");
  expect(() => ofx("<STMTRS><STMTRS>")).toThrow();
});
test("CSV retains equal purchases while skipping repeated files and invalid dates", () => {
  const db = fixture();
  const data = csv(
    'Date,Payee,Debit,Credit\n01/10/2026,"Shop, Inc",42.18,\n01/10/2026,"Shop, Inc",42.18,\n02/30/2026,Test,,30',
  );
  const records = mapped(data, data.config);
  const draft = review(db, "checking", records);
  expect(draft.map((r) => r.action)).toEqual(["new", "new", "skip"]);
  expect(records[0].amount).toBe(-4218);
  expect(draft[0].fingerprint).not.toBe(draft[1].fingerprint);
  db.imports = draft.slice(0, 2).map((r, i) => ({
    account: "checking",
    txn: String(i),
    fingerprint: r.fingerprint,
  }));
  expect(importChanges(review(db, "checking", records), "checking")).toEqual(
    [],
  );
});
