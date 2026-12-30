//! Updating GitDeck in place from its GitHub releases. The endpoint and the key
//! that checks a release are under `plugins.updater` in tauri.conf.json.

use std::time::Duration;

use anyhow::{bail, Context, Result};
use tauri::AppHandle;
use tauri_plugin_updater::{Update, UpdaterExt};
use tokio::sync::Mutex;

use crate::{command_error, CommandResult};

/// Held while an update installs: two at once would replace the app under each other.
static INSTALLING: Mutex<()> = Mutex::const_new(());

async fn newer(app: &AppHandle) -> Result<Option<Update>> {
    // The timeout is for the check only; the download has none.
    let updater = app.updater_builder().timeout(Duration::from_secs(30)).build()?;
    updater.check().await.context("Could not check for updates")
}

/// The version of the latest release, when it is newer than this app.
#[tauri::command]
pub async fn check_update(app: AppHandle) -> CommandResult<Option<String>> {
    newer(&app).await.map(|update| update.map(|update| update.version)).map_err(command_error)
}

/// Replaces the app with the latest release and starts it again.
#[tauri::command]
pub async fn install_update(app: AppHandle) -> CommandResult<()> {
    install(&app).await.map_err(command_error)
}

async fn install(app: &AppHandle) -> Result<()> {
    // Outside an app bundle the updater would replace the folder of the executable, target/debug.
    if tauri::is_dev() {
        bail!("Updates install only in the built app");
    }
    let Ok(_installing) = INSTALLING.try_lock() else {
        bail!("The update is already being installed");
    };
    let update = newer(app).await?.context("This is the latest version")?;
    update.download_and_install(|_, _| {}, || {}).await.context("Could not install the update")?;
    app.request_restart();
    Ok(())
}
