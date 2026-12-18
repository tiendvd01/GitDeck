//! GitHub Projects (v2) shown as a board, read live through GraphQL with the GitHub CLI token.

use anyhow::{bail, Result};
use serde::{Deserialize, Serialize};
use serde_json::json;

use crate::github::GitHub;

#[derive(Serialize, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ProjectRef {
    owner: String,
    number: i64,
    title: String,
    url: String,
}

#[derive(Serialize, Deserialize, Debug, PartialEq, Clone)]
pub struct Column {
    id: String,
    name: String,
    color: String,
}

#[derive(Serialize, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Card {
    id: String,
    /// Option id of the column field; None when the item has no value.
    column: Option<String>,
    /// issue, pull_request or draft_issue.
    kind: &'static str,
    number: Option<i64>,
    title: String,
    /// open, closed, merged or draft, as in work items.
    state: String,
    repo: Option<String>,
    url: Option<String>,
    assignees: Vec<String>,
}

#[derive(Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ProjectBoard {
    title: String,
    url: String,
    /// The column field: the project's Status.
    field: String,
    columns: Vec<Column>,
    cards: Vec<Card>,
    /// More items than GitDeck reads in one go.
    truncated: bool,
}

const MAX_PAGES: usize = 20; // 2,000 items

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Owner<T> {
    repository_owner: Option<T>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Nodes<T> {
    nodes: Vec<Option<T>>,
}

impl<T> Nodes<T> {
    fn into_vec(self) -> Vec<T> {
        self.nodes.into_iter().flatten().collect()
    }
}

/// Open projects of each owner, most recently updated first.
pub async fn list(github: &GitHub, token: &str, owners: &[String], search: &str) -> Result<Vec<ProjectRef>> {
    #[derive(Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct Projects {
        login: String,
        projects_v2: Option<Nodes<ProjectNode>>,
    }
    #[derive(Deserialize)]
    struct ProjectNode {
        number: i64,
        title: String,
        url: String,
        closed: bool,
    }
    const QUERY: &str = "query($login: String!, $search: String!) {
      repositoryOwner(login: $login) { login ... on ProjectV2Owner {
        projectsV2(first: 30, query: $search, orderBy: {field: UPDATED_AT, direction: DESC}) { nodes { number title url closed } }
      } } }";
    let mut out = Vec::new();
    for owner in owners {
        let reply: Owner<Projects> = github
            .graphql(QUERY, json!({ "login": owner, "search": search.trim() }), token)
            .await?;
        let Some(found) = reply.repository_owner else { continue };
        let login = found.login;
        out.extend(
            found
                .projects_v2
                .map(Nodes::into_vec)
                .unwrap_or_default()
                .into_iter()
                .filter(|project| !project.closed)
                .map(|project| ProjectRef {
                    owner: login.clone(),
                    number: project.number,
                    title: project.title,
                    url: project.url,
                }),
        );
    }
    Ok(out)
}

/// A single-select field. A Status field of another type comes back as `{}` from the fragment, so both default to empty.
#[derive(Deserialize, Default)]
#[serde(default)]
struct SelectField {
    name: String,
    options: Vec<Column>,
}

impl SelectField {
    fn usable(&self) -> bool {
        !self.name.is_empty()
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Login {
    login: String,
}

#[derive(Deserialize)]
#[serde(tag = "__typename")]
enum Content {
    Issue {
        number: i64,
        title: String,
        state: String,
        url: String,
        repository: Repo,
        assignees: Nodes<Login>,
    },
    PullRequest {
        number: i64,
        title: String,
        state: String,
        #[serde(rename = "isDraft")]
        is_draft: bool,
        url: String,
        repository: Repo,
        assignees: Nodes<Login>,
    },
    DraftIssue {
        title: String,
        assignees: Nodes<Login>,
    },
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Repo {
    name_with_owner: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct OptionValue {
    option_id: Option<String>,
}

#[derive(Deserialize)]
struct ItemNode {
    id: String,
    value: Option<OptionValue>,
    content: Option<Content>,
}

/// A project item as a card. Items whose content the token cannot see are dropped.
fn card(node: ItemNode) -> Option<Card> {
    let column = node.value.and_then(|value| value.option_id);
    let logins = |assignees: Nodes<Login>| assignees.into_vec().into_iter().map(|user| user.login).collect();
    Some(match node.content? {
        Content::Issue { number, title, state, url, repository, assignees } => Card {
            id: node.id,
            column,
            kind: "issue",
            number: Some(number),
            title,
            state: state.to_ascii_lowercase(),
            repo: Some(repository.name_with_owner.to_ascii_lowercase()),
            url: Some(url),
            assignees: logins(assignees),
        },
        Content::PullRequest { number, title, state, is_draft, url, repository, assignees } => Card {
            id: node.id,
            column,
            kind: "pull_request",
            number: Some(number),
            title,
            state: if state == "OPEN" && is_draft { "draft".into() } else { state.to_ascii_lowercase() },
            repo: Some(repository.name_with_owner.to_ascii_lowercase()),
            url: Some(url),
            assignees: logins(assignees),
        },
        Content::DraftIssue { title, assignees } => Card {
            id: node.id,
            column,
            kind: "draft_issue",
            number: None,
            title,
            state: "open".into(),
            repo: None,
            url: None,
            assignees: logins(assignees),
        },
    })
}

/// A project's board: the options of its Status field as columns, and every item that `filter` keeps.
/// `filter` is GitHub's project filter syntax (`status:Todo assignee:@me sprint:@current`), applied by GitHub.
pub async fn board(github: &GitHub, token: &str, owner: &str, number: i64, filter: &str) -> Result<ProjectBoard> {
    #[derive(Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct Project<T> {
        project_v2: Option<T>,
    }
    #[derive(Deserialize)]
    struct Meta {
        title: String,
        url: String,
        status: Option<SelectField>,
    }
    const META: &str = "query($owner: String!, $number: Int!) {
      repositoryOwner(login: $owner) { ... on ProjectV2Owner { projectV2(number: $number) {
        title url
        status: field(name: \"Status\") { ... on ProjectV2SingleSelectField { name options { id name color } } }
      } } } }";
    let reply: Owner<Project<Meta>> = github
        .graphql(META, json!({ "owner": owner, "number": number }), token)
        .await?;
    let Some(meta) = reply.repository_owner.and_then(|owner| owner.project_v2) else {
        bail!("GitHub could not find project {owner}/{number}, or this account cannot open it.");
    };
    let Some(field) = meta.status.filter(SelectField::usable) else {
        bail!("This project has no single-select Status field to use as columns.");
    };
    let filter = filter.trim();

    #[derive(Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct PageInfo {
        has_next_page: bool,
        end_cursor: Option<String>,
    }
    #[derive(Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct Items {
        page_info: PageInfo,
        nodes: Vec<Option<ItemNode>>,
    }
    #[derive(Deserialize)]
    struct WithItems {
        items: Items,
    }
    const ITEMS: &str = "query($owner: String!, $number: Int!, $field: String!, $filter: String!, $after: String) {
      repositoryOwner(login: $owner) { ... on ProjectV2Owner { projectV2(number: $number) {
        items(first: 100, after: $after, query: $filter) { pageInfo { hasNextPage endCursor } nodes {
          id
          value: fieldValueByName(name: $field) { ... on ProjectV2ItemFieldSingleSelectValue { optionId } }
          content { __typename
            ... on Issue { number title state url repository { nameWithOwner } assignees(first: 10) { nodes { login } } }
            ... on PullRequest { number title state isDraft url repository { nameWithOwner } assignees(first: 10) { nodes { login } } }
            ... on DraftIssue { title assignees(first: 10) { nodes { login } } }
          }
        } }
      } } } }";
    let mut cards = Vec::new();
    let mut after: Option<String> = None;
    let mut truncated = false;
    for page in 0.. {
        if page == MAX_PAGES {
            truncated = true;
            break;
        }
        let reply: Owner<Project<WithItems>> = github
            .graphql(
                ITEMS,
                json!({ "owner": owner, "number": number, "field": field.name, "filter": filter, "after": after }),
                token,
            )
            .await?;
        let Some(items) = reply.repository_owner.and_then(|owner| owner.project_v2).map(|project| project.items) else {
            break;
        };
        cards.extend(items.nodes.into_iter().flatten().filter_map(card));
        if !items.page_info.has_next_page {
            break;
        }
        after = items.page_info.end_cursor;
    }

    Ok(ProjectBoard {
        title: meta.title,
        url: meta.url,
        field: field.name,
        columns: field.options,
        cards,
        truncated,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn items_become_cards_with_work_item_states() {
        let nodes: Vec<Option<ItemNode>> = serde_json::from_value(json!([
            { "id": "1", "value": { "optionId": "a" }, "content": { "__typename": "PullRequest", "number": 7, "title": "Draft PR",
              "state": "OPEN", "isDraft": true, "url": "https://github.com/O/R/pull/7", "repository": { "nameWithOwner": "O/R" },
              "assignees": { "nodes": [{ "login": "ann" }] } } },
            { "id": "2", "value": {}, "content": { "__typename": "Issue", "number": 8, "title": "Bug", "state": "CLOSED",
              "url": "https://github.com/O/R/issues/8", "repository": { "nameWithOwner": "O/R" }, "assignees": { "nodes": [] } } },
            { "id": "3", "value": null, "content": { "__typename": "DraftIssue", "title": "Idea", "assignees": { "nodes": [] } } },
            { "id": "4", "value": null, "content": null }
        ]))
        .unwrap();
        let cards: Vec<Card> = nodes.into_iter().flatten().filter_map(card).collect();
        assert_eq!(cards.len(), 3, "an item the token cannot see is dropped");
        assert_eq!((cards[0].state.as_str(), cards[0].column.as_deref(), cards[0].repo.as_deref()), ("draft", Some("a"), Some("o/r")));
        assert_eq!((cards[1].state.as_str(), cards[1].column.as_deref()), ("closed", None));
        assert_eq!((cards[2].kind, cards[2].url.as_deref()), ("draft_issue", None));
    }
}
