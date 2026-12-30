#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod ai_actions;
mod credentials;
mod db;
mod details;
mod display;
mod gh_cli;
mod git_status;
mod github;
mod integrations;
mod model;
mod notification_activity;
mod notifications;
mod projects;
mod themes;
mod tray;
mod updates;
mod window;

use std::{
    future::Future,
    path::{Path, PathBuf},
    sync::{atomic::AtomicBool, Arc},
};

use anyhow::{bail, Context, Result};
use credentials::TokenEntry;
use github::{GitHub, SourceProvider};
use integrations::{ActionContext, ActionIntegration, T3Integration};
use model::{
    ActionOption, Dashboard, GitHubCliStatus, IntegrationRun, ItemTriage, Repository,
};
use sqlx::SqlitePool;
use tauri::{AppHandle, Manager, State};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_opener::OpenerExt;
use tokio::sync::{Mutex, Notify};

struct AppState {
    db: SqlitePool,
    github: GitHub,
    integrations: Vec<Box<dyn ActionIntegration>>,
    t3: T3Integration,
    sync: Mutex<()>,
    launch: Mutex<()>,
    github_account: Mutex<()>,
    github_sign_in: Mutex<Option<Arc<Notify>>>,
    notification_history_visible: AtomicBool,
    notification_delivery: Mutex<()>,
}

type CommandResult<T> = Result<T, String>;

fn command_error(error: anyhow::Error) -> String {
    format!("{error:#}")
}

#[tauri::command]
async fn dashboard(state: State<'_, AppState>) -> CommandResult<Dashboard> {
    db::dashboard(&state.db).await
        .map(|snapshot| notifications::visible_dashboard(&state, snapshot))
        .map_err(command_error)
}

/// Tokens to try for a repository, in order: the local GitHub CLI login first,
/// then the token saved for the repository. Anonymous access is used only when
/// neither exists.
fn token_candidates<'a>(cli: Option<&'a str>, saved: Option<&'a str>) -> Vec<Option<&'a str>> {
    let mut candidates = Vec::new();
    if let Some(token) = cli {
        candidates.push(Some(token));
    }
    if let Some(token) = saved.filter(|token| Some(*token) != cli) {
        candidates.push(Some(token));
    }
    if candidates.is_empty() {
        candidates.push(None);
    }
    candidates
}

/// Runs `request` with each token until one succeeds. A rate limit, or
/// holding back for the quota, stops the attempts; otherwise the first error
/// is returned when every token fails.
async fn with_fallback<'a, T, F, Fut>(candidates: &[Option<&'a str>], mut request: F) -> Result<T>
where
    F: FnMut(Option<&'a str>) -> Fut,
    Fut: Future<Output = Result<T>>,
{
    let mut first_error = None;
    for token in candidates {
        match request(*token).await {
            Ok(value) => return Ok(value),
            Err(error)
                if error.is::<github::RateLimited>() || error.is::<github::QuotaReserved>() =>
            {
                return Err(error)
            }
            Err(error) => {
                first_error.get_or_insert(error);
            }
        }
    }
    Err(first_error.unwrap_or_else(|| anyhow::anyhow!("No GitHub access is available")))
}

/// Checks access to a repository and saves it, with an optional token for it.
/// The caller holds the sync lock.
async fn connect_repository(
    state: &AppState,
    slug: &str,
    token: Option<String>,
) -> Result<Repository> {
    let slug = github::parse_slug(slug)?;
    let key = TokenEntry::new(&slug);
    let token = token
        .map(|value| value.trim().to_owned())
        .filter(|value| !value.is_empty());
    let previous = key.read()?;
    let repo = match token.as_deref() {
        Some(token) => state.github.repository(&slug, Some(token)).await?,
        None => {
            let cli = gh_cli::token_for_app(&state.db).await?;
            let candidates = token_candidates(cli.value(), previous.as_deref());
            with_fallback(&candidates, |token| state.github.repository(&slug, token)).await?
        }
    };
    if let Some(value) = &token {
        key.save(value)
            .context("Could not save token in the system credential store")?;
    }

    match db::save_repository(
        &state.db,
        &slug,
        &repo,
        token.is_some() || previous.is_some(),
    )
    .await
    {
        Ok(repo) => {
            if token.is_some() {
                sqlx::query(
                    "UPDATE repository_sync_progress SET retry_at = NULL WHERE repository_id = ?",
                )
                .bind(repo.id)
                .execute(&state.db)
                .await?;
            }
            Ok(repo)
        }
        Err(error) => {
            if token.is_some() {
                match previous {
                    Some(previous) => key
                        .save(&previous)
                        .context("Could not restore the previous token")?,
                    None => key
                        .remove()
                        .context("Could not remove the newly stored token")?,
                }
            }
            Err(error)
        }
    }
}

#[tauri::command]
async fn save_repository(
    state: State<'_, AppState>,
    slug: String,
    token: Option<String>,
) -> CommandResult<Repository> {
    let _guard = state.sync.lock().await;
    connect_repository(&state, &slug, token)
        .await
        .map_err(command_error)
}

#[tauri::command]
async fn remove_repository(
    app: AppHandle,
    state: State<'_, AppState>,
    repo_id: i64,
) -> CommandResult<Dashboard> {
    async {
        let _guard = state.sync.lock().await;
        let mut transaction = state.db.begin().await?;
        let removed: Option<Repository> =
            sqlx::query_as("DELETE FROM repositories WHERE id = ? RETURNING *")
                .bind(repo_id)
                .fetch_optional(&mut *transaction)
                .await?;
        let snapshot = db::dashboard_snapshot(&mut transaction).await?;
        let mut removed_token = None;
        if let Some(repo) = removed.filter(|repo| repo.has_token) {
            let key = TokenEntry::new(&repo.slug);
            if let Some(token) = key.read()? {
                key.remove()?;
                removed_token = Some((key, token));
            }
        }
        if let Err(error) = transaction.commit().await {
            if let Some((key, token)) = removed_token {
                key.save(&token).context("Could not restore the saved token")?;
            }
            return Err(error.into());
        }
        let snapshot = notifications::visible_dashboard(&state, snapshot);
        tray::set_recent(&app, &snapshot.notifications);
        Ok(snapshot)
    }
    .await
    .map_err(command_error)
}

/// Connects the GitHub repository of a local Git folder and links the folder
/// as its checkout.
#[tauri::command]
async fn add_repository_folder(
    state: State<'_, AppState>,
    path: String,
) -> CommandResult<Repository> {
    async {
        let (path, slug) = integrations::github_repository_in(&PathBuf::from(path)).await?;
        let path = path
            .to_str()
            .context("The folder path must be valid UTF-8")?
            .to_owned();
        let _guard = state.sync.lock().await;
        let mut repo = connect_repository(&state, &slug, None).await?;
        sqlx::query("UPDATE repositories SET checkout_path = ? WHERE id = ?")
            .bind(&path)
            .bind(repo.id)
            .execute(&state.db)
            .await?;
        repo.checkout_path = Some(path);
        Ok(repo)
    }
    .await
    .map_err(command_error)
}

#[tauri::command]
async fn github_cli_status(state: State<'_, AppState>) -> CommandResult<GitHubCliStatus> {
    Ok(match gh_cli::token_for_app(&state.db).await.map_err(command_error)? {
        gh_cli::CliToken::Missing => GitHubCliStatus {
            installed: false,
            login: None,
            error: None,
        },
        gh_cli::CliToken::SignedOut => GitHubCliStatus {
            installed: true,
            login: None,
            error: None,
        },
        gh_cli::CliToken::Token(token) => match state.github.login(&token).await {
            Ok(login) => GitHubCliStatus {
                installed: true,
                login: Some(login),
                error: None,
            },
            Err(error) => GitHubCliStatus {
                installed: true,
                login: None,
                error: Some(command_error(error)),
            },
        },
    })
}

#[tauri::command]
async fn github_cli_repositories(state: State<'_, AppState>) -> CommandResult<Vec<String>> {
    match gh_cli::token_for_app(&state.db).await.map_err(command_error)?.value() {
        Some(token) => state
            .github
            .user_repositories(token)
            .await
            .map_err(command_error),
        None => Ok(Vec::new()),
    }
}

#[tauri::command]
async fn github_cli_accounts() -> CommandResult<Vec<String>> {
    gh_cli::accounts().await.map_err(command_error)
}

#[tauri::command]
async fn github_cli_sign_in(
    state: State<'_, AppState>,
    on_code: tauri::ipc::Channel<String>,
) -> CommandResult<bool> {
    let cancel = Arc::new(Notify::new());
    {
        let mut sign_in = state.github_sign_in.lock().await;
        if sign_in.is_some() {
            return Err("A GitHub sign-in is already in progress.".into());
        }
        *sign_in = Some(cancel.clone());
    }
    let result = tokio::select! {
        result = gh_cli::login(|code| Ok(on_code.send(code.to_owned())?)) => result.map(|()| true),
        _ = cancel.notified() => Ok(false),
    };
    *state.github_sign_in.lock().await = None;
    result.map_err(command_error)
}

#[tauri::command]
async fn cancel_github_cli_sign_in(state: State<'_, AppState>) -> CommandResult<()> {
    if let Some(cancel) = state.github_sign_in.lock().await.as_ref() {
        cancel.notify_one();
    }
    Ok(())
}

#[tauri::command]
async fn remove_github_cli_account(app: AppHandle, state: State<'_, AppState>, login: String) -> CommandResult<()> {
    async {
        let sign_in = state.github_sign_in.lock().await;
        if sign_in.is_some() {
            bail!("Finish or cancel the GitHub sign-in before removing an account.");
        }
        let _account = state.github_account.lock().await;
        let selected = gh_cli::selected_account(&state.db).await?;
        let previous = if selected.is_none() { Some(gh_cli::token(None).await) } else { None };
        gh_cli::logout(&login).await?;

        let selection_removed = selected.is_some_and(|account| account.eq_ignore_ascii_case(&login));
        let active_changed = match previous {
            Some(token) => token.value() != gh_cli::token(None).await.value(),
            None => selection_removed,
        };
        if active_changed {
            let mut transaction = state.db.begin().await?;
            if selection_removed {
                sqlx::query("DELETE FROM github_cli_account")
                    .execute(&mut *transaction)
                    .await?;
            }
            notifications::set_account(&mut transaction, None).await?;
            transaction.commit().await?;
            notifications::hide_history(&app, &state).await;
        }
        Ok(())
    }
    .await
    .map_err(command_error)
}

#[tauri::command]
async fn select_github_cli_account(app: AppHandle, state: State<'_, AppState>, login: String) -> CommandResult<GitHubCliStatus> {
    async {
        let _guard = state.github_account.lock().await;
        let gh_cli::CliToken::Token(token) = gh_cli::token(Some(&login)).await else {
            bail!("Sign in to GitHub CLI as @{login} and try again.");
        };
        let verified = state.github.login(&token).await?;
        if !verified.eq_ignore_ascii_case(&login) {
            bail!("GitHub CLI returned a token for @{verified}, expected @{login}.");
        }

        let mut transaction = state.db.begin().await?;
        sqlx::query("INSERT INTO github_cli_account (id, login) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET login = excluded.login")
            .bind(&verified)
            .execute(&mut *transaction)
            .await?;
        let changed = notifications::set_account(&mut transaction, Some(&verified)).await?;
        transaction.commit().await?;
        if changed {
            notifications::hide_history(&app, &state).await;
        }
        Ok(GitHubCliStatus { installed: true, login: Some(verified), error: None })
    }
    .await
    .map_err(command_error)
}

#[tauri::command]
async fn choose_checkout(app: AppHandle) -> CommandResult<Option<String>> {
    let folder = tauri::async_runtime::spawn_blocking(move || {
        app.dialog()
            .file()
            .set_title("Choose a Git project folder")
            .blocking_pick_folder()
    })
    .await
    .map_err(|error| error.to_string())?;
    folder
        .map(|path| {
            path.into_path()
                .map(|path| path.to_string_lossy().into_owned())
        })
        .transpose()
        .map_err(|error| error.to_string())
}

#[tauri::command]
async fn set_checkout(
    state: State<'_, AppState>,
    repo_id: i64,
    path: Option<String>,
) -> CommandResult<()> {
    async {
        let repo = db::repository(&state.db, repo_id).await?;
        let path = match path {
            Some(path) => {
                let checkout = integrations::checkout(&repo, &PathBuf::from(path)).await?;
                Some(
                    checkout
                        .path
                        .to_str()
                        .context("The checkout path must be valid UTF-8")?
                        .to_owned(),
                )
            }
            None => None,
        };
        sqlx::query("UPDATE repositories SET checkout_path = ? WHERE id = ?")
            .bind(path)
            .bind(repo_id)
            .execute(&state.db)
            .await?;
        Ok(())
    }
    .await
    .map_err(command_error)
}

#[tauri::command]
async fn sync_repositories(
    state: State<'_, AppState>,
    repo_id: Option<i64>,
    background: Option<bool>,
) -> CommandResult<Dashboard> {
    sync(&state, repo_id, background.unwrap_or(false))
        .await
        .map_err(command_error)
}

/// Syncs every repository, or the one with `repo_id`. The notification poll
/// calls it too, for the repositories its events point at.
async fn sync(state: &AppState, repo_id: Option<i64>, background: bool) -> Result<Dashboard> {
    async {
        let _guard = state.sync.lock().await;
        let repos = db::repositories(&state.db).await?;
        let cli = gh_cli::token_for_app(&state.db).await?;
        for repo in repos
            .into_iter()
            .filter(|repo| repo_id.is_none_or(|id| repo.id == id))
        {
            let result = async {
                let saved = if repo.has_token {
                    TokenEntry::new(&repo.slug).read()?
                } else {
                    None
                };
                if repo.has_token && saved.is_none() && cli.value().is_none() {
                    bail!("The saved token is missing. Sign in with the GitHub CLI or reconnect this repository with a token.");
                }
                let provider: &dyn SourceProvider = match repo.provider.as_str() {
                    "github" => &state.github,
                    provider => bail!("Unsupported provider: {provider}"),
                };
                let candidates = token_candidates(cli.value(), saved.as_deref());
                with_fallback(&candidates, |token| {
                    db::sync_repository(&state.db, &repo, provider, token, background)
                })
                .await
            }
            .await;
            if let Err(error) = result {
                record_sync_error(&state.db, repo.id, error).await?;
            }
        }
        db::dashboard(&state.db).await.map(|snapshot| notifications::visible_dashboard(state, snapshot))
    }
    .await
}

/// Shows a sync failure on its repository. Holding back for the quota is not
/// a failure.
async fn record_sync_error(db: &SqlitePool, repo_id: i64, error: anyhow::Error) -> Result<()> {
    if !error.is::<github::QuotaReserved>() {
        sqlx::query("UPDATE repositories SET sync_error = ? WHERE id = ?")
            .bind(command_error(error))
            .bind(repo_id)
            .execute(db)
            .await?;
    }
    Ok(())
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct GitStamp {
    repository_id: i64,
    stamp: String,
}

#[tauri::command]
async fn git_status(
    state: State<'_, AppState>,
    repo_id: i64,
) -> CommandResult<git_status::GitStatus> {
    async {
        let repo = db::repository(&state.db, repo_id).await?;
        let path = repo
            .checkout_path
            .context("Link a local checkout to read its Git status")?;
        Ok(git_status::read(repo.id, Path::new(&path)).await)
    }
    .await
    .map_err(command_error)
}

/// Both versions of one changed file of a linked checkout, for the diff view.
#[tauri::command]
async fn git_file_diff(
    state: State<'_, AppState>,
    repo_id: i64,
    path: String,
    old_path: Option<String>,
    area: String,
) -> CommandResult<git_status::FileDiff> {
    async {
        let repo = db::repository(&state.db, repo_id).await?;
        let checkout = repo
            .checkout_path
            .context("Link a local checkout to see its changes")?;
        git_status::file_diff(Path::new(&checkout), &path, old_path.as_deref(), &area).await
    }
    .await
    .map_err(command_error)
}

/// Cheap fingerprints of each linked checkout's git metadata. The workspace
/// polls these and reads a full status only for checkouts whose stamp changed.
#[tauri::command]
async fn git_status_stamps(state: State<'_, AppState>) -> CommandResult<Vec<GitStamp>> {
    async {
        let repos = db::repositories(&state.db).await?;
        Ok(tauri::async_runtime::spawn_blocking(move || {
            repos
                .into_iter()
                .filter_map(|repo| {
                    let path = repo.checkout_path?;
                    Some(GitStamp {
                        repository_id: repo.id,
                        stamp: git_status::metadata_stamp(Path::new(&path)),
                    })
                })
                .collect()
        })
        .await?)
    }
    .await
    .map_err(command_error)
}

/// Projects and the preview use the GitHub CLI login: a token saved for one repository cannot list an owner's projects.
async fn cli_token(state: &AppState) -> Result<String> {
    match gh_cli::token_for_app(&state.db).await? {
        gh_cli::CliToken::Token(token) => Ok(token),
        _ => bail!("Sign in to the GitHub CLI with `gh auth login` first."),
    }
}

async fn authed(state: &AppState) -> Result<details::Authed<'_>> {
    Ok(details::Authed { github: &state.github, token: cli_token(state).await? })
}

#[tauri::command]
async fn item_details(state: State<'_, AppState>, url: String, synced_updated_at: Option<String>) -> CommandResult<details::ItemDetails> {
    async { details::item(&authed(&state).await?, &url, synced_updated_at.as_deref()).await }.await.map_err(command_error)
}

#[tauri::command]
async fn attachment_image(state: State<'_, AppState>, url: String) -> CommandResult<String> {
    async { state.github.attachment_image(&url, &cli_token(&state).await?).await }
        .await
        .map_err(command_error)
}

/// The patches of a pull request's changed files, for the diff view of the Code tab.
#[tauri::command]
async fn pull_files(state: State<'_, AppState>, url: String) -> CommandResult<Vec<github::PullFile>> {
    async {
        let (slug, number) = details::parse_item_url(&url)?;
        state.github.pull_files(&slug, number, &cli_token(&state).await?).await
    }
    .await
    .map_err(command_error)
}

#[tauri::command]
async fn repo_labels(state: State<'_, AppState>, repo: String, search: String) -> CommandResult<Vec<details::Label>> {
    async { details::labels(&authed(&state).await?, &repo, &search).await }.await.map_err(command_error)
}

#[tauri::command]
async fn repo_people(state: State<'_, AppState>, repo: String, search: String) -> CommandResult<Vec<details::Person>> {
    async { details::people(&authed(&state).await?, &repo, &search).await }.await.map_err(command_error)
}

#[tauri::command]
async fn mark_ready(state: State<'_, AppState>, id: String) -> CommandResult<()> {
    async { details::mark_ready(&authed(&state).await?, &id).await }.await.map_err(command_error)
}

#[tauri::command]
async fn request_reviewer(state: State<'_, AppState>, id: String, user_id: String) -> CommandResult<()> {
    async { details::request_reviewer(&authed(&state).await?, &id, &user_id).await }.await.map_err(command_error)
}

#[tauri::command]
async fn set_label(state: State<'_, AppState>, id: String, label_id: String, on: bool) -> CommandResult<()> {
    async { details::set_label(&authed(&state).await?, &id, &label_id, on).await }.await.map_err(command_error)
}

#[tauri::command]
async fn set_assignee(state: State<'_, AppState>, id: String, user_id: String, on: bool) -> CommandResult<()> {
    async { details::set_assignee(&authed(&state).await?, &id, &user_id, on).await }.await.map_err(command_error)
}

#[tauri::command]
async fn add_comment(state: State<'_, AppState>, id: String, body: String) -> CommandResult<()> {
    async { details::comment(&authed(&state).await?, &id, &body).await }.await.map_err(command_error)
}

#[tauri::command]
async fn merge_pull(state: State<'_, AppState>, id: String, method: String) -> CommandResult<()> {
    async { details::merge(&authed(&state).await?, &id, &method).await }.await.map_err(command_error)
}

#[tauri::command]
async fn review_pull(state: State<'_, AppState>, id: String, event: String, body: String) -> CommandResult<()> {
    async { details::review(&authed(&state).await?, &id, &event, &body).await }.await.map_err(command_error)
}

#[tauri::command]
async fn set_open(state: State<'_, AppState>, id: String, kind: String, open: bool) -> CommandResult<()> {
    async { details::set_open(&authed(&state).await?, &id, &kind, open).await }.await.map_err(command_error)
}

#[tauri::command]
async fn set_issue_status(
    state: State<'_, AppState>, id: String, status_id: String, repo: String, duplicate: Option<String>,
) -> CommandResult<details::IssueStatusUpdate> {
    async { details::set_issue_status(&authed(&state).await?, &id, &status_id, &repo, duplicate.as_deref()).await }
        .await.map_err(command_error)
}

/// Open projects of your account and of the owners of the repositories in GitDeck.
#[tauri::command]
async fn github_projects(state: State<'_, AppState>, search: String) -> CommandResult<Vec<projects::ProjectRef>> {
    async {
        let token = cli_token(&state).await?;
        let mut owners = vec![state.github.login(&token).await?.to_ascii_lowercase()];
        for repo in db::repositories(&state.db).await? {
            let owner = repo.slug.split('/').next().unwrap_or_default().to_owned();
            if !owners.contains(&owner) {
                owners.push(owner);
            }
        }
        projects::list(&state.github, &token, &owners, &search).await
    }
    .await
    .map_err(command_error)
}

#[tauri::command]
async fn project_board(
    state: State<'_, AppState>,
    owner: String,
    number: i64,
    filter: Option<String>,
) -> CommandResult<projects::ProjectBoard> {
    async { projects::board(&authed(&state).await?, &owner, number, filter.as_deref()).await }.await.map_err(command_error)
}

#[tauri::command]
async fn set_project_field(
    state: State<'_, AppState>, project_id: String, item_id: String, field_id: String, value: Option<projects::FieldValue>,
) -> CommandResult<()> {
    async { projects::set_field(&authed(&state).await?, &project_id, &item_id, &field_id, value).await }.await.map_err(command_error)
}

#[tauri::command]
async fn pin_item(state: State<'_, AppState>, item_id: i64, pinned: bool) -> CommandResult<ItemTriage> {
    db::update_triage(&state.db, item_id, db::TriageChange::Pin(pinned))
        .await
        .map_err(command_error)
}

#[tauri::command]
async fn archive_item(
    state: State<'_, AppState>,
    item_id: i64,
    archived: bool,
) -> CommandResult<ItemTriage> {
    db::update_triage(&state.db, item_id, db::TriageChange::Archive(archived))
        .await
        .map_err(command_error)
}

/// Snoozes an item until `until`, an RFC 3339 time in the future, or ends its
/// snooze when `until` is absent.
#[tauri::command]
async fn snooze_item(
    state: State<'_, AppState>,
    item_id: i64,
    until: Option<String>,
) -> CommandResult<ItemTriage> {
    async {
        let until = until
            .map(|value| {
                chrono::DateTime::parse_from_rfc3339(&value)
                    .map(|time| time.with_timezone(&chrono::Utc))
                    .context("The snooze time is not valid")
            })
            .transpose()?;
        if until.is_some_and(|time| time <= chrono::Utc::now()) {
            bail!("Pick a snooze time in the future");
        }
        db::update_triage(&state.db, item_id, db::TriageChange::Snooze(until)).await
    }
    .await
    .map_err(command_error)
}

#[tauri::command]
async fn mark_seen(state: State<'_, AppState>, item_id: i64, seen: bool) -> CommandResult<ItemTriage> {
    db::update_triage(&state.db, item_id, db::TriageChange::Seen(seen))
        .await
        .map_err(command_error)
}

#[tauri::command]
async fn list_actions(
    state: State<'_, AppState>,
    item_id: i64,
) -> CommandResult<Vec<ActionOption>> {
    async {
        let context = ActionContext::load(&state.db, item_id).await?;
        let mut actions = Vec::new();
        for integration in &state.integrations {
            if let Some(action) = integration.action(&context) {
                actions.push(action);
            }
        }
        Ok(actions)
    }
    .await
    .map_err(command_error)
}

#[tauri::command]
async fn launch_action(
    state: State<'_, AppState>,
    item_id: i64,
    integration_id: String,
    action_id: String,
    expected_revision: Option<String>,
    request_id: Option<String>,
    new_thread: Option<bool>,
) -> CommandResult<IntegrationRun> {
    async {
        let _guard = state.launch.lock().await;
        let integration = state.integrations.iter().find(|item| item.id() == integration_id)
            .context("This integration is unavailable")?;
        let request = if let Some(request_id) = request_id {
            db::request_by_id(&state.db, &request_id).await?
                .filter(|request| request.item_id == item_id && request.integration_id == integration_id && request.action_id == action_id)
                .context("This session request was not found")?
        } else {
            let context = ActionContext::load(&state.db, item_id).await?;
            let action = integration.action(&context).filter(|action| action.action_id == action_id)
                .context("This action does not apply to this item")?;
            let revision = action.revision.as_deref().context("Sync this item before opening its session")?;
            if expected_revision.as_deref() != Some(revision) {
                bail!("This item changed since you opened it. Review the updated revision and try again.");
            }
            let revision = if new_thread.unwrap_or(false) {
                format!("{revision}/{}", uuid::Uuid::new_v4())
            } else {
                revision.to_owned()
            };
            if let Some(run) = db::find_run(&state.db, item_id, &integration_id, &action_id, &revision).await? {
                return Ok(run);
            }
            match db::request_for_action(&state.db, item_id, &integration_id, &action_id, &revision).await? {
                Some(request) => request,
                None => {
                    if let Some(reason) = &action.disabled_reason {
                        bail!("{reason}");
                    }
                    let prepared = integration.prepare(&context).await?;
                    db::reserve_request(&state.db, item_id, &action, &revision, prepared).await?
                }
            }
        };
        if let Some(run) = db::find_run(&state.db, item_id, &integration_id, &action_id, &request.revision).await? {
            return Ok(run);
        }
        let session = integration.launch(&request).await?;
        db::save_run(&state.db, &request, session).await
    }.await.map_err(command_error)
}

#[tauri::command]
fn install_t3_workflow(state: State<'_, AppState>) -> CommandResult<()> {
    state.t3.install_workflow().map_err(command_error)
}

#[tauri::command]
async fn open_run(
    app: AppHandle,
    state: State<'_, AppState>,
    run_id: i64,
    wait_for_thread: Option<bool>,
) -> CommandResult<()> {
    async {
        let run = db::run(&state.db, run_id).await?;
        let integration = state
            .integrations
            .iter()
            .find(|item| item.id() == run.integration_id)
            .context("This integration is unavailable")?;
        integration.open(&app, &state.db, &run, wait_for_thread.unwrap_or(false)).await
    }
    .await
    .map_err(command_error)
}

#[tauri::command]
async fn integration_settings(state: State<'_, AppState>) -> CommandResult<Option<String>> {
    integrations::link_prefix(&state.db)
        .await
        .map_err(command_error)
}

#[tauri::command]
async fn save_t3_link(state: State<'_, AppState>, example_link: String) -> CommandResult<()> {
    integrations::save_link_prefix(&state.db, &example_link)
        .await
        .map_err(command_error)
}

#[tauri::command]
async fn read_run(state: State<'_, AppState>, run_id: i64) -> CommandResult<model::SessionDetails> {
    async {
        let run = db::run(&state.db, run_id).await?;
        let integration = state
            .integrations
            .iter()
            .find(|item| item.id() == run.integration_id)
            .context("This integration is unavailable")?;
        integration.read(&run).await
    }
    .await
    .map_err(command_error)
}

#[tauri::command]
fn open_link(app: AppHandle, url: String) -> CommandResult<()> {
    let parsed = reqwest::Url::parse(&url).map_err(|_| "Invalid link".to_string())?;
    if !matches!(parsed.scheme(), "https" | "http") {
        return Err("Only HTTP and HTTPS links can be opened".into());
    }
    app.opener()
        .open_url(url, None::<&str>)
        .map_err(|error| error.to_string())
}

#[tauri::command]
fn open_t3_item(app: AppHandle, url: String, prompt: String) -> CommandResult<()> {
    let link = integrations::new_thread_link(&url, &prompt).map_err(command_error)?;
    app.opener()
        .open_url(link, None::<&str>)
        .map_err(|_| {
            "Could not open T3 Code. Make sure the desktop app is installed, then try again.".into()
        })
}

/// The macOS menu bar: the default menu plus GitDeck's commands. An item's id is the id of
/// a command in `src/App.tsx`, which runs it when the `menu` event arrives.
#[cfg(target_os = "macos")]
fn app_menu(app: &AppHandle) -> tauri::Result<tauri::menu::Menu<tauri::Wry>> {
    use tauri::menu::{Menu, MenuItem, PredefinedMenuItem, Submenu};
    let item = |id: &str, text: &str, keys: &str| MenuItem::with_id(app, id, text, true, Some(keys));
    let menu = Menu::default(app)?;
    let items = menu.items()?;
    // The first submenu is the app's own: Settings… goes under About, as in other Mac apps.
    if let Some(app_menu) = items.first().and_then(|entry| entry.as_submenu()) {
        app_menu.insert_items(
            &[&PredefinedMenuItem::separator(app)?, &item("settings", "Settings…", "Cmd+,")?],
            1,
        )?;
    }
    let view = items
        .iter()
        .filter_map(|entry| entry.as_submenu())
        .find(|entry| entry.text().is_ok_and(|text| text == "View"));
    if let Some(view) = view {
        view.prepend_items(&[
            &item("toggle-sidebar", "Toggle Sidebar", "Cmd+B")?,
            &item("toggle-panel", "Toggle Detail Panel", "Alt+Cmd+I")?,
            &PredefinedMenuItem::separator(app)?,
        ])?;
    }
    let go = Submenu::with_items(
        app,
        "Go",
        true,
        &[
            &item("go-inbox", "Inbox", "Cmd+1")?,
            &item("go-board", "Board", "Cmd+2")?,
            &PredefinedMenuItem::separator(app)?,
            &item("palette", "Command Palette…", "Cmd+K")?,
            &item("sync", "Sync Now", "Cmd+R")?,
        ],
    )?;
    // Before Window and Help, which close the default menu.
    menu.insert(&go, items.len().saturating_sub(2))?;
    Ok(menu)
}

fn main() {
    let builder = tauri::Builder::default();
    #[cfg(target_os = "macos")]
    let builder = builder.menu(app_menu).on_menu_event(|app, event| {
        use tauri::Emitter;
        let _ = app.emit("menu", event.id().as_ref());
    });
    builder
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .on_window_event(tray::on_window_event)
        .setup(|app| {
            let directory = app.path().app_data_dir()?;
            std::fs::create_dir_all(&directory)?;
            let db = tauri::async_runtime::block_on(db::open(&directory.join("gitdeck.sqlite3")))?;
            let t3 = T3Integration::new(directory, app.path().home_dir()?);
            app.manage(AppState {
                db,
                github: GitHub::new()?,
                integrations: vec![Box::new(t3.clone())],
                t3,
                sync: Mutex::new(()),
                launch: Mutex::new(()),
                github_account: Mutex::new(()),
                github_sign_in: Mutex::new(None),
                notification_history_visible: AtomicBool::new(false),
                notification_delivery: Mutex::new(()),
            });
            window::open(app)?;
            notifications::start(app.handle());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            dashboard,
            save_repository,
            remove_repository,
            add_repository_folder,
            github_cli_status,
            github_cli_repositories,
            github_cli_accounts,
            github_cli_sign_in,
            cancel_github_cli_sign_in,
            remove_github_cli_account,
            select_github_cli_account,
            git_status,
            git_file_diff,
            git_status_stamps,
            choose_checkout,
            set_checkout,
            sync_repositories,
            github_projects,
            project_board,
            set_project_field,
            item_details,
            attachment_image,
            pull_files,
            repo_labels,
            repo_people,
            mark_ready,
            request_reviewer,
            set_label,
            set_assignee,
            add_comment,
            merge_pull,
            review_pull,
            set_open,
            set_issue_status,
            pin_item,
            archive_item,
            snooze_item,
            mark_seen,
            list_actions,
            launch_action,
            install_t3_workflow,
            open_run,
            open_link,
            open_t3_item,
            integration_settings,
            save_t3_link,
            read_run,
            themes::theme_files,
            themes::font_families,
            display::display_settings,
            display::save_display_settings,
            ai_actions::list_ai_actions,
            ai_actions::save_ai_action,
            ai_actions::remove_ai_action,
            notifications::notification_settings,
            notifications::save_notification_settings,
            notifications::set_badge,
            updates::check_update,
            updates::install_update,
        ])
        .build(tauri::generate_context!())
        .expect("Could not start GitDeck")
        .run(|_app, _event| {
            // Clicking the Dock icon brings back a window that closing has hidden.
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Reopen { .. } = _event {
                notifications::show_window(_app);
            }
        });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn github_cli_token_is_tried_before_the_saved_token() {
        assert_eq!(
            token_candidates(Some("cli"), Some("saved")),
            vec![Some("cli"), Some("saved")]
        );
        assert_eq!(
            token_candidates(Some("same"), Some("same")),
            vec![Some("same")]
        );
        assert_eq!(token_candidates(None, Some("saved")), vec![Some("saved")]);
        assert_eq!(token_candidates(None, None), vec![None]);
    }

    #[tokio::test]
    async fn fallback_uses_the_next_token_and_stops_at_a_rate_limit() -> Result<()> {
        let tokens = [Some("cli"), Some("saved")];
        let used = with_fallback(&tokens, |token| async move {
            match token {
                Some("cli") => bail!("not found"),
                other => Ok(other),
            }
        })
        .await?;
        assert_eq!(used, Some("saved"));

        let mut calls = 0;
        let limited = with_fallback(&tokens, |_| {
            calls += 1;
            async {
                Err::<(), _>(
                    github::RateLimited {
                        retry_at: chrono::Utc::now(),
                    }
                    .into(),
                )
            }
        })
        .await;
        assert!(limited.is_err_and(|error| error.is::<github::RateLimited>()));
        assert_eq!(calls, 1);

        // Holding back for one token's quota must not spend the next token's.
        let mut calls = 0;
        let held = with_fallback(&tokens, |_| {
            calls += 1;
            async {
                Err::<(), _>(
                    github::QuotaReserved {
                        until: chrono::Utc::now(),
                    }
                    .into(),
                )
            }
        })
        .await;
        assert!(held.is_err_and(|error| error.is::<github::QuotaReserved>()));
        assert_eq!(calls, 1);
        Ok(())
    }

    #[tokio::test]
    async fn holding_back_for_the_quota_is_not_shown_as_a_sync_error() -> Result<()> {
        let path = std::env::temp_dir()
            .join(format!("gitdeck-sync-error-{}.sqlite3", uuid::Uuid::new_v4()));
        let db = db::open(&path).await?;
        let remote = github::RemoteRepo {
            html_url: "https://github.com/owner/repo".into(),
            default_branch: "main".into(),
        };
        let repo = db::save_repository(&db, "owner/repo", &remote, false).await?;
        let held = github::QuotaReserved {
            until: chrono::Utc::now(),
        };
        record_sync_error(&db, repo.id, held.into()).await?;
        assert!(db::repository(&db, repo.id).await?.sync_error.is_none());
        record_sync_error(&db, repo.id, anyhow::anyhow!("GitHub returned HTTP 500")).await?;
        assert_eq!(
            db::repository(&db, repo.id).await?.sync_error.as_deref(),
            Some("GitHub returned HTTP 500")
        );
        db.close().await;
        std::fs::remove_file(path)?;
        Ok(())
    }
}
