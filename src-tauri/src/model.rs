use serde::{Deserialize, Serialize};
use sqlx::FromRow;

#[derive(Clone, Debug, FromRow, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Repository {
    pub id: i64,
    pub provider: String,
    pub host: String,
    pub slug: String,
    pub web_url: String,
    pub default_branch: String,
    pub checkout_path: Option<String>,
    pub has_token: bool,
    pub last_synced_at: Option<String>,
    pub sync_error: Option<String>,
}

#[derive(Clone, Debug, FromRow, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkItem {
    pub id: i64,
    pub repository_id: i64,
    pub kind: String,
    pub number: i64,
    pub title: String,
    pub body: String,
    pub state: String,
    pub author: Option<String>,
    #[sqlx(json)]
    pub labels: Vec<String>,
    #[sqlx(json)]
    pub assignees: Vec<String>,
    pub url: String,
    pub updated_at: String,
    pub base_ref: Option<String>,
    pub base_sha: Option<String>,
    pub head_sha: Option<String>,
    /// Logins asked to review a pull request.
    #[sqlx(json)]
    pub requested_reviewers: Vec<String>,
    /// `APPROVED`, `CHANGES_REQUESTED` or `REVIEW_REQUIRED`; None when unknown.
    pub review_decision: Option<String>,
    /// `success`, `failure` or `pending` for a pull request's last commit; None when unknown.
    pub checks: Option<String>,
    #[sqlx(json)]
    pub filter_metadata: Option<WorkItemFilterMetadata>,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkItemFilterMetadata {
    pub created_at: Option<String>,
    pub closed_at: Option<String>,
    pub merged_at: Option<String>,
    pub milestone: Option<String>,
    pub issue_type: Option<String>,
    pub head_ref: Option<String>,
    pub locked: Option<bool>,
    pub state_reason: Option<String>,
}

#[derive(Clone, Debug, FromRow, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct IntegrationRun {
    pub id: i64,
    pub item_id: i64,
    pub integration_id: String,
    pub action_id: String,
    pub revision: String,
    pub external_id: String,
    pub external_kind: String,
    pub external_url: Option<String>,
    pub project_path: String,
    pub created_at: String,
}

#[derive(Clone, Debug, FromRow, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct IntegrationRequest {
    pub item_id: i64,
    pub integration_id: String,
    pub action_id: String,
    pub revision: String,
    pub request_id: String,
    #[serde(skip)]
    pub project_path: String,
    #[sqlx(json)]
    #[serde(skip)]
    pub payload: serde_json::Value,
}

/// Local inbox state of a work item: pinned, archived, snoozed and read.
#[derive(Clone, Debug, FromRow, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ItemTriage {
    pub item_id: i64,
    pub pinned_at: Option<String>,
    pub archived_at: Option<String>,
    pub snoozed_until: Option<String>,
    pub seen_at: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Dashboard {
    pub repositories: Vec<Repository>,
    pub items: Vec<WorkItem>,
    pub runs: Vec<IntegrationRun>,
    pub pending_runs: Vec<IntegrationRequest>,
    pub triage: Vec<ItemTriage>,
    /// Verified GitHub activity on connected issues and pull requests, newest first.
    pub notifications: Vec<NotifiedThread>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, sqlx::Type)]
#[serde(rename_all = "snake_case")]
#[sqlx(rename_all = "snake_case")]
pub enum NotificationEvent {
    Mention,
    CommentMention,
    Assign,
    Unassign,
    ReviewRequested,
    ReviewRequestRemoved,
    Comment,
    ReviewCommented,
    ChangesRequested,
    Approved,
    Merged,
    Closed,
    Reopened,
    ReadyForReview,
    ConvertedToDraft,
}

/// An event from a GitHub issue or pull request timeline.
#[derive(Clone, Debug, FromRow, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NotifiedThread {
    pub event_id: String,
    /// The item's page on GitHub, as `WorkItem::url`.
    pub url: String,
    pub repo: String,
    #[serde(skip_serializing)]
    pub kind: String,
    pub number: i64,
    pub title: String,
    pub event: NotificationEvent,
    pub actor: String,
    /// When the action happened on GitHub.
    pub updated_at: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ActionOption {
    pub integration_id: String,
    pub action_id: String,
    pub revision: Option<String>,
    pub title: String,
    pub disabled_reason: Option<String>,
}

#[derive(serde::Deserialize, Serialize)]
pub struct SessionMessage {
    pub role: String,
    pub text: String,
}

#[derive(Serialize)]
pub struct SessionDetails {
    pub title: String,
    pub status: String,
    pub messages: Vec<SessionMessage>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GitHubCliStatus {
    pub installed: bool,
    pub login: Option<String>,
    pub error: Option<String>,
}
