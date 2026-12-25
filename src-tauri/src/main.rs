#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod desktop;
mod ledger;
fn main() {
    desktop::builder()
        .run(tauri::generate_context!())
        .expect("Fricken could not start");
}
