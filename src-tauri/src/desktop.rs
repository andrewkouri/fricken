use crate::ledger::{self, Change, Ledger};
use rfd::FileDialog;
use rust_xlsxwriter::{Format, Workbook};
use serde_json::Value;
use std::{fs::OpenOptions, io::Write, path::PathBuf, sync::Mutex};
use tauri::State;

type Current = Mutex<Option<Ledger>>;
fn explain(error: impl std::fmt::Display) -> String {
    let msg = error.to_string();
    if msg.contains("UNIQUE constraint") {
        "That name or statement entry already exists.".into()
    } else {
        msg
    }
}

fn destination(path: PathBuf, ext: &str) -> PathBuf {
    if path
        .extension()
        .is_some_and(|s| s.eq_ignore_ascii_case(ext))
    {
        path
    } else {
        let mut full = path.into_os_string();
        full.push(format!(".{ext}"));
        full.into()
    }
}

#[tauri::command]
async fn file(action: String, state: State<'_, Current>) -> Result<Option<Value>, String> {
    let picker = FileDialog::new().add_filter("Fricken", &["fricken"]);
    let path = match action.as_str() {
        "new" => picker.set_file_name("Portfolio.fricken").save_file(),
        "open" => picker.pick_file(),
        "backup" => picker.set_file_name("Portfolio copy.fricken").save_file(),
        "close" => {
            *state.lock().unwrap() = None;
            return Ok(None);
        }
        "current" => {
            return state
                .lock()
                .unwrap()
                .as_mut()
                .map(|l| l.read().map_err(explain))
                .transpose()
        }
        "sample" => None,
        _ => return Err("Unknown file operation.".into()),
    };
    if action != "sample" && path.is_none() {
        return Ok(None);
    }
    let mut active = state.lock().unwrap();
    if action == "backup" {
        let ledger = active.as_mut().ok_or("Open a file first.")?;
        ledger
            .backup(&destination(path.unwrap(), "fricken"))
            .map_err(explain)?;
        return ledger.read().map(Some).map_err(explain);
    }
    let path = if action == "new" {
        path.map(|p| destination(p, "fricken"))
    } else {
        path
    };
    let mut next = Ledger::open(path.as_deref(), action != "open").map_err(explain)?;
    let snapshot = next.read().map_err(explain)?;
    *active = Some(next);
    Ok(Some(snapshot))
}

#[tauri::command]
async fn apply(
    id: String,
    revision: i64,
    changes: Vec<Change>,
    state: State<'_, Current>,
) -> Result<Value, String> {
    state
        .lock()
        .unwrap()
        .as_mut()
        .ok_or("Open a file first.")?
        .apply(&id, revision, changes)
        .map_err(explain)
}

fn workbook(rows: Vec<Vec<Value>>) -> ledger::Result<Vec<u8>> {
    let mut book = Workbook::new();
    let sheet = book.add_worksheet();
    let currency = Format::new().set_num_format("#,##0.00;[Red](#,##0.00);0.00");
    let heading = Format::new().set_bold();
    for (r, row) in rows.iter().enumerate() {
        for (c, item) in row.iter().enumerate() {
            let (r, c) = (r as u32, c as u16);
            if let Some(n) = item.as_f64() {
                sheet.write_number_with_format(r, c, n, &currency)?;
            } else if let Some(s) = item.as_str() {
                if r < 2 || c == 0 {
                    sheet.write_string_with_format(r, c, s, &heading)?;
                } else {
                    sheet.write_string(r, c, s)?;
                }
            }
        }
    }
    sheet.autofit();
    Ok(book.save_to_buffer()?)
}

#[tauri::command]
async fn export_report(ext: String, rows: Vec<Vec<Value>>, bytes: Vec<u8>) -> Result<bool, String> {
    if !matches!(ext.as_str(), "csv" | "xlsx" | "pdf") {
        return Err("Unknown export format".into());
    }
    let Some(path) = FileDialog::new()
        .add_filter("Report", &[&ext])
        .set_file_name(format!("Report.{ext}"))
        .save_file()
    else {
        return Ok(false);
    };
    let data = if ext == "xlsx" {
        workbook(rows).map_err(explain)?
    } else {
        bytes
    };
    let mut f = OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(destination(path, &ext))
        .map_err(|e| format!("Choose a new report filename. {e}"))?;
    f.write_all(&data).map_err(explain)?;
    Ok(true)
}

pub fn builder() -> tauri::Builder<tauri::Wry> {
    tauri::Builder::default()
        .manage(Current::default())
        .invoke_handler(tauri::generate_handler![file, apply, export_report])
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn workbook_contains_a_valid_zip_container() {
        let file = workbook(vec![
            vec![json!("Rental portfolio")],
            vec![json!("Category"), json!("Oak")],
            vec![json!("Repairs"), json!(180)],
        ])
        .unwrap();
        assert!(file.starts_with(b"PK\x03\x04"));
        assert!(file.windows(24).any(|v| v == b"xl/worksheets/sheet1.xml"));
    }
}
