use anyhow::Result;
use serde::{Deserialize, Serialize};
use sqlx::{FromRow, SqlitePool};
use tauri::State;

use crate::{command_error, AppState, CommandResult};

#[derive(Debug, PartialEq, FromRow, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Settings {
    ui: String,
    code: String,
    code_size: Option<i64>,
    zoom: f64,
}

async fn write_settings(db: &SqlitePool, settings: &Settings, overwrite: bool) -> Result<()> {
    sqlx::query(
        "INSERT INTO display_settings (id, ui, code, code_size, zoom) VALUES (1, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
             ui = excluded.ui, code = excluded.code, code_size = excluded.code_size, zoom = excluded.zoom
         WHERE ?",
    )
    .bind(&settings.ui)
    .bind(&settings.code)
    .bind(settings.code_size)
    .bind(settings.zoom)
    .bind(overwrite)
    .execute(db)
    .await?;
    Ok(())
}

async fn load_settings(db: &SqlitePool, fallback: &Settings) -> Result<Settings> {
    // The WebView supplies legacy settings when opening a database without a display row.
    write_settings(db, fallback, false).await?;
    Ok(
        sqlx::query_as("SELECT ui, code, code_size, zoom FROM display_settings WHERE id = 1")
            .fetch_one(db)
            .await?,
    )
}

#[tauri::command]
pub async fn display_settings(
    state: State<'_, AppState>,
    fallback: Settings,
) -> CommandResult<Settings> {
    load_settings(&state.db, &fallback)
        .await
        .map_err(command_error)
}

#[tauri::command]
pub async fn save_display_settings(
    state: State<'_, AppState>,
    settings: Settings,
) -> CommandResult<()> {
    write_settings(&state.db, &settings, true)
        .await
        .map_err(command_error)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db;

    #[tokio::test]
    async fn imports_display_settings_once_and_keeps_updates_after_reopening() -> Result<()> {
        let path =
            std::env::temp_dir().join(format!("gitdeck-display-{}.sqlite3", uuid::Uuid::new_v4()));
        let pool = db::open(&path).await?;
        let legacy = Settings {
            ui: "Inter".into(),
            code: "Menlo".into(),
            code_size: Some(14),
            zoom: 1.2,
        };
        assert_eq!(load_settings(&pool, &legacy).await?, legacy);

        let updated = Settings {
            ui: "".into(),
            code: "Monaco".into(),
            code_size: None,
            zoom: 1.0,
        };
        write_settings(&pool, &updated, true).await?;
        pool.close().await;

        let reopened = db::open(&path).await?;
        assert_eq!(load_settings(&reopened, &legacy).await?, updated);
        reopened.close().await;
        std::fs::remove_file(path)?;
        Ok(())
    }
}
