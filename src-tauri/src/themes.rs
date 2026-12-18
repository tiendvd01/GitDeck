use std::path::Path;

/// A custom theme file as read from disk; the frontend validates the contents.
#[derive(serde::Serialize, Debug, PartialEq)]
pub struct ThemeFile {
    file: String,
    text: Option<String>,
    error: Option<String>,
}

#[derive(serde::Serialize)]
pub struct ThemeFolder {
    dir: String,
    files: Vec<ThemeFile>,
}

const MAX_THEME_BYTES: u64 = 256 * 1024;

/// Reads `<dir>/*.json` raw, sorted by name; creates `dir` when missing. Files over 256 KB come back with an error instead of text.
fn read_theme_files(dir: &Path) -> Vec<ThemeFile> {
    let _ = std::fs::create_dir_all(dir);
    let Ok(entries) = std::fs::read_dir(dir) else { return vec![] };
    let mut files: Vec<ThemeFile> = entries
        .filter_map(|entry| entry.ok())
        .filter(|entry| entry.path().is_file() && entry.path().extension().is_some_and(|ext| ext.eq_ignore_ascii_case("json")))
        .map(|entry| {
            let file = entry.file_name().to_string_lossy().into_owned();
            if entry.metadata().is_ok_and(|meta| meta.len() > MAX_THEME_BYTES) {
                return ThemeFile { file, text: None, error: Some("file is larger than 256 KB".into()) };
            }
            match std::fs::read_to_string(entry.path()) {
                Ok(text) => ThemeFile { file, text: Some(text), error: None },
                Err(error) => ThemeFile { file, text: None, error: Some(format!("could not read the file: {error}")) },
            }
        })
        .collect();
    files.sort_by(|a, b| a.file.cmp(&b.file));
    files
}

/// Custom themes in `<app data>/themes/`.
#[tauri::command]
pub async fn theme_files(app: tauri::AppHandle) -> Result<ThemeFolder, String> {
    use tauri::Manager;
    let dir = app.path().app_data_dir().map_err(|error| error.to_string())?.join("themes");
    let shown = dir.to_string_lossy().into_owned();
    let files = tauri::async_runtime::spawn_blocking(move || read_theme_files(&dir)).await.unwrap_or_default();
    Ok(ThemeFolder { dir: shown, files })
}

/// Installed font family names, sorted, without hidden `.`-prefixed system families.
#[tauri::command]
pub async fn font_families() -> Vec<String> {
    tauri::async_runtime::spawn_blocking(list_font_families).await.unwrap_or_default()
}

#[cfg(target_os = "macos")]
fn list_font_families() -> Vec<String> {
    let names = core_text::font_manager::copy_available_font_family_names();
    let mut out: Vec<String> = names.iter().map(|n| n.to_string()).filter(|n| !n.starts_with('.')).collect();
    out.sort_by_key(|n| n.to_lowercase());
    out.dedup();
    out
}

// shortcut: only macOS lists installed fonts; elsewhere the picker offers just the default.
#[cfg(not(target_os = "macos"))]
fn list_font_families() -> Vec<String> {
    Vec::new()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[cfg(target_os = "macos")]
    #[test]
    fn lists_installed_font_families_sorted_without_hidden_ones() {
        let families = list_font_families();
        assert!(families.iter().any(|name| name == "Menlo"));
        assert!(families.iter().all(|name| !name.starts_with('.')));
        assert!(families.windows(2).all(|pair| pair[0].to_lowercase() <= pair[1].to_lowercase()));
    }

    #[test]
    fn reads_only_json_sorted_and_creates_the_dir() {
        let base = std::env::temp_dir().join(format!("gitdeck-themes-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&base);
        let dir = base.join("themes");
        assert!(read_theme_files(&dir).is_empty());
        assert!(dir.is_dir());
        std::fs::write(dir.join("b.json"), "{}").unwrap();
        std::fs::write(dir.join("a.JSON"), "{\"background\":\"#fff\"}").unwrap();
        std::fs::write(dir.join("notes.txt"), "x").unwrap();
        let files = read_theme_files(&dir);
        assert_eq!(files.iter().map(|f| f.file.as_str()).collect::<Vec<_>>(), vec!["a.JSON", "b.json"]);
        assert_eq!(files[1].text.as_deref(), Some("{}"));
        std::fs::remove_dir_all(&base).unwrap();
    }

    #[test]
    fn oversized_file_returns_an_error_not_text() {
        let base = std::env::temp_dir().join(format!("gitdeck-themes-big-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&base);
        std::fs::create_dir_all(&base).unwrap();
        std::fs::write(base.join("big.json"), vec![b' '; (MAX_THEME_BYTES + 1) as usize]).unwrap();
        let files = read_theme_files(&base);
        assert_eq!(files.len(), 1);
        assert!(files[0].text.is_none() && files[0].error.is_some());
        std::fs::remove_dir_all(&base).unwrap();
    }
}
