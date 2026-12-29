//! The menu bar (tray) icon, and keeping GitDeck running behind it when the
//! window is closed, so notifications keep arriving.

use std::{collections::HashSet, sync::atomic::{AtomicBool, Ordering}};

use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::TrayIconBuilder,
    AppHandle, Emitter, Manager, Window, WindowEvent,
};

use crate::{model::NotifiedThread, notifications};

const ID: &str = "main";
/// Every menu id starts with `tray-`: menu handlers are app-wide, so the menu
/// bar's handler passes these ids to the frontend too, where none is a command.
const ITEM: &str = "tray-item:";

/// Whether closing the window hides it instead of ending the app.
struct KeepRunning(AtomicBool);

/// Open GitDeck, the latest notified items, Sync Now and Quit.
fn menu(app: &AppHandle, recent: &[NotifiedThread]) -> tauri::Result<Menu<tauri::Wry>> {
    let item = |id: &str, text: &str| MenuItem::with_id(app, id, text, true, None::<&str>);
    let menu = Menu::with_items(app, &[&item("tray-open", "Open GitDeck")?])?;
    if !recent.is_empty() {
        menu.append(&PredefinedMenuItem::separator(app)?)?;
    }
    let mut items = HashSet::new();
    for thread in recent.iter().filter(|thread| items.insert(&thread.url)).take(5) {
        // Shortened so one long title does not stretch the menu across the screen.
        let title: String = thread.title.chars().take(60).collect();
        let action = notifications::activity_label(thread.event, thread.kind == "pull_request");
        let text = format!("{action} · @{} · {} #{} · {title}", thread.actor, thread.repo, thread.number);
        // The id is all a click hands back, so it carries the activity to open.
        menu.append(&item(&format!("{ITEM}{}", serde_json::to_string(thread)?), &text)?)?;
    }
    menu.append_items(&[
        &PredefinedMenuItem::separator(app)?,
        &item("tray-sync", "Sync Now")?,
        &PredefinedMenuItem::separator(app)?,
        &item("tray-quit", "Quit GitDeck")?,
    ])?;
    Ok(menu)
}

/// Adds the tray icon; it is shown only while `keep_running` is on.
pub fn build(app: &AppHandle, keep_running: bool, recent: &[NotifiedThread]) -> tauri::Result<()> {
    app.manage(KeepRunning(AtomicBool::new(keep_running)));
    let mut tray = TrayIconBuilder::with_id(ID)
        .tooltip("GitDeck")
        .menu(&menu(app, recent)?)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "tray-open" => notifications::show_window(app),
            // The frontend runs its own Sync command, as for the menu bar's Sync Now.
            "tray-sync" => drop(app.emit("menu", "sync")),
            "tray-quit" => app.exit(0),
            id => {
                if let Some(activity) = id.strip_prefix(ITEM).and_then(|json| serde_json::from_str(json).ok()) {
                    notifications::open_activity(app, &activity);
                }
            }
        });
    if let Some(icon) = app.default_window_icon() {
        tray = tray.icon(icon.clone());
    }
    tray.build(app)?.set_visible(keep_running)
}

/// Lists the latest notified items in the menu.
pub fn set_recent(app: &AppHandle, recent: &[NotifiedThread]) {
    if let (Some(tray), Ok(menu)) = (app.tray_by_id(ID), menu(app, recent)) {
        let _ = tray.set_menu(Some(menu));
    }
}

/// Shows the number of unread notified items in the tooltip and, on macOS, next to the icon.
pub fn set_count(app: &AppHandle, count: i64) {
    let Some(tray) = app.tray_by_id(ID) else { return };
    let tooltip = if count > 0 { format!("GitDeck · {count} unread") } else { "GitDeck".into() };
    let _ = tray.set_tooltip(Some(tooltip));
    #[cfg(target_os = "macos")]
    let _ = tray.set_title((count > 0).then(|| count.to_string()));
}

pub fn set_keep_running(app: &AppHandle, keep_running: bool) {
    if let Some(state) = app.try_state::<KeepRunning>() {
        state.0.store(keep_running, Ordering::Relaxed);
    }
    if let Some(tray) = app.tray_by_id(ID) {
        let _ = tray.set_visible(keep_running);
    }
}

/// Closing the window hides it while GitDeck keeps running in the background.
/// Quit (the tray's or the menu bar's) does not come through here and ends the app.
pub fn on_window_event(window: &Window, event: &WindowEvent) {
    let WindowEvent::CloseRequested { api, .. } = event else { return };
    let app = window.app_handle();
    let keep = app.try_state::<KeepRunning>().is_some_and(|state| state.0.load(Ordering::Relaxed));
    // Only with a tray icon to bring the window back from.
    if keep && app.tray_by_id(ID).is_some() {
        api.prevent_close();
        let _ = window.hide();
    }
}
