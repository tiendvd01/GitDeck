//! Issue and pull request details for the preview, read live from GitHub, and the preview's write actions
//! (issue status, ready for review, reviewers, labels, assignees, comments, merge, review, close and reopen).
//! Everything goes through `GraphQl`, so tests use a fake.

use anyhow::{bail, Context, Result};
use async_trait::async_trait;
use reqwest::Url;
use serde::{de::DeserializeOwned, Deserialize, Serialize};
use serde_json::{json, Value};

use crate::github::{parse_slug, GitHub};

/// A GraphQL endpoint: GitHub with a token in the app, a fake in tests.
#[async_trait]
pub trait GraphQl: Send + Sync {
    async fn run(&self, query: &str, variables: Value) -> Result<Value>;
}

pub struct Authed<'a> {
    pub github: &'a GitHub,
    pub token: String,
}

#[async_trait]
impl GraphQl for Authed<'_> {
    async fn run(&self, query: &str, variables: Value) -> Result<Value> {
        self.github.graphql(query, variables, &self.token).await
    }
}

pub(crate) async fn ask<T: DeserializeOwned>(gql: &dyn GraphQl, query: &str, variables: Value) -> Result<T> {
    serde_json::from_value(gql.run(query, variables).await?).context("Unexpected reply from GitHub")
}

/// `owner/repo` and the number of a github.com issue or pull request URL.
pub fn parse_item_url(input: &str) -> Result<(String, i64)> {
    let url = Url::parse(input.trim()).context("Invalid issue or pull request URL")?;
    if url.scheme() != "https" || url.host_str() != Some("github.com") {
        bail!("Only github.com issues and pull requests can be previewed");
    }
    let parts: Vec<_> = url.path().trim_matches('/').split('/').collect();
    match parts.as_slice() {
        [owner, name, "issues" | "pull", number] => {
            let number = number.parse().ok().filter(|n: &i64| *n > 0).context("Invalid issue or pull request number")?;
            Ok((parse_slug(&format!("{owner}/{name}"))?, number))
        }
        _ => bail!("Not an issue or pull request URL"),
    }
}

#[derive(Serialize, Deserialize, Debug, Clone, PartialEq)]
pub struct Label {
    pub id: String,
    pub name: String,
    /// Hex without `#`, as GitHub gives it.
    pub color: String,
}

#[derive(Serialize, Deserialize, Debug, Clone, PartialEq)]
pub struct Person {
    pub id: String,
    pub login: String,
}

#[derive(Serialize, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Reviewer {
    login: String,
    /// APPROVED, CHANGES_REQUESTED, COMMENTED, DISMISSED or PENDING; None while the review is only requested.
    state: Option<String>,
}

#[derive(Serialize, Debug, PartialEq)]
pub struct Check {
    name: String,
    /// success, failure, pending or skipped.
    state: &'static str,
    url: Option<String>,
}

#[derive(Serialize, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FileChange {
    path: String,
    additions: i64,
    deletions: i64,
    change_type: String,
}

#[derive(Serialize, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PullDetails {
    base: String,
    head: String,
    is_draft: bool,
    changed_files: i64,
    additions: i64,
    deletions: i64,
    approved: bool,
    reviewers: Vec<Reviewer>,
    checks: Vec<Check>,
    discussion: Discussion,
    review_threads: ReviewThreads,
    files: Vec<FileChange>,
    /// MERGEABLE, CONFLICTING, or UNKNOWN while GitHub is still working it out.
    mergeable: String,
    /// Those of MERGE, SQUASH and REBASE that the repository allows.
    merge_methods: Vec<&'static str>,
    /// The account has write access to the repository.
    can_merge: bool,
    viewer_did_author: bool,
}

#[derive(Serialize, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Event {
    id: String,
    /// comment, review, commit, closed, reopened, merged, ready, draft, review_requested, labeled, assigned or referenced.
    kind: &'static str,
    actor: Option<String>,
    at: String,
    /// Markdown of a comment or review.
    body: Option<String>,
    /// One line: a commit headline, a label, a reviewer, a review state, a referencing title.
    detail: Option<String>,
    url: Option<String>,
}

#[derive(Serialize, Debug, Default, PartialEq)]
#[serde(rename_all = "camelCase")]
struct Discussion {
    events: Vec<Event>,
    has_older: bool,
}

#[derive(Serialize, Debug, Default, PartialEq)]
#[serde(rename_all = "camelCase")]
struct ReviewThreads {
    threads: Vec<ReviewThread>,
    has_older: bool,
}

#[derive(Serialize, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
struct ReviewThread {
    id: String,
    path: String,
    line: Option<i64>,
    start_line: Option<i64>,
    is_outdated: bool,
    is_resolved: bool,
    diff_hunk: Option<String>,
    comments: Vec<ReviewComment>,
    comment_count: i64,
}

#[derive(Serialize, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
struct ReviewComment {
    id: String,
    actor: Option<String>,
    at: String,
    body: String,
    url: String,
    /// The review the comment was sent with; notifications name the review, not the comment.
    review_id: Option<String>,
}

#[derive(Serialize, Debug, PartialEq)]
pub struct ItemSummary {
    title: String,
    author: Option<String>,
    body: String,
    labels: Vec<Label>,
    assignees: Vec<Person>,
}

#[derive(Serialize, Deserialize, Debug, PartialEq)]
pub struct PlanningStatus {
    id: String,
    name: String,
    category: PlanningStatusCategory,
}

#[derive(Serialize, Deserialize, Debug, PartialEq)]
struct PlanningStatusCategory {
    key: String,
    state: String,
}

#[derive(Serialize, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
struct IssuePlanning {
    status: Option<PlanningStatus>,
    options: Vec<PlanningStatus>,
    can_set_status: bool,
}

#[derive(Serialize, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ItemDetails {
    /// Node id, used by the write actions.
    id: String,
    kind: &'static str,
    repo: String,
    number: i64,
    url: String,
    /// open, closed, merged or draft, as in work items.
    state: String,
    issue_planning: Option<IssuePlanning>,
    created_at: String,
    updated_at: String,
    summary: Option<ItemSummary>,
    comments: i64,
    timeline: Vec<Event>,
    /// The timeline starts later than the item.
    timeline_has_older: bool,
    pull: Option<PullDetails>,
}

// ---- reading ----

const COMMENT: &str = "... on IssueComment { id author { login } createdAt body url }";
const REVIEW: &str = "... on PullRequestReview { id author { login } createdAt submittedAt body state url }";
const PLANNING_STATUS: &str = "id name category { key state }";

const EVENTS: &str = "
  ... on ClosedEvent { id actor { login } createdAt }
  ... on ReopenedEvent { id actor { login } createdAt }
  ... on LabeledEvent { id actor { login } createdAt label { name } }
  ... on AssignedEvent { id actor { login } createdAt assignee { ... on User { login } } }
  ... on CrossReferencedEvent { id actor { login } createdAt source { ... on Issue { title url } ... on PullRequest { title url } } }";

const PULL_EVENTS: &str = "
  ... on PullRequestCommit { id url commit { messageHeadline committedDate author { user { login } name } } }
  ... on MergedEvent { id actor { login } createdAt }
  ... on ReadyForReviewEvent { id actor { login } createdAt }
  ... on ConvertToDraftEvent { id actor { login } createdAt }
  ... on ReviewRequestedEvent { id actor { login } createdAt requestedReviewer { ... on User { login } ... on Team { name } } }";

fn details_query() -> String {
    const SUMMARY: &str = "title author { login } body labels(first: 30) { nodes { id name color } } assignees(first: 20) { nodes { id login } }";
    format!(
        "query($owner: String!, $name: String!, $number: Int!, $includeSummary: Boolean!) {{
      repository(owner: $owner, name: $name) {{ nameWithOwner viewerPermission mergeCommitAllowed squashMergeAllowed rebaseMergeAllowed
        planningStatuses(first: 100) {{ nodes {{ {PLANNING_STATUS} }} }}
        issueOrPullRequest(number: $number) {{
        __typename
        ... on Issue @include(if: $includeSummary) {{ {SUMMARY} }}
        ... on PullRequest @include(if: $includeSummary) {{ {SUMMARY} }}
        ... on Issue {{ id number url state createdAt updatedAt comments {{ totalCount }}
          status {{ {PLANNING_STATUS} }} viewerCanSetStatus
          timelineItems(last: 100, itemTypes: [ISSUE_COMMENT, CLOSED_EVENT, REOPENED_EVENT, LABELED_EVENT, ASSIGNED_EVENT, CROSS_REFERENCED_EVENT]) {{ nodes {{ __typename {COMMENT} {EVENTS} }} pageInfo {{ hasPreviousPage }} }} }}
        ... on PullRequest {{ id number url state isDraft createdAt updatedAt comments {{ totalCount }}
          baseRefName headRefName changedFiles additions deletions mergeable viewerDidAuthor reviewDecision mergedAt
          reviewRequests(first: 20) {{ nodes {{ requestedReviewer {{ ... on User {{ login }} ... on Team {{ name }} }} }} }}
          latestReviews(first: 20) {{ nodes {{ author {{ login }} state }} }}
          latestOpinionatedReviews(first: 100) {{ nodes {{ state }} }}
          statusCheckRollup {{ contexts(first: 100) {{ nodes {{ __typename
            ... on CheckRun {{ name status conclusion detailsUrl }}
            ... on StatusContext {{ context state targetUrl }} }} }} }}
          files(first: 100) {{ nodes {{ path additions deletions changeType }} }}
          discussion: timelineItems(last: 60, itemTypes: [ISSUE_COMMENT, PULL_REQUEST_REVIEW]) {{
            nodes {{ __typename {COMMENT} {REVIEW} }} pageInfo {{ hasPreviousPage }} }}
          reviewThreads(last: 60) {{
            nodes {{ id path line startLine originalLine originalStartLine isOutdated isResolved
              comments(first: 20) {{ totalCount nodes {{ id author {{ login }} createdAt body url diffHunk pullRequestReview {{ id }} }} }}
            }}
            pageInfo {{ hasPreviousPage }}
          }}
          timelineItems(last: 100, itemTypes: [ISSUE_COMMENT, CLOSED_EVENT, REOPENED_EVENT, LABELED_EVENT, ASSIGNED_EVENT, CROSS_REFERENCED_EVENT,
            PULL_REQUEST_REVIEW, PULL_REQUEST_COMMIT, MERGED_EVENT, READY_FOR_REVIEW_EVENT, CONVERT_TO_DRAFT_EVENT, REVIEW_REQUESTED_EVENT]) {{ nodes {{ __typename {COMMENT} {REVIEW} {EVENTS} {PULL_EVENTS} }} pageInfo {{ hasPreviousPage }} }} }}
      }} }} }}"
    )
}

#[derive(Deserialize)]
struct Nodes<T> {
    #[serde(default = "Vec::new")]
    nodes: Vec<Option<T>>,
}

impl<T> Nodes<T> {
    fn list(self) -> Vec<T> {
        self.nodes.into_iter().flatten().collect()
    }
}

#[derive(Deserialize)]
struct Login {
    login: String,
}

#[derive(Deserialize)]
struct Count {
    #[serde(rename = "totalCount")]
    total_count: i64,
}

/// A user or a team; teams show by name.
#[derive(Deserialize)]
struct Who {
    login: Option<String>,
    name: Option<String>,
}

impl Who {
    fn name(self) -> Option<String> {
        self.login.or(self.name)
    }
}

#[derive(Deserialize)]
struct Titled {
    title: Option<String>,
    url: Option<String>,
}

#[derive(Deserialize)]
struct LabelName {
    name: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct CommitInfo {
    message_headline: String,
    committed_date: String,
    author: Option<CommitAuthor>,
}

#[derive(Deserialize)]
struct CommitAuthor {
    user: Option<Login>,
    name: Option<String>,
}

#[derive(Deserialize)]
#[serde(tag = "__typename")]
enum RawEvent {
    IssueComment { id: String, author: Option<Login>, #[serde(rename = "createdAt")] created_at: String, body: String, url: String },
    PullRequestReview { id: String, author: Option<Login>, #[serde(rename = "createdAt")] created_at: String,
        #[serde(rename = "submittedAt")] submitted_at: Option<String>, body: String, state: String, url: String },
    PullRequestCommit { id: String, url: String, commit: CommitInfo },
    ClosedEvent { id: String, actor: Option<Login>, #[serde(rename = "createdAt")] created_at: String },
    ReopenedEvent { id: String, actor: Option<Login>, #[serde(rename = "createdAt")] created_at: String },
    MergedEvent { id: String, actor: Option<Login>, #[serde(rename = "createdAt")] created_at: String },
    ReadyForReviewEvent { id: String, actor: Option<Login>, #[serde(rename = "createdAt")] created_at: String },
    ConvertToDraftEvent { id: String, actor: Option<Login>, #[serde(rename = "createdAt")] created_at: String },
    ReviewRequestedEvent { id: String, actor: Option<Login>, #[serde(rename = "createdAt")] created_at: String, #[serde(rename = "requestedReviewer")] requested_reviewer: Option<Who> },
    LabeledEvent { id: String, actor: Option<Login>, #[serde(rename = "createdAt")] created_at: String, label: LabelName },
    AssignedEvent { id: String, actor: Option<Login>, #[serde(rename = "createdAt")] created_at: String, assignee: Option<Who> },
    CrossReferencedEvent { id: String, actor: Option<Login>, #[serde(rename = "createdAt")] created_at: String, source: Titled },
    #[serde(other)]
    Other,
}

fn login(who: Option<Login>) -> Option<String> {
    who.map(|who| who.login)
}

impl RawEvent {
    fn event(self) -> Option<Event> {
        let plain = |id, kind, actor, at| Event { id, kind, actor: login(actor), at, body: None, detail: None, url: None };
        Some(match self {
            Self::IssueComment { id, author, created_at, body, url } => Event { body: Some(body), url: Some(url), ..plain(id, "comment", author, created_at) },
            Self::PullRequestReview { id, author, created_at, submitted_at, body, state, url } => Event {
                body: Some(body).filter(|body| !body.trim().is_empty()),
                detail: Some(state),
                url: Some(url),
                ..plain(id, "review", author, submitted_at.unwrap_or(created_at))
            },
            Self::PullRequestCommit { id, url, commit } => Event {
                id,
                kind: "commit",
                actor: commit.author.and_then(|author| login(author.user).or(author.name)),
                at: commit.committed_date,
                body: None,
                detail: Some(commit.message_headline),
                url: Some(url),
            },
            Self::ClosedEvent { id, actor, created_at } => plain(id, "closed", actor, created_at),
            Self::ReopenedEvent { id, actor, created_at } => plain(id, "reopened", actor, created_at),
            Self::MergedEvent { id, actor, created_at } => plain(id, "merged", actor, created_at),
            Self::ReadyForReviewEvent { id, actor, created_at } => plain(id, "ready", actor, created_at),
            Self::ConvertToDraftEvent { id, actor, created_at } => plain(id, "draft", actor, created_at),
            Self::ReviewRequestedEvent { id, actor, created_at, requested_reviewer } => Event {
                detail: requested_reviewer.and_then(Who::name),
                ..plain(id, "review_requested", actor, created_at)
            },
            Self::LabeledEvent { id, actor, created_at, label } => Event { detail: Some(label.name), ..plain(id, "labeled", actor, created_at) },
            Self::AssignedEvent { id, actor, created_at, assignee } => Event { detail: assignee.and_then(Who::name), ..plain(id, "assigned", actor, created_at) },
            Self::CrossReferencedEvent { id, actor, created_at, source } => Event {
                detail: source.title,
                url: source.url,
                ..plain(id, "referenced", actor, created_at)
            },
            Self::Other => return None,
        })
    }
}

#[derive(Deserialize)]
#[serde(tag = "__typename")]
enum RawContext {
    CheckRun { name: String, status: String, conclusion: Option<String>, #[serde(rename = "detailsUrl")] details_url: Option<String> },
    StatusContext { context: String, state: String, #[serde(rename = "targetUrl")] target_url: Option<String> },
}

impl RawContext {
    fn check(self) -> Check {
        match self {
            Self::CheckRun { name, status, conclusion, details_url } => Check {
                name,
                state: match (status.as_str(), conclusion.as_deref()) {
                    (s, _) if s != "COMPLETED" => "pending",
                    (_, Some("SUCCESS")) => "success",
                    (_, Some("NEUTRAL" | "SKIPPED")) => "skipped",
                    _ => "failure", // FAILURE, TIMED_OUT, CANCELLED, ACTION_REQUIRED, STARTUP_FAILURE, STALE
                },
                url: details_url,
            },
            Self::StatusContext { context, state, target_url } => Check {
                name: context,
                state: match state.as_str() {
                    "SUCCESS" => "success",
                    "PENDING" | "EXPECTED" => "pending",
                    _ => "failure",
                },
                url: target_url,
            },
        }
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RawFile {
    path: String,
    additions: i64,
    deletions: i64,
    change_type: String,
}

#[derive(Deserialize)]
struct RawReview {
    author: Option<Login>,
    state: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RawRequest {
    requested_reviewer: Option<Who>,
}

#[derive(Deserialize)]
struct Rollup {
    contexts: Nodes<RawContext>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RawDiscussion {
    #[serde(flatten)]
    events: Nodes<RawEvent>,
    page_info: DiscussionPageInfo,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct DiscussionPageInfo {
    has_previous_page: bool,
}

impl RawDiscussion {
    fn details(self) -> Discussion {
        Discussion {
            events: self.events.list().into_iter().filter_map(RawEvent::event).collect(),
            has_older: self.page_info.has_previous_page,
        }
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RawReviewThreads {
    #[serde(flatten)]
    threads: Nodes<RawReviewThread>,
    page_info: DiscussionPageInfo,
}

impl RawReviewThreads {
    fn details(self) -> ReviewThreads {
        ReviewThreads {
            threads: self.threads.list().into_iter().filter_map(RawReviewThread::details).collect(),
            has_older: self.page_info.has_previous_page,
        }
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RawReviewThread {
    id: String,
    path: String,
    line: Option<i64>,
    start_line: Option<i64>,
    original_line: Option<i64>,
    original_start_line: Option<i64>,
    is_outdated: bool,
    is_resolved: bool,
    comments: RawReviewComments,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RawReviewComments {
    #[serde(flatten)]
    entries: Nodes<RawReviewComment>,
    total_count: i64,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RawReviewComment {
    id: String,
    author: Option<Login>,
    created_at: String,
    body: String,
    url: String,
    diff_hunk: String,
    pull_request_review: Option<ReviewRef>,
}

#[derive(Deserialize)]
struct ReviewRef {
    id: String,
}

impl RawReviewThread {
    fn details(self) -> Option<ReviewThread> {
        let mut comments = self.comments.entries.list();
        let diff_hunk = std::mem::take(&mut comments.first_mut()?.diff_hunk);
        // An outdated thread can outlive the line it was attached to.
        let (start_line, line) = if self.is_outdated || self.line.is_none() {
            (self.original_start_line, self.original_line)
        } else {
            (self.start_line, self.line)
        };
        Some(ReviewThread {
            id: self.id,
            path: self.path,
            line,
            start_line,
            is_outdated: self.is_outdated,
            is_resolved: self.is_resolved,
            diff_hunk: (!diff_hunk.is_empty()).then_some(diff_hunk),
            comments: comments.into_iter().map(|comment| ReviewComment {
                id: comment.id,
                actor: login(comment.author),
                at: comment.created_at,
                body: comment.body,
                url: comment.url,
                review_id: comment.pull_request_review.map(|review| review.id),
            }).collect(),
            comment_count: self.comments.total_count,
        })
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RawItem {
    #[serde(rename = "__typename")]
    typename: String,
    id: String,
    number: i64,
    title: Option<String>,
    url: String,
    state: String,
    status: Option<PlanningStatus>,
    #[serde(default)]
    viewer_can_set_status: bool,
    #[serde(default)]
    is_draft: bool,
    author: Option<Login>,
    created_at: String,
    updated_at: String,
    merged_at: Option<String>,
    body: Option<String>,
    labels: Option<Nodes<Label>>,
    assignees: Option<Nodes<Person>>,
    comments: Count,
    timeline_items: RawDiscussion,
    discussion: Option<RawDiscussion>,
    review_threads: Option<RawReviewThreads>,
    base_ref_name: Option<String>,
    head_ref_name: Option<String>,
    #[serde(default)]
    changed_files: i64,
    #[serde(default)]
    additions: i64,
    #[serde(default)]
    deletions: i64,
    review_decision: Option<String>,
    review_requests: Option<Nodes<RawRequest>>,
    latest_reviews: Option<Nodes<RawReview>>,
    latest_opinionated_reviews: Option<Nodes<RawReview>>,
    status_check_rollup: Option<Rollup>,
    files: Option<Nodes<RawFile>>,
    mergeable: Option<String>,
    #[serde(default)]
    viewer_did_author: bool,
}

impl RawItem {
    fn details(self, repo: String, can_merge: bool, merge_methods: Vec<&'static str>, options: Vec<PlanningStatus>) -> ItemDetails {
        let pull = self.typename == "PullRequest";
        let state = match self.state.as_str() {
            "OPEN" if self.is_draft => "draft".to_owned(),
            other => other.to_ascii_lowercase(),
        };
        // Latest review per person, then requested reviewers who have not reviewed yet.
        let mut reviewers: Vec<Reviewer> = self
            .latest_reviews
            .map(Nodes::list)
            .unwrap_or_default()
            .into_iter()
            .filter_map(|review| Some(Reviewer { login: review.author?.login, state: Some(review.state) }))
            .collect();
        for name in self.review_requests.map(Nodes::list).unwrap_or_default().into_iter().filter_map(|request| request.requested_reviewer?.name()) {
            if !reviewers.iter().any(|reviewer| reviewer.login == name) {
                reviewers.push(Reviewer { login: name, state: None });
            }
        }
        // GitHub can omit the decision even when reviews have been submitted.
        let approved = match self.review_decision.as_deref() {
            Some(decision) => decision == "APPROVED",
            None => self.latest_opinionated_reviews.is_some_and(|reviews| {
                reviews.nodes.iter().flatten().any(|review| review.state == "APPROVED")
                    && !reviews.nodes.iter().flatten().any(|review| review.state == "CHANGES_REQUESTED")
            }),
        };
        ItemDetails {
            id: self.id,
            kind: if pull { "pull_request" } else { "issue" },
            repo,
            number: self.number,
            url: self.url,
            state,
            issue_planning: (!pull).then_some(IssuePlanning { status: self.status, options, can_set_status: self.viewer_can_set_status }),
            created_at: self.created_at,
            updated_at: self.updated_at,
            summary: self.title.map(|title| ItemSummary {
                title,
                author: login(self.author),
                body: self.body.unwrap_or_default(),
                labels: self.labels.map(Nodes::list).unwrap_or_default(),
                assignees: self.assignees.map(Nodes::list).unwrap_or_default(),
            }),
            comments: self.comments.total_count,
            timeline_has_older: self.timeline_items.page_info.has_previous_page,
            timeline: self.timeline_items.events.list().into_iter().filter_map(RawEvent::event).filter(|event| {
                event.kind != "closed" || self.merged_at.as_ref().is_none_or(|merged_at| event.at < *merged_at)
            }).collect(),
            pull: pull.then(|| PullDetails {
                base: self.base_ref_name.unwrap_or_default(),
                head: self.head_ref_name.unwrap_or_default(),
                is_draft: self.is_draft,
                changed_files: self.changed_files,
                additions: self.additions,
                deletions: self.deletions,
                approved,
                reviewers,
                checks: self.status_check_rollup.map(|rollup| rollup.contexts.list().into_iter().map(RawContext::check).collect()).unwrap_or_default(),
                discussion: self.discussion.map(RawDiscussion::details).unwrap_or_default(),
                review_threads: self.review_threads.map(RawReviewThreads::details).unwrap_or_default(),
                files: self
                    .files
                    .map(Nodes::list)
                    .unwrap_or_default()
                    .into_iter()
                    .map(|file| FileChange { path: file.path, additions: file.additions, deletions: file.deletions, change_type: file.change_type.to_ascii_lowercase() })
                    .collect(),
                mergeable: self.mergeable.unwrap_or_else(|| "UNKNOWN".to_owned()),
                merge_methods,
                can_merge,
                viewer_did_author: self.viewer_did_author,
            }),
        }
    }
}

fn split(slug: &str) -> (&str, &str) {
    slug.split_once('/').unwrap_or((slug, ""))
}

/// The fields the preview needs beyond a synced issue or pull request, plus its summary when newer.
pub async fn item(gql: &dyn GraphQl, url: &str, synced_updated_at: Option<&str>) -> Result<ItemDetails> {
    #[derive(Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct Repo {
        name_with_owner: String,
        viewer_permission: Option<String>,
        #[serde(default)]
        merge_commit_allowed: bool,
        #[serde(default)]
        squash_merge_allowed: bool,
        #[serde(default)]
        rebase_merge_allowed: bool,
        planning_statuses: Option<Nodes<PlanningStatus>>,
        issue_or_pull_request: Option<RawItem>,
    }
    #[derive(Deserialize)]
    struct Reply {
        repository: Option<Repo>,
    }
    let (slug, number) = parse_item_url(url)?;
    let (owner, name) = split(&slug);
    let query = details_query();
    let read = |include_summary| ask::<Reply>(gql, &query, json!({
        "owner": owner, "name": name, "number": number, "includeSummary": include_summary,
    }));
    let synced_at = synced_updated_at.and_then(|value| chrono::DateTime::parse_from_rfc3339(value).ok());
    let mut reply = read(synced_at.is_none()).await?;
    if let (Some(synced_at), Some(raw)) = (synced_at, reply.repository.as_ref().and_then(|repo| repo.issue_or_pull_request.as_ref())) {
        if chrono::DateTime::parse_from_rfc3339(&raw.updated_at).map_or(true, |remote_at| remote_at > synced_at) {
            reply = read(true).await?;
        }
    }
    let repo = reply.repository.context("GitHub could not find the repository, or this account cannot open it.")?;
    let raw = repo.issue_or_pull_request.with_context(|| format!("GitHub could not find #{number} in {slug}."))?;
    let allowed = [repo.merge_commit_allowed, repo.squash_merge_allowed, repo.rebase_merge_allowed];
    let merge_methods = MERGE_METHODS.into_iter().zip(allowed).filter_map(|(method, allowed)| allowed.then_some(method)).collect();
    let can_merge = matches!(repo.viewer_permission.as_deref(), Some("ADMIN" | "MAINTAIN" | "WRITE"));
    Ok(raw.details(repo.name_with_owner, can_merge, merge_methods, repo.planning_statuses.map(Nodes::list).unwrap_or_default()))
}

/// Labels of a repository whose name contains `search`, for the label picker.
pub async fn labels(gql: &dyn GraphQl, repo: &str, search: &str) -> Result<Vec<Label>> {
    #[derive(Deserialize)]
    struct Repo {
        labels: Option<Nodes<Label>>,
    }
    #[derive(Deserialize)]
    struct Reply {
        repository: Option<Repo>,
    }
    let slug = parse_slug(repo)?;
    let (owner, name) = split(&slug);
    let reply: Reply = ask(
        gql,
        "query($owner: String!, $name: String!, $search: String) { repository(owner: $owner, name: $name) { labels(first: 100, query: $search) { nodes { id name color } } } }",
        json!({ "owner": owner, "name": name, "search": search.trim() }),
    )
    .await?;
    Ok(reply.repository.and_then(|repo| repo.labels).map(Nodes::list).unwrap_or_default())
}

/// People who can be assigned in a repository (also the reviewers GitHub offers), for the people pickers.
pub async fn people(gql: &dyn GraphQl, repo: &str, search: &str) -> Result<Vec<Person>> {
    #[derive(Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct Repo {
        assignable_users: Option<Nodes<Person>>,
    }
    #[derive(Deserialize)]
    struct Reply {
        repository: Option<Repo>,
    }
    let slug = parse_slug(repo)?;
    let (owner, name) = split(&slug);
    let reply: Reply = ask(
        gql,
        "query($owner: String!, $name: String!, $search: String) { repository(owner: $owner, name: $name) { assignableUsers(first: 50, query: $search) { nodes { id login } } } }",
        json!({ "owner": owner, "name": name, "search": search.trim() }),
    )
    .await?;
    Ok(reply.repository.and_then(|repo| repo.assignable_users).map(Nodes::list).unwrap_or_default())
}

// ---- writing ----

/// Node ids come back from the webview, so they are checked before they reach GitHub.
pub(crate) fn node_id(id: &str) -> Result<&str> {
    let id = id.trim();
    if id.is_empty() || id.len() > 100 || !id.bytes().all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'_' | b'-' | b'=')) {
        bail!("Invalid GitHub id");
    }
    Ok(id)
}

pub async fn mark_ready(gql: &dyn GraphQl, pull_id: &str) -> Result<()> {
    gql.run(
        "mutation($id: ID!) { markPullRequestReadyForReview(input: { pullRequestId: $id }) { clientMutationId } }",
        json!({ "id": node_id(pull_id)? }),
    )
    .await?;
    Ok(())
}

pub async fn request_reviewer(gql: &dyn GraphQl, pull_id: &str, user_id: &str) -> Result<()> {
    #[derive(Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct Reply {
        request_reviews: Option<Payload>,
    }
    #[derive(Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct Payload {
        pull_request: Option<PullRequest>,
    }
    #[derive(Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct PullRequest {
        review_requests: Option<Nodes<ReviewRequest>>,
    }
    #[derive(Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct ReviewRequest {
        requested_reviewer: Option<ReviewerId>,
    }
    #[derive(Deserialize)]
    struct ReviewerId {
        id: Option<String>,
    }

    let user_id = node_id(user_id)?;
    // union keeps the reviewers already requested.
    let reply: Reply = ask(
        gql,
        "mutation($id: ID!, $users: [ID!]) {
            requestReviews(input: { pullRequestId: $id, userIds: $users, union: true }) {
                pullRequest { reviewRequests(first: 100) { nodes { requestedReviewer { ... on User { id } } } } }
            }
        }",
        json!({ "id": node_id(pull_id)?, "users": [user_id] }),
    )
    .await?;
    let requests = reply.request_reviews
        .and_then(|payload| payload.pull_request)
        .and_then(|pull| pull.review_requests)
        .map(Nodes::list)
        .unwrap_or_default();
    if !requests.into_iter().any(|request| request.requested_reviewer.and_then(|reviewer| reviewer.id).as_deref() == Some(user_id)) {
        bail!("GitHub did not confirm the review request for this person.");
    }
    Ok(())
}

pub async fn set_label(gql: &dyn GraphQl, item_id: &str, label_id: &str, on: bool) -> Result<()> {
    let query = if on {
        "mutation($id: ID!, $labels: [ID!]!) { addLabelsToLabelable(input: { labelableId: $id, labelIds: $labels }) { clientMutationId } }"
    } else {
        "mutation($id: ID!, $labels: [ID!]!) { removeLabelsFromLabelable(input: { labelableId: $id, labelIds: $labels }) { clientMutationId } }"
    };
    gql.run(query, json!({ "id": node_id(item_id)?, "labels": [node_id(label_id)?] })).await?;
    Ok(())
}

pub async fn set_assignee(gql: &dyn GraphQl, item_id: &str, user_id: &str, on: bool) -> Result<()> {
    let query = if on {
        "mutation($id: ID!, $users: [ID!]!) { addAssigneesToAssignable(input: { assignableId: $id, assigneeIds: $users }) { clientMutationId } }"
    } else {
        "mutation($id: ID!, $users: [ID!]!) { removeAssigneesFromAssignable(input: { assignableId: $id, assigneeIds: $users }) { clientMutationId } }"
    };
    gql.run(query, json!({ "id": node_id(item_id)?, "users": [node_id(user_id)?] })).await?;
    Ok(())
}

pub const MAX_COMMENT: usize = 65_536;

pub async fn comment(gql: &dyn GraphQl, item_id: &str, body: &str) -> Result<()> {
    let body = body.trim();
    if body.is_empty() {
        bail!("Write a comment first");
    }
    if body.chars().count() > MAX_COMMENT {
        bail!("A comment can have at most {MAX_COMMENT} characters");
    }
    gql.run(
        "mutation($id: ID!, $body: String!) { addComment(input: { subjectId: $id, body: $body }) { clientMutationId } }",
        json!({ "id": node_id(item_id)?, "body": body }),
    )
    .await?;
    Ok(())
}

/// GitHub's `PullRequestMergeMethod`, in the order GitHub offers them.
const MERGE_METHODS: [&str; 3] = ["MERGE", "SQUASH", "REBASE"];

pub async fn merge(gql: &dyn GraphQl, pull_id: &str, method: &str) -> Result<()> {
    if !MERGE_METHODS.contains(&method) {
        bail!("Unknown merge method. Choose merge commit, squash or rebase.");
    }
    gql.run(
        "mutation($id: ID!, $method: PullRequestMergeMethod!) { mergePullRequest(input: { pullRequestId: $id, mergeMethod: $method }) { clientMutationId } }",
        json!({ "id": node_id(pull_id)?, "method": method }),
    )
    .await?;
    Ok(())
}

/// Submits a review: `event` is APPROVE or REQUEST_CHANGES, and GitHub wants a body with the second.
pub async fn review(gql: &dyn GraphQl, pull_id: &str, event: &str, body: &str) -> Result<()> {
    let body = body.trim();
    match event {
        "APPROVE" => {}
        "REQUEST_CHANGES" if body.is_empty() => bail!("Write what needs to change first"),
        "REQUEST_CHANGES" => {}
        _ => bail!("Unknown review. Approve or request changes."),
    }
    if body.chars().count() > MAX_COMMENT {
        bail!("A review can have at most {MAX_COMMENT} characters");
    }
    gql.run(
        "mutation($id: ID!, $event: PullRequestReviewEvent!, $body: String) { addPullRequestReview(input: { pullRequestId: $id, event: $event, body: $body }) { clientMutationId } }",
        json!({ "id": node_id(pull_id)?, "event": event, "body": (!body.is_empty()).then_some(body) }),
    )
    .await?;
    Ok(())
}

/// Closes or reopens an issue or a pull request; `kind` is the one of `ItemDetails`.
pub async fn set_open(gql: &dyn GraphQl, item_id: &str, kind: &str, open: bool) -> Result<()> {
    let query = match (kind, open) {
        ("issue", false) => "mutation($id: ID!) { closeIssue(input: { issueId: $id }) { clientMutationId } }",
        ("issue", true) => "mutation($id: ID!) { reopenIssue(input: { issueId: $id }) { clientMutationId } }",
        ("pull_request", false) => "mutation($id: ID!) { closePullRequest(input: { pullRequestId: $id }) { clientMutationId } }",
        ("pull_request", true) => "mutation($id: ID!) { reopenPullRequest(input: { pullRequestId: $id }) { clientMutationId } }",
        _ => bail!("Only an issue or a pull request can be closed or reopened"),
    };
    gql.run(query, json!({ "id": node_id(item_id)? })).await?;
    Ok(())
}

#[derive(Serialize, Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct IssueStatusUpdate {
    state: String,
    status: PlanningStatus,
    updated_at: String,
}

/// Resolves the original issue before a write, so Duplicate never closes an issue without a target.
async fn duplicate_issue_id(gql: &dyn GraphQl, repo: &str, reference: &str) -> Result<String> {
    let reference = reference.trim();
    let url = match reference.strip_prefix('#') {
        Some(number) => format!("https://github.com/{}/issues/{number}", parse_slug(repo)?),
        None => reference.to_owned(),
    };
    let (slug, number) = parse_item_url(&url).context("Enter an issue number like #123 or a GitHub issue URL")?;
    let (owner, name) = split(&slug);
    let response = gql.run(
        "query($owner: String!, $name: String!, $number: Int!) { repository(owner: $owner, name: $name) { issue(number: $number) { id } } }",
        json!({ "owner": owner, "name": name, "number": number }),
    ).await?;
    let id = response.pointer("/repository/issue/id").and_then(Value::as_str)
        .with_context(|| format!("GitHub could not find issue #{number} in {slug}."))?;
    Ok(id.to_owned())
}

pub async fn set_issue_status(
    gql: &dyn GraphQl, issue_id: &str, status_id: &str, repo: &str, duplicate: Option<&str>,
) -> Result<IssueStatusUpdate> {
    #[derive(Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct Reply {
        set_issue_status: Changed,
    }
    #[derive(Deserialize)]
    struct Changed {
        issue: IssueStatusUpdate,
    }
    let (issue_id, status_id) = (node_id(issue_id)?, node_id(status_id)?);
    let duplicate_id = match duplicate {
        Some(reference) => Some(duplicate_issue_id(gql, repo, reference).await?),
        None => None,
    };
    if duplicate_id.as_deref() == Some(issue_id) {
        bail!("An issue cannot be a duplicate of itself");
    }
    let query = format!(
        "mutation($input: SetIssueStatusInput!) {{ setIssueStatus(input: $input) {{ issue {{ state updatedAt status {{ {PLANNING_STATUS} }} }} }} }}"
    );
    let mut input = json!({ "issueId": issue_id, "statusId": status_id });
    if let Some(id) = duplicate_id {
        input["duplicateIssueId"] = json!(id);
    }
    let mut result = ask::<Reply>(gql, &query, json!({ "input": input })).await?.set_issue_status.issue;
    result.state.make_ascii_lowercase();
    Ok(result)
}

#[cfg(test)]
pub mod tests {
    use super::*;
    use std::sync::Mutex;

    /// Answers every call with the next canned reply and records what was sent. Never reaches GitHub.
    pub struct Fake {
        replies: Mutex<Vec<Value>>,
        pub calls: Mutex<Vec<(String, Value)>>,
    }

    impl Fake {
        pub fn new(replies: Vec<Value>) -> Self {
            Self { replies: Mutex::new(replies.into_iter().rev().collect()), calls: Mutex::new(Vec::new()) }
        }
        fn sent(&self) -> Vec<(String, Value)> {
            self.calls.lock().unwrap().clone()
        }
    }

    #[async_trait]
    impl GraphQl for Fake {
        async fn run(&self, query: &str, variables: Value) -> Result<Value> {
            self.calls.lock().unwrap().push((query.to_owned(), variables));
            Ok(self.replies.lock().unwrap().pop().unwrap_or(json!({})))
        }
    }

    /// A made-up pull request in the shape GitHub returns it.
    pub fn fake_pull() -> Value {
        serde_json::from_str(include_str!("fixtures/fake_pull.json")).unwrap()
    }

    #[test]
    fn item_urls_are_checked() {
        assert_eq!(parse_item_url("https://github.com/Acme/Widgets/pull/42").unwrap(), ("acme/widgets".into(), 42));
        assert_eq!(parse_item_url("https://github.com/acme/widgets/issues/7").unwrap().1, 7);
        for bad in ["http://github.com/a/b/pull/1", "https://evil.test/a/b/pull/1", "https://github.com/a/b/pull/x", "https://github.com/a/b/pull/0", "https://github.com/a/../pull/1", "https://github.com/a/b/tree/1"] {
            assert!(parse_item_url(bad).is_err(), "{bad}");
        }
    }

    #[tokio::test]
    async fn a_pull_request_reads_into_the_preview_shape() {
        let fake = Fake::new(vec![fake_pull()]);
        let details = item(&fake, "https://github.com/acme/widgets/pull/42", None).await.unwrap();
        assert_eq!(fake.sent()[0].1, json!({ "owner": "acme", "name": "widgets", "number": 42, "includeSummary": true }));
        assert_eq!((details.kind, details.state.as_str(), details.comments), ("pull_request", "draft", 2));
        let pull = details.pull.unwrap();
        assert_eq!((pull.base.as_str(), pull.head.as_str(), pull.changed_files), ("main", "feature/picker", 3));
        // Reviewed people keep their review; requested ones (users and teams) follow without a state, once each.
        let reviewers: Vec<_> = pull.reviewers.iter().map(|r| (r.login.as_str(), r.state.as_deref())).collect();
        assert_eq!(reviewers, vec![("cy", Some("APPROVED")), ("bob", None), ("core-team", None)]);
        let states: Vec<_> = pull.checks.iter().map(|check| check.state).collect();
        assert_eq!(states, vec!["success", "failure", "pending", "skipped", "success"]);
        let kinds: Vec<_> = details.timeline.iter().map(|event| event.kind).collect();
        assert_eq!(kinds, vec!["commit", "comment", "review", "review_requested"], "unknown events are skipped");
        assert!(!details.timeline_has_older);
        assert_eq!(details.timeline[0].actor.as_deref(), Some("Ann A"), "a commit without a GitHub user shows the author name");
        assert_eq!(details.timeline[2].body, None, "an empty review body is dropped");
        assert_eq!((pull.mergeable.as_str(), pull.can_merge, pull.viewer_did_author), ("CONFLICTING", true, true));
        assert_eq!(pull.merge_methods, ["MERGE", "SQUASH"], "a method the repository does not allow is left out");
    }

    #[tokio::test]
    async fn a_synced_issue_or_pull_request_only_reads_details_for_the_same_version() {
        for (path, typename) in [("issues", "Issue"), ("pull", "PullRequest")] {
            let mut reply = fake_pull();
            let fields = reply["repository"]["issueOrPullRequest"].as_object_mut().unwrap();
            fields.insert("__typename".into(), json!(typename));
            for key in ["title", "author", "body", "labels", "assignees"] {
                fields.remove(key);
            }
            let fake = Fake::new(vec![reply]);
            let url = format!("https://github.com/acme/widgets/{path}/42");
            let details = item(&fake, &url, Some("2026-01-02T00:00:00.000Z")).await.unwrap();
            assert!(details.summary.is_none());
            assert_eq!(details.comments, 2);
            let sent = fake.sent();
            assert_eq!(sent.len(), 1);
            assert_eq!(sent[0].1["includeSummary"], false);
            assert!(sent[0].0.contains("... on Issue @include(if: $includeSummary)"));
            assert!(sent[0].0.contains("... on PullRequest @include(if: $includeSummary)"));
        }
    }

    #[tokio::test]
    async fn herdsman_issue_status_loads_with_a_synced_summary() {
        let url = "https://github.com/tiendvd01/herdsman/issues/2";
        let status = json!({ "id": "IS_todo", "name": "Todo", "category": { "key": "planned", "state": "OPEN" } });
        let fake = Fake::new(vec![json!({ "repository": {
            "nameWithOwner": "tiendvd01/Herdsman",
            "planningStatuses": { "nodes": [status] },
            "issueOrPullRequest": {
                "__typename": "Issue", "id": "I_2", "number": 2, "url": url, "state": "OPEN",
                "createdAt": "2026-01-01T00:00:00Z", "updatedAt": "2026-01-02T00:00:00Z",
                "status": status, "viewerCanSetStatus": true,
                "comments": { "totalCount": 0 }, "timelineItems": { "nodes": [], "pageInfo": { "hasPreviousPage": true } }
            }
        } })]);
        let details = item(&fake, url, Some("2026-01-02T00:00:00Z")).await.unwrap();
        assert!(details.summary.is_none());
        assert_eq!(json!(details)["issuePlanning"], json!({ "status": status, "options": [status], "canSetStatus": true }));
        assert!(details.timeline_has_older, "a timeline cut by GitHub's page says so");
        assert_eq!(fake.sent().len(), 1);
    }

    #[tokio::test]
    async fn herdsman_issue_status_resolves_duplicate_before_writing() {
        let original = json!({ "repository": { "issue": { "id": "I_7" } } });
        let fake = Fake::new(vec![original.clone(), json!({ "setIssueStatus": { "issue": {
            "state": "CLOSED", "updatedAt": "2026-01-02T00:00:00Z",
            "status": { "id": "IS_duplicate", "name": "Duplicate", "category": { "key": "duplicate", "state": "CLOSED" } }
        } } }), original]);
        let update = set_issue_status(&fake, "I_2", "IS_duplicate", "tiendvd01/herdsman", Some("#7")).await.unwrap();
        assert_eq!(update.state, "closed");
        let sent = fake.sent();
        assert_eq!(sent[0].1, json!({ "owner": "tiendvd01", "name": "herdsman", "number": 7 }));
        assert!(sent[1].0.starts_with("mutation"));
        assert_eq!(sent[1].1, json!({ "input": { "issueId": "I_2", "statusId": "IS_duplicate", "duplicateIssueId": "I_7" } }));
        assert!(set_issue_status(&fake, "I_7", "IS_duplicate", "tiendvd01/herdsman", Some("#7")).await.is_err());
        assert_eq!(fake.sent().len(), 3, "a self-reference only runs the lookup");
    }

    #[tokio::test]
    async fn an_older_synced_version_reads_the_new_summary() {
        let fake = Fake::new(vec![fake_pull(), fake_pull()]);
        let details = item(&fake, "https://github.com/acme/widgets/pull/42", Some("2026-01-01T00:00:00.000Z")).await.unwrap();
        assert_eq!(details.summary.unwrap().title, "Add the widget picker");
        let sent = fake.sent();
        assert_eq!(sent.len(), 2);
        assert_eq!(sent[0].1["includeSummary"], false);
        assert_eq!(sent[1].1["includeSummary"], true);
    }

    #[tokio::test]
    async fn pull_approval_uses_the_review_decision_then_the_latest_opinions() {
        for (decision, opinions, approved) in [
            (Some("APPROVED"), vec![], true),
            (Some("REVIEW_REQUIRED"), vec!["APPROVED"], false),
            (Some("CHANGES_REQUESTED"), vec!["APPROVED"], false),
            (None, vec!["APPROVED"], true),
            (None, vec!["APPROVED", "CHANGES_REQUESTED"], false),
            (None, vec!["DISMISSED"], false),
        ] {
            let mut reply = fake_pull();
            let pull = &mut reply["repository"]["issueOrPullRequest"];
            pull["reviewDecision"] = json!(decision);
            let nodes: Vec<_> = opinions.iter().map(|state| json!({ "state": state })).collect();
            pull["latestOpinionatedReviews"] = json!({ "nodes": nodes });
            let fake = Fake::new(vec![reply]);
            let details = item(&fake, "https://github.com/acme/widgets/pull/42", None).await.unwrap();

            assert_eq!(json!(details)["pull"]["approved"], json!(approved), "{decision:?}, {opinions:?}");
            let query = &fake.sent()[0].0;
            assert!(query.contains("reviewDecision"));
            assert!(query.contains("latestOpinionatedReviews"));
        }
    }

    #[tokio::test]
    async fn pull_discussion_includes_comments_and_reviews_outside_the_timeline_page() {
        let mut reply = fake_pull();
        let pull = &mut reply["repository"]["issueOrPullRequest"];
        let timeline = &pull["timelineItems"]["nodes"];
        pull["discussion"] = json!({
            "nodes": [timeline[1], timeline[2]],
            "pageInfo": { "hasPreviousPage": true }
        });
        pull["timelineItems"]["nodes"] = json!([pull["timelineItems"]["nodes"][0]]);

        let fake = Fake::new(vec![reply]);
        let details = item(&fake, "https://github.com/acme/widgets/pull/42", None).await.unwrap();
        assert!(fake.sent()[0].0.contains("discussion: timelineItems(last: 60, itemTypes: [ISSUE_COMMENT, PULL_REQUEST_REVIEW])"));
        assert_eq!(details.timeline.len(), 1);
        let discussion = details.pull.unwrap().discussion;
        assert!(discussion.has_older);
        let entries: Vec<_> = discussion.events.iter().map(|event| (event.kind, event.detail.as_deref())).collect();
        assert_eq!(entries, [("comment", None), ("review", Some("APPROVED"))]);
    }

    #[tokio::test]
    async fn pull_review_threads_keep_the_original_hunk_and_location_when_outdated() {
        let url = "https://github.com/acme/widgets/pull/42";
        let comment_url = format!("{url}#discussion_r1");
        let diff = "@@ -38,1 +40,1 @@\n-FROM old AS uv\n+FROM new AS uv";
        let root = json!({
            "id": "C_1", "author": { "login": "cy" }, "createdAt": "2026-01-01T04:00:00Z",
            "body": "Sync the version in CI.", "url": comment_url, "diffHunk": diff, "pullRequestReview": { "id": "PRR_1" }
        });
        let mut reply = fake_pull();
        reply["repository"]["issueOrPullRequest"]["reviewThreads"] = json!({
            "pageInfo": { "hasPreviousPage": true },
            "nodes": [{
                "id": "RT_1", "path": "Dockerfile", "line": null, "startLine": null,
                "originalLine": 40, "originalStartLine": 39, "isOutdated": true, "isResolved": true,
                "comments": { "totalCount": 3, "nodes": [root, {
                    "id": "C_2", "author": null, "createdAt": "2026-01-01T05:00:00Z",
                    "body": "Updated.", "url": format!("{url}#discussion_r2"), "diffHunk": diff
                }] }
            }, {
                "id": "RT_2", "path": "Dockerfile", "line": 45, "startLine": 44,
                "originalLine": 40, "originalStartLine": 39, "isOutdated": false, "isResolved": false,
                "comments": { "totalCount": 1, "nodes": [root] }
            }, {
                "id": "RT_3", "path": "README.md", "isOutdated": false, "isResolved": false,
                "comments": { "totalCount": 0, "nodes": [] }
            }]
        });
        let fake = Fake::new(vec![reply]);
        let details = item(&fake, url, None).await.unwrap();
        assert!(fake.sent()[0].0.contains("reviewThreads(last: 60)"));
        let threads = &json!(details)["pull"]["reviewThreads"];
        assert_eq!(threads["hasOlder"], true);
        assert_eq!(threads["threads"].as_array().unwrap().len(), 2);
        let outdated = &threads["threads"][0];
        assert_eq!(outdated["isOutdated"], true);
        assert_eq!(outdated["isResolved"], true);
        assert_eq!((outdated["startLine"].as_i64(), outdated["line"].as_i64()), (Some(39), Some(40)));
        assert_eq!(outdated["diffHunk"], diff);
        assert_eq!(outdated["commentCount"], 3);
        assert_eq!(outdated["comments"][0]["url"], comment_url);
        assert_eq!((outdated["comments"][0]["reviewId"].as_str(), outdated["comments"][1]["reviewId"].as_str()), (Some("PRR_1"), None));
        assert_eq!(outdated["comments"][1]["body"], "Updated.");
        let current = &threads["threads"][1];
        assert_eq!((current["startLine"].as_i64(), current["line"].as_i64()), (Some(44), Some(45)));
    }

    #[tokio::test]
    async fn merging_needs_write_access() {
        for (permission, can_merge) in [("ADMIN", true), ("MAINTAIN", true), ("WRITE", true), ("TRIAGE", false), ("READ", false)] {
            let mut reply = fake_pull();
            reply["repository"]["viewerPermission"] = json!(permission);
            let details = item(&Fake::new(vec![reply]), "https://github.com/acme/widgets/pull/42", None).await.unwrap();
            assert_eq!(details.pull.unwrap().can_merge, can_merge, "{permission}");
        }
    }

    #[tokio::test]
    async fn write_actions_send_the_right_mutations_and_reject_bad_input() {
        let fake = Fake::new(vec![json!({}), json!({
            "requestReviews": { "pullRequest": { "reviewRequests": { "nodes": [
                { "requestedReviewer": { "id": "U_bob" } }
            ] } } }
        })]);
        mark_ready(&fake, "PR_fake1").await.unwrap();
        request_reviewer(&fake, "PR_fake1", "U_bob").await.unwrap();
        set_label(&fake, "PR_fake1", "LA_ui", true).await.unwrap();
        set_label(&fake, "PR_fake1", "LA_ui", false).await.unwrap();
        set_assignee(&fake, "I_fake2", "U_ann", true).await.unwrap();
        comment(&fake, "PR_fake1", "  Thanks!  ").await.unwrap();
        let sent = fake.sent();
        let names: Vec<_> = sent.iter().map(|(query, _)| query.split(['(', '{']).nth(2).unwrap_or_default().split_whitespace().next().unwrap_or_default().to_owned()).collect();
        assert_eq!(names, ["markPullRequestReadyForReview", "requestReviews", "addLabelsToLabelable", "removeLabelsFromLabelable", "addAssigneesToAssignable", "addComment"]);
        assert_eq!(sent[1].1, json!({ "id": "PR_fake1", "users": ["U_bob"] }));
        assert_eq!(sent[5].1, json!({ "id": "PR_fake1", "body": "Thanks!" }));

        assert!(comment(&fake, "PR_fake1", "   ").await.is_err());
        assert!(comment(&fake, "PR_fake1", &"x".repeat(MAX_COMMENT + 1)).await.is_err());
        assert!(mark_ready(&fake, "PR_1\"}) { evil }").await.is_err());
        assert_eq!(fake.sent().len(), 6, "rejected input never reaches GitHub");
    }

    #[tokio::test]
    async fn reviewer_request_rejects_a_success_reply_that_omits_the_requested_user() {
        let fake = Fake::new(vec![json!({
            "requestReviews": { "pullRequest": { "reviewRequests": { "nodes": [
                { "requestedReviewer": {} },
                { "requestedReviewer": { "id": "U_other" } }
            ] } } }
        })]);
        let error = request_reviewer(&fake, "PR_herdsman6", "U_tiendvd01").await.unwrap_err();
        assert!(error.to_string().contains("GitHub did not confirm the review request"));
    }

    #[tokio::test]
    async fn merge_review_close_and_reopen_send_the_right_mutations_and_reject_bad_input() {
        let fake = Fake::new(vec![]);
        merge(&fake, "PR_fake1", "SQUASH").await.unwrap();
        review(&fake, "PR_fake1", "APPROVE", "  ").await.unwrap();
        review(&fake, "PR_fake1", "REQUEST_CHANGES", " Fix the tests ").await.unwrap();
        set_open(&fake, "I_fake2", "issue", false).await.unwrap();
        set_open(&fake, "I_fake2", "issue", true).await.unwrap();
        set_open(&fake, "PR_fake1", "pull_request", false).await.unwrap();
        set_open(&fake, "PR_fake1", "pull_request", true).await.unwrap();
        let sent = fake.sent();
        let names: Vec<_> = sent.iter().map(|(query, _)| query.split(['(', '{']).nth(2).unwrap_or_default().trim().to_owned()).collect();
        assert_eq!(names, ["mergePullRequest", "addPullRequestReview", "addPullRequestReview", "closeIssue", "reopenIssue", "closePullRequest", "reopenPullRequest"]);
        assert!(sent.iter().all(|(query, _)| query.starts_with("mutation")), "GitHub::graphql tells a mutation by this, and never retries one");
        assert_eq!(sent[0].1, json!({ "id": "PR_fake1", "method": "SQUASH" }));
        assert_eq!(sent[1].1, json!({ "id": "PR_fake1", "event": "APPROVE", "body": null }));
        assert_eq!(sent[2].1, json!({ "id": "PR_fake1", "event": "REQUEST_CHANGES", "body": "Fix the tests" }));
        assert_eq!(sent[3].1, json!({ "id": "I_fake2" }));

        assert!(merge(&fake, "PR_fake1", "squash").await.is_err(), "an unknown merge method");
        assert!(merge(&fake, "", "MERGE").await.is_err());
        assert!(review(&fake, "PR_fake1", "REQUEST_CHANGES", "  \n").await.is_err(), "request changes needs a body");
        assert!(review(&fake, "PR_fake1", "COMMENT", "Hello").await.is_err(), "only approve and request changes");
        assert!(review(&fake, "PR_fake1", "APPROVE", &"x".repeat(MAX_COMMENT + 1)).await.is_err());
        assert!(review(&fake, " ", "APPROVE", "").await.is_err());
        assert!(set_open(&fake, "PR_fake1", "discussion", false).await.is_err());
        assert!(set_open(&fake, "I_1 }", "issue", false).await.is_err());
        assert_eq!(fake.sent().len(), 7, "rejected input never reaches GitHub");
    }
}
