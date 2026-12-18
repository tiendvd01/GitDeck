use std::time::Duration;

use anyhow::{bail, Context, Result};
use async_trait::async_trait;
use chrono::{DateTime, Utc};
use reqwest::{Client, StatusCode, Url};
use serde::{de::DeserializeOwned, Deserialize};

use crate::model::Repository;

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

#[async_trait]
pub trait SourceProvider: Send + Sync {
    async fn page(
        &self,
        repo: &Repository,
        stream: WorkStream,
        page: u32,
        token: Option<&str>,
    ) -> Result<RemotePage>;
}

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
    pub url: String,
    pub updated_at: DateTime<Utc>,
    pub base_ref: Option<String>,
    pub base_sha: Option<String>,
    pub head_sha: Option<String>,
}

#[derive(Deserialize)]
struct User {
    login: String,
}

#[derive(Deserialize)]
struct RepoName {
    full_name: String,
}

#[derive(Deserialize)]
struct Label {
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
    html_url: String,
    updated_at: DateTime<Utc>,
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
            url: self.html_url,
            updated_at: self.updated_at,
            base_ref,
            base_sha,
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

pub struct GitHub {
    client: Client,
}

impl GitHub {
    pub fn new() -> Result<Self> {
        let _ = rustls::crypto::ring::default_provider().install_default();
        let client = Client::builder()
            .user_agent("GitDeck/0.1")
            .connect_timeout(Duration::from_secs(12))
            .timeout(Duration::from_secs(30))
            .build()?;
        Ok(Self { client })
    }

    async fn get<T: DeserializeOwned>(
        &self,
        path: &str,
        query: &[(&str, &str)],
        token: Option<&str>,
    ) -> Result<(T, bool)> {
        let mut request = self
            .client
            .get(format!("https://api.github.com/{path}"))
            .query(query)
            .header("Accept", "application/vnd.github+json")
            .header("X-GitHub-Api-Version", "2022-11-28");
        if let Some(token) = token {
            request = request.bearer_auth(token.trim());
        }
        let response = request.send().await.context("Could not reach GitHub")?;
        let status = response.status();
        let headers = response.headers();
        let next = headers
            .get("link")
            .and_then(|value| value.to_str().ok())
            .is_some_and(|value| value.split(',').any(|link| link.contains("rel=\"next\"")));
        if !status.is_success() {
            if status == StatusCode::UNAUTHORIZED {
                bail!("GitHub rejected the token. Reconnect the repository with a valid token.");
            }
            if status == StatusCode::NOT_FOUND {
                bail!("GitHub could not find the repository or resource. Check access and token permissions.");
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
        Ok((
            response
                .json()
                .await
                .context("Could not read GitHub's response")?,
            next,
        ))
    }

    pub async fn repository(&self, slug: &str, token: Option<&str>) -> Result<RemoteRepo> {
        let (repo, _) = self.get(&format!("repos/{slug}"), &[], token).await?;
        Ok(repo)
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
        let response = self
            .client
            .post("https://api.github.com/graphql")
            .bearer_auth(token.trim())
            .json(&serde_json::json!({ "query": query, "variables": variables }))
            .send()
            .await
            .context("Could not reach GitHub")?;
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
            if error.kind.as_deref() == Some("INSUFFICIENT_SCOPES") {
                bail!("The GitHub CLI login cannot read projects. Run `gh auth refresh -s read:project`, then try again.");
            }
            bail!("GitHub: {}", error.message);
        }
        reply.data.context("GitHub returned no data")
    }

    /// The login that owns a token.
    pub async fn login(&self, token: &str) -> Result<String> {
        let (user, _): (User, _) = self.get("user", &[], Some(token)).await?;
        Ok(user.login)
    }

    /// Repositories the token's account can open, most recently updated first.
    pub async fn user_repositories(&self, token: &str) -> Result<Vec<String>> {
        let (repos, _): (Vec<RepoName>, _) = self
            .get(
                "user/repos",
                &[
                    ("sort", "updated"),
                    ("per_page", "100"),
                    ("affiliation", "owner,collaborator,organization_member"),
                ],
                Some(token),
            )
            .await?;
        Ok(repos
            .into_iter()
            .map(|repo| repo.full_name.to_ascii_lowercase())
            .collect())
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
            ("per_page", "100"),
            ("page", page_string.as_str()),
        ];
        let since_string =
            since.map(|time| time.to_rfc3339_opts(chrono::SecondsFormat::Secs, true));
        if let Some(since) = since_string.as_deref().filter(|_| !is_pull) {
            query.push(("since", since));
        }
        let (items, next): (Vec<GitHubItem>, _) = self.get(&path, &query, token).await?;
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
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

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
