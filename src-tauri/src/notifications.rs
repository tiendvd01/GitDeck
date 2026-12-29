//! Notifications from GitHub: a poll of the threads the GitHub CLI account
//! takes part in, the rules that turn a page of threads into events, and the
//! OS notifications those events raise.

use std::{collections::BTreeMap, sync::atomic::Ordering, time::Duration};

use anyhow::{Context, Result};
use chrono::{DateTime, TimeDelta, Utc};
use serde::{Deserialize, Serialize};
use sqlx::{FromRow, SqliteConnection, SqliteExecutor, SqlitePool};
use tauri::{plugin::PermissionState, AppHandle, Emitter, Manager, State};
use tauri_plugin_notification::NotificationExt;

use crate::{
    command_error, db, gh_cli,
    model::{Dashboard, NotificationEvent, NotifiedThread},
    notification_activity::{self, ItemActivity, Subject}, tray, AppState, CommandResult,
};

/// GitHub asks for at least this long between two polls.
const MIN_WAIT: Duration = Duration::from_secs(60);
// Read a short overlapping window to allow GitHub's timeline and notification list to catch up.
const OVERLAP: TimeDelta = TimeDelta::minutes(2);

#[derive(Clone, Debug, PartialEq, FromRow, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Settings {
    /// Off stops polling GitHub's notification list.
    pub enabled: bool,
    pub mention: bool,
    pub assign: bool,
    pub review_requested: bool,
    pub comment: bool,
    pub issue_comment: bool,
    pub changes_requested: bool,
    pub approved: bool,
    pub merged: bool,
    pub status_changes: bool,
    pub request_removals: bool,
    pub pull_mention: bool,
    /// Closing the window hides it and the tray icon stays, so the poll keeps running.
    pub keep_running: bool,
}

impl Settings {
    fn allows(&self, event: NotificationEvent, kind: &str) -> bool {
        use NotificationEvent::*;
        match event {
            Mention if kind == "pull_request" => self.pull_mention,
            Mention | CommentMention => self.mention,
            Assign => self.assign,
            ReviewRequested => self.review_requested,
            Unassign | ReviewRequestRemoved => self.request_removals,
            Comment if kind == "issue" => self.issue_comment,
            Comment | ReviewCommented => self.comment,
            ChangesRequested => self.changes_requested,
            Approved => self.approved,
            Merged => self.merged,
            Closed | Reopened | ReadyForReview | ConvertedToDraft => self.status_changes,
        }
    }
}

pub async fn settings(db: impl SqliteExecutor<'_>) -> Result<Settings> {
    Ok(sqlx::query_as(
        "SELECT enabled, mention, assign, review_requested, comment, issue_comment, changes_requested,
                approved, merged, status_changes, request_removals, pull_mention, keep_running
         FROM notification_settings",
    )
    .fetch_one(db)
    .await?)
}

pub async fn save_settings(db: &SqlitePool, settings: &Settings) -> Result<()> {
    // Switching notifications back on starts over: what changed meanwhile is recorded, not raised.
    sqlx::query(
        "UPDATE notification_settings SET
           last_modified = CASE WHEN ? AND NOT enabled THEN NULL ELSE last_modified END,
           polled_at = CASE WHEN ? AND NOT enabled THEN NULL ELSE polled_at END,
           started_at = CASE WHEN ? AND NOT enabled THEN NULL ELSE started_at END,
           enabled = ?, mention = ?, assign = ?, review_requested = ?, comment = ?,
           issue_comment = ?, changes_requested = ?, approved = ?, merged = ?, status_changes = ?,
           request_removals = ?, pull_mention = ?, keep_running = ?",
    )
    .bind(settings.enabled)
    .bind(settings.enabled)
    .bind(settings.enabled)
    .bind(settings.enabled)
    .bind(settings.mention)
    .bind(settings.assign)
    .bind(settings.review_requested)
    .bind(settings.comment)
    .bind(settings.issue_comment)
    .bind(settings.changes_requested)
    .bind(settings.approved)
    .bind(settings.merged)
    .bind(settings.status_changes)
    .bind(settings.request_removals)
    .bind(settings.pull_mention)
    .bind(settings.keep_running)
    .execute(db)
    .await?;
    Ok(())
}

/// Previously delivered notifications allowed by the current preferences.
pub async fn notified(db: &mut SqliteConnection) -> Result<Vec<NotifiedThread>> {
    let prefs = settings(&mut *db).await?;
    if !prefs.enabled {
        return Ok(Vec::new());
    }
    let mut history = raised_events(db, None).await?;
    history.retain(|event| prefs.allows(event.event, &event.kind));
    Ok(history)
}

async fn raised_events(
    db: impl SqliteExecutor<'_>,
    only: Option<&[String]>,
) -> Result<Vec<NotifiedThread>> {
    Ok(sqlx::query_as(
        "SELECT repo.web_url || CASE activity.kind WHEN 'pull_request' THEN '/pull/' ELSE '/issues/' END
                  || activity.number AS url,
                repo.slug AS repo, activity.kind, activity.number, activity.title, activity.event_id,
                activity.event, activity.actor, activity.updated_at
         FROM notification_events activity JOIN repositories repo ON repo.id = activity.repository_id
         WHERE activity.raised
           AND (?1 IS NULL OR activity.event_id IN (SELECT value FROM json_each(?1)))
         ORDER BY activity.updated_at DESC, activity.rowid DESC",
    )
    .bind(only.map(|ids| serde_json::json!(ids).to_string()))
    .fetch_all(db)
    .await?)
}

/// A poll cursor and its notification history belong to one verified login.
pub async fn set_account(db: &mut SqliteConnection, login: Option<&str>) -> Result<bool> {
    let login = login.map(str::to_ascii_lowercase);
    let updated = sqlx::query(
        "UPDATE notification_settings SET account_login = ?1, last_modified = NULL, polled_at = NULL, started_at = NULL
         WHERE account_login IS NOT ?1",
    )
    .bind(login)
    .execute(&mut *db)
    .await?;
    if updated.rows_affected() == 0 {
        return Ok(false);
    }
    sqlx::query("DELETE FROM notification_events").execute(db).await?;
    Ok(true)
}

pub fn visible_dashboard(state: &AppState, mut dashboard: Dashboard) -> Dashboard {
    if !state.notification_history_visible.load(Ordering::Acquire) {
        dashboard.notifications.clear();
    }
    dashboard
}

pub async fn hide_history(app: &AppHandle, state: &AppState) {
    let _delivery = state.notification_delivery.lock().await;
    if state.notification_history_visible.swap(false, Ordering::AcqRel) {
        tray::set_recent(app, &[]);
        set_badge(app.clone(), 0);
        let _ = app.emit("notified", ());
    }
}

#[derive(FromRow)]
struct PollCursor {
    last_modified: Option<String>,
    polled_at: Option<String>,
    started_at: Option<String>,
}

impl PollCursor {
    async fn read(db: &SqlitePool) -> Result<Self> {
        Ok(sqlx::query_as("SELECT last_modified, polled_at, started_at FROM notification_settings")
            .fetch_one(db).await?)
    }

    fn since(&self) -> Result<Option<DateTime<Utc>>> {
        let parse = |at: &str| -> Result<DateTime<Utc>> { Ok(at.parse()?) };
        let (Some(started), Some(polled)) = (&self.started_at, &self.polled_at) else {
            return Ok(None);
        };
        Ok(Some(parse(started)?.max(parse(polled)? - OVERLAP)))
    }
}

/// Commits the activity and poll checkpoint together. Repeated timeline nodes only raise once.
async fn record(
    db: &SqlitePool,
    cursor: &PollCursor,
    last_modified: Option<&str>,
    checked_at: DateTime<Utc>,
    activity: Vec<(Subject, ItemActivity)>,
) -> Result<Vec<NotifiedThread>> {
    let mut transaction = db.begin().await?;
    let settings = settings(&mut *transaction).await?;
    let checked_at = db::timestamp(checked_at);
    let updated = sqlx::query(
        "UPDATE notification_settings SET last_modified = ?, polled_at = ?2,
           started_at = COALESCE(started_at, ?2)
         WHERE enabled AND polled_at IS ?3 AND started_at IS ?4",
    )
    .bind(last_modified)
    .bind(&checked_at)
    .bind(&cursor.polled_at)
    .bind(&cursor.started_at)
    .execute(&mut *transaction)
    .await?;
    if updated.rows_affected() == 0 {
        return Ok(Vec::new());
    }

    let mut raised = Vec::new();
    for (subject, item) in activity {
        for event in item.events {
            let allowed = settings.allows(event.kind, subject.kind);
            let inserted = sqlx::query(
                "INSERT INTO notification_events (event_id, repository_id, kind, number, title,
                    event, actor, updated_at, raised)
                 SELECT ?, id, ?, ?, ?, ?, ?, ?, ? FROM repositories WHERE id = ? AND slug = ?
                 ON CONFLICT(event_id) DO NOTHING",
            )
            .bind(&event.id)
            .bind(subject.kind)
            .bind(subject.number)
            .bind(&item.title)
            .bind(event.kind)
            .bind(event.actor)
            .bind(db::timestamp(event.at))
            .bind(allowed)
            .bind(subject.repository_id)
            .bind(&subject.slug)
            .execute(&mut *transaction)
            .await?;
            if inserted.rows_affected() != 0 && allowed {
                raised.push(event.id);
            }
        }
    }
    let raised = if raised.is_empty() { Vec::new() } else { raised_events(&mut *transaction, Some(&raised)).await? };
    transaction.commit().await?;
    Ok(raised)
}

pub fn activity_label(event: NotificationEvent, is_pull: bool) -> &'static str {
    use NotificationEvent::*;
    match event {
        Mention | CommentMention => "Mentioned you",
        Assign => "Assigned to you",
        Unassign => "Unassigned you",
        ReviewRequested => "Review requested",
        ReviewRequestRemoved => "Review request removed",
        Comment => "New comment",
        ReviewCommented => "Review comment",
        ChangesRequested => "Changes requested",
        Approved => "PR approved",
        Merged => "PR merged",
        Closed if is_pull => "PR closed",
        Closed => "Issue closed",
        Reopened if is_pull => "PR reopened",
        Reopened => "Issue reopened",
        ReadyForReview => "Ready for review",
        ConvertedToDraft => "Converted to draft",
    }
}

/// More than three individual alerts become one summary with counts by action.
fn messages(raised: &[NotifiedThread]) -> Vec<(String, String, Option<&NotifiedThread>)> {
    let label = |event: &NotifiedThread| activity_label(event.event, event.kind == "pull_request");
    if raised.len() > 3 {
        let mut actions = BTreeMap::new();
        for event in raised {
            *actions.entry(label(event)).or_insert(0) += 1;
        }
        let body = actions.into_iter().map(|(action, count)| format!("{action} ×{count}")).collect::<Vec<_>>().join(" · ");
        return vec![(format!("{} new notifications", raised.len()), body, None)];
    }
    raised.iter().map(|event| {
        (
            format!("{} · {} #{}", label(event), event.repo, event.number),
            format!("@{} · {}", event.actor, event.title),
            Some(event),
        )
    }).collect()
}

fn notify(app: &AppHandle, raised: &[NotifiedThread]) {
    let notification = app.notification();
    // Desktop systems grant this without asking the user today; asking first keeps it right where one does.
    if !matches!(notification.request_permission(), Ok(PermissionState::Granted)) {
        return;
    }
    for (title, body, activity) in messages(raised) {
        let mut builder = notification.builder().title(title).body(body);
        if let Some(activity) = activity {
            builder = builder.extra("activity", activity);
        }
        let _ = builder.show();
    }
}

/// Shows the main window, also when it is hidden or minimized, and focuses it.
pub fn show_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

/// Shows the window and asks the frontend to open the item of this activity (a `NotifiedThread` as JSON) in the detail panel.
pub fn open_activity(app: &AppHandle, activity: &serde_json::Value) {
    show_window(app);
    let _ = app.emit("open-activity", activity);
}

struct Account {
    token: String,
    login: String,
}

/// One poll. Returns how long to wait before the next one.
async fn poll(app: &AppHandle, account: &mut Option<Account>) -> Result<Duration> {
    let state = app.state::<AppState>();
    let account_guard = state.github_account.lock().await;
    // Tokens saved for a repository are fine-grained and cannot read notifications.
    let gh_cli::CliToken::Token(token) = gh_cli::token_for_app(&state.db).await? else {
        hide_history(app, &state).await;
        *account = None;
        return Ok(MIN_WAIT);
    };
    if account.as_ref().is_none_or(|account| account.token != token)
        || !state.notification_history_visible.load(Ordering::Acquire)
    {
        hide_history(app, &state).await;
        let login = state.github.login(&token).await?;
        let _delivery = state.notification_delivery.lock().await;
        let mut transaction = state.db.begin().await?;
        set_account(&mut transaction, Some(&login)).await?;
        transaction.commit().await?;
        let recent = recent(&state.db).await?;
        *account = Some(Account { token, login });
        state.notification_history_visible.store(true, Ordering::Release);
        tray::set_recent(app, &recent);
        let _ = app.emit("notified", ());
    }
    if !settings(&state.db).await?.enabled {
        return Ok(MIN_WAIT);
    }
    let Account { token, login } = account.as_ref().context("GitHub account was not verified")?;
    let cursor = PollCursor::read(&state.db).await?;
    let checked_at = Utc::now();
    let since = cursor.since()?;
    let page = state.github.notifications(token, cursor.last_modified.as_deref(), since.unwrap_or(checked_at)).await?;
    let wait = Duration::from_secs(page.poll_interval);
    let Some(threads) = page.threads else {
        return Ok(wait);
    };
    let mut activity = Vec::new();
    // First poll supplies a baseline without replaying the account's existing notifications.
    if let Some(since) = since {
        let repos = db::repositories(&state.db).await?;
        for subject in threads.into_iter().filter_map(|thread| Subject::from_thread(thread, &repos, since)) {
            if let Some(events) = notification_activity::read(&state.github, token, login, &subject, since).await? {
                activity.push((subject, events));
            }
        }
    }
    let raised = {
        let _delivery = state.notification_delivery.lock().await;
        let raised = record(&state.db, &cursor, page.last_modified.as_deref(), checked_at, activity).await?;
        if raised.is_empty() {
            return Ok(wait);
        }
        notify(app, &raised);
        if let Ok(recent) = recent(&state.db).await {
            tray::set_recent(app, &recent);
        }
        raised
    };
    drop(account_guard);
    // Bring the items the events point at up to date, then let the frontend reload them.
    for repo in db::repositories(&state.db).await? {
        if raised.iter().any(|thread| thread.repo == repo.slug) {
            let _ = crate::sync(&state, Some(repo.id), true).await;
        }
    }
    let _ = app.emit("notified", ());
    Ok(wait)
}

/// Called once from `setup`, after the app state exists: builds the tray icon,
/// routes clicks on OS notifications, and starts the poll. The poll runs
/// whatever the window does, and a failed round (no connection, rate limit,
/// rejected token) is dropped without telling the user: the next one retries.
pub fn start(app: &AppHandle) {
    let state = app.state::<AppState>();
    let keep_running = tauri::async_runtime::block_on(settings(&state.db))
        .map_or(true, |settings| settings.keep_running);
    // Without a tray icon (a Linux desktop with no tray) closing the window ends the app as before.
    let _ = tray::build(app, keep_running, &[]);

    // Registered before the first notification: the plugin reports clicks only for those shown after.
    let handle = app.clone();
    let _ = app.notification().on_action(move |action| {
        match action.notification().and_then(|notification| notification.extra().get("activity")) {
            Some(activity) => open_activity(&handle, activity),
            None => show_window(&handle),
        }
    });

    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let mut account = None;
        loop {
            let wait = match poll(&app, &mut account).await {
                Ok(wait) => wait,
                // A rate limit says when to come back; any other failure waits for the next round.
                Err(error) => error
                    .downcast_ref::<crate::github::RateLimited>()
                    .and_then(|limit| (limit.retry_at - Utc::now()).to_std().ok())
                    .unwrap_or(MIN_WAIT),
            };
            tokio::time::sleep(wait.max(MIN_WAIT)).await;
        }
    });
}

#[tauri::command]
pub async fn notification_settings(state: State<'_, AppState>) -> CommandResult<Settings> {
    settings(&state.db).await.map_err(command_error)
}

#[tauri::command]
pub async fn save_notification_settings(
    app: AppHandle,
    state: State<'_, AppState>,
    settings: Settings,
) -> CommandResult<()> {
    let _delivery = state.notification_delivery.lock().await;
    save_settings(&state.db, &settings)
        .await
        .context("Could not save the notification settings. Try again, or restart GitDeck if it keeps failing.")
        .map_err(command_error)?;
    tray::set_keep_running(&app, settings.keep_running);
    if !settings.enabled {
        set_badge(app.clone(), 0);
    }
    if state.notification_history_visible.load(Ordering::Acquire) {
        if let Ok(recent) = recent(&state.db).await {
            tray::set_recent(&app, &recent);
        }
    }
    let _ = app.emit("notified", ());
    Ok(())
}

async fn recent(db: &SqlitePool) -> Result<Vec<NotifiedThread>> {
    notified(&mut *db.acquire().await?).await
}

/// Shows `count` on the Dock or taskbar icon and next to the tray icon; 0 clears it.
#[tauri::command]
pub fn set_badge(app: AppHandle, count: i64) {
    if let Some(window) = app.get_webview_window("main") {
        // Not every system has a badge (Windows has none); the tray still shows the count.
        let _ = window.set_badge_count((count > 0).then_some(count));
    }
    tray::set_count(&app, count);
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{db::TriageChange, github::RemoteRepo, notification_activity::Activity};

    #[tokio::test]
    async fn activity_is_recorded_once_with_its_own_timestamp_and_account() -> Result<()> {
        let path = std::env::temp_dir().join(format!("gitdeck-activity-{}.sqlite3", uuid::Uuid::new_v4()));
        let db = db::open(&path).await?;
        let repo = db::save_repository(&db, "owner/repo", &RemoteRepo {
            html_url: "https://github.com/Owner/Repo".into(), default_branch: "main".into(),
        }, false).await?;
        let mut transaction = db.begin().await?;
        assert!(set_account(&mut transaction, Some("Alice")).await?);
        transaction.commit().await?;

        let first = PollCursor::read(&db).await?;
        assert!(first.since()?.is_none());
        let baseline = "2026-12-21T08:00:00Z".parse::<DateTime<Utc>>()?;
        assert!(record(&db, &first, Some("first"), baseline, Vec::new()).await?.is_empty());
        let next = PollCursor::read(&db).await?;
        assert_eq!(next.since()?, Some(baseline));

        let at = baseline + TimeDelta::seconds(3);
        let activity = || -> Result<Vec<_>> {
            let thread = serde_json::from_value(serde_json::json!({
                "reason": "author", "updated_at": at,
                "subject": {"url": "https://api.github.com/repos/Owner/Repo/pulls/42", "type": "PullRequest"},
                "repository": {"full_name": "Owner/Repo"}
            }))?;
            let subject = Subject::from_thread(thread, std::slice::from_ref(&repo), baseline).unwrap();
            let event = |id: &str, kind| Activity { id: id.into(), kind, actor: "bob".into(), at };
            Ok(vec![(subject, ItemActivity { title: "Widgets".into(), events: vec![
                event("comment", NotificationEvent::Comment), event("merged", NotificationEvent::Merged),
                event("approval", NotificationEvent::Approved),
            ] })])
        };
        let raised = record(&db, &next, Some("second"), at, activity()?).await?;
        assert_eq!(raised.len(), 2);
        assert_eq!(raised[0].url, "https://github.com/Owner/Repo/pull/42");
        assert_eq!(messages(&raised)[0].0, "PR merged · owner/repo #42");
        assert_eq!(messages(&raised)[0].1, "@bob · Widgets");
        assert_eq!(messages(&raised)[0].2.map(|event| event.event_id.as_str()), Some("merged"));
        assert!(record(&db, &PollCursor::read(&db).await?, None, at, activity()?).await?.is_empty());
        assert_eq!(db::dashboard(&db).await?.notifications.len(), 2);

        let mut preferences = settings(&db).await?;
        preferences.merged = false;
        preferences.approved = true;
        save_settings(&db, &preferences).await?;
        let visible = db::dashboard(&db).await?.notifications;
        assert_eq!(visible.iter().map(|notice| notice.event).collect::<Vec<_>>(), vec![NotificationEvent::Comment]);
        preferences.merged = true;
        save_settings(&db, &preferences).await?;
        assert_eq!(db::dashboard(&db).await?.notifications.len(), 2);

        let item_id: i64 = sqlx::query_scalar(
            "INSERT INTO work_items (repository_id, kind, remote_id, number, title, body, state, labels,
               assignees, url, updated_at) VALUES (?, 'pull_request', 'id', 42, 'Widgets', '', 'merged',
                  '[]', '[]', 'https://github.com/Owner/Repo/pull/42', ?) RETURNING id",
        ).bind(repo.id).bind(db::timestamp(baseline)).fetch_one(&db).await?;
        let read = db::update_triage(&db, item_id, TriageChange::Seen(true)).await?;
        assert_eq!(read.seen_at, Some(db::timestamp(at)));

        let mut transaction = db.begin().await?;
        assert!(!set_account(&mut transaction, Some("alice")).await?);
        assert!(set_account(&mut transaction, Some("Sam")).await?);
        transaction.commit().await?;
        assert!(db::dashboard(&db).await?.notifications.is_empty());
        assert!(PollCursor::read(&db).await?.since()?.is_none());

        let mut off = settings(&db).await?;
        off.enabled = false;
        off.mention = false;
        save_settings(&db, &off).await?;
        assert_eq!(settings(&db).await?, off);
        assert!(record(&db, &PollCursor::read(&db).await?, None, at, activity()?).await?.is_empty());
        db.close().await;
        std::fs::remove_file(path)?;
        Ok(())
    }
}
