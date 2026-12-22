//! GitHub notification threads point to items. Their timelines identify the actions and actors.

use anyhow::{Context, Result};
use chrono::{DateTime, Utc};
use serde::Deserialize;

use crate::{
    github::{GitHub, NotificationThread, ResourceNotFound},
    model::{NotificationEvent, Repository},
};

pub struct Subject {
    pub repository_id: i64,
    pub slug: String,
    pub kind: &'static str,
    pub number: i64,
    reason: String,
}

impl Subject {
    pub fn from_thread(
        thread: NotificationThread,
        repos: &[Repository],
        since: DateTime<Utc>,
    ) -> Option<Self> {
        if thread.updated_at < since {
            return None;
        }
        let kind = match thread.subject.kind.as_str() {
            "Issue" => "issue",
            "PullRequest" => "pull_request",
            _ => return None,
        };
        let repo = repos
            .iter()
            .find(|repo| repo.slug.eq_ignore_ascii_case(&thread.repository.full_name))?;
        let number = thread.subject.url?.rsplit('/').next()?.parse().ok()?;
        Some(Self {
            repository_id: repo.id,
            slug: repo.slug.clone(),
            kind,
            number,
            reason: thread.reason,
        })
    }
}

pub struct Activity {
    pub id: String,
    pub kind: NotificationEvent,
    pub actor: String,
    pub at: DateTime<Utc>,
}

pub struct ItemActivity {
    pub title: String,
    pub events: Vec<Activity>,
}

const COMMON_TYPES: &str =
    "ISSUE_COMMENT, ASSIGNED_EVENT, UNASSIGNED_EVENT, CLOSED_EVENT, REOPENED_EVENT";
const PULL_TYPES: &str = "PULL_REQUEST_REVIEW, REVIEW_REQUESTED_EVENT, REVIEW_REQUEST_REMOVED_EVENT, MERGED_EVENT, READY_FOR_REVIEW_EVENT, CONVERT_TO_DRAFT_EVENT";
const COMMON_EVENTS: &str = "
  ... on IssueComment { id author { login } createdAt bodyHTML }
  ... on AssignedEvent { id actor { login } createdAt recipient: assignee { ... on User { login } } }
  ... on UnassignedEvent { id actor { login } createdAt recipient: assignee { ... on User { login } } }
  ... on ClosedEvent { id actor { login } createdAt }
  ... on ReopenedEvent { id actor { login } createdAt }";
const PULL_EVENTS: &str = "
  ... on PullRequestReview { id author { login } submittedAt state bodyHTML comments(first: 20) { nodes { bodyHTML } } }
  ... on ReviewRequestedEvent { id actor { login } createdAt recipient: requestedReviewer { ... on User { login } } }
  ... on ReviewRequestRemovedEvent { id actor { login } createdAt recipient: requestedReviewer { ... on User { login } } }
  ... on MergedEvent { id actor { login } createdAt }
  ... on ReadyForReviewEvent { id actor { login } createdAt }
  ... on ConvertToDraftEvent { id actor { login } createdAt }";

fn activity_query(kind: &str) -> String {
    let (field, types, pull_fields, fragments, login_var) = if kind == "pull_request" {
        ("pullRequest", format!("{COMMON_TYPES}, {PULL_TYPES}"),
         "mergedAt mergedBy { login }
          reviewRequests(first: 100) { nodes { requestedReviewer { ... on User { login } } } }
          reviews(first: 1, author: $login, states: [APPROVED, CHANGES_REQUESTED, COMMENTED, DISMISSED]) { totalCount }",
          PULL_EVENTS, ", $login: String!")
    } else {
        ("issue", COMMON_TYPES.into(), "", "", "")
    };
    format!("query NotificationActivity($owner: String!, $name: String!, $number: Int!, $since: DateTime!, $after: String{login_var}) {{
      repository(owner: $owner, name: $name) {{ item: {field}(number: $number) {{
        id title createdAt author {{ login }} bodyHTML assignees(first: 100) {{ nodes {{ login }} }}
        {pull_fields}
        timelineItems(first: 100, after: $after, since: $since, itemTypes: [{types}]) {{
          nodes {{ __typename {COMMON_EVENTS} {fragments} }}
          pageInfo {{ hasNextPage endCursor }}
        }}
      }} }}
    }}")
}

#[derive(Deserialize)]
struct Nodes<T> {
    nodes: Option<Vec<Option<T>>>,
}

impl<T> Nodes<T> {
    fn entries(&self) -> impl Iterator<Item = &T> {
        self.nodes.iter().flatten().flatten()
    }
}

#[derive(Deserialize)]
struct Login {
    login: Option<String>,
}

impl Login {
    fn is(&self, login: &str) -> bool {
        self.login
            .as_deref()
            .is_some_and(|name| name.eq_ignore_ascii_case(login))
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Request {
    requested_reviewer: Option<Login>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Count {
    total_count: usize,
}

#[derive(Deserialize)]
struct Body {
    #[serde(rename = "bodyHTML")]
    body_html: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct TimelineEvent {
    id: String,
    #[serde(rename = "__typename")]
    event_type: String,
    actor: Option<Login>,
    author: Option<Login>,
    created_at: Option<DateTime<Utc>>,
    submitted_at: Option<DateTime<Utc>>,
    recipient: Option<Login>,
    state: Option<String>,
    #[serde(rename = "bodyHTML")]
    body_html: Option<String>,
    comments: Option<Nodes<Body>>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct PageInfo {
    has_next_page: bool,
    end_cursor: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Timeline {
    #[serde(flatten)]
    events: Nodes<TimelineEvent>,
    page_info: PageInfo,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Item {
    id: String,
    title: String,
    created_at: DateTime<Utc>,
    author: Option<Login>,
    #[serde(rename = "bodyHTML")]
    body_html: String,
    assignees: Nodes<Login>,
    review_requests: Option<Nodes<Request>>,
    reviews: Option<Count>,
    merged_at: Option<DateTime<Utc>>,
    merged_by: Option<Login>,
    timeline_items: Timeline,
}

fn mentions(html: &str, login: &str) -> bool {
    // GitHub renders a valid mention as a profile link, leaving code and team handles distinct.
    let handle = format!("@{login}");
    html.split("<a ").skip(1).any(|anchor| {
        anchor.split_once('>').is_some_and(|(attrs, rest)| {
            attrs
                .split_once("class=\"")
                .and_then(|(_, value)| value.split_once('"'))
                .is_some_and(|(class, _)| {
                    class
                        .split_ascii_whitespace()
                        .any(|class| class == "user-mention")
                })
                && rest
                    .split_once("</a>")
                    .is_some_and(|(name, _)| name.eq_ignore_ascii_case(&handle))
        })
    })
}

fn activity(
    id: String,
    kind: NotificationEvent,
    actor: Option<&Login>,
    at: DateTime<Utc>,
    since: DateTime<Utc>,
    login: &str,
) -> Option<Activity> {
    let actor = actor.and_then(|actor| actor.login.as_deref())?;
    (at >= since && !actor.eq_ignore_ascii_case(login)).then(|| Activity {
        id,
        kind,
        actor: actor.into(),
        at,
    })
}

impl Item {
    fn activities(&self, subject: &Subject, login: &str, since: DateTime<Utc>) -> Vec<Activity> {
        use NotificationEvent::*;
        let personal = subject.reason == "comment"
            || self.author.as_ref().is_some_and(|author| author.is(login))
            || self.assignees.entries().any(|assignee| assignee.is(login))
            || self
                .reviews
                .as_ref()
                .is_some_and(|reviews| reviews.total_count > 0)
            || self.review_requests.as_ref().is_some_and(|requests| {
                requests.entries().any(|request| {
                    request
                        .requested_reviewer
                        .as_ref()
                        .is_some_and(|reviewer| reviewer.is(login))
                })
            });

        let mut events = Vec::new();
        if mentions(&self.body_html, login) {
            events.extend(activity(
                self.id.clone(),
                Mention,
                self.author.as_ref(),
                self.created_at,
                since,
                login,
            ));
        }
        for event in self.timeline_items.events.entries() {
            let to_me = event
                .recipient
                .as_ref()
                .is_some_and(|recipient| recipient.is(login));
            let mentioned = || {
                event
                    .body_html
                    .as_deref()
                    .is_some_and(|html| mentions(html, login))
                    || event.comments.as_ref().is_some_and(|comments| {
                        comments
                            .entries()
                            .any(|comment| mentions(&comment.body_html, login))
                    })
            };
            let (kind, actor, at) = match event.event_type.as_str() {
                "IssueComment" => {
                    let kind = if mentioned() {
                        CommentMention
                    } else if personal {
                        Comment
                    } else {
                        continue;
                    };
                    (kind, event.author.as_ref(), event.created_at)
                }
                "PullRequestReview" => {
                    let kind = match event.state.as_deref() {
                        Some("CHANGES_REQUESTED") if personal => ChangesRequested,
                        Some("APPROVED") if personal => Approved,
                        Some("COMMENTED" | "APPROVED" | "CHANGES_REQUESTED") if mentioned() => {
                            CommentMention
                        }
                        Some("COMMENTED") if personal => ReviewCommented,
                        _ => continue,
                    };
                    (kind, event.author.as_ref(), event.submitted_at)
                }
                "AssignedEvent" if to_me => (Assign, event.actor.as_ref(), event.created_at),
                "UnassignedEvent" if to_me => (Unassign, event.actor.as_ref(), event.created_at),
                "ReviewRequestedEvent" if to_me => {
                    (ReviewRequested, event.actor.as_ref(), event.created_at)
                }
                "ReviewRequestRemovedEvent" if to_me => {
                    (ReviewRequestRemoved, event.actor.as_ref(), event.created_at)
                }
                "MergedEvent" if personal => (
                    Merged,
                    self.merged_by.as_ref().or(event.actor.as_ref()),
                    event.created_at,
                ),
                // A merge may have a companion close event. An earlier, separate close still counts.
                "ClosedEvent"
                    if personal
                        && self.merged_at.is_none_or(|merged| {
                            event.created_at.is_some_and(|at| at < merged)
                        }) =>
                {
                    (Closed, event.actor.as_ref(), event.created_at)
                }
                "ReopenedEvent" if personal => (Reopened, event.actor.as_ref(), event.created_at),
                "ReadyForReviewEvent" if personal => {
                    (ReadyForReview, event.actor.as_ref(), event.created_at)
                }
                "ConvertToDraftEvent" if personal => {
                    (ConvertedToDraft, event.actor.as_ref(), event.created_at)
                }
                _ => continue,
            };
            if let Some(at) = at {
                events.extend(activity(event.id.clone(), kind, actor, at, since, login));
            }
        }
        events
    }
}

pub async fn read(
    github: &GitHub,
    token: &str,
    login: &str,
    subject: &Subject,
    since: DateTime<Utc>,
) -> Result<Option<ItemActivity>> {
    #[derive(Deserialize)]
    struct Response {
        repository: Option<Repo>,
    }
    #[derive(Deserialize)]
    struct Repo {
        item: Option<Item>,
    }

    let (owner, name) = subject
        .slug
        .split_once('/')
        .context("Invalid repository slug")?;
    let query = activity_query(subject.kind);
    let mut after = None::<String>;
    let mut events = Vec::new();
    loop {
        let mut variables = serde_json::json!({ "owner": owner, "name": name, "number": subject.number, "since": since, "after": after });
        if subject.kind == "pull_request" {
            variables["login"] = login.into();
        }
        let result = github.graphql::<Response>(&query, variables, token).await;
        let data = match result {
            Ok(data) => data,
            Err(error) if error.is::<ResourceNotFound>() => return Ok(None),
            Err(error) => return Err(error),
        };
        let Some(item) = data.repository.and_then(|repo| repo.item) else {
            return Ok(None);
        };
        events.extend(item.activities(subject, login, since));
        if !item.timeline_items.page_info.has_next_page {
            return Ok(Some(ItemActivity {
                title: item.title,
                events,
            }));
        }
        after = Some(
            item.timeline_items
                .page_info
                .end_cursor
                .context("GitHub omitted the next timeline cursor")?,
        );
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{json, Value};

    const RECENT: &str = "2026-12-21T08:00:00Z";
    const MERGED: &str = "2026-12-21T09:00:00Z";

    fn subject(reason: &str) -> Subject {
        Subject {
            repository_id: 1,
            slug: "owner/repo".into(),
            kind: "pull_request",
            number: 42,
            reason: reason.into(),
        }
    }

    fn item(author: &str, nodes: Vec<Value>) -> Item {
        serde_json::from_value(json!({
            "id": "item", "title": "Improve the picker", "createdAt": "2026-12-20T00:00:00Z",
            "author": {"login": author}, "bodyHTML": "", "assignees": {"nodes": []},
            "timelineItems": {"nodes": nodes, "pageInfo": {"hasNextPage": false}}
        }))
        .unwrap()
    }

    fn action(id: &str, ty: &str, actor: &str, at: &str) -> Value {
        json!({"__typename": ty, "id": id, "actor": {"login": actor}, "createdAt": at})
    }

    fn review(id: &str, state: &str, author: &str) -> Value {
        json!({"__typename": "PullRequestReview", "id": id, "state": state,
            "author": {"login": author}, "createdAt": "2026-12-20T00:00:00Z", "submittedAt": RECENT})
    }

    fn comment(id: &str, author: &str, body: &str) -> Value {
        json!({"__typename": "IssueComment", "id": id, "author": {"login": author},
            "createdAt": RECENT, "bodyHTML": body})
    }

    fn request(id: &str, actor: &str, recipient: Value) -> Value {
        let mut event = action(id, "ReviewRequestedEvent", actor, RECENT);
        event["recipient"] = recipient;
        event
    }

    #[test]
    fn reports_the_actual_action_and_skips_self_actions_and_the_close_caused_by_merge() {
        use NotificationEvent::*;
        let mut pr = item(
            "ALICE",
            vec![
                request("ask", "bob", json!({"login":"Alice"})),
                request("self-ask", "Alice", json!({"login":"Alice"})),
                request("team-ask", "bob", json!({})),
                request("ask-someone-else", "bob", json!({"login":"sam"})),
                review("changes", "CHANGES_REQUESTED", "bob"),
                review("approved", "APPROVED", "dee"),
                review("review-comment", "COMMENTED", "lee"),
                review("self-review", "COMMENTED", "alice"),
                comment("comment", "bob", "<p>Good point</p>"),
                comment("self-comment", "ALICE", "<p>Thanks</p>"),
                action("self-close", "ClosedEvent", "alice", RECENT),
                action("separate-close", "ClosedEvent", "bob", RECENT),
                action("merge", "MergedEvent", "bob", MERGED),
                action("automatic-close", "ClosedEvent", "bob", MERGED),
            ],
        );
        pr.merged_at = Some(MERGED.parse().unwrap());
        let events = pr.activities(
            &subject("review_requested"),
            "alice",
            RECENT.parse().unwrap(),
        );
        assert_eq!(
            events
                .iter()
                .map(|event| (event.id.as_str(), event.kind, event.actor.as_str()))
                .collect::<Vec<_>>(),
            vec![
                ("ask", ReviewRequested, "bob"),
                ("changes", ChangesRequested, "bob"),
                ("approved", Approved, "dee"),
                ("review-comment", ReviewCommented, "lee"),
                ("comment", Comment, "bob"),
                ("separate-close", Closed, "bob"),
                ("merge", Merged, "bob"),
            ]
        );
        pr.merged_by = Some(Login {
            login: Some("Alice".into()),
        });
        assert!(!pr
            .activities(&subject("author"), "alice", RECENT.parse().unwrap())
            .iter()
            .any(|event| event.kind == Merged));
    }

    #[test]
    fn an_old_mention_does_not_subscribe_the_user_to_other_peoples_work() {
        let pr = item(
            "bob",
            vec![
                comment(
                    "real",
                    "bob",
                    r#"<a class="user-mention notranslate" href="https://github.com/alice">@Alice</a>"#,
                ),
                comment("code", "bob", "<code>@alice</code>"),
                comment("team", "bob", r#"<a class="team-mention">@alice/team</a>"#),
                action("closed", "ClosedEvent", "bob", RECENT),
            ],
        );
        let events = pr.activities(&subject("mention"), "alice", RECENT.parse().unwrap());
        assert_eq!(
            events
                .iter()
                .map(|event| event.id.as_str())
                .collect::<Vec<_>>(),
            ["real"]
        );
        assert_eq!(events[0].kind, NotificationEvent::CommentMention);
        assert!(pr
            .activities(&subject("mention"), "alice", MERGED.parse().unwrap())
            .is_empty());
    }
}
