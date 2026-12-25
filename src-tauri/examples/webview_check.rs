// Isolated integration runner. This target does not ship in Fricken.app.
#[path = "../src/desktop.rs"]
mod desktop;
#[path = "../src/ledger.rs"]
mod ledger;
use std::{thread, time::Duration};
use tauri::{webview::PageLoadEvent, Listener};

fn main() {
    thread::spawn(|| {
        thread::sleep(Duration::from_secs(30));
        eprintln!("Webview self-check timed out");
        std::process::exit(2);
    });
    let mut context = tauri::generate_context!();
    let window = &mut context.config_mut().app.windows[0];
    window.visible = false;
    window.focus = false;
    let app = desktop::builder()
        .on_page_load(|view, load| {
            eprintln!("Page load {:?}", load.event());
            if load.event() == PageLoadEvent::Finished {
                view.eval(include_str!("webview_check.js"))
                    .expect("load webview checks");
            }
        })
        .build(context)
        .expect("build Fricken webview");
    let handle = app.handle().clone();
    app.listen("webview-step", |e| eprintln!("Checkpoint {}", e.payload()));
    app.once("webview-check", move |event| {
        let result = event.payload();
        println!("Fricken webview result: {result}");
        #[cfg(target_os = "macos")]
        if !check_commands(&handle).unwrap_or(false) {
            eprintln!("Native Mac menu commands missing or unavailable");
            handle.exit(1);
            return;
        }
        handle.exit(if result.contains("\"passed\":true") {
            0
        } else {
            1
        });
    });
    app.run(|_, _| {});
}

#[cfg(target_os = "macos")]
fn check_commands(app: &tauri::AppHandle) -> tauri::Result<bool> {
    let Some(menu) = app.menu() else {
        return Ok(false);
    };
    let mut commands = std::collections::HashMap::new();
    for group in menu.items()? {
        if let Some(sub) = group.as_submenu() {
            for item in sub.items()? {
                if let tauri::menu::MenuItemKind::MenuItem(entry) = item {
                    let id: &str = entry.id().as_ref();
                    if let Some(command) = id.strip_prefix("fricken-") {
                        commands.insert(command.to_string(), entry.is_enabled()?);
                    }
                }
            }
        }
    }
    println!("Native menu on report screen: {commands:?}");
    Ok(commands.len() == 17
        && commands.get("export") == Some(&true)
        && commands.get("newEntry") == Some(&false)
        && commands.get("register") == Some(&true))
}
