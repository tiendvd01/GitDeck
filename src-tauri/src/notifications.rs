//! Notifications from GitHub: a poll of the threads the GitHub CLI account
//! takes part in, the rules that turn a page of threads into events, and the
//! OS notifications those events raise.

use std::{collections::HashMap, time::Duration};

use anyhow::{Context, Result};
use chrono::Utc;
use serde::{Deserialize, Serialize};
use sqlx::{FromRow, SqliteExecutor, SqlitePool};
use tauri::{plugin::PermissionState, AppHandle, Emitter, Manager, State};
use tauri_plugin_notification::NotificationExt;

use crate::{
    command_error, db, gh_cli, github::NotificationThread, model::NotifiedThread, tray, AppState,
    CommandResult,
};

/// GitHub asks for at least this long between two polls.
const MIN_WAIT: Duration = Duration::from_secs(60);

#[derive(Clone, Debug, PartialEq, FromRow, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Settings {
    /// Off stops the poll altogether.
    pub enabled: bool,
    pub mention: bool,
    pub assign: bool,
    pub review_requested: bool,
    pub comment: bool,
    /// Closing the window hides it and the tray icon stays, so the poll keeps running.
    pub keep_running: bool,
}

impl Settings {
    fn allows(&self, event: &str) -> bool {
        match event {
            "mention" => self.mention,
            "assign" => self.assign,
            "review_requested" => self.review_requested,
            _ => self.comment,
        }
    }
}

pub async fn settings(db: &SqlitePool) -> Result<Settings> {
    Ok(sqlx::query_as(
        "SELECT enabled, mention, assign, review_requested, comment, keep_running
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
           enabled = ?, mention = ?, assign = ?, review_requested = ?, comment = ?, keep_running = ?",
    )
    .bind(settings.enabled)
    .bind(settings.enabled)
    .bind(settings.enabled)
    .bind(settings.mention)
    .bind(settings.assign)
    .bind(settings.review_requested)
    .bind(settings.comment)
    .bind(settings.keep_running)
    .execute(db)
    .await?;
    Ok(())
}

/// What is stored about a thread from an earlier poll.
#[derive(FromRow)]
struct Known {
    thread_id: String,
    reason: String,
    latest_comment_url: Option<String>,
}

/// A thread of a page that GitDeck keeps, with the event it raises, if any.
struct Seen {
    thread_id: String,
    repo: String,
    kind: &'static str,
    number: i64,
    title: String,
    reason: String,
    updated_at: String,
    latest_comment_url: Option<String>,
    event: Option<&'static str>,
}

/// Turns a page of threads into the threads to store. Only issues and pull
/// requests of `connected` repositories (lowercase slugs) are kept.
///
/// A new thread raises `mention`, `assign` or `review_requested` after its
/// reason, and `comment` for any other reason. GitHub keeps a thread's reason
/// from comment to comment, so a known thread raises one of the three only
/// when its reason changed to it, and `comment` when its latest comment
/// changed. The `first` page of all raises nothing, nor does an event that is
/// switched off.
fn digest(
    threads: Vec<NotificationThread>,
    known: &HashMap<String, Known>,
    connected: &[&str],
    settings: &Settings,
    first: bool,
) -> Vec<Seen> {
    threads
        .into_iter()
        .filter_map(|thread| {
            let kind = match thread.subject.kind.as_str() {
                "Issue" => "issue",
                "PullRequest" => "pull_request",
                _ => return None,
            };
            let repo = thread.repository.full_name.to_ascii_lowercase();
            if !connected.contains(&repo.as_str()) {
                return None;
            }
            let number = thread.subject.url.as_deref()?.rsplit('/').next()?.parse().ok()?;
            let latest = thread.subject.latest_comment_url;
            let named = match thread.reason.as_str() {
                "mention" | "team_mention" => Some("mention"),
                "assign" => Some("assign"),
                "review_requested" => Some("review_requested"),
                _ => None,
            };
            let event = match known.get(&thread.id) {
                None => named.or(Some("comment")),
                Some(known) if named.is_some() && known.reason != thread.reason => named,
                Some(known) => {
                    (latest.is_some() && latest != known.latest_comment_url).then_some("comment")
                }
            }
            .filter(|event| !first && settings.allows(event));
            Some(Seen {
                thread_id: thread.id,
                repo,
                kind,
                number,
                title: thread.subject.title,
                reason: thread.reason,
                updated_at: db::timestamp(thread.updated_at),
                latest_comment_url: latest,
                event,
            })
        })
        .collect()
}

/// Threads with a raised event, most recently raised first; with `only`, just
/// the threads with those ids. Threads of a repository that is no longer
/// connected are left out.
pub async fn notified(
    db: impl SqliteExecutor<'_>,
    only: Option<&[String]>,
) -> Result<Vec<NotifiedThread>> {
    Ok(sqlx::query_as(
        "SELECT repo.web_url || CASE thread.kind WHEN 'pull_request' THEN '/pull/' ELSE '/issues/' END
                  || thread.number AS url,
                thread.repo, thread.number, thread.title, thread.event, thread.updated_at
         FROM notification_threads thread JOIN repositories repo ON repo.slug = thread.repo
         WHERE thread.event IS NOT NULL
           AND (?1 IS NULL OR thread.thread_id IN (SELECT value FROM json_each(?1)))
         ORDER BY thread.raised_at DESC, thread.thread_id",
    )
    .bind(only.map(|ids| serde_json::json!(ids).to_string()))
    .fetch_all(db)
    .await?)
}

/// Stores a page of threads with the poll's `Last-Modified`, and returns the
/// events the page raises. The first page ever only records its threads.
async fn record(
    db: &SqlitePool,
    threads: Vec<NotificationThread>,
    last_modified: Option<&str>,
) -> Result<Vec<NotifiedThread>> {
    let settings = settings(db).await?;
    let first: bool = sqlx::query_scalar("SELECT polled_at IS NULL FROM notification_settings")
        .fetch_one(db)
        .await?;
    let known: HashMap<String, Known> =
        sqlx::query_as("SELECT thread_id, reason, latest_comment_url FROM notification_threads")
            .fetch_all(db)
            .await?
            .into_iter()
            .map(|thread: Known| (thread.thread_id.clone(), thread))
            .collect();
    let repos = db::repositories(db).await?;
    let connected: Vec<&str> = repos.iter().map(|repo| repo.slug.as_str()).collect();
    let now = db::timestamp(Utc::now());
    // One transaction: when it fails the old Last-Modified stays, and GitHub sends the page again.
    let mut transaction = db.begin().await?;
    let mut raised = Vec::new();
    for thread in digest(threads, &known, &connected, &settings, first) {
        if thread.event.is_some() {
            raised.push(thread.thread_id.clone());
        }
        // updated_at moves only with an event, so it stays the time of the event the inbox shows.
        sqlx::query(
            "INSERT INTO notification_threads (thread_id, repo, kind, number, title, reason,
                 updated_at, latest_comment_url, event, raised_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(thread_id) DO UPDATE SET repo = excluded.repo, kind = excluded.kind,
                 number = excluded.number, title = excluded.title, reason = excluded.reason,
                 latest_comment_url = excluded.latest_comment_url,
                 updated_at = CASE WHEN excluded.event IS NULL THEN updated_at ELSE excluded.updated_at END,
                 event = COALESCE(excluded.event, event),
                 raised_at = COALESCE(excluded.raised_at, raised_at)",
        )
        .bind(thread.thread_id)
        .bind(thread.repo)
        .bind(thread.kind)
        .bind(thread.number)
        .bind(thread.title)
        .bind(thread.reason)
        .bind(thread.updated_at)
        .bind(thread.latest_comment_url)
        .bind(thread.event)
        .bind(thread.event.map(|_| &now))
        .execute(&mut *transaction)
        .await?;
    }
    sqlx::query("UPDATE notification_settings SET last_modified = ?, polled_at = ?")
        .bind(last_modified)
        .bind(&now)
        .execute(&mut *transaction)
        .await?;
    transaction.commit().await?;
    notified(db, Some(&raised)).await
}

/// The OS notifications for the events of one poll: title, body, and the URL
/// of the item a click opens. More than three events become one notification.
fn messages(raised: &[NotifiedThread]) -> Vec<(String, String, Option<&str>)> {
    if raised.len() > 3 {
        let mut repos: Vec<&str> = raised.iter().map(|thread| thread.repo.as_str()).collect();
        repos.sort_unstable();
        repos.dedup();
        return vec![(format!("{} new notifications", raised.len()), repos.join(", "), None)];
    }
    raised
        .iter()
        .map(|thread| {
            let what = match thread.event.as_str() {
                "mention" => "Mentioned in",
                "assign" => "Assigned to you:",
                "review_requested" => "Review requested on",
                _ => "New comment on",
            };
            (
                format!("{what} {} #{}", thread.repo, thread.number),
                thread.title.clone(),
                Some(thread.url.as_str()),
            )
        })
        .collect()
}

fn notify(app: &AppHandle, raised: &[NotifiedThread]) {
    let notification = app.notification();
    // Desktop systems grant this without asking the user today; asking first keeps it right where one does.
    if !matches!(notification.request_permission(), Ok(PermissionState::Granted)) {
        return;
    }
    for (title, body, url) in messages(raised) {
        let mut builder = notification.builder().title(title).body(body);
        if let Some(url) = url {
            builder = builder.extra("url", url);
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

/// Shows the window and asks the frontend to open the item with this URL in the detail panel.
pub fn open_item(app: &AppHandle, url: &str) {
    show_window(app);
    let _ = app.emit("open-item", url);
}

/// One poll. Returns how long to wait before the next one.
async fn poll(app: &AppHandle) -> Result<Duration> {
    let state = app.state::<AppState>();
    if !settings(&state.db).await?.enabled {
        return Ok(MIN_WAIT);
    }
    let account_guard = state.github_account.lock().await;
    // Tokens saved for a repository are fine-grained and cannot read notifications.
    let gh_cli::CliToken::Token(token) = gh_cli::token_for_app(&state.db).await? else {
        return Ok(MIN_WAIT);
    };
    let since: Option<String> =
        sqlx::query_scalar("SELECT last_modified FROM notification_settings")
            .fetch_one(&state.db)
            .await?;
    let page = state.github.notifications(&token, since.as_deref()).await?;
    let wait = Duration::from_secs(page.poll_interval);
    let Some(threads) = page.threads else {
        return Ok(wait);
    };
    let raised = record(&state.db, threads, page.last_modified.as_deref()).await?;
    drop(account_guard);
    if raised.is_empty() {
        return Ok(wait);
    }
    notify(app, &raised);
    tray::set_recent(app, &notified(&state.db, None).await?);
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
    let recent = tauri::async_runtime::block_on(notified(&state.db, None)).unwrap_or_default();
    // Without a tray icon (a Linux desktop with no tray) closing the window ends the app as before.
    let _ = tray::build(app, keep_running, &recent);

    // Registered before the first notification: the plugin reports clicks only for those shown after.
    let handle = app.clone();
    let _ = app.notification().on_action(move |action| {
        let url = action
            .notification()
            .and_then(|notification| notification.extra().get("url"))
            .and_then(|url| url.as_str());
        match url {
            Some(url) => open_item(&handle, url),
            None => show_window(&handle),
        }
    });

    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        loop {
            let wait = match poll(&app).await {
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
    save_settings(&state.db, &settings)
        .await
        .context("Could not save the notification settings. Try again, or restart GitDeck if it keeps failing.")
        .map_err(command_error)?;
    tray::set_keep_running(&app, settings.keep_running);
    Ok(())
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
    use crate::github::{NotificationSubject, RemoteRepo, RepoName};

    const ALL: Settings = Settings {
        enabled: true,
        mention: true,
        assign: true,
        review_requested: true,
        comment: true,
        keep_running: true,
    };

    /// A made-up thread on issue or pull request `number` of Owner/Repo.
    fn thread(id: &str, reason: &str, kind: &str, number: i64, comment: i64) -> NotificationThread {
        let path = if kind == "PullRequest" { "pulls" } else { "issues" };
        NotificationThread {
            id: id.into(),
            reason: reason.into(),
            updated_at: "2026-03-10T10:00:00Z".parse().unwrap(),
            subject: NotificationSubject {
                title: format!("Item {number}"),
                url: Some(format!("https://api.github.com/repos/Owner/Repo/{path}/{number}")),
                latest_comment_url: Some(format!(
                    "https://api.github.com/repos/Owner/Repo/issues/comments/{comment}"
                )),
                kind: kind.into(),
            },
            repository: RepoName { full_name: "Owner/Repo".into() },
        }
    }

    fn known(thread: &NotificationThread) -> (String, Known) {
        (
            thread.id.clone(),
            Known {
                thread_id: thread.id.clone(),
                reason: thread.reason.clone(),
                latest_comment_url: thread.subject.latest_comment_url.clone(),
            },
        )
    }

    #[test]
    fn a_page_of_threads_becomes_events_by_reason_and_by_what_changed() {
        let events = |threads, known: &HashMap<String, Known>, settings: &Settings, first| {
            digest(threads, known, &["owner/repo"], settings, first)
                .into_iter()
                .map(|seen| (seen.thread_id, seen.kind, seen.number, seen.event))
                .collect::<Vec<_>>()
        };
        let none = HashMap::new();

        // New threads: the reason names the event; any other reason is a comment.
        let mut release = thread("6", "mention", "Release", 1, 1);
        release.subject.url = None;
        let mut elsewhere = thread("7", "mention", "Issue", 1, 1);
        elsewhere.repository.full_name = "other/repo".into();
        let page = || {
            vec![
                thread("1", "mention", "Issue", 12, 1),
                thread("2", "team_mention", "Issue", 13, 1),
                thread("3", "assign", "Issue", 14, 1),
                thread("4", "review_requested", "PullRequest", 15, 1),
                thread("5", "author", "PullRequest", 16, 1),
            ]
        };
        let mut new = page();
        new.extend([release, elsewhere]);
        assert_eq!(
            events(new, &none, &ALL, false),
            vec![
                ("1".into(), "issue", 12, Some("mention")),
                ("2".into(), "issue", 13, Some("mention")),
                ("3".into(), "issue", 14, Some("assign")),
                ("4".into(), "pull_request", 15, Some("review_requested")),
                ("5".into(), "pull_request", 16, Some("comment")),
            ]
        );

        // The first page of all is recorded without events; so is an event that is switched off.
        assert!(events(page(), &none, &ALL, true).iter().all(|seen| seen.3.is_none()));
        let quiet = Settings { mention: false, comment: false, ..ALL };
        assert_eq!(
            events(page(), &none, &quiet, false).iter().map(|seen| seen.3).collect::<Vec<_>>(),
            vec![None, None, Some("assign"), Some("review_requested"), None]
        );

        // Known threads: nothing when unchanged, a comment when the latest comment changed,
        // and the reason's event only when the reason changed to it.
        let before: HashMap<_, _> = page().iter().map(known).collect();
        assert!(events(page(), &before, &ALL, false).iter().all(|seen| seen.3.is_none()));
        let after = vec![
            thread("1", "mention", "Issue", 12, 2),
            thread("5", "review_requested", "PullRequest", 16, 1),
        ];
        assert_eq!(
            events(after, &before, &ALL, false),
            vec![
                ("1".into(), "issue", 12, Some("comment")),
                ("5".into(), "pull_request", 16, Some("review_requested")),
            ]
        );
    }

    #[test]
    fn up_to_three_events_notify_one_by_one_and_more_become_one() {
        let raised = |count: i64| -> Vec<NotifiedThread> {
            (1..=count)
                .map(|number| NotifiedThread {
                    url: format!("https://github.com/Owner/Repo/issues/{number}"),
                    repo: "owner/repo".into(),
                    number,
                    title: format!("Item {number}"),
                    event: ["mention", "assign", "review_requested", "comment"][number as usize % 4]
                        .into(),
                    updated_at: "2026-03-10T10:00:00.000Z".into(),
                })
                .collect()
        };
        let three = raised(3);
        assert_eq!(
            messages(&three),
            vec![
                ("Assigned to you: owner/repo #1".into(), "Item 1".into(), Some(three[0].url.as_str())),
                ("Review requested on owner/repo #2".into(), "Item 2".into(), Some(three[1].url.as_str())),
                ("New comment on owner/repo #3".into(), "Item 3".into(), Some(three[2].url.as_str())),
            ]
        );
        assert_eq!(
            messages(&raised(5)),
            vec![("5 new notifications".into(), "owner/repo".into(), None)]
        );
        assert_eq!(messages(&raised(4))[0].0, "4 new notifications");
        let four = raised(4);
        assert_eq!(messages(&four[3..])[0].0, "Mentioned in owner/repo #4");
    }

    #[tokio::test]
    async fn the_first_page_is_recorded_quietly_and_later_pages_raise_events() -> Result<()> {
        let path = std::env::temp_dir()
            .join(format!("gitdeck-notifications-{}.sqlite3", uuid::Uuid::new_v4()));
        let db = db::open(&path).await?;
        let remote = RemoteRepo {
            html_url: "https://github.com/Owner/Repo".into(),
            default_branch: "main".into(),
        };
        db::save_repository(&db, "owner/repo", &remote, false).await?;
        assert_eq!(settings(&db).await?, ALL);

        // The first page raises nothing, and nothing reaches the dashboard.
        let first = vec![thread("1", "mention", "Issue", 12, 1), thread("2", "author", "PullRequest", 15, 1)];
        assert!(record(&db, first, Some("stamp-1")).await?.is_empty());
        assert!(db::dashboard(&db).await?.notifications.is_empty());

        // Later: a comment on a known thread and a new assignment.
        let mut commented = thread("2", "author", "PullRequest", 15, 2);
        commented.updated_at = "2026-03-10T11:00:00Z".parse().unwrap();
        let second = vec![
            thread("1", "mention", "Issue", 12, 1),
            commented,
            thread("3", "assign", "Issue", 14, 1),
        ];
        let raised = record(&db, second, Some("stamp-2")).await?;
        let mut read: Vec<_> =
            raised.iter().map(|thread| (thread.url.as_str(), thread.event.as_str())).collect();
        read.sort_unstable();
        assert_eq!(
            read,
            vec![
                ("https://github.com/Owner/Repo/issues/14", "assign"),
                ("https://github.com/Owner/Repo/pull/15", "comment"),
            ]
        );
        let listed = db::dashboard(&db).await?.notifications;
        assert_eq!(listed.len(), 2);
        let comment = listed.iter().find(|thread| thread.event == "comment").unwrap();
        assert_eq!(comment.updated_at, "2026-03-10T11:00:00.000Z");
        let stamp: Option<String> =
            sqlx::query_scalar("SELECT last_modified FROM notification_settings")
                .fetch_one(&db)
                .await?;
        assert_eq!(stamp.as_deref(), Some("stamp-2"));

        // A later change without an event keeps the event and its time.
        let mut closed = thread("2", "author", "PullRequest", 15, 2);
        closed.updated_at = "2026-03-10T12:00:00Z".parse().unwrap();
        assert!(record(&db, vec![closed], None).await?.is_empty());
        let listed = db::dashboard(&db).await?.notifications;
        let comment = listed.iter().find(|thread| thread.event == "comment").unwrap();
        assert_eq!(comment.updated_at, "2026-03-10T11:00:00.000Z");

        // Settings survive a reopen; switching notifications back on starts over.
        let off = Settings { enabled: false, comment: false, keep_running: false, ..ALL };
        save_settings(&db, &off).await?;
        db.close().await;
        let db = db::open(&path).await?;
        assert_eq!(settings(&db).await?, off);
        let polled = "SELECT polled_at IS NOT NULL FROM notification_settings";
        assert!(sqlx::query_scalar::<_, bool>(polled).fetch_one(&db).await?);
        save_settings(&db, &ALL).await?;
        assert!(!sqlx::query_scalar::<_, bool>(polled).fetch_one(&db).await?);
        assert!(record(&db, vec![thread("9", "mention", "Issue", 20, 1)], None).await?.is_empty());

        db.close().await;
        std::fs::remove_file(path)?;
        Ok(())
    }
}
