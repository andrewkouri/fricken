use rusqlite::{params, types::ValueRef, Connection, OpenFlags, TransactionBehavior};
use serde::Deserialize;
use serde_json::{json, Value};
use std::{fs::OpenOptions, path::Path};

pub type Result<T> = std::result::Result<T, Box<dyn std::error::Error>>;

pub struct Ledger {
    pub db: Connection,
    pub name: String,
    pub sample: bool,
}

#[derive(Deserialize)]
pub struct Line {
    category: Option<String>,
    property: Option<String>,
    amount: i64,
}

#[derive(Deserialize)]
pub struct Entry {
    id: String,
    account: String,
    other: Option<String>,
    date: String,
    payee: String,
    memo: String,
    amount: i64,
    cleared: bool,
    other_cleared: bool,
    lines: Vec<Line>,
}

#[derive(Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum Change {
    Account {
        id: String,
        name: String,
        kind: String,
        opening: i64,
    },
    Category {
        id: String,
        name: String,
        kind: String,
        parent: Option<String>,
        tax: String,
    },
    Property {
        id: String,
        name: String,
    },
    Save {
        entry: Entry,
        #[serde(default)]
        edit: bool,
    },
    Delete {
        id: String,
    },
    Clear {
        id: String,
        reverse: bool,
        value: bool,
    },
    LinkImport {
        account: String,
        fingerprint: String,
        txn: String,
        amount: i64,
    },
    Mapping {
        account: String,
        config: Value,
    },
    Reconcile {
        id: String,
        account: String,
        date: String,
        balance: i64,
        selected: Vec<String>,
    },
    Report {
        id: String,
        name: String,
        config: Value,
    },
    RemoveReport {
        id: String,
    },
}

fn rows(db: &Connection, sql: &str) -> Result<Vec<Value>> {
    let mut stmt = db.prepare(sql)?;
    let keys = stmt
        .column_names()
        .iter()
        .map(|s| s.to_string())
        .collect::<Vec<_>>();
    let mut cursor = stmt.query([])?;
    let mut list = Vec::new();
    while let Some(row) = cursor.next()? {
        let mut object = serde_json::Map::new();
        for (n, key) in keys.iter().enumerate() {
            let val = match row.get_ref(n)? {
                ValueRef::Null => Value::Null,
                ValueRef::Integer(i) => json!(i),
                ValueRef::Text(t) => json!(std::str::from_utf8(t)?),
                _ => return Err("Invalid value in file".into()),
            };
            object.insert(key.clone(), val);
        }
        list.push(Value::Object(object));
    }
    Ok(list)
}

fn snapshot(db: &Connection, name: &str, sample: bool) -> Result<Value> {
    let (id, revision): (String, i64) = db.query_row("SELECT id,revision FROM meta", [], |r| {
        Ok((r.get(0)?, r.get(1)?))
    })?;
    Ok(json!({
        "id":id,"revision":revision,"name":name,"sample":sample,
        "accounts":rows(db,"SELECT * FROM accounts ORDER BY rowid")?,
        "categories":rows(db,"SELECT * FROM categories ORDER BY name")?,
        "properties":rows(db,"SELECT * FROM properties ORDER BY name")?,
        "transactions":rows(db,"SELECT * FROM transactions ORDER BY date,rowid")?,
        "splits":rows(db,"SELECT * FROM splits ORDER BY txn,position")?,
        "imports":rows(db,"SELECT * FROM imports")?,
        "mappings":rows(db,"SELECT * FROM mappings")?,
        "reconciliations":rows(db,"SELECT * FROM reconciliations ORDER BY date DESC,rowid DESC")?,
        "reports":rows(db,"SELECT * FROM reports ORDER BY name")?
    }))
}

fn create_empty(path: &Path) -> Result<()> {
    OpenOptions::new()
        .create_new(true)
        .write(true)
        .open(path)
        .map_err(|e| format!("Choose a writable, unused filename. {e}"))?;
    Ok(())
}

impl Ledger {
    pub fn open(path: Option<&Path>, new: bool) -> Result<Self> {
        let db = if let Some(p) = path {
            if new {
                create_empty(p)?;
            }
            Connection::open_with_flags(p, OpenFlags::SQLITE_OPEN_READ_WRITE)?
        } else {
            Connection::open_in_memory()?
        };
        db.execute_batch("PRAGMA foreign_keys=ON; PRAGMA trusted_schema=OFF;")?;
        if new {
            db.execute_batch(include_str!("../migrations/001.sql"))?;
            db.execute_batch(include_str!("../migrations/defaults.sql"))?;
        }
        let app: i64 = db.query_row("PRAGMA application_id", [], |r| r.get(0))?;
        let version: i64 = db.query_row("PRAGMA user_version", [], |r| r.get(0))?;
        if app != 1179796299 || version != 1 {
            return Err("Choose a supported Fricken file.".into());
        }
        let name = path
            .and_then(|p| p.file_stem())
            .and_then(|s| s.to_str())
            .unwrap_or("Sample portfolio")
            .to_string();
        Ok(Self {
            db,
            name,
            sample: path.is_none(),
        })
    }
    pub fn read(&mut self) -> Result<Value> {
        let tx = self.db.transaction()?;
        let value = snapshot(&tx, &self.name, self.sample)?;
        tx.commit()?;
        Ok(value)
    }
    pub fn backup(&self, path: &Path) -> Result<()> {
        create_empty(path)?;
        self.db.backup(rusqlite::MAIN_DB, path, None)?;
        Ok(())
    }
    pub fn apply(&mut self, id: &str, revision: i64, changes: Vec<Change>) -> Result<Value> {
        let tx = self
            .db
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        if tx.execute(
            "UPDATE meta SET revision=revision+1 WHERE id=? AND revision=?",
            params![id, revision],
        )? != 1
        {
            return Err("The file has changed. Reopen it before editing.".into());
        }
        for change in changes {
            change.apply(&tx)?;
        }
        let data = snapshot(&tx, &self.name, self.sample)?;
        tx.commit()?;
        Ok(data)
    }
}

fn money(n: i64) -> Result<()> {
    if n.unsigned_abs() > 9_007_199_254_740_991 {
        return Err("Amount is too large".into());
    }
    Ok(())
}

fn save(db: &Connection, e: Entry, edit: bool) -> Result<()> {
    money(e.amount)?;
    let total: i128 = e.lines.iter().map(|s| s.amount as i128).sum();
    if e.other.is_some() {
        if !e.lines.is_empty() || e.other.as_ref() == Some(&e.account) {
            return Err("Select two different transfer accounts.".into());
        }
    } else if total != e.amount as i128 || e.lines.is_empty() {
        return Err("Splits must add up to the transaction.".into());
    }
    let args = params![
        e.id,
        e.account,
        e.other,
        e.date,
        e.payee.trim(),
        e.memo,
        e.amount,
        e.cleared,
        e.other_cleared
    ];
    if edit {
        let n=db.execute("UPDATE transactions SET account=?2,other=?3,date=?4,payee=?5,memo=?6,amount=?7,cleared=?8,other_cleared=?9
          WHERE id=?1 AND reconciliation IS NULL AND other_reconciliation IS NULL
          AND NOT EXISTS (SELECT 1 FROM imports WHERE txn=?1 AND (transactions.account<>?2 OR transactions.amount<>?7 OR (imports.account<>?2 AND imports.account IS NOT ?3)))",args)?;
        if n != 1 {
            return Err("Reconciled entries are locked. Keep the account and amount of an imported entry unchanged.".into());
        }
        db.execute("DELETE FROM splits WHERE txn=?", [&e.id])?;
    } else {
        db.execute("INSERT INTO transactions(id,account,other,date,payee,memo,amount,cleared,other_cleared) VALUES(?,?,?,?,?,?,?,?,?)",args)?;
    }
    for (i, line) in e.lines.iter().enumerate() {
        money(line.amount)?;
        db.execute(
            "INSERT INTO splits VALUES(?,?,?,?,?)",
            params![e.id, i, line.category, line.property, line.amount],
        )?;
    }
    Ok(())
}

impl Change {
    fn apply(self, db: &Connection) -> Result<()> {
        use Change::*;
        match self {
            Account {
                id,
                name,
                kind,
                opening,
            } => {
                money(opening)?;
                db.execute(
                    "INSERT INTO accounts VALUES (?,?,?,?)",
                    params![id, name.trim(), kind, opening],
                )?;
            }
            Category {
                id,
                name,
                kind,
                parent,
                tax,
            } => {
                if let Some(ref p) = parent {
                    let valid: bool = db.query_row(
                        "SELECT EXISTS(SELECT 1 FROM categories WHERE id=? AND kind=? AND parent IS NULL)
                         AND NOT EXISTS(SELECT 1 FROM categories WHERE parent=?)",
                        params![p, kind, id], |r|r.get(0))?;
                    if !valid {
                        return Err("Choose a top-level category of the same type.".into());
                    }
                }
                db.execute(
                    "INSERT INTO categories VALUES(?,?,?,?,?)
                     ON CONFLICT(id) DO UPDATE SET name=excluded.name,tax=excluded.tax,parent=excluded.parent
                     WHERE kind=excluded.kind",
                    params![id,name.trim(),parent,kind,tax.trim()])?;
            }
            Property { id, name } => {
                db.execute("INSERT INTO properties VALUES(?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name",
                    params![id,name.trim()])?;
            }
            Save { entry, edit } => save(db, entry, edit)?,
            Delete { id } => {
                let n=db.execute(
                    "DELETE FROM transactions WHERE id=? AND reconciliation IS NULL AND other_reconciliation IS NULL",
                    [id])?;
                if n != 1 {
                    return Err("Reconciled entries are locked.".into());
                }
            }
            Clear { id, reverse, value } => {
                let sql = if reverse {
                    "UPDATE transactions SET other_cleared=? WHERE id=? AND other IS NOT NULL AND other_reconciliation IS NULL"
                } else {
                    "UPDATE transactions SET cleared=? WHERE id=? AND reconciliation IS NULL"
                };
                if db.execute(sql, params![value, id])? != 1 {
                    return Err("This entry is already reconciled.".into());
                }
            }
            LinkImport {
                account,
                fingerprint,
                txn,
                amount,
            } => {
                let n = db.execute(
                    "INSERT INTO imports SELECT ?1,?2,id FROM transactions
                     WHERE id=?3 AND ((account=?1 AND amount=?4) OR (other=?1 AND -amount=?4))
                     AND NOT EXISTS (SELECT 1 FROM imports WHERE account=?1 AND txn=?3
                       AND substr(fingerprint,1,4)=substr(?2,1,4))",
                    params![account, fingerprint, txn, amount],
                )?;
                if n != 1 {
                    return Err(
                        "Check the account, amount and repeated matches in this import.".into(),
                    );
                }
                db.execute(
                    "UPDATE transactions SET cleared=1 WHERE id=? AND account=?",
                    params![txn, account],
                )?;
                db.execute(
                    "UPDATE transactions SET other_cleared=1 WHERE id=? AND other=?",
                    params![txn, account],
                )?;
            }
            Mapping { account, config } => {
                db.execute(
                    "INSERT OR REPLACE INTO mappings VALUES(?,?)",
                    params![account, config.to_string()],
                )?;
            }
            Reconcile {
                id,
                account,
                date,
                balance,
                selected,
            } => {
                reconcile(db, &id, &account, &date, balance, selected)?;
            }
            Report { id, name, config } => {
                db.execute("INSERT INTO reports VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,config=excluded.config",params![id,name.trim(),config.to_string()])?;
            }
            RemoveReport { id } => {
                db.execute("DELETE FROM reports WHERE id=?", [id])?;
            }
        }
        Ok(())
    }
}

fn reconcile(
    db: &Connection,
    id: &str,
    account: &str,
    date: &str,
    balance: i64,
    selected: Vec<String>,
) -> Result<()> {
    money(balance)?;
    let mut total: i64 = db
        .query_row(
            "SELECT opening + coalesce((
          SELECT sum(CASE WHEN account=?1 THEN amount ELSE -amount END)
          FROM transactions
          WHERE (account=?1 AND reconciliation IS NOT NULL)
             OR (other=?1 AND other_reconciliation IS NOT NULL)
        ),0)
        FROM accounts
        WHERE id=?1 AND date(?2,'+0 days')=?2
        AND NOT EXISTS(SELECT 1 FROM reconciliations WHERE account=?1 AND date>?2)",
            params![account, date],
            |r| r.get(0),
        )
        .map_err(|_| "Check the closing date against the previous statement.")?;
    db.execute(
        "INSERT INTO reconciliations VALUES(?,?,?,?)",
        params![id, account, date, balance],
    )?;
    for item in selected {
        let amount: i64 = db.query_row(
            "SELECT CASE WHEN account=?1 THEN amount ELSE -amount END
             FROM transactions WHERE id=?2 AND date<=?3
             AND ((account=?1 AND reconciliation IS NULL) OR (other=?1 AND other_reconciliation IS NULL))",
            params![account,item,date],|r|r.get(0))?;
        total = total.checked_add(amount).ok_or("Balance overflow")?;
        db.execute(
            "UPDATE transactions SET cleared=1,reconciliation=? WHERE account=? AND id=?",
            params![id, account, item],
        )?;
        db.execute(
            "UPDATE transactions SET other_cleared=1,other_reconciliation=? WHERE other=? AND id=?",
            params![id, account, item],
        )?;
    }
    if balance != total {
        return Err("The statement difference must be zero.".into());
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    fn write(l: &mut Ledger, changes: Value) -> Result<Value> {
        let s = l.read()?;
        l.apply(
            s["id"].as_str().unwrap(),
            s["revision"].as_i64().unwrap(),
            serde_json::from_value(changes)?,
        )
    }
    fn fixture() -> Ledger {
        let mut l = Ledger::open(None, true).unwrap();
        write(&mut l,json!([
            {"type":"account","id":"card","name":"Card","kind":"credit","opening":0},
            {"type":"account","id":"cash","name":"Checking","kind":"checking","opening":100000},
            {"type":"property","id":"oak","name":"Oak"},
            {"type":"save","entry":{"id":"bill","date":"2026-01-03","account":"card","payee":"Plumber","memo":"","amount":-30000,"cleared":true,"other_cleared":false,"lines":[{"category":"repairs","property":"oak","amount":-18000},{"category":"repairs","amount":-12000}]}},
            {"type":"save","entry":{"id":"pay","date":"2026-01-04","account":"cash","other":"card","payee":"Payment","memo":"","amount":-30000,"cleared":false,"other_cleared":false,"lines":[]}}
        ])).unwrap();
        l
    }
    #[test]
    fn import_is_atomic() {
        let mut l = fixture();
        let link = json!({"type":"link_import","account":"card","txn":"bill","fingerprint":"f","amount":-30000});
        assert!(write(&mut l, json!([link, link])).is_err());
        assert_eq!(l.read().unwrap()["imports"], json!([]));
        let after = write(&mut l, json!([link])).unwrap();
        assert_eq!(after["splits"][0]["amount"], -18000);
        assert!(write(&mut l, json!([link])).is_err());
        assert!(l.apply(after["id"].as_str().unwrap(), 1, vec![]).is_err());
    }
    #[test]
    fn reconciliation_checks_cents_and_transfer_side() {
        let mut l = fixture();
        let mut reconcile = json!({"type":"reconcile","id":"a","account":"card","date":"2026-01-31","balance":1,"selected":["bill","pay"]});
        assert!(write(&mut l, json!([reconcile])).is_err());
        assert_eq!(l.read().unwrap()["reconciliations"], json!([]));
        reconcile["balance"] = json!(0);
        let s = write(&mut l, json!([reconcile])).unwrap();
        assert_eq!(s["transactions"][1]["other_reconciliation"], "a");
        assert!(s["transactions"][1]["reconciliation"].is_null());
        assert!(write(&mut l, json!([{"type":"delete","id":"bill"}])).is_err());
        write(&mut l,json!([{"type":"reconcile","id":"b","account":"cash","date":"2026-01-31","balance":70000,"selected":["pay"]}])).unwrap();
    }
    #[test]
    fn backup_reopens_and_never_overwrites() {
        let mut l = fixture();
        let s = l.read().unwrap();
        let p = std::env::temp_dir().join(format!("{}.fricken", s["id"].as_str().unwrap()));
        l.backup(&p).unwrap();
        assert!(l.backup(&p).is_err());
        let restored = Ledger::open(Some(&p), false).unwrap().read().unwrap();
        for table in [
            "transactions",
            "accounts",
            "splits",
            "properties",
            "categories",
        ] {
            assert_eq!(s[table], restored[table]);
        }
        std::fs::remove_file(p).unwrap();
    }
    #[test]
    fn invalid_splits_are_rejected() {
        let mut l = fixture();
        let before = l.read().unwrap();
        let mut e = before["transactions"][0].clone();
        e["lines"] = json!([{"amount":-29999}]);
        e["cleared"] = json!(false);
        e["other_cleared"] = json!(false);
        assert!(write(&mut l, json!([{"type":"save","entry":e,"edit":true}])).is_err());
        assert_eq!(before, l.read().unwrap());
    }

    #[test]
    fn local_file_survives_restart_and_rejects_concurrent_overwrite() {
        let p = std::env::temp_dir().join(format!(
            "fricken-test-{}-{}.fricken",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        let mut first = Ledger::open(Some(&p), true).unwrap();
        let mut second = Ledger::open(Some(&p), false).unwrap();
        let before = second.read().unwrap();
        assert_eq!(before["transactions"], json!([]));
        let saved=write(&mut first,json!([
            {"type":"account","id":"test","name":"Rentals","kind":"checking","opening":1200},
            {"type":"save","entry":{"id":"income","account":"test","date":"2026-02-01","payee":"Example","memo":"","amount":200000,"cleared":false,"other_cleared":false,"lines":[{"amount":200000,"category":"rent"}]}},
            {"type":"report","id":"myview","name":"Rent","config":{"category":"rent"}}
        ])).unwrap();
        assert!(second
            .apply(before["id"].as_str().unwrap(), 0, vec![])
            .is_err());
        drop(first);
        drop(second);
        assert_eq!(
            Ledger::open(Some(&p), false).unwrap().read().unwrap(),
            saved
        );
        std::fs::remove_file(p).unwrap();
    }
}
