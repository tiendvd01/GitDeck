use std::{collections::HashMap, sync::Mutex, time::Duration};

use anyhow::{anyhow, bail, Context, Result};
use async_trait::async_trait;
use chrono::{DateTime, Utc};
use reqwest::{
    header::{HeaderMap, HeaderValue, AUTHORIZATION, LOCATION},
    redirect::Policy,
    Client, RequestBuilder, Response, StatusCode, Url,
};
use serde::{de::DeserializeOwned, Deserialize, Serialize};

use crate::model::{Repository, WorkItemFilterMetadata};

#[derive(Clone, Copy)]
pub enum WorkStream {
    Issues,
    PullRequests,
}

impl WorkStream {
    fn is_pull(self) -> bool {
        matches!(self, Self::PullRequests)
    }
}

pub struct RemotePage {
    pub items: Vec<RemoteItem>,
    pub has_next: bool,
    /// The response's ETag, to send with the next request for the same page.
    pub etag: Option<String>,
}

#[derive(Debug)]
pub struct RateLimited {
    pub retry_at: DateTime<Utc>,
}

impl std::fmt::Display for RateLimited {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(
            formatter,
            "GitHub rate limit reached. Sync continues after {} UTC.",
            self.retry_at.format("%Y-%m-%d %H:%M")
        )
    }
}

impl std::error::Error for RateLimited {}

/// Background sync holds back so the rest of the REST quota stays for the user.
#[derive(Debug)]
pub struct QuotaReserved {
    pub until: DateTime<Utc>,
}

impl std::fmt::Display for QuotaReserved {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(
            formatter,
            "Background sync paused to keep GitHub quota until {} UTC.",
            self.until.format("%Y-%m-%d %H:%M")
        )
    }
}

impl std::error::Error for QuotaReserved {}

#[async_trait]
pub trait SourceProvider: Send + Sync {
    async fn page(
        &self,
        repo: &Repository,
        stream: WorkStream,
        page: u32,
        token: Option<&str>,
        etag: Option<&str>,
    ) -> Result<RemotePage>;

    /// When the token's REST quota is low enough that background sync should
    /// wait, the time it resets.
    fn quota_reserve_until(&self, _token: Option<&str>) -> Option<DateTime<Utc>> {
        None
    }

    /// The state of the repository's open pull requests that their page does
    /// not carry. A provider without it returns none.
    async fn pull_statuses(&self, _repo: &Repository, _token: &str) -> Result<Vec<PullStatus>> {
        Ok(Vec::new())
    }
}

/// Review and CI state of one open pull request.
#[derive(Clone)]
pub struct PullStatus {
    pub number: i64,
    /// `APPROVED`, `CHANGES_REQUESTED` or `REVIEW_REQUIRED`.
    pub review_decision: Option<String>,
    /// `success`, `failure` or `pending`, for the last commit.
    pub checks: Option<&'static str>,
    pub requested_reviewers: Vec<String>,
}

// shortcut: only the 100 most recently updated open pull requests are read; page through them if a repository's older ones need a status too.
const PULL_STATUS_QUERY: &str = "query($owner: String!, $name: String!) {
  repository(owner: $owner, name: $name) {
    pullRequests(states: OPEN, first: 100, orderBy: {field: UPDATED_AT, direction: DESC}) { nodes {
      number reviewDecision
      reviewRequests(first: 20) { nodes { requestedReviewer { ... on User { login } } } }
      commits(last: 1) { nodes { commit { statusCheckRollup { state } } } }
    } } } }";

#[derive(Deserialize)]
pub struct RemoteRepo {
    pub html_url: String,
    pub default_branch: String,
}

pub struct RemoteItem {
    pub remote_id: String,
    pub kind: &'static str,
    pub number: i64,
    pub title: String,
    pub body: String,
    pub state: String,
    pub author: Option<String>,
    pub labels: Vec<String>,
    pub assignees: Vec<String>,
    /// Logins asked to review a pull request.
    pub requested_reviewers: Vec<String>,
    pub url: String,
    pub updated_at: DateTime<Utc>,
    pub base_ref: Option<String>,
    pub base_sha: Option<String>,
    pub head_sha: Option<String>,
    pub filter_metadata: Option<WorkItemFilterMetadata>,
}

#[derive(Deserialize)]
struct User {
    login: String,
}

#[derive(Deserialize)]
pub struct RepoName {
    pub full_name: String,
}

/// One thread of `GET /notifications`.
#[derive(Deserialize)]
pub struct NotificationThread {
    /// Why the account gets the thread: `mention`, `assign`, `review_requested`, `author`, ...
    /// It belongs to the thread and does not change with each comment.
    pub reason: String,
    pub updated_at: DateTime<Utc>,
    pub subject: NotificationSubject,
    pub repository: RepoName,
}

#[derive(Deserialize)]
pub struct NotificationSubject {
    /// The API URL of the item; it ends in `/issues/N` or `/pulls/N`.
    pub url: Option<String>,
    /// `Issue`, `PullRequest`, or another kind GitDeck does not show.
    #[serde(rename = "type")]
    pub kind: String,
}

pub struct NotificationPage {
    /// Absent when nothing changed since the time sent with the request.
    pub threads: Option<Vec<NotificationThread>>,
    /// To send with the next request.
    pub last_modified: Option<String>,
    /// Seconds GitHub asks to wait before the next request.
    pub poll_interval: u64,
}

#[derive(Deserialize)]
struct Label {
    name: String,
}

#[derive(Deserialize)]
struct Milestone {
    title: String,
}

#[derive(Deserialize)]
struct IssueType {
    name: String,
}

#[derive(Deserialize)]
struct Ref {
    #[serde(rename = "ref")]
    name: String,
    sha: String,
}

#[derive(Deserialize)]
struct GitHubItem {
    id: u64,
    number: i64,
    title: String,
    body: Option<String>,
    state: String,
    user: Option<User>,
    #[serde(default)]
    labels: Option<Vec<Label>>,
    #[serde(default)]
    assignees: Option<Vec<User>>,
    #[serde(default)]
    requested_reviewers: Option<Vec<User>>,
    html_url: String,
    updated_at: DateTime<Utc>,
    created_at: Option<DateTime<Utc>>,
    closed_at: Option<DateTime<Utc>>,
    milestone: Option<Milestone>,
    #[serde(rename = "type")]
    issue_type: Option<IssueType>,
    locked: Option<bool>,
    state_reason: Option<String>,
    pull_request: Option<serde_json::Value>,
    #[serde(default)]
    draft: Option<bool>,
    merged_at: Option<DateTime<Utc>>,
    base: Option<Ref>,
    head: Option<Ref>,
}

impl GitHubItem {
    fn into_item(self, is_pull: bool) -> RemoteItem {
        let state = if self.merged_at.is_some() {
            "merged".into()
        } else if self.state == "open" && self.draft == Some(true) {
            "draft".into()
        } else {
            self.state
        };
        let (base_ref, base_sha) = self
            .base
            .map(|base| (Some(base.name), Some(base.sha)))
            .unwrap_or_default();
        RemoteItem {
            remote_id: self.id.to_string(),
            kind: if is_pull { "pull_request" } else { "issue" },
            number: self.number,
            title: self.title,
            body: self.body.unwrap_or_default(),
            state,
            author: self.user.map(|author| author.login),
            labels: self
                .labels
                .unwrap_or_default()
                .into_iter()
                .map(|label| label.name)
                .collect(),
            assignees: self
                .assignees
                .unwrap_or_default()
                .into_iter()
                .map(|user| user.login)
                .collect(),
            requested_reviewers: self
                .requested_reviewers
                .unwrap_or_default()
                .into_iter()
                .map(|user| user.login)
                .collect(),
            url: self.html_url,
            updated_at: self.updated_at,
            base_ref,
            base_sha,
            filter_metadata: Some(WorkItemFilterMetadata {
                created_at: self.created_at.map(crate::db::timestamp),
                closed_at: self.closed_at.map(crate::db::timestamp),
                merged_at: self.merged_at.map(crate::db::timestamp),
                milestone: self.milestone.map(|milestone| milestone.title),
                issue_type: self.issue_type.map(|issue_type| issue_type.name),
                head_ref: self.head.as_ref().map(|head| head.name.clone()),
                locked: self.locked,
                state_reason: self.state_reason,
            }),
            head_sha: self.head.map(|head| head.sha),
        }
    }
}

pub fn parse_slug(input: &str) -> Result<String> {
    let input = input.trim();
    let path = if input.contains("://") {
        let url = Url::parse(input).context("Invalid repository URL")?;
        if url.scheme() != "https" || url.host_str() != Some("github.com") {
            bail!("Enter a GitHub.com repository URL or owner/repo");
        }
        url.path().trim_matches('/').to_owned()
    } else {
        input.trim_matches('/').to_owned()
    };
    let path = path.strip_suffix(".git").unwrap_or(&path);
    let parts: Vec<_> = path.split('/').collect();
    if parts.len() != 2
        || parts.iter().any(|part| {
            part.is_empty()
                || *part == "."
                || *part == ".."
                || !part
                    .bytes()
                    .all(|char| char.is_ascii_alphanumeric() || matches!(char, b'.' | b'_' | b'-'))
        })
    {
        bail!("Enter a repository as owner/repo");
    }
    Ok(path.to_ascii_lowercase())
}

/// The last REST `core` quota GitHub reported for a token.
struct Quota {
    limit: i64,
    remaining: i64,
    reset: DateTime<Utc>,
}

#[derive(Debug)]
pub struct ResourceNotFound;

impl std::fmt::Display for ResourceNotFound {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("GitHub could not find the repository or resource. Check access and token permissions.")
    }
}

impl std::error::Error for ResourceNotFound {}

/// Waits before each retry of a read that failed for a passing reason.
const RETRY_DELAYS: [Duration; 2] = if cfg!(test) {
    [Duration::ZERO; 2]
} else {
    [Duration::from_millis(250), Duration::from_secs(1)]
};

/// How long GitHub may send nothing before a request fails. A slow download that keeps arriving goes on.
const READ_TIMEOUT: Duration = Duration::from_secs(if cfg!(test) { 2 } else { 30 });

/// A changed file of a pull request. GitHub sends no patch for a binary file, a very large diff or a plain rename.
#[derive(Debug, Deserialize, Serialize)]
pub struct PullFile {
    #[serde(rename(deserialize = "filename"))]
    pub path: String,
    pub patch: Option<String>,
}

fn has_next_page(link: &str) -> bool {
    link.split(',').any(|entry| entry.contains("rel=\"next\""))
}

fn is_https_host(url: &Url, host: &str) -> bool {
    url.scheme() == "https"
        && url.host_str() == Some(host)
        && url.port().is_none()
        && url.username().is_empty()
        && url.password().is_none()
}

fn parse_attachment_url(value: &str) -> Result<Url> {
    let url = Url::parse(value).context("Invalid GitHub attachment URL")?;
    let path: Vec<&str> = url.path().strip_prefix('/').unwrap_or("").split('/').collect();
    let valid_path = match path.as_slice() {
        ["user-attachments", "assets", id] => uuid::Uuid::parse_str(id).is_ok(),
        [owner, repo, "assets", uploader, id] => !owner.is_empty() && !repo.is_empty()
            && uploader.parse::<u64>().is_ok() && uuid::Uuid::parse_str(id).is_ok(),
        ["user-attachments", "files", id, name] => id.parse::<u64>().is_ok() && !name.is_empty(),
        _ => false,
    };
    if !is_https_host(&url, "github.com") || !valid_path || url.query().is_some() || url.fragment().is_some() {
        bail!("Invalid GitHub attachment URL");
    }
    Ok(url)
}

fn is_attachment_storage(url: &Url) -> bool {
    [
        "github-production-user-asset-6210df.s3.amazonaws.com",
        "objects.githubusercontent.com",
        "private-user-images.githubusercontent.com",
        "user-images.githubusercontent.com",
    ].iter().any(|host| is_https_host(url, host))
}

pub struct GitHub {
    client: Client,
    attachments: Client,
    api_base: String,
    /// Keyed by token; "" for anonymous requests.
    quota: Mutex<HashMap<String, Quota>>,
}

impl GitHub {
    pub fn new() -> Result<Self> {
        let _ = rustls::crypto::ring::default_provider().install_default();
        let client = || Client::builder()
            .user_agent("GitDeck/0.1")
            .connect_timeout(Duration::from_secs(12))
            .read_timeout(READ_TIMEOUT);
        Ok(Self {
            client: client().build()?,
            attachments: client().redirect(Policy::none()).build()?,
            api_base: "https://api.github.com".into(),
            quota: Mutex::default(),
        })
    }

    /// Ask GitHub for the storage URL so the webview can load it without the CLI token.
    pub async fn attachment_image(&self, url: &str, token: &str) -> Result<String> {
        let url = parse_attachment_url(url)?;
        // Use the same authorization scheme gh uses for requests to github.com.
        let mut auth = HeaderValue::from_str(&format!("token {}", token.trim()))?;
        auth.set_sensitive(true);
        let response = self.send(self.attachments.get(url).header(AUTHORIZATION, auth), true).await?;
        if !response.status().is_redirection() {
            bail!("Could not open the GitHub attachment");
        }
        let location = response.headers().get(LOCATION)
            .and_then(|value| value.to_str().ok())
            .and_then(|value| Url::parse(value).ok())
            .filter(is_attachment_storage)
            .context("GitHub did not return an image storage URL")?;
        Ok(location.into())
    }

    #[cfg(test)]
    pub fn at(api_base: &str) -> Result<Self> {
        Ok(Self {
            api_base: api_base.into(),
            ..Self::new()?
        })
    }

    /// Sends a request, and when `retry` is set sends it again after a 502,
    /// 503 or 504 or a failed connection, waiting `RETRY_DELAYS` in between.
    async fn send(&self, request: RequestBuilder, retry: bool) -> Result<Response> {
        let mut delays = RETRY_DELAYS.iter();
        loop {
            let attempt = request
                .try_clone()
                .context("Could not repeat the GitHub request")?;
            let result = attempt.send().await;
            let passing = match &result {
                Ok(response) => matches!(
                    response.status(),
                    StatusCode::BAD_GATEWAY | StatusCode::SERVICE_UNAVAILABLE | StatusCode::GATEWAY_TIMEOUT
                ),
                Err(error) => error.is_connect(),
            };
            match delays.next().filter(|_| retry && passing) {
                Some(delay) => tokio::time::sleep(*delay).await,
                // The transport error (URL, DNS or TLS detail) is left out: the reader of the notice cannot act on it.
                None => {
                    return result.map_err(|_| {
                        anyhow!("Could not reach GitHub. Check your connection, then try again.")
                    })
                }
            }
        }
    }

    fn record_quota(&self, token: Option<&str>, headers: &HeaderMap) {
        let read = |name: &str| headers.get(name).and_then(|value| value.to_str().ok());
        if read("x-ratelimit-resource") != Some("core") {
            return;
        }
        let number = |name: &str| read(name).and_then(|value| value.parse::<i64>().ok());
        let (Some(limit), Some(remaining), Some(reset)) = (
            number("x-ratelimit-limit"),
            number("x-ratelimit-remaining"),
            number("x-ratelimit-reset").and_then(|seconds| DateTime::from_timestamp(seconds, 0)),
        ) else {
            return;
        };
        self.quota.lock().unwrap().insert(
            token.unwrap_or_default().to_owned(),
            Quota {
                limit,
                remaining,
                reset,
            },
        );
    }

    /// A REST GET. With `etag`, asks GitHub to answer 304 when nothing
    /// changed, which returns no body. Returns the body, whether a next page
    /// exists, and the response's ETag.
    async fn get<T: DeserializeOwned>(
        &self,
        path: &str,
        query: &[(&str, &str)],
        token: Option<&str>,
        etag: Option<&str>,
    ) -> Result<(Option<T>, bool, Option<String>)> {
        let (body, headers) = self
            .fetch(path, query, token, etag.map(|etag| ("If-None-Match", etag)))
            .await?;
        let read = |name: &str| headers.get(name).and_then(|value| value.to_str().ok());
        let next = body.is_some() && read("link").is_some_and(has_next_page);
        Ok((body, next, read("etag").map(str::to_owned)))
    }

    /// The GET behind `get`: sends `condition` as a request header
    /// (`If-None-Match` or `If-Modified-Since`) and returns the body, absent
    /// on 304, with the response headers.
    async fn fetch<T: DeserializeOwned>(
        &self,
        path: &str,
        query: &[(&str, &str)],
        token: Option<&str>,
        condition: Option<(&str, &str)>,
    ) -> Result<(Option<T>, HeaderMap)> {
        let mut request = self
            .client
            .get(format!("{}/{path}", self.api_base))
            .query(query)
            .header("Accept", "application/vnd.github+json")
            .header("X-GitHub-Api-Version", "2022-11-28");
        if let Some(token) = token {
            request = request.bearer_auth(token.trim());
        }
        if let Some((name, value)) = condition {
            request = request.header(name, value);
        }
        let response = self.send(request, true).await?;
        let status = response.status();
        let headers = response.headers().clone();
        self.record_quota(token, &headers);
        if status == StatusCode::NOT_MODIFIED {
            return Ok((None, headers));
        }
        if !status.is_success() {
            if status == StatusCode::UNAUTHORIZED {
                bail!("GitHub rejected the token. Reconnect the repository with a valid token.");
            }
            if status == StatusCode::NOT_FOUND {
                return Err(ResourceNotFound.into());
            }
            if status == StatusCode::TOO_MANY_REQUESTS
                || headers
                    .get("x-ratelimit-remaining")
                    .is_some_and(|value| value == "0")
                || headers.contains_key("retry-after")
            {
                let now = Utc::now();
                let retry_at = headers
                    .get("retry-after")
                    .and_then(|value| value.to_str().ok())
                    .and_then(|value| value.parse::<i64>().ok())
                    .and_then(chrono::TimeDelta::try_seconds)
                    .and_then(|delay| now.checked_add_signed(delay))
                    .or_else(|| {
                        headers
                            .get("x-ratelimit-reset")
                            .and_then(|value| value.to_str().ok())
                            .and_then(|value| value.parse().ok())
                            .and_then(|seconds| DateTime::from_timestamp(seconds, 0))
                    })
                    .unwrap_or(now + chrono::TimeDelta::minutes(1));
                return Err(RateLimited {
                    retry_at: retry_at.max(now + chrono::TimeDelta::seconds(1)),
                }
                .into());
            }
            bail!("GitHub returned HTTP {status}. Check repository access and token permissions.");
        }
        let body = response
            .json()
            .await
            .context("Could not read GitHub's response")?;
        Ok((Some(body), headers))
    }

    pub async fn repository(&self, slug: &str, token: Option<&str>) -> Result<RemoteRepo> {
        let (repo, ..) = self.get(&format!("repos/{slug}"), &[], token, None).await?;
        repo.context("GitHub returned no data")
    }

    /// Runs a GraphQL query. Any error in the reply fails the call; a missing scope says how to add it.
    pub async fn graphql<T: DeserializeOwned>(
        &self,
        query: &str,
        variables: serde_json::Value,
        token: &str,
    ) -> Result<T> {
        #[derive(Deserialize)]
        struct Reply<T> {
            data: Option<T>,
            #[serde(default)]
            errors: Vec<GraphQlError>,
        }
        #[derive(Deserialize)]
        struct GraphQlError {
            message: String,
            #[serde(rename = "type")]
            kind: Option<String>,
        }
        let request = self
            .client
            .post(format!("{}/graphql", self.api_base))
            .bearer_auth(token.trim())
            .json(&serde_json::json!({ "query": query, "variables": variables }));
        // shortcut: a mutation is told apart by its text starting with `mutation`; switch to an explicit flag if a caller ever sends one written differently.
        let mutation = query.trim_start().starts_with("mutation");
        let response = self.send(request, !mutation).await?;
        let status = response.status();
        if status == StatusCode::UNAUTHORIZED {
            bail!("GitHub rejected the GitHub CLI token. Sign in again with `gh auth login`.");
        }
        if !status.is_success() {
            bail!("GitHub returned HTTP {status}.");
        }
        let reply: Reply<T> = response
            .json()
            .await
            .context("Could not read GitHub's response")?;
        if let Some(error) = reply.errors.first() {
            if error.kind.as_deref() == Some("NOT_FOUND") {
                return Err(anyhow::Error::new(ResourceNotFound).context(format!("GitHub: {}", error.message)));
            }
            if error.kind.as_deref() == Some("INSUFFICIENT_SCOPES") {
                let (act, scope) = if mutation { ("change", "project") } else { ("read", "read:project") };
                bail!("The GitHub CLI login cannot {act} projects. Run `gh auth refresh -s {scope}`, then try again.");
            }
            bail!("GitHub: {}", error.message);
        }
        reply.data.context("GitHub returned no data")
    }

    /// The login that owns a token.
    pub async fn login(&self, token: &str) -> Result<String> {
        let (user, ..) = self.get::<User>("user", &[], Some(token), None).await?;
        Ok(user.context("GitHub returned no data")?.login)
    }

    /// Repositories the token's account can open, most recently updated first.
    pub async fn user_repositories(&self, token: &str) -> Result<Vec<String>> {
        let (repos, ..) = self
            .get::<Vec<RepoName>>(
                "user/repos",
                &[
                    ("sort", "updated"),
                    ("per_page", "100"),
                    ("affiliation", "owner,collaborator,organization_member"),
                ],
                Some(token),
                None,
            )
            .await?;
        Ok(repos
            .context("GitHub returned no data")?
            .into_iter()
            .map(|repo| repo.full_name.to_ascii_lowercase())
            .collect())
    }

    /// Recently updated notification threads, including those read on GitHub.
    pub async fn notifications(&self, token: &str, last_modified: Option<&str>, since: DateTime<Utc>) -> Result<NotificationPage> {
        let since = (since - chrono::TimeDelta::seconds(1)).to_rfc3339_opts(chrono::SecondsFormat::Secs, true);
        let query = [("all", "true"), ("since", since.as_str()), ("per_page", "50")];
        let (mut threads, headers) = self.fetch::<Vec<NotificationThread>>(
            "notifications", &query, Some(token), last_modified.map(|stamp| ("If-Modified-Since", stamp)),
        ).await?;
        let read = |name: &str| headers.get(name).and_then(|value| value.to_str().ok());
        let mut next = read("link").is_some_and(has_next_page);
        if let Some(threads) = &mut threads {
            let mut page = 2;
            while next {
                let page_number = page.to_string();
                let mut paged_query = query.to_vec();
                paged_query.push(("page", &page_number));
                let (batch, has_next, _) = self.get::<Vec<NotificationThread>>(
                    "notifications", &paged_query, Some(token), None,
                ).await?;
                threads.extend(batch.context("GitHub returned no data for the next notification page")?);
                next = has_next;
                page += 1;
            }
        }
        Ok(NotificationPage {
            threads,
            last_modified: read("last-modified").map(str::to_owned),
            poll_interval: read("x-poll-interval")
                .and_then(|value| value.parse().ok())
                .unwrap_or(60),
        })
    }

    /// The first 100 changed files of a pull request with their patches, as GitHub's Files changed shows them.
    pub async fn pull_files(&self, slug: &str, number: i64, token: &str) -> Result<Vec<PullFile>> {
        let (files, ..) = self
            .get(&format!("repos/{slug}/pulls/{number}/files"), &[("per_page", "100")], Some(token), None)
            .await?;
        files.context("GitHub returned no data")
    }
}

#[async_trait]
impl SourceProvider for GitHub {
    async fn page(
        &self,
        repo: &Repository,
        stream: WorkStream,
        page: u32,
        token: Option<&str>,
        etag: Option<&str>,
    ) -> Result<RemotePage> {
        let since = repo
            .last_synced_at
            .as_deref()
            .and_then(|time| DateTime::parse_from_rfc3339(time).ok())
            .map(|time| time.with_timezone(&Utc) - chrono::TimeDelta::minutes(2));
        let is_pull = stream.is_pull();
        let endpoint = if is_pull { "pulls" } else { "issues" };
        let path = format!("repos/{}/{endpoint}", repo.slug);
        let page_string = page.to_string();
        // Every listed pull request repeats its two repositories, about 28 KB each, and one change re-reads the page.
        let per_page = if is_pull && since.is_some() { "30" } else { "100" };
        // Bootstrap oldest-first so ordinary new items append after a saved page.
        let (sort, direction) = if since.is_some() {
            ("updated", "desc")
        } else {
            ("created", "asc")
        };
        let mut query = vec![
            ("state", "all"),
            ("sort", sort),
            ("direction", direction),
            ("per_page", per_page),
            ("page", page_string.as_str()),
        ];
        let since_string =
            since.map(|time| time.to_rfc3339_opts(chrono::SecondsFormat::Secs, true));
        if let Some(since) = since_string.as_deref().filter(|_| !is_pull) {
            query.push(("since", since));
        }
        let (items, next, etag) =
            self.get::<Vec<GitHubItem>>(&path, &query, token, etag).await?;
        // 304: the page is the one saved with this ETag, so nothing is new.
        let items = items.unwrap_or_default();
        let past_cutoff = items
            .iter()
            .any(|item| since.is_some_and(|time| item.updated_at < time));
        let items = items
            .into_iter()
            .filter(|item| {
                (is_pull || item.pull_request.is_none())
                    && since.is_none_or(|time| item.updated_at >= time)
            })
            .map(|item| item.into_item(is_pull))
            .collect();
        Ok(RemotePage {
            items,
            has_next: next && !past_cutoff,
            etag,
        })
    }

    fn quota_reserve_until(&self, token: Option<&str>) -> Option<DateTime<Utc>> {
        let quotas = self.quota.lock().unwrap();
        let quota = quotas.get(token.unwrap_or_default())?;
        (quota.remaining < quota.limit / 10 && quota.reset > Utc::now()).then_some(quota.reset)
    }

    async fn pull_statuses(&self, repo: &Repository, token: &str) -> Result<Vec<PullStatus>> {
        let (owner, name) = repo.slug.split_once('/').context("Repository is not owner/repo")?;
        let data: serde_json::Value = self
            .graphql(PULL_STATUS_QUERY, serde_json::json!({ "owner": owner, "name": name }), token)
            .await?;
        let pulls = data
            .pointer("/repository/pullRequests/nodes")
            .and_then(|nodes| nodes.as_array())
            .context("GitHub returned no pull requests")?;
        Ok(pulls
            .iter()
            .filter_map(|pull| {
                Some(PullStatus {
                    number: pull["number"].as_i64()?,
                    review_decision: pull["reviewDecision"].as_str().map(str::to_owned),
                    checks: pull
                        .pointer("/commits/nodes/0/commit/statusCheckRollup/state")
                        .and_then(|state| state.as_str())
                        .and_then(|state| match state {
                            "SUCCESS" => Some("success"),
                            "FAILURE" | "ERROR" => Some("failure"),
                            "PENDING" | "EXPECTED" => Some("pending"),
                            _ => None,
                        }),
                    requested_reviewers: pull
                        .pointer("/reviewRequests/nodes")
                        .and_then(|nodes| nodes.as_array())
                        .into_iter()
                        .flatten()
                        .filter_map(|node| node.pointer("/requestedReviewer/login")?.as_str())
                        .map(str::to_owned)
                        .collect(),
                })
            })
            .collect())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Arc;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};

    #[test]
    fn attachment_images_use_github_for_auth_and_known_storage_for_display() {
        let asset = "f0000000-0000-0000-0000-000000000001";
        for url in [
            format!("https://github.com/user-attachments/assets/{asset}"),
            format!("https://github.com/example/widgets/assets/123/{asset}"),
            "https://github.com/user-attachments/files/123/screenshot.png".into(),
        ] {
            assert!(parse_attachment_url(&url).is_ok(), "{url}");
        }
        for url in [
            format!("https://github.com.example.org/user-attachments/assets/{asset}"),
            format!("http://github.com/user-attachments/assets/{asset}"),
            format!("https://github.com:8443/user-attachments/assets/{asset}"),
            format!("https://github.com/user-attachments/assets/{asset}?next=external"),
            "https://github.com/login".into(),
        ] {
            assert!(parse_attachment_url(&url).is_err(), "{url}");
        }
        let storage = Url::parse("https://private-user-images.githubusercontent.com/1/image.png?jwt=fixture").unwrap();
        let external = Url::parse("https://private-user-images.githubusercontent.com.example.org/image.png").unwrap();
        assert!(is_attachment_storage(&storage));
        assert!(!is_attachment_storage(&external));
    }

    /// A request the fake server received; header names are lowercase.
    struct Received {
        method: String,
        path: String,
        headers: HashMap<String, String>,
    }

    /// A raw HTTP/1.1 response for `serve`.
    fn reply(status: &str, headers: &[(&str, &str)], body: &str) -> String {
        let headers: String = headers
            .iter()
            .map(|(name, value)| format!("{name}: {value}\r\n"))
            .collect();
        format!(
            "HTTP/1.1 {status}\r\ncontent-length: {}\r\nconnection: close\r\n{headers}\r\n{body}",
            body.len()
        )
    }

    /// A local HTTP server that answers one connection per scripted response,
    /// in order, then stops. Returns its base URL and the requests it got.
    async fn serve(responses: Vec<String>) -> (String, Arc<Mutex<Vec<Received>>>) {
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let base = format!("http://{}", listener.local_addr().unwrap());
        let received = Arc::new(Mutex::new(Vec::new()));
        let log = received.clone();
        tokio::spawn(async move {
            for response in responses {
                let (mut stream, _) = listener.accept().await.unwrap();
                let mut data = Vec::new();
                let mut chunk = [0; 4096];
                let head_end = loop {
                    let read = stream.read(&mut chunk).await.unwrap();
                    assert!(read > 0, "connection closed before the request ended");
                    data.extend_from_slice(&chunk[..read]);
                    if let Some(end) = data.windows(4).position(|window| window == b"\r\n\r\n") {
                        break end + 4;
                    }
                };
                let head = String::from_utf8_lossy(&data[..head_end]).into_owned();
                let mut lines = head.split("\r\n");
                let mut request_line = lines.next().unwrap().split(' ');
                let method = request_line.next().unwrap().to_owned();
                let path = request_line.next().unwrap().to_owned();
                let headers: HashMap<_, _> = lines
                    .filter_map(|line| line.split_once(": "))
                    .map(|(name, value)| (name.to_ascii_lowercase(), value.to_owned()))
                    .collect();
                let length: usize = headers
                    .get("content-length")
                    .map_or(0, |value| value.parse().unwrap());
                while data.len() < head_end + length {
                    let read = stream.read(&mut chunk).await.unwrap();
                    data.extend_from_slice(&chunk[..read]);
                }
                log.lock().unwrap().push(Received { method, path, headers });
                stream.write_all(response.as_bytes()).await.unwrap();
                stream.shutdown().await.unwrap();
            }
        });
        (base, received)
    }

    fn synced_repo() -> Repository {
        Repository {
            id: 1,
            provider: "github".into(),
            host: "github.com".into(),
            slug: "owner/repo".into(),
            web_url: "https://github.com/owner/repo".into(),
            default_branch: "main".into(),
            checkout_path: None,
            has_token: false,
            last_synced_at: Some("2026-01-02T03:00:00Z".into()),
            sync_error: None,
        }
    }

    const REPO_JSON: &str =
        r#"{"html_url": "https://github.com/owner/repo", "default_branch": "main"}"#;

    #[tokio::test]
    async fn reads_a_repository_from_the_fake_server() -> Result<()> {
        let (base, received) = serve(vec![reply("200 OK", &[], REPO_JSON)]).await;
        let repo = GitHub::at(&base)?.repository("owner/repo", Some("token")).await?;
        assert_eq!(repo.default_branch, "main");
        let received = received.lock().unwrap();
        assert_eq!(received[0].method, "GET");
        assert_eq!(received[0].path, "/repos/owner/repo");
        assert_eq!(received[0].headers["authorization"], "Bearer token");
        Ok(())
    }

    #[tokio::test]
    async fn reads_filter_metadata_on_repository_pages() -> Result<()> {
        let issue = r#"[{"id":1,"number":1,"title":"Issue","state":"closed","html_url":"https://github.com/owner/repo/issues/1",
          "created_at":"2026-01-01T00:00:00Z","closed_at":"2026-01-02T03:30:00Z","updated_at":"2026-01-02T03:30:00Z",
          "milestone":{"title":"Release 1"},"type":{"name":"Bug"},"locked":false,"state_reason":"completed"}]"#;
        let pull = r#"[{"id":2,"number":2,"title":"Pull","state":"closed","html_url":"https://github.com/owner/repo/pull/2",
          "updated_at":"2026-01-02T03:30:00Z","merged_at":"2026-01-02T03:30:00Z","head":{"ref":"fix/issue","sha":"abc"}}]"#;
        let (base, _) = serve(vec![reply("200 OK", &[], issue), reply("200 OK", &[], pull)]).await;
        let github = GitHub::at(&base)?;
        let repo = synced_repo();
        let items = github.page(&repo, WorkStream::Issues, 1, None, None).await?.items;
        let metadata = items[0].filter_metadata.as_ref().unwrap();
        assert_eq!(metadata.issue_type.as_deref(), Some("Bug"));
        assert_eq!(metadata.milestone.as_deref(), Some("Release 1"));
        assert_eq!(metadata.state_reason.as_deref(), Some("completed"));
        assert_eq!(metadata.locked, Some(false));
        assert_eq!(metadata.created_at.as_deref(), Some("2026-01-01T00:00:00.000Z"));
        let items = github.page(&repo, WorkStream::PullRequests, 1, None, None).await?.items;
        let metadata = items[0].filter_metadata.as_ref().unwrap();
        assert_eq!(metadata.head_ref.as_deref(), Some("fix/issue"));
        assert_eq!(metadata.merged_at.as_deref(), Some("2026-01-02T03:30:00.000Z"));
        Ok(())
    }

    #[tokio::test]
    async fn reads_the_patches_of_a_pull_request() -> Result<()> {
        let body = r#"[{"filename": "src/app.tsx", "status": "modified", "patch": "@@ -1 +1 @@\n-a\n+b"},
            {"filename": "logo.png", "status": "added"}]"#;
        let (base, received) = serve(vec![reply("200 OK", &[], body)]).await;
        let files = GitHub::at(&base)?.pull_files("owner/repo", 42, "token").await?;
        assert_eq!(files[0].path, "src/app.tsx");
        assert_eq!(files[0].patch.as_deref(), Some("@@ -1 +1 @@\n-a\n+b"));
        assert_eq!((files[1].path.as_str(), &files[1].patch), ("logo.png", &None));
        let received = received.lock().unwrap();
        assert_eq!(received[0].path, "/repos/owner/repo/pulls/42/files?per_page=100");
        assert_eq!(received[0].headers["authorization"], "Bearer token");
        Ok(())
    }

    #[tokio::test]
    async fn reads_retry_passing_failures_only() -> Result<()> {
        let (base, received) =
            serve(vec![reply("502 Bad Gateway", &[], ""), reply("200 OK", &[], REPO_JSON)]).await;
        GitHub::at(&base)?.repository("owner/repo", None).await?;
        assert_eq!(received.lock().unwrap().len(), 2);

        let unavailable = reply("503 Service Unavailable", &[], "");
        let (base, received) = serve(vec![unavailable; 3]).await;
        assert!(GitHub::at(&base)?.repository("owner/repo", None).await.is_err());
        assert_eq!(received.lock().unwrap().len(), 3);

        for status in ["404 Not Found", "401 Unauthorized"] {
            let (base, received) = serve(vec![reply(status, &[], "")]).await;
            assert!(GitHub::at(&base)?.repository("owner/repo", None).await.is_err());
            assert_eq!(received.lock().unwrap().len(), 1);
        }

        let (base, received) = serve(vec![reply(
            "403 Forbidden",
            &[("x-ratelimit-remaining", "0"), ("x-ratelimit-reset", "4102444800")],
            "",
        )])
        .await;
        let limited = GitHub::at(&base)?.repository("owner/repo", None).await;
        assert!(limited.is_err_and(|error| error.is::<RateLimited>()));
        assert_eq!(received.lock().unwrap().len(), 1);
        Ok(())
    }

    #[tokio::test]
    async fn a_failed_connection_says_what_to_do_and_nothing_else() -> Result<()> {
        // A port that was just released: nothing listens on it.
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await?;
        let base = format!("http://{}", listener.local_addr()?);
        drop(listener);
        let error = GitHub::at(&base)?.repository("owner/repo", None).await.err().unwrap();
        assert_eq!(
            format!("{error:#}"),
            "Could not reach GitHub. Check your connection, then try again."
        );
        Ok(())
    }

    #[tokio::test]
    async fn graphql_retries_queries_but_not_mutations() -> Result<()> {
        let (base, received) = serve(vec![
            reply("502 Bad Gateway", &[], ""),
            reply("200 OK", &[], r#"{"data": {"viewer": 1}}"#),
        ])
        .await;
        let data: serde_json::Value = GitHub::at(&base)?
            .graphql("query { viewer { login } }", serde_json::json!({}), "token")
            .await?;
        assert_eq!(data["viewer"], 1);
        let received = received.lock().unwrap();
        assert_eq!(received.len(), 2);
        assert_eq!((received[1].method.as_str(), received[1].path.as_str()), ("POST", "/graphql"));
        drop(received);

        let (base, received) = serve(vec![
            reply("502 Bad Gateway", &[], ""),
            reply("200 OK", &[], r#"{"data": {}}"#),
        ])
        .await;
        let sent = GitHub::at(&base)?
            .graphql::<serde_json::Value>(
                "  mutation($id: ID!) { addComment(input: { subjectId: $id, body: \"x\" }) { clientMutationId } }",
                serde_json::json!({ "id": "1" }),
                "token",
            )
            .await;
        assert!(sent.is_err());
        assert_eq!(received.lock().unwrap().len(), 1);
        Ok(())
    }

    #[tokio::test]
    async fn a_missing_scope_names_the_one_that_reading_or_changing_a_project_needs() -> Result<()> {
        let refused = reply("200 OK", &[], r#"{"errors": [{"type": "INSUFFICIENT_SCOPES", "message": "Your token has not been granted the required scopes."}]}"#);
        for (query, scope) in [("query { viewer { login } }", "-s read:project`"), ("mutation { x }", "-s project`")] {
            let (base, _) = serve(vec![refused.clone()]).await;
            let error = GitHub::at(&base)?.graphql::<serde_json::Value>(query, serde_json::json!({}), "token").await.unwrap_err();
            assert!(error.to_string().contains(scope), "{error}");
        }
        Ok(())
    }

    #[tokio::test]
    async fn a_page_sends_its_etag_and_304_means_nothing_new() -> Result<()> {
        let pull = r#"[{"id": 7, "number": 7, "title": "Change", "state": "open",
            "html_url": "https://github.com/owner/repo/pull/7", "updated_at": "2026-01-02T04:00:00Z"}]"#;
        let (base, received) = serve(vec![
            reply("200 OK", &[("etag", "\"new\"")], pull),
            reply("304 Not Modified", &[("etag", "\"new\"")], ""),
        ])
        .await;
        let github = GitHub::at(&base)?;
        let repo = synced_repo();
        let changed = github.page(&repo, WorkStream::PullRequests, 1, None, None).await?;
        assert_eq!(changed.items.len(), 1);
        assert_eq!(changed.etag.as_deref(), Some("\"new\""));
        let same = github
            .page(&repo, WorkStream::PullRequests, 1, None, Some("\"new\""))
            .await?;
        assert!(same.items.is_empty());
        assert!(!same.has_next);
        let received = received.lock().unwrap();
        assert!(!received[0].headers.contains_key("if-none-match"));
        assert_eq!(received[1].headers["if-none-match"], "\"new\"");
        Ok(())
    }

    #[tokio::test]
    async fn changed_pull_requests_come_in_small_pages_until_the_last_sync() -> Result<()> {
        let pull = |updated: &str| format!(r#"[{{"id": 7, "number": 7, "title": "Change", "state": "open",
            "html_url": "https://github.com/owner/repo/pull/7", "updated_at": "{updated}"}}]"#);
        let link = [("link", "<https://api.github.com/x?page=2>; rel=\"next\"")];
        let (base, received) = serve(vec![
            reply("200 OK", &link, &pull("2026-01-02T04:00:00Z")),
            reply("200 OK", &link, &pull("2026-01-01T00:00:00Z")),
            reply("200 OK", &[], "[]"),
            reply("200 OK", &[], "[]"),
        ])
        .await;
        let github = GitHub::at(&base)?;
        let repo = synced_repo();
        assert!(github.page(&repo, WorkStream::PullRequests, 1, None, None).await?.has_next);
        assert!(!github.page(&repo, WorkStream::PullRequests, 2, None, None).await?.has_next);
        github.page(&repo, WorkStream::Issues, 1, None, None).await?;
        let first_sync = Repository { last_synced_at: None, ..synced_repo() };
        github.page(&first_sync, WorkStream::PullRequests, 1, None, None).await?;
        let sizes: Vec<_> = received.lock().unwrap().iter()
            .map(|request| request.path.split("per_page=").nth(1).unwrap().split('&').next().unwrap().to_owned())
            .collect();
        assert_eq!(sizes, ["30", "30", "100", "100"]);
        Ok(())
    }

    #[tokio::test]
    async fn a_slow_reply_is_read_to_its_end_and_a_stalled_one_fails() -> Result<()> {
        // Sends the body in `parts` pieces 500 ms apart, then holds the connection open without another byte.
        async fn drip(parts: usize) -> String {
            let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
            let base = format!("http://{}", listener.local_addr().unwrap());
            tokio::spawn(async move {
                let (mut stream, _) = listener.accept().await.unwrap();
                let _ = stream.read(&mut [0; 4096]).await.unwrap();
                let response = reply("200 OK", &[], REPO_JSON);
                let (head, body) = response.split_at(response.len() - REPO_JSON.len());
                stream.write_all(head.as_bytes()).await.unwrap();
                for piece in body.as_bytes().chunks(body.len().div_ceil(6)).take(parts) {
                    tokio::time::sleep(Duration::from_millis(500)).await;
                    stream.write_all(piece).await.unwrap();
                }
                tokio::time::sleep(READ_TIMEOUT * 5).await;
            });
            base
        }
        let started = std::time::Instant::now();
        let repo = GitHub::at(&drip(6).await)?.repository("owner/repo", None).await?;
        assert_eq!(repo.default_branch, "main");
        assert!(started.elapsed() > READ_TIMEOUT);

        let started = std::time::Instant::now();
        let stalled = GitHub::at(&drip(1).await)?.repository("owner/repo", None).await;
        assert!(started.elapsed() < READ_TIMEOUT * 4, "ended by the server, not by the timeout");
        assert!(format!("{:#}", stalled.err().unwrap()).starts_with("Could not read GitHub's response"));
        Ok(())
    }

    #[tokio::test]
    async fn the_quota_reserve_follows_the_last_core_reply_for_each_token() -> Result<()> {
        let soon = (Utc::now() + chrono::TimeDelta::minutes(30)).timestamp();
        let past = (Utc::now() - chrono::TimeDelta::minutes(1)).timestamp();
        let quota = |remaining: &str, reset: i64, resource: &str, status: &str| {
            let reset = reset.to_string();
            reply(
                status,
                &[
                    ("x-ratelimit-limit", "5000"),
                    ("x-ratelimit-remaining", remaining),
                    ("x-ratelimit-reset", &reset),
                    ("x-ratelimit-resource", resource),
                ],
                if status.starts_with("200") { REPO_JSON } else { "" },
            )
        };
        let (base, _) = serve(vec![
            quota("400", soon, "core", "404 Not Found"),
            quota("600", soon, "core", "200 OK"),
            quota("400", past, "core", "200 OK"),
            quota("100", soon, "search", "200 OK"),
        ])
        .await;
        let github = GitHub::at(&base)?;
        assert!(github.quota_reserve_until(Some("low")).is_none());
        let _ = github.repository("owner/repo", Some("low")).await;
        assert_eq!(
            github.quota_reserve_until(Some("low")),
            DateTime::from_timestamp(soon, 0)
        );
        assert!(github.quota_reserve_until(Some("other")).is_none());
        assert!(github.quota_reserve_until(None).is_none());
        github.repository("owner/repo", Some("low")).await?;
        assert!(github.quota_reserve_until(Some("low")).is_none());
        github.repository("owner/repo", None).await?;
        assert!(github.quota_reserve_until(None).is_none());
        github.repository("owner/repo", Some("search")).await?;
        assert!(github.quota_reserve_until(Some("search")).is_none());
        Ok(())
    }

    #[tokio::test]
    async fn pull_statuses_read_reviewers_the_review_decision_and_the_ci_rollup() -> Result<()> {
        let rollup = |state: &str| format!(r#"{{"nodes": [{{"commit": {{"statusCheckRollup": {{"state": "{state}"}}}}}}]}}"#);
        let body = format!(
            r#"{{"data": {{"repository": {{"pullRequests": {{"nodes": [
              {{"number": 7, "reviewDecision": "CHANGES_REQUESTED", "commits": {},
                "reviewRequests": {{"nodes": [{{"requestedReviewer": {{"login": "ann"}}}}, {{"requestedReviewer": {{}}}}, null]}}}},
              {{"number": 8, "reviewDecision": null, "commits": {}, "reviewRequests": {{"nodes": []}}}},
              {{"number": 9, "reviewDecision": "APPROVED", "commits": {{"nodes": [{{"commit": {{"statusCheckRollup": null}}}}]}}}},
              {{"number": 10, "reviewDecision": "REVIEW_REQUIRED", "commits": {}}},
              null
            ]}}}}}}}}"#,
            rollup("ERROR"),
            rollup("EXPECTED"),
            rollup("SUCCESS"),
        );
        let (base, received) = serve(vec![reply("200 OK", &[], &body)]).await;
        let statuses = GitHub::at(&base)?.pull_statuses(&synced_repo(), "token").await?;
        let read: Vec<_> = statuses
            .iter()
            .map(|status| (status.number, status.review_decision.as_deref(), status.checks))
            .collect();
        assert_eq!(
            read,
            vec![
                (7, Some("CHANGES_REQUESTED"), Some("failure")),
                (8, None, Some("pending")),
                (9, Some("APPROVED"), None),
                (10, Some("REVIEW_REQUIRED"), Some("success")),
            ]
        );
        // A team has no login and is left out.
        assert_eq!(statuses[0].requested_reviewers, vec!["ann"]);
        assert_eq!(received.lock().unwrap()[0].path, "/graphql");

        // The REST list of pull requests names the requested reviewers itself.
        let pull: GitHubItem = serde_json::from_value(serde_json::json!({
            "id": 7, "number": 7, "title": "Change", "state": "open",
            "html_url": "https://github.com/owner/repo/pull/7", "updated_at": "2026-01-02T04:00:00Z",
            "requested_reviewers": [{ "login": "ann" }, { "login": "bob" }]
        }))?;
        assert_eq!(pull.into_item(true).requested_reviewers, vec!["ann", "bob"]);
        Ok(())
    }

    #[tokio::test]
    async fn notifications_include_read_threads_and_follow_pages_before_advancing_the_checkpoint() -> Result<()> {
        let threads = r#"[{"id": "1", "reason": "mention", "updated_at": "2026-01-02T04:00:00Z",
            "subject": {"title": "Widgets flicker", "url": "https://api.github.com/repos/Owner/Repo/issues/12",
              "latest_comment_url": "https://api.github.com/repos/Owner/Repo/issues/comments/5", "type": "Issue"},
            "repository": {"full_name": "Owner/Repo"}}]"#;
        let stamp = "Fri, 02 Jan 2026 04:00:00 GMT";
        let (base, received) = serve(vec![
            reply("200 OK", &[("last-modified", stamp), ("x-poll-interval", "120"), ("link", "</notifications?page=2>; rel=\"next\"")], threads),
            reply("200 OK", &[], &threads.replace("/issues/12", "/issues/13")),
            reply("304 Not Modified", &[], ""),
        ])
        .await;
        let github = GitHub::at(&base)?;
        let since = "2026-01-02T03:30:01Z".parse()?;
        let changed = github.notifications("token", None, since).await?;
        let page = changed.threads.unwrap();
        assert_eq!(page.len(), 2);
        assert_eq!(page[0].subject.kind, "Issue");
        assert_eq!(page[0].reason, "mention");
        assert_eq!(page[0].repository.full_name, "Owner/Repo");
        assert_eq!(changed.last_modified.as_deref(), Some(stamp));
        assert_eq!(changed.poll_interval, 120);
        assert!(page[1].subject.url.as_deref().unwrap().ends_with("/issues/13"));
        let same = github.notifications("token", Some(stamp), since).await?;
        assert!(same.threads.is_none());
        assert_eq!(same.poll_interval, 60);
        let received = received.lock().unwrap();
        let request = "/notifications?all=true&since=2026-01-02T03%3A30%3A00Z&per_page=50";
        assert_eq!(received[0].path, request);
        assert_eq!(received[1].path, format!("{request}&page=2"));
        assert_eq!(received[0].headers["authorization"], "Bearer token");
        assert!(!received[0].headers.contains_key("if-modified-since"));
        assert!(!received[1].headers.contains_key("if-modified-since"));
        assert_eq!(received[2].headers["if-modified-since"], stamp);
        Ok(())
    }

    #[test]
    fn repository_inputs_and_remote_pr_states_are_normalized() -> Result<()> {
        assert_eq!(
            parse_slug(" https://github.com/Owner/Repo.git ")?,
            "owner/repo"
        );
        assert!(parse_slug("https://github.com/owner/../").is_err());
        assert!(parse_slug("https://other.example/owner/repo").is_err());
        let pull: GitHubItem = serde_json::from_value(serde_json::json!({
            "id": 99, "number": 2, "title": "Merged change", "state": "closed", "assignees": null,
            "html_url": "https://github.com/owner/repo/pull/2",
            "updated_at": "2026-01-02T03:00:00Z",
            "merged_at": "2026-01-02T03:00:00Z",
            "base": { "ref": "main", "sha": "base" },
            "head": { "ref": "topic", "sha": "head" }
        }))?;
        let item = pull.into_item(true);
        assert_eq!(item.state, "merged");
        assert_eq!(item.base_ref.as_deref(), Some("main"));
        assert_eq!(item.head_sha.as_deref(), Some("head"));
        Ok(())
    }
}
