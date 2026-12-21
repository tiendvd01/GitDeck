use std::{path::Path, time::Duration};

use anyhow::{Context, Result};
use chrono::{DateTime, Utc};
use sqlx::{
    sqlite::{SqliteConnectOptions, SqliteJournalMode, SqlitePoolOptions},
    types::Json,
    SqliteConnection, SqlitePool,
};

use crate::{
    github::{PullStatus, RemoteItem, RemotePage, RemoteRepo, SourceProvider, WorkStream},
    integrations::{ExternalSession, PreparedLaunch},
    model::{
        ActionOption, Dashboard, IntegrationRequest, IntegrationRun, ItemTriage,
        Repository,
    },
};

pub async fn open(path: &Path) -> Result<SqlitePool> {
    let options = SqliteConnectOptions::new()
        .filename(path)
        .create_if_missing(true)
        .foreign_keys(true)
        .journal_mode(SqliteJournalMode::Wal)
        .busy_timeout(Duration::from_secs(5));
    let pool = SqlitePoolOptions::new()
        .max_connections(1)
        .connect_with(options)
        .await?;
    sqlx::migrate!().run(&pool).await?;
    Ok(pool)
}

pub async fn dashboard(db: &SqlitePool) -> Result<Dashboard> {
    let mut snapshot = db.begin().await?;
    let data = dashboard_snapshot(&mut snapshot).await?;
    snapshot.commit().await?;
    Ok(data)
}

pub async fn dashboard_snapshot(snapshot: &mut SqliteConnection) -> Result<Dashboard> {
    Ok(Dashboard {
        repositories: sqlx::query_as("SELECT * FROM repositories ORDER BY slug")
            .fetch_all(&mut *snapshot)
            .await?,
        items: sqlx::query_as("SELECT * FROM work_items ORDER BY updated_at DESC, id DESC")
            .fetch_all(&mut *snapshot)
            .await?,
        runs: sqlx::query_as("SELECT * FROM integration_runs ORDER BY id DESC")
            .fetch_all(&mut *snapshot)
            .await?,
        pending_runs: sqlx::query_as(
            "SELECT pending.* FROM integration_requests pending
             WHERE NOT EXISTS (SELECT 1 FROM integration_runs run
               WHERE run.item_id = pending.item_id AND run.integration_id = pending.integration_id
                 AND run.action_id = pending.action_id AND run.revision = pending.revision)
             ORDER BY pending.rowid",
        )
        .fetch_all(&mut *snapshot)
        .await?,
        triage: sqlx::query_as("SELECT * FROM item_triage")
            .fetch_all(&mut *snapshot)
            .await?,
        notifications: crate::notifications::notified(&mut *snapshot, None).await?,
    })
}

pub async fn repositories(db: &SqlitePool) -> Result<Vec<Repository>> {
    Ok(sqlx::query_as("SELECT * FROM repositories ORDER BY id")
        .fetch_all(db)
        .await?)
}

pub async fn repository(db: &SqlitePool, id: i64) -> Result<Repository> {
    sqlx::query_as("SELECT * FROM repositories WHERE id = ?")
        .bind(id)
        .fetch_optional(db)
        .await?
        .context("Repository was not found")
}

pub async fn save_repository(
    db: &SqlitePool,
    slug: &str,
    remote: &RemoteRepo,
    has_token: bool,
) -> Result<Repository> {
    Ok(sqlx::query_as(
        "INSERT INTO repositories (slug, web_url, default_branch, has_token) VALUES (?, ?, ?, ?)
         ON CONFLICT(provider, host, slug) DO UPDATE SET
           web_url = excluded.web_url, default_branch = excluded.default_branch, has_token = excluded.has_token
         RETURNING *",
    )
    .bind(slug).bind(&remote.html_url).bind(&remote.default_branch).bind(has_token)
    .fetch_one(db).await?)
}

/// The text form of every stored timestamp, so that timestamps compare as text.
pub fn timestamp(time: DateTime<Utc>) -> String {
    time.to_rfc3339_opts(chrono::SecondsFormat::Millis, true)
}

async fn upsert_items(
    connection: &mut SqliteConnection,
    repo_id: i64,
    items: &[RemoteItem],
) -> Result<()> {
    for item in items {
        sqlx::query(
            "INSERT INTO work_items (repository_id, kind, remote_id, number, title, body, state,
                 author, labels, assignees, url, updated_at, base_ref, base_sha, head_sha, requested_reviewers, filter_metadata)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(repository_id, kind, remote_id) DO UPDATE SET number = excluded.number,
                 title = excluded.title, body = excluded.body, state = excluded.state, author = excluded.author,
                 labels = excluded.labels, assignees = excluded.assignees, url = excluded.url,
                 updated_at = excluded.updated_at, base_ref = excluded.base_ref, base_sha = excluded.base_sha,
                 head_sha = excluded.head_sha, requested_reviewers = excluded.requested_reviewers,
                 filter_metadata = excluded.filter_metadata
             WHERE excluded.updated_at >= work_items.updated_at",
        )
        .bind(repo_id).bind(item.kind).bind(&item.remote_id).bind(item.number).bind(&item.title)
        .bind(&item.body).bind(&item.state).bind(&item.author).bind(Json(&item.labels))
        .bind(Json(&item.assignees)).bind(&item.url)
        .bind(timestamp(item.updated_at))
        .bind(&item.base_ref).bind(&item.base_sha).bind(&item.head_sha)
        .bind(Json(&item.requested_reviewers))
        .bind(Json(&item.filter_metadata))
        .execute(&mut *connection).await?;
    }
    Ok(())
}

/// Writes the review and CI state of pull requests. `updated_at` stays as it
/// is: a CI result alone does not make an item unread.
async fn save_pull_statuses(db: &SqlitePool, repo_id: i64, statuses: &[PullStatus]) -> Result<()> {
    let mut transaction = db.begin().await?;
    for status in statuses {
        sqlx::query(
            "UPDATE work_items SET review_decision = ?, checks = ?, requested_reviewers = ?
             WHERE repository_id = ? AND kind = 'pull_request' AND number = ?",
        )
        .bind(&status.review_decision)
        .bind(status.checks)
        .bind(Json(&status.requested_reviewers))
        .bind(repo_id)
        .bind(status.number)
        .execute(&mut *transaction)
        .await?;
    }
    transaction.commit().await?;
    Ok(())
}

#[derive(sqlx::FromRow)]
pub struct SyncProgress {
    started_at: String,
    issue_page: Option<u32>,
    pull_page: Option<u32>,
    retry_at: Option<String>,
    filter_backfill: bool,
}

async fn sync_progress(db: &SqlitePool, repo_id: i64) -> Result<SyncProgress> {
    Ok(sqlx::query_as(
        "INSERT INTO repository_sync_progress (repository_id, started_at, issue_page, pull_page)
         VALUES (?, ?, 1, 1) ON CONFLICT(repository_id) DO UPDATE SET repository_id = excluded.repository_id
         RETURNING started_at, issue_page, pull_page, retry_at, filter_backfill",
    ).bind(repo_id).bind(Utc::now().to_rfc3339()).fetch_one(db).await?)
}

async fn save_sync_page(
    db: &SqlitePool,
    repo_id: i64,
    progress: &SyncProgress,
    stream: WorkStream,
    page: u32,
    data: RemotePage,
    initial: bool,
) -> Result<Option<u32>> {
    let next = data.has_next.then(|| page + 1);
    let column = match stream {
        WorkStream::Issues => "issue_page",
        WorkStream::PullRequests => "pull_page",
    };
    let mut transaction = db.begin().await?;
    let changed = sqlx::query(&format!(
        "UPDATE repository_sync_progress SET {column} = ?, retry_at = NULL
         WHERE repository_id = ? AND started_at = ? AND {column} = ?"
    ))
    .bind(next)
    .bind(repo_id)
    .bind(&progress.started_at)
    .bind(page)
    .execute(&mut *transaction)
    .await?
    .rows_affected();
    anyhow::ensure!(
        changed == 1,
        "Sync progress changed in another GitDeck window"
    );
    if let Some(etag) = data.etag.as_deref().filter(|_| page == 1 && !initial && !progress.filter_backfill) {
        sqlx::query(
            "INSERT INTO repository_etags (repository_id, stream, etag) VALUES (?, ?, ?)
             ON CONFLICT(repository_id, stream) DO UPDATE SET etag = excluded.etag",
        )
        .bind(repo_id)
        .bind(stream_key(stream))
        .bind(etag)
        .execute(&mut *transaction)
        .await?;
    }
    upsert_items(&mut transaction, repo_id, &data.items).await?;
    if initial {
        // The first import of a repository is not news: its items start read.
        sqlx::query(
            "INSERT INTO item_triage (item_id, seen_at)
             SELECT item.id, item.updated_at FROM work_items item WHERE item.repository_id = ?
               AND NOT EXISTS (SELECT 1 FROM notification_events event
                 WHERE event.repository_id = item.repository_id AND event.kind = item.kind
                   AND event.number = item.number AND event.raised)
             ON CONFLICT(item_id) DO NOTHING",
        )
        .bind(repo_id)
        .execute(&mut *transaction)
        .await?;
    }
    transaction.commit().await?;
    Ok(next)
}

fn stream_key(stream: WorkStream) -> &'static str {
    match stream {
        WorkStream::Issues => "issues",
        WorkStream::PullRequests => "pull_requests",
    }
}

/// Syncs one repository. A `background` sync stops with `QuotaReserved`
/// before any request once the token's quota runs low.
pub async fn sync_repository(
    db: &SqlitePool,
    repo: &Repository,
    provider: &dyn SourceProvider,
    token: Option<&str>,
    background: bool,
) -> Result<()> {
    let initial = repo.last_synced_at.is_none();
    let mut progress = sync_progress(db, repo.id).await?;
    let mut request_repo = repo.clone();
    if progress.filter_backfill {
        request_repo.last_synced_at = None;
    }
    if let Some(deadline) = progress
        .retry_at
        .as_deref()
        .and_then(|date| DateTime::parse_from_rfc3339(date).ok())
        .map(|date| date.with_timezone(&Utc))
        .filter(|deadline| *deadline > Utc::now())
    {
        return Err(crate::github::RateLimited { retry_at: deadline }.into());
    }
    while progress.issue_page.is_some() || progress.pull_page.is_some() {
        for stream in [WorkStream::Issues, WorkStream::PullRequests] {
            let page = match stream {
                WorkStream::Issues => progress.issue_page,
                WorkStream::PullRequests => progress.pull_page,
            };
            let Some(page) = page else { continue };
            if let Some(until) = provider.quota_reserve_until(token).filter(|_| background) {
                return Err(crate::github::QuotaReserved { until }.into());
            }
            // Only the first page of an incremental sync is conditional.
            let etag: Option<String> = if page == 1 && !initial && !progress.filter_backfill {
                sqlx::query_scalar(
                    "SELECT etag FROM repository_etags WHERE repository_id = ? AND stream = ?",
                )
                .bind(repo.id)
                .bind(stream_key(stream))
                .fetch_optional(db)
                .await?
            } else {
                None
            };
            let data = match provider.page(&request_repo, stream, page, token, etag.as_deref()).await {
                Ok(data) => data,
                Err(error) => {
                    if let Some(limit) = error.downcast_ref::<crate::github::RateLimited>() {
                        sqlx::query(
                            "UPDATE repository_sync_progress SET retry_at = ? WHERE repository_id = ? AND started_at = ?",
                        ).bind(limit.retry_at.to_rfc3339()).bind(repo.id).bind(&progress.started_at).execute(db).await?;
                    }
                    return Err(error);
                }
            };
            let next = save_sync_page(db, repo.id, &progress, stream, page, data, initial).await?;
            match stream {
                WorkStream::Issues => progress.issue_page = next,
                WorkStream::PullRequests => progress.pull_page = next,
            };
        }
    }
    let mut transaction = db.begin().await?;
    let removed = sqlx::query(
        "DELETE FROM repository_sync_progress WHERE repository_id = ? AND started_at = ?
         AND issue_page IS NULL AND pull_page IS NULL",
    )
    .bind(repo.id)
    .bind(&progress.started_at)
    .execute(&mut *transaction)
    .await?
    .rows_affected();
    if removed == 1 {
        sqlx::query("UPDATE repositories SET last_synced_at = ?, sync_error = NULL WHERE id = ?")
            .bind(&progress.started_at)
            .bind(repo.id)
            .execute(&mut *transaction)
            .await?;
    }
    transaction.commit().await?;
    // A CI result does not change a pull request's updated_at, so this runs on
    // every sync, also after a 304. It needs a token, a background sync still
    // holds back for the quota, and its failure is not a failed sync.
    if let Some(token) =
        token.filter(|_| !background || provider.quota_reserve_until(token).is_none())
    {
        if let Ok(statuses) = provider.pull_statuses(repo, token).await {
            save_pull_statuses(db, repo.id, &statuses).await?;
        }
    }
    Ok(())
}

/// A change to the local inbox state of one work item.
pub enum TriageChange {
    Pin(bool),
    /// Archiving hides the item until it is updated again, and marks it read.
    Archive(bool),
    /// Snoozing hides the item until the given time and brings it back from
    /// the archive. None ends a snooze.
    Snooze(Option<DateTime<Utc>>),
    /// Seen records the item's current revision as read and clears a snooze
    /// that has ended; not seen marks it unread.
    Seen(bool),
}

pub async fn update_triage(
    db: &SqlitePool,
    item_id: i64,
    change: TriageChange,
) -> Result<ItemTriage> {
    let now = timestamp(Utc::now());
    let mut tx = db.begin().await?;
    let updated_at: String = sqlx::query_scalar(
        "SELECT max(item.updated_at, COALESCE((SELECT max(event.updated_at) FROM notification_events event
           WHERE event.repository_id = item.repository_id AND event.kind = item.kind AND event.number = item.number
             AND event.raised), item.updated_at))
         FROM work_items item WHERE item.id = ?",
    )
        .bind(item_id)
        .fetch_optional(&mut *tx)
        .await?
        .context("Work item was not found")?;
    sqlx::query("INSERT INTO item_triage (item_id) VALUES (?) ON CONFLICT(item_id) DO NOTHING")
        .bind(item_id)
        .execute(&mut *tx)
        .await?;
    let update = match change {
        TriageChange::Pin(pinned) => sqlx::query(
            "UPDATE item_triage SET pinned_at = CASE WHEN ? THEN COALESCE(pinned_at, ?) END
             WHERE item_id = ?",
        )
        .bind(pinned)
        .bind(&now),
        TriageChange::Archive(archived) => sqlx::query(
            "UPDATE item_triage SET archived_at = CASE WHEN ? THEN ? END,
               snoozed_until = CASE WHEN ? THEN NULL ELSE snoozed_until END,
               seen_at = CASE WHEN ? THEN ? ELSE seen_at END
             WHERE item_id = ?",
        )
        .bind(archived)
        .bind(&updated_at)
        .bind(archived)
        .bind(archived)
        .bind(&updated_at),
        TriageChange::Snooze(until) => {
            let snoozed = until.is_some();
            sqlx::query(
                "UPDATE item_triage SET snoozed_until = ?,
                   archived_at = CASE WHEN ? THEN NULL ELSE archived_at END
                 WHERE item_id = ?",
            )
            .bind(until.map(timestamp))
            .bind(snoozed)
        }
        TriageChange::Seen(seen) => sqlx::query(
            "UPDATE item_triage SET seen_at = CASE WHEN ? THEN ? END,
               snoozed_until = CASE WHEN ? AND snoozed_until <= ? THEN NULL ELSE snoozed_until END
             WHERE item_id = ?",
        )
        .bind(seen)
        .bind(&updated_at)
        .bind(seen)
        .bind(&now),
    };
    update.bind(item_id).execute(&mut *tx).await?;
    let triage = sqlx::query_as("SELECT * FROM item_triage WHERE item_id = ?")
        .bind(item_id)
        .fetch_one(&mut *tx)
        .await?;
    tx.commit().await?;
    Ok(triage)
}

pub async fn find_run(
    db: &SqlitePool,
    item: i64,
    integration: &str,
    action: &str,
    revision: &str,
) -> Result<Option<IntegrationRun>> {
    Ok(sqlx::query_as(
        "SELECT * FROM integration_runs WHERE item_id = ? AND integration_id = ? AND action_id = ? AND revision = ?",
    ).bind(item).bind(integration).bind(action).bind(revision).fetch_optional(db).await?)
}

pub async fn request_for_action(
    db: &SqlitePool,
    item_id: i64,
    integration_id: &str,
    action_id: &str,
    revision: &str,
) -> Result<Option<IntegrationRequest>> {
    Ok(sqlx::query_as(
        "SELECT * FROM integration_requests WHERE item_id = ? AND integration_id = ? AND action_id = ? AND revision = ?",
    ).bind(item_id).bind(integration_id).bind(action_id).bind(revision).fetch_optional(db).await?)
}

pub async fn request_by_id(
    db: &SqlitePool,
    request_id: &str,
) -> Result<Option<IntegrationRequest>> {
    Ok(
        sqlx::query_as("SELECT * FROM integration_requests WHERE request_id = ?")
            .bind(request_id)
            .fetch_optional(db)
            .await?,
    )
}

pub async fn reserve_request(
    db: &SqlitePool,
    item_id: i64,
    action: &ActionOption,
    revision: &str,
    prepared: PreparedLaunch,
) -> Result<IntegrationRequest> {
    Ok(sqlx::query_as(
        "INSERT INTO integration_requests (item_id, integration_id, action_id, revision, request_id, project_path, payload)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(item_id, integration_id, action_id, revision) DO UPDATE SET request_id = integration_requests.request_id
         RETURNING *",
    ).bind(item_id).bind(&action.integration_id).bind(&action.action_id).bind(revision)
        .bind(uuid::Uuid::new_v4().to_string()).bind(prepared.project_path).bind(Json(prepared.payload))
        .fetch_one(db).await?)
}

pub async fn save_run(
    db: &SqlitePool,
    request: &IntegrationRequest,
    session: ExternalSession,
) -> Result<IntegrationRun> {
    let mut transaction = db.begin().await?;
    let run = sqlx::query_as(
        "INSERT INTO integration_runs (item_id, integration_id, action_id, revision,
         external_id, external_kind, external_url, project_path, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(item_id, integration_id, action_id, revision) DO UPDATE SET id = integration_runs.id
         RETURNING *",
    ).bind(request.item_id).bind(&request.integration_id).bind(&request.action_id).bind(&request.revision)
        .bind(session.id).bind(session.kind).bind(session.url).bind(&request.project_path)
        .bind(Utc::now().to_rfc3339()).fetch_one(&mut *transaction).await?;
    sqlx::query("UPDATE integration_requests SET payload = '{}' WHERE request_id = ?")
        .bind(&request.request_id)
        .execute(&mut *transaction)
        .await?;
    transaction.commit().await?;
    Ok(run)
}

pub async fn run(db: &SqlitePool, id: i64) -> Result<IntegrationRun> {
    sqlx::query_as("SELECT * FROM integration_runs WHERE id = ?")
        .bind(id)
        .fetch_optional(db)
        .await?
        .context("Session was not found")
}

#[cfg(test)]
mod tests {
    use super::*;

    type Reply = (u32, bool, Result<RemotePage>);

    struct PageFixture {
        replies: std::sync::Mutex<std::collections::VecDeque<Reply>>,
        /// The ETag sent with each request.
        etags: std::sync::Mutex<Vec<Option<String>>>,
        incremental: std::sync::Mutex<Vec<bool>>,
        /// Reports a low quota once this many pages were requested.
        reserve_after: Option<usize>,
        /// What `pull_statuses` answers; None fails the query.
        statuses: Option<Vec<PullStatus>>,
        status_calls: std::sync::atomic::AtomicUsize,
    }

    fn fixture(replies: Vec<Reply>) -> PageFixture {
        PageFixture {
            replies: std::sync::Mutex::new(replies.into()),
            etags: Default::default(),
            incremental: Default::default(),
            reserve_after: None,
            statuses: None,
            status_calls: Default::default(),
        }
    }

    fn remote(items: Vec<RemoteItem>, has_next: bool, etag: Option<&str>) -> Result<RemotePage> {
        Ok(RemotePage { items, has_next, etag: etag.map(str::to_owned) })
    }

    #[async_trait::async_trait]
    impl SourceProvider for PageFixture {
        async fn page(
            &self,
            repo: &Repository,
            stream: WorkStream,
            page: u32,
            _token: Option<&str>,
            etag: Option<&str>,
        ) -> Result<RemotePage> {
            self.etags.lock().unwrap().push(etag.map(str::to_owned));
            self.incremental.lock().unwrap().push(repo.last_synced_at.is_some());
            let (expected_page, expected_pull, reply) = self
                .replies
                .lock()
                .unwrap()
                .pop_front()
                .expect("made an unexpected request");
            assert_eq!(
                (page, matches!(stream, WorkStream::PullRequests)),
                (expected_page, expected_pull)
            );
            reply
        }

        fn quota_reserve_until(&self, _token: Option<&str>) -> Option<DateTime<Utc>> {
            self.reserve_after
                .filter(|after| self.etags.lock().unwrap().len() >= *after)
                .map(|_| Utc::now() + chrono::TimeDelta::hours(1))
        }

        async fn pull_statuses(&self, _repo: &Repository, _token: &str) -> Result<Vec<PullStatus>> {
            self.status_calls.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
            self.statuses.clone().context("GitHub returned HTTP 502.")
        }
    }

    fn test_item(kind: &'static str, number: i64) -> RemoteItem {
        RemoteItem {
            remote_id: number.to_string(),
            kind,
            number,
            title: format!("Item {number}"),
            body: String::new(),
            state: "open".into(),
            author: None,
            labels: vec![],
            assignees: vec![],
            requested_reviewers: vec![],
            url: String::new(),
            updated_at: Utc::now(),
            base_ref: None,
            base_sha: None,
            head_sha: None,
            filter_metadata: None,
        }
    }

    async fn test_repo(db: &SqlitePool) -> Result<Repository> {
        save_repository(
            db,
            "owner/repo",
            &RemoteRepo {
                html_url: "https://github.com/owner/repo".into(),
                default_branch: "main".into(),
            },
            false,
        )
        .await
    }

    #[tokio::test]
    async fn sync_keeps_committed_pages_and_resumes_after_rate_limit_and_reopen() -> Result<()> {
        let path =
            std::env::temp_dir().join(format!("gitdeck-sync-{}.sqlite3", uuid::Uuid::new_v4()));
        let db = open(&path).await?;
        let repo = test_repo(&db).await?;
        let retry_at = Utc::now() + chrono::TimeDelta::minutes(1);
        let provider = fixture(
                vec![
                    (
                        1,
                        false,
                        Ok(RemotePage {
                            items: vec![test_item("issue", 1)],
                            has_next: true, etag: None
                        }),
                    ),
                    (
                        1,
                        true,
                        Ok(RemotePage {
                            items: vec![test_item("pull_request", 2)],
                            has_next: false, etag: None
                        }),
                    ),
                    (
                        2,
                        false,
                        Err(crate::github::RateLimited { retry_at }.into()),
                    ),
                    (
                        2,
                        false,
                        Ok(RemotePage {
                            items: vec![test_item("issue", 3)],
                            has_next: false, etag: None
                        }),
                    ),
                ],
        );
        assert!(sync_repository(&db, &repo, &provider, None, false).await.is_err());
        let partial = dashboard(&db).await?;
        assert_eq!(partial.items.len(), 2);
        assert!(partial.repositories[0].last_synced_at.is_none());
        assert_eq!(provider.replies.lock().unwrap().len(), 1);
        assert!(sync_repository(&db, &repo, &provider, None, false).await.is_err());
        assert_eq!(provider.replies.lock().unwrap().len(), 1);
        db.close().await;

        let db = open(&path).await?;
        sqlx::query("UPDATE repository_sync_progress SET retry_at = '2000-01-01T00:00:00Z'")
            .execute(&db)
            .await?;
        sync_repository(&db, &repo, &provider, None, false).await?;
        assert!(provider.replies.lock().unwrap().is_empty());
        let complete = dashboard(&db).await?;
        assert_eq!(complete.items.len(), 3);
        assert!(complete.repositories[0].last_synced_at.is_some());
        db.close().await;
        std::fs::remove_file(path)?;
        Ok(())
    }

    #[tokio::test]
    async fn retries_keep_the_same_request_after_reopen_and_completion() -> Result<()> {
        let path =
            std::env::temp_dir().join(format!("gitdeck-requests-{}.sqlite3", uuid::Uuid::new_v4()));
        let db = open(&path).await?;
        let repo = test_repo(&db).await?;
        upsert_items(
            &mut *db.acquire().await?,
            repo.id,
            &[test_item("pull_request", 2)],
        )
        .await?;
        let item_id = dashboard(&db).await?.items[0].id;
        let revision = format!("{}...{}", "a".repeat(40), "b".repeat(40));
        let action = ActionOption {
            integration_id: "t3".into(),
            action_id: "review_pull_request".into(),
            revision: Some(revision.clone()),
            title: "Review".into(),
            disabled_reason: None,
        };
        let prepare = |project: &str| PreparedLaunch {
            project_path: project.into(),
            payload: serde_json::json!({"commit": "b".repeat(40), "title": "Review test"}),
        };
        let initial =
            reserve_request(&db, item_id, &action, &revision, prepare("/initial")).await?;
        db.close().await;

        let db = open(&path).await?;
        let recovered =
            reserve_request(&db, item_id, &action, &revision, prepare("/changed")).await?;
        assert_eq!(initial.request_id, recovered.request_id);
        assert_eq!(recovered.project_path, "/initial");
        assert_eq!(dashboard(&db).await?.pending_runs.len(), 1);
        let run = save_run(
            &db,
            &recovered,
            ExternalSession {
                id: "run-123".into(),
                kind: "workflow",
                url: None,
            },
        )
        .await?;
        let saved = dashboard(&db).await?;
        assert!(saved.pending_runs.is_empty());
        assert_eq!(saved.runs[0].id, run.id);
        let retry_after_save =
            reserve_request(&db, item_id, &action, &revision, prepare("/changed")).await?;
        assert_eq!(retry_after_save.request_id, recovered.request_id);
        let repeated = save_run(
            &db,
            &retry_after_save,
            ExternalSession {
                id: "run-123".into(),
                kind: "workflow",
                url: None,
            },
        )
        .await?;
        assert_eq!(repeated.id, run.id);
        assert_eq!(dashboard(&db).await?.runs.len(), 1);
        db.close().await;
        std::fs::remove_file(path)?;
        Ok(())
    }

    #[tokio::test]
    async fn refresh_and_reopen_keep_items() -> Result<()> {
        let path =
            std::env::temp_dir().join(format!("gitdeck-test-{}.sqlite3", uuid::Uuid::new_v4()));
        let db = open(&path).await?;
        let repo = save_repository(
            &db,
            "owner/repo",
            &RemoteRepo {
                html_url: "https://github.com/owner/repo".into(),
                default_branch: "main".into(),
            },
            false,
        )
        .await?;
        let now = Utc::now();
        let mut items: Vec<_> = (1..=2)
            .map(|number| RemoteItem {
                remote_id: number.to_string(),
                kind: "issue",
                number,
                title: format!("Issue {number}"),
                body: String::new(),
                state: "open".into(),
                author: None,
                labels: Vec::new(),
                assignees: Vec::new(),
                requested_reviewers: Vec::new(),
                url: format!("https://github.com/owner/repo/issues/{number}"),
                updated_at: now,
                base_ref: None,
                base_sha: None,
                head_sha: None,
                filter_metadata: None,
            })
            .collect();
        upsert_items(&mut *db.acquire().await?, repo.id, &items).await?;
        items[0].state = "closed".into();
        upsert_items(&mut *db.acquire().await?, repo.id, &items).await?;
        db.close().await;
        let db = open(&path).await?;
        let data = dashboard(&db).await?;
        assert_eq!(data.items.len(), 2);
        assert_eq!(
            data.items
                .iter()
                .find(|item| item.number == 1)
                .unwrap()
                .state,
            "closed"
        );
        db.close().await;
        std::fs::remove_file(path)?;
        Ok(())
    }

    #[tokio::test]
    async fn triage_hides_archived_items_until_they_change_and_tracks_reading() -> Result<()> {
        let path =
            std::env::temp_dir().join(format!("gitdeck-triage-{}.sqlite3", uuid::Uuid::new_v4()));
        let db = open(&path).await?;
        let repo = test_repo(&db).await?;
        let triage_of = |data: &Dashboard, id: i64| {
            data.triage.iter().find(|entry| entry.item_id == id).cloned()
        };

        // The first import starts read; an item that arrives later is unread.
        let provider = fixture(vec![
            (1, false, remote(vec![test_item("issue", 1)], false, None)),
            (1, true, remote(vec![], false, None)),
        ]);
        sync_repository(&db, &repo, &provider, None, false).await?;
        let mut later = test_item("issue", 2);
        later.updated_at = Utc::now() + chrono::TimeDelta::seconds(1);
        upsert_items(&mut *db.acquire().await?, repo.id, std::slice::from_ref(&later)).await?;
        let data = dashboard(&db).await?;
        let first = data.items.iter().find(|item| item.number == 1).unwrap();
        let second = data.items.iter().find(|item| item.number == 2).unwrap().id;
        assert_eq!(triage_of(&data, first.id).unwrap().seen_at.as_deref(), Some(first.updated_at.as_str()));
        assert!(triage_of(&data, second).is_none());

        // Archiving marks the item read and keeps its revision until it changes.
        let archived = update_triage(&db, second, TriageChange::Archive(true)).await?;
        assert_eq!(archived.archived_at, archived.seen_at);
        assert_eq!(archived.archived_at.as_deref(), Some(timestamp(later.updated_at).as_str()));
        later.updated_at += chrono::TimeDelta::minutes(5);
        upsert_items(&mut *db.acquire().await?, repo.id, std::slice::from_ref(&later)).await?;
        let data = dashboard(&db).await?;
        let changed = data.items.iter().find(|item| item.id == second).unwrap();
        assert!(changed.updated_at > triage_of(&data, second).unwrap().archived_at.unwrap());

        // Snoozing brings it back from the archive; opening it after the snooze ends clears it.
        let until = Utc::now() - chrono::TimeDelta::minutes(1);
        let snoozed = update_triage(&db, second, TriageChange::Snooze(Some(until))).await?;
        assert!(snoozed.archived_at.is_none());
        assert_eq!(snoozed.snoozed_until, Some(timestamp(until)));
        let seen = update_triage(&db, second, TriageChange::Seen(true)).await?;
        assert!(seen.snoozed_until.is_none());
        assert_eq!(seen.seen_at, Some(timestamp(later.updated_at)));
        assert!(update_triage(&db, second, TriageChange::Seen(false)).await?.seen_at.is_none());

        let pinned = update_triage(&db, second, TriageChange::Pin(true)).await?;
        let again = update_triage(&db, second, TriageChange::Pin(true)).await?;
        assert!(pinned.pinned_at.is_some());
        assert_eq!(pinned.pinned_at, again.pinned_at);
        assert!(update_triage(&db, second, TriageChange::Pin(false)).await?.pinned_at.is_none());
        assert!(update_triage(&db, 9999, TriageChange::Pin(true)).await.is_err());

        db.close().await;
        std::fs::remove_file(path)?;
        Ok(())
    }

    async fn etag_of(db: &SqlitePool, repo_id: i64, stream: &str) -> Result<Option<String>> {
        Ok(sqlx::query_scalar(
            "SELECT etag FROM repository_etags WHERE repository_id = ? AND stream = ?",
        )
        .bind(repo_id)
        .bind(stream)
        .fetch_optional(db)
        .await?)
    }

    #[tokio::test]
    async fn etags_are_removed_with_their_repository() -> Result<()> {
        let path =
            std::env::temp_dir().join(format!("gitdeck-etags-{}.sqlite3", uuid::Uuid::new_v4()));
        let db = open(&path).await?;
        let repo = test_repo(&db).await?;
        sqlx::query(
            "INSERT INTO repository_etags (repository_id, stream, etag) VALUES (?, 'issues', 'x')",
        )
        .bind(repo.id)
        .execute(&db)
        .await?;
        sqlx::query("DELETE FROM repositories WHERE id = ?")
            .bind(repo.id)
            .execute(&db)
            .await?;
        let left: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM repository_etags")
            .fetch_one(&db)
            .await?;
        assert_eq!(left, 0);
        db.close().await;
        std::fs::remove_file(path)?;
        Ok(())
    }

    #[tokio::test]
    async fn incremental_sync_sends_the_saved_etag_and_keeps_it_when_a_save_fails() -> Result<()> {
        let path = std::env::temp_dir()
            .join(format!("gitdeck-etag-sync-{}.sqlite3", uuid::Uuid::new_v4()));
        let db = open(&path).await?;
        let repo = test_repo(&db).await?;
        let sent = |provider: &PageFixture| provider.etags.lock().unwrap().clone();
        let tag = |value: &str| Some(value.to_owned());

        // The first sync sends and stores no ETag.
        let first = fixture(vec![
            (1, false, remote(vec![test_item("issue", 1)], false, Some("i1"))),
            (1, true, remote(vec![], false, Some("p1"))),
        ]);
        sync_repository(&db, &repo, &first, None, false).await?;
        assert_eq!(sent(&first), vec![None, None]);
        assert_eq!(etag_of(&db, repo.id, "issues").await?, None);

        // An incremental sync stores the first page's ETag of each stream.
        let repo = repository(&db, repo.id).await?;
        let second = fixture(vec![
            (1, false, remote(vec![], false, Some("i2"))),
            (1, true, remote(vec![test_item("pull_request", 2)], false, Some("p2"))),
        ]);
        sync_repository(&db, &repo, &second, None, false).await?;
        assert_eq!(sent(&second), vec![None, None]);
        assert_eq!(etag_of(&db, repo.id, "pull_requests").await?, tag("p2"));

        // The next one sends them; 304 changes no item and still counts as synced.
        let repo = repository(&db, repo.id).await?;
        let before = dashboard(&db).await?.items;
        let third = fixture(vec![
            (1, false, remote(vec![], false, Some("i2"))),
            (1, true, remote(vec![], false, Some("p2"))),
        ]);
        sync_repository(&db, &repo, &third, None, false).await?;
        assert_eq!(sent(&third), vec![tag("i2"), tag("p2")]);
        let after = dashboard(&db).await?.items;
        assert_eq!(
            after.iter().map(|item| (item.id, &item.updated_at)).collect::<Vec<_>>(),
            before.iter().map(|item| (item.id, &item.updated_at)).collect::<Vec<_>>()
        );
        let synced = repository(&db, repo.id).await?;
        assert!(synced.last_synced_at > repo.last_synced_at);

        // A page that cannot be saved leaves the old ETag.
        sqlx::query(
            "CREATE TRIGGER fail_items BEFORE INSERT ON work_items
             BEGIN SELECT RAISE(ABORT, 'disk full'); END",
        )
        .execute(&db)
        .await?;
        let failing = fixture(vec![(
            1,
            false,
            remote(vec![test_item("issue", 9)], false, Some("i4")),
        )]);
        assert!(sync_repository(&db, &synced, &failing, None, false)
            .await
            .is_err());
        assert_eq!(etag_of(&db, repo.id, "issues").await?, tag("i2"));
        db.close().await;
        std::fs::remove_file(path)?;
        Ok(())
    }

    #[tokio::test]
    async fn filter_metadata_backfill_resumes_without_marking_new_items_seen() -> Result<()> {
        let path = std::env::temp_dir().join(format!("gitdeck-filter-backfill-{}.sqlite3", uuid::Uuid::new_v4()));
        let db = open(&path).await?;
        let repo = test_repo(&db).await?;
        let mut old = test_item("issue", 1);
        let original = vec![
            (1, false, remote(vec![test_item("issue", 1)], false, None)),
            (1, true, remote(vec![], false, None)),
        ];
        sync_repository(&db, &repo, &fixture(original), None, false).await?;
        let repo = repository(&db, repo.id).await?;
        let before = dashboard(&db).await?;
        sqlx::query("INSERT INTO repository_sync_progress (repository_id, started_at, issue_page, pull_page, filter_backfill)
                     VALUES (?, ?, 1, 1, 1)")
            .bind(repo.id).bind(timestamp(Utc::now())).execute(&db).await?;
        old.filter_metadata = Some(crate::model::WorkItemFilterMetadata {
            created_at: Some("2026-01-01T00:00:00.000Z".into()),
            closed_at: None, merged_at: None, milestone: Some("Release 1".into()), issue_type: None,
            head_ref: None, locked: Some(false), state_reason: None,
        });
        old.updated_at = DateTime::parse_from_rfc3339(&before.items[0].updated_at)?.with_timezone(&Utc);
        let mut first_page = fixture(vec![(1, false, remote(vec![old], true, Some("bootstrap")))]);
        first_page.reserve_after = Some(1);
        assert!(sync_repository(&db, &repo, &first_page, None, true).await.is_err());
        assert_eq!(*first_page.incremental.lock().unwrap(), [false]);
        assert_eq!(etag_of(&db, repo.id, "issues").await?, None);
        let after = fixture(vec![
            (2, false, remote(vec![test_item("issue", 2)], false, None)),
            (1, true, remote(vec![], false, None)),
        ]);
        sync_repository(&db, &repo, &after, None, false).await?;
        assert_eq!(*after.incremental.lock().unwrap(), [false, false]);
        let after = dashboard(&db).await?;
        assert_eq!(after.triage.len(), 1);
        assert_eq!(after.triage[0].item_id, before.triage[0].item_id);
        assert_eq!(after.triage[0].seen_at, before.triage[0].seen_at);
        let saved = after.items.iter().find(|item| item.number == 1).unwrap();
        assert_eq!(saved.updated_at, before.items[0].updated_at);
        assert_eq!(saved.filter_metadata.as_ref().and_then(|meta| meta.milestone.as_deref()), Some("Release 1"));
        db.close().await;
        std::fs::remove_file(path)?;
        Ok(())
    }

    #[tokio::test]
    async fn background_sync_holds_back_for_the_quota_and_user_sync_does_not() -> Result<()> {
        let path =
            std::env::temp_dir().join(format!("gitdeck-quota-{}.sqlite3", uuid::Uuid::new_v4()));
        let db = open(&path).await?;
        let repo = test_repo(&db).await?;
        let reserved = |result: Result<()>| {
            result.is_err_and(|error| error.is::<crate::github::QuotaReserved>())
        };

        // Low quota before any request: nothing is asked.
        let mut provider = fixture(vec![]);
        provider.reserve_after = Some(0);
        assert!(reserved(sync_repository(&db, &repo, &provider, None, true).await));

        // Quota runs low after a page: that page stays, and no retry time or error is written.
        provider.reserve_after = Some(1);
        provider.replies.lock().unwrap().extend([
            (1, false, remote(vec![test_item("issue", 1)], true, None)),
            (2, false, remote(vec![test_item("issue", 3)], false, None)),
            (1, true, remote(vec![test_item("pull_request", 2)], false, None)),
        ]);
        assert!(reserved(sync_repository(&db, &repo, &provider, None, true).await));
        assert_eq!(dashboard(&db).await?.items.len(), 1);
        let progress = sync_progress(&db, repo.id).await?;
        assert_eq!((progress.issue_page, progress.pull_page), (Some(2), Some(1)));
        assert!(progress.retry_at.is_none());
        let paused = repository(&db, repo.id).await?;
        assert!(paused.sync_error.is_none() && paused.last_synced_at.is_none());

        // A sync the user asked for runs through.
        sync_repository(&db, &repo, &provider, None, false).await?;
        assert!(provider.replies.lock().unwrap().is_empty());
        assert_eq!(dashboard(&db).await?.items.len(), 3);
        assert!(repository(&db, repo.id).await?.last_synced_at.is_some());
        db.close().await;
        std::fs::remove_file(path)?;
        Ok(())
    }

    #[tokio::test]
    async fn pull_statuses_are_saved_on_every_sync_without_touching_updated_at() -> Result<()> {
        let path =
            std::env::temp_dir().join(format!("gitdeck-pull-status-{}.sqlite3", uuid::Uuid::new_v4()));
        let db = open(&path).await?;
        let repo = test_repo(&db).await?;
        let calls = |provider: &PageFixture| provider.status_calls.load(std::sync::atomic::Ordering::Relaxed);
        let status = |decision: &str, checks: &'static str| {
            Some(vec![PullStatus {
                number: 2,
                review_decision: Some(decision.into()),
                checks: Some(checks),
                requested_reviewers: vec!["ann".into()],
            }])
        };
        let pages = |pull: Vec<RemoteItem>| {
            vec![(1, false, remote(vec![], false, None)), (1, true, remote(pull, false, None))]
        };
        let pull = |db: SqlitePool| async move {
            anyhow::Ok(dashboard(&db).await?.items.into_iter().find(|item| item.number == 2).unwrap())
        };

        // An issue with the same number is not a pull request and stays as it is.
        upsert_items(&mut *db.acquire().await?, repo.id, &[test_item("issue", 2)]).await?;
        let mut remote_pull = test_item("pull_request", 2);
        remote_pull.requested_reviewers = vec!["bob".into()];
        let mut provider = fixture(pages(vec![remote_pull]));
        provider.statuses = status("CHANGES_REQUESTED", "failure");

        // Without a token the query is not sent, and the reviewers come from the page.
        sync_repository(&db, &repo, &provider, None, false).await?;
        assert_eq!(calls(&provider), 0);
        let before = pull(db.clone()).await?;
        assert_eq!(before.requested_reviewers, vec!["bob"]);
        assert_eq!((before.review_decision.as_deref(), before.checks.as_deref()), (None, None));

        // With one it runs although no page brought anything, and updated_at stays.
        let repo = repository(&db, repo.id).await?;
        provider.replies.lock().unwrap().extend(pages(vec![]));
        sync_repository(&db, &repo, &provider, Some("token"), false).await?;
        assert_eq!(calls(&provider), 1);
        let saved = pull(db.clone()).await?;
        assert_eq!(
            (saved.review_decision.as_deref(), saved.checks.as_deref()),
            (Some("CHANGES_REQUESTED"), Some("failure"))
        );
        assert_eq!(saved.requested_reviewers, vec!["ann"]);
        assert_eq!(saved.updated_at, before.updated_at);
        let issue = dashboard(&db).await?.items.into_iter().find(|item| item.kind == "issue").unwrap();
        assert!(issue.review_decision.is_none() && issue.requested_reviewers.is_empty());

        // A page that brings the pull request again keeps its review decision and checks.
        let mut newer = test_item("pull_request", 2);
        newer.updated_at = Utc::now() + chrono::TimeDelta::minutes(5);
        upsert_items(&mut *db.acquire().await?, repo.id, &[newer]).await?;
        let kept = pull(db.clone()).await?;
        assert!(kept.updated_at > saved.updated_at);
        assert_eq!(
            (kept.review_decision.as_deref(), kept.checks.as_deref()),
            (Some("CHANGES_REQUESTED"), Some("failure"))
        );

        // A background sync whose quota ran low after its pages does not send the query; the user's sync does.
        provider.statuses = status("APPROVED", "success");
        provider.reserve_after = Some(provider.etags.lock().unwrap().len() + 2);
        provider.replies.lock().unwrap().extend(pages(vec![]));
        sync_repository(&db, &repo, &provider, Some("token"), true).await?;
        assert_eq!(calls(&provider), 1);
        provider.replies.lock().unwrap().extend(pages(vec![]));
        sync_repository(&db, &repo, &provider, Some("token"), false).await?;
        assert_eq!(calls(&provider), 2);

        // A failed query leaves the saved state, and the sync still succeeds.
        provider.reserve_after = None;
        provider.statuses = None;
        provider.replies.lock().unwrap().extend(pages(vec![]));
        let synced_before = repository(&db, repo.id).await?.last_synced_at;
        sync_repository(&db, &repo, &provider, Some("token"), false).await?;
        assert_eq!(calls(&provider), 3);
        let after = repository(&db, repo.id).await?;
        assert!(after.sync_error.is_none() && after.last_synced_at > synced_before);
        assert_eq!(pull(db.clone()).await?.review_decision.as_deref(), Some("APPROVED"));
        db.close().await;
        std::fs::remove_file(path)?;
        Ok(())
    }
}
