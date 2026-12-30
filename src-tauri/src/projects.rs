//! GitHub Projects (v2) shown as a board, read live through GraphQL with the GitHub CLI token, and the change of an
//! item's field on one.

use std::collections::BTreeMap;

use anyhow::{bail, Result};
use chrono::NaiveDate;
use serde::{Deserialize, Serialize};
use serde_json::json;

use crate::details::{ask, node_id, GraphQl};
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
    labels: Vec<String>,
    /// Values of the item's date, iteration and single-select fields, by field name. Iterations come whole; a single
    /// select gives its option id.
    dates: BTreeMap<String, String>,
    iterations: BTreeMap<String, Iteration>,
    options: BTreeMap<String, String>,
}

#[derive(Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ProjectBoard {
    id: String,
    title: String,
    url: String,
    /// The account may change the project's items.
    can_update: bool,
    filter: String,
    /// The column field: the project's Status.
    field: String,
    columns: Vec<Column>,
    fields: Fields,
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

/// A single-select field: the board's columns, or a way to group the timeline.
#[derive(Serialize, Debug)]
pub struct SelectField {
    name: String,
    options: Vec<Column>,
}

#[derive(Serialize, Deserialize, Debug, PartialEq, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Iteration {
    id: String,
    title: String,
    /// YYYY-MM-DD.
    start_date: String,
    /// Days.
    duration: i64,
}

#[derive(Serialize, Debug)]
pub struct IterationField {
    name: String,
    /// Completed, current and future iterations, by start date.
    iterations: Vec<Iteration>,
}

/// The fields GitDeck uses: dates, iterations and single selects, in the project's order.
#[derive(Serialize, Debug, Default)]
pub struct Fields {
    /// Node ids by field name, to change a value.
    ids: BTreeMap<String, String>,
    dates: Vec<String>,
    iterations: Vec<IterationField>,
    selects: Vec<SelectField>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct IterationConfig {
    iterations: Vec<Iteration>,
    completed_iterations: Vec<Iteration>,
}

#[derive(Deserialize)]
#[serde(tag = "__typename")]
enum FieldNode {
    ProjectV2Field {
        id: String,
        name: String,
        #[serde(rename = "dataType")]
        data_type: String,
    },
    ProjectV2IterationField {
        id: String,
        name: String,
        configuration: IterationConfig,
    },
    ProjectV2SingleSelectField {
        id: String,
        name: String,
        #[serde(default)]
        options: Vec<Column>,
    },
    #[serde(other)]
    Other,
}

fn fields(nodes: Vec<FieldNode>) -> Fields {
    let mut fields = Fields::default();
    for node in nodes {
        match node {
            FieldNode::ProjectV2Field { id, name, data_type } if data_type == "DATE" => {
                fields.ids.insert(name.clone(), id);
                fields.dates.push(name);
            }
            FieldNode::ProjectV2IterationField { id, name, configuration } => {
                let mut iterations = [configuration.completed_iterations, configuration.iterations].concat();
                iterations.sort_by(|a, b| a.start_date.cmp(&b.start_date));
                fields.ids.insert(name.clone(), id);
                fields.iterations.push(IterationField { name, iterations });
            }
            FieldNode::ProjectV2SingleSelectField { id, name, options } => {
                fields.ids.insert(name.clone(), id);
                fields.selects.push(SelectField { name, options });
            }
            _ => {}
        }
    }
    fields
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
        labels: Option<Nodes<Named>>,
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
        labels: Option<Nodes<Named>>,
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
struct Named {
    name: String,
}

/// A field value of an item; values of other kinds (text, number, people…) are skipped.
#[derive(Deserialize)]
#[serde(tag = "__typename")]
enum ValueNode {
    ProjectV2ItemFieldDateValue {
        date: Option<String>,
        field: Named,
    },
    #[serde(rename_all = "camelCase")]
    ProjectV2ItemFieldIterationValue {
        id: String,
        title: String,
        start_date: String,
        duration: i64,
        field: Named,
    },
    #[serde(rename_all = "camelCase")]
    ProjectV2ItemFieldSingleSelectValue {
        option_id: Option<String>,
        field: Named,
    },
    #[serde(other)]
    Other,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ItemNode {
    id: String,
    field_values: Option<Nodes<ValueNode>>,
    content: Option<Content>,
}

/// A project item as a card, its column read from `column_field`. Items whose content the token cannot see are dropped.
fn card(node: ItemNode, column_field: &str) -> Option<Card> {
    let (mut dates, mut iterations, mut options) = (BTreeMap::new(), BTreeMap::new(), BTreeMap::new());
    for value in node.field_values.map(Nodes::into_vec).unwrap_or_default() {
        match value {
            ValueNode::ProjectV2ItemFieldDateValue { date: Some(date), field } => {
                dates.insert(field.name, date);
            }
            ValueNode::ProjectV2ItemFieldIterationValue { id, title, start_date, duration, field } => {
                iterations.insert(field.name, Iteration { id, title, start_date, duration });
            }
            ValueNode::ProjectV2ItemFieldSingleSelectValue { option_id: Some(option), field } => {
                options.insert(field.name, option);
            }
            _ => {}
        }
    }
    let column = options.get(column_field).cloned();
    let logins = |assignees: Nodes<Login>| assignees.into_vec().into_iter().map(|user| user.login).collect();
    let (kind, number, title, state, repo, url, assignees, labels) = match node.content? {
        Content::Issue { number, title, state, url, repository, assignees, labels } => {
            ("issue", Some(number), title, state.to_ascii_lowercase(), Some(repository), Some(url), assignees, labels)
        }
        Content::PullRequest { number, title, state, is_draft, url, repository, assignees, labels } => {
            let state = if state == "OPEN" && is_draft { "draft".into() } else { state.to_ascii_lowercase() };
            ("pull_request", Some(number), title, state, Some(repository), Some(url), assignees, labels)
        }
        Content::DraftIssue { title, assignees } => ("draft_issue", None, title, "open".into(), None, None, assignees, None),
    };
    Some(Card {
        id: node.id,
        column,
        kind,
        number,
        title,
        state,
        repo: repo.map(|repo| repo.name_with_owner.to_ascii_lowercase()),
        url,
        assignees: logins(assignees),
        labels: labels.map(Nodes::into_vec).unwrap_or_default().into_iter().map(|label| label.name).collect(),
        dates,
        iterations,
        options,
    })
}

const NAMED: &str = "field { ... on ProjectV2FieldCommon { name } }";

fn default_filter(fields: &Fields) -> String {
    let sprint = fields.iterations.iter().find(|field| field.name.eq_ignore_ascii_case("Sprint"))
        .or_else(|| fields.iterations.first());
    let Some(sprint) = sprint else { return "assignee:@me".into() };
    let name = sprint.name.to_lowercase();
    let qualifier = if name.bytes().all(|byte| byte.is_ascii_alphanumeric() || b"_@./-".contains(&byte)) {
        name
    } else {
        json!(name).to_string()
    };
    format!("assignee:@me {qualifier}:@current")
}

/// A project's board: the options of its Status field as columns, its fields for the timeline, and every item that
/// `filter` keeps. `filter` is GitHub's project filter syntax (`status:Todo assignee:@me sprint:@current`), applied by GitHub.
pub async fn board(gql: &dyn GraphQl, owner: &str, number: i64, filter: Option<&str>) -> Result<ProjectBoard> {
    #[derive(Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct Project<T> {
        project_v2: Option<T>,
    }
    #[derive(Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct Meta {
        id: String,
        title: String,
        url: String,
        viewer_can_update: bool,
        fields: Nodes<FieldNode>,
    }
    const META: &str = "query($owner: String!, $number: Int!) {
      repositoryOwner(login: $owner) { ... on ProjectV2Owner { projectV2(number: $number) {
        id title url viewerCanUpdate
        fields(first: 50) { nodes { __typename
          ... on ProjectV2Field { id name dataType }
          ... on ProjectV2IterationField { id name configuration {
            iterations { id title startDate duration } completedIterations { id title startDate duration } } }
          ... on ProjectV2SingleSelectField { id name options { id name color } }
        } }
      } } } }";
    let reply: Owner<Project<Meta>> = ask(gql, META, json!({ "owner": owner, "number": number })).await?;
    let Some(meta) = reply.repository_owner.and_then(|owner| owner.project_v2) else {
        bail!("GitHub could not find project {owner}/{number}, or this account cannot open it.");
    };
    let fields = fields(meta.fields.into_vec());
    let Some(status) = fields.selects.iter().find(|field| field.name == "Status") else {
        bail!("This project has no single-select Status field to use as columns.");
    };
    let (field, columns) = (status.name.clone(), status.options.clone());
    let filter = filter.map_or_else(|| default_filter(&fields), |filter| filter.trim().to_owned());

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
    let items_query = format!(
        "query($owner: String!, $number: Int!, $filter: String!, $after: String) {{
      repositoryOwner(login: $owner) {{ ... on ProjectV2Owner {{ projectV2(number: $number) {{
        items(first: 100, after: $after, query: $filter) {{ pageInfo {{ hasNextPage endCursor }} nodes {{
          id
          fieldValues(first: 50) {{ nodes {{ __typename
            ... on ProjectV2ItemFieldDateValue {{ date {NAMED} }}
            ... on ProjectV2ItemFieldIterationValue {{ id: iterationId title startDate duration {NAMED} }}
            ... on ProjectV2ItemFieldSingleSelectValue {{ optionId {NAMED} }}
          }} }}
          content {{ __typename
            ... on Issue {{ number title state url repository {{ nameWithOwner }} assignees(first: 10) {{ nodes {{ login }} }} labels(first: 30) {{ nodes {{ name }} }} }}
            ... on PullRequest {{ number title state isDraft url repository {{ nameWithOwner }} assignees(first: 10) {{ nodes {{ login }} }} labels(first: 30) {{ nodes {{ name }} }} }}
            ... on DraftIssue {{ title assignees(first: 10) {{ nodes {{ login }} }} }}
          }}
        }} }}
      }} }} }} }}"
    );
    let mut cards = Vec::new();
    let mut after: Option<String> = None;
    let mut truncated = false;
    for page in 0.. {
        if page == MAX_PAGES {
            truncated = true;
            break;
        }
        let reply: Owner<Project<WithItems>> = ask(
            gql,
            &items_query,
            json!({ "owner": owner, "number": number, "filter": filter, "after": after }),
        )
        .await?;
        let Some(items) = reply.repository_owner.and_then(|owner| owner.project_v2).map(|project| project.items) else {
            break;
        };
        cards.extend(items.nodes.into_iter().flatten().filter_map(|node| card(node, &field)));
        if !items.page_info.has_next_page {
            break;
        }
        after = items.page_info.end_cursor;
    }

    Ok(ProjectBoard { id: meta.id, title: meta.title, url: meta.url, can_update: meta.viewer_can_update, filter, field, columns, fields, cards, truncated })
}

/// The new value of a project field, in the shape of GitHub's `ProjectV2FieldValue`.
#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum FieldValue {
    SingleSelectOptionId(String),
    IterationId(String),
    Date(NaiveDate),
}

/// Changes a field of a project item, or clears it when there is no value.
pub async fn set_field(gql: &dyn GraphQl, project_id: &str, item_id: &str, field_id: &str, value: Option<FieldValue>) -> Result<()> {
    let mut input = json!({ "projectId": node_id(project_id)?, "itemId": node_id(item_id)?, "fieldId": node_id(field_id)? });
    let query = match value {
        Some(value) => {
            input["value"] = json!(value);
            "mutation($input: UpdateProjectV2ItemFieldValueInput!) { updateProjectV2ItemFieldValue(input: $input) { clientMutationId } }"
        }
        None => "mutation($input: ClearProjectV2ItemFieldValueInput!) { clearProjectV2ItemFieldValue(input: $input) { clientMutationId } }",
    };
    gql.run(query, json!({ "input": input })).await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::details::tests::Fake;

    fn named(name: &str) -> serde_json::Value {
        json!({ "name": name })
    }

    #[test]
    fn items_become_cards_with_work_item_states() {
        let nodes: Vec<Option<ItemNode>> = serde_json::from_value(json!([
            { "id": "1", "fieldValues": { "nodes": [{ "__typename": "ProjectV2ItemFieldSingleSelectValue", "optionId": "a", "field": named("Status") }] },
              "content": { "__typename": "PullRequest", "number": 7, "title": "Draft PR",
              "state": "OPEN", "isDraft": true, "url": "https://github.com/O/R/pull/7", "repository": { "nameWithOwner": "O/R" }, "labels": { "nodes": [named("needs review")] },
              "assignees": { "nodes": [{ "login": "ann" }] } } },
            { "id": "2", "fieldValues": { "nodes": [] }, "content": { "__typename": "Issue", "number": 8, "title": "Bug", "state": "CLOSED",
              "url": "https://github.com/O/R/issues/8", "repository": { "nameWithOwner": "O/R" }, "assignees": { "nodes": [] } } },
            { "id": "3", "content": { "__typename": "DraftIssue", "title": "Idea", "assignees": { "nodes": [] } } },
            { "id": "4", "content": null }
        ]))
        .unwrap();
        let cards: Vec<Card> = nodes.into_iter().flatten().filter_map(|node| card(node, "Status")).collect();
        assert_eq!(cards.len(), 3, "an item the token cannot see is dropped");
        assert_eq!((cards[0].state.as_str(), cards[0].column.as_deref(), cards[0].repo.as_deref()), ("draft", Some("a"), Some("o/r")));
        assert_eq!(cards[0].labels, ["needs review"]);
        assert_eq!((cards[1].state.as_str(), cards[1].column.as_deref()), ("closed", None));
        assert_eq!((cards[2].kind, cards[2].url.as_deref()), ("draft_issue", None));
    }

    #[tokio::test]
    async fn the_board_reads_date_iteration_and_select_fields_without_writing() {
        let sprint = |id: &str, title: &str, start: &str| json!({ "id": id, "title": title, "startDate": start, "duration": 12 });
        let meta = json!({ "repositoryOwner": { "projectV2": { "id": "PVT_1", "title": "Team", "url": "https://github.com/orgs/acme/projects/1",
            "viewerCanUpdate": true, "fields": { "nodes": [
                { "__typename": "ProjectV2Field", "id": "F_title", "name": "Title", "dataType": "TITLE" },
                { "__typename": "ProjectV2SingleSelectField", "id": "F_status", "name": "Status", "options": [{ "id": "todo", "name": "Todo", "color": "GRAY" }] },
                { "__typename": "ProjectV2Field", "id": "F_start", "name": "Start date", "dataType": "DATE" },
                { "__typename": "ProjectV2Field", "id": "F_deadline", "name": "Deadline", "dataType": "DATE" },
                { "__typename": "ProjectV2IterationField", "id": "F_sprint", "name": "Sprint", "configuration": {
                    "iterations": [sprint("s2", "Sprint 2", "2026-12-14")], "completedIterations": [sprint("s1", "Sprint 1", "2026-11-30")] } },
                { "__typename": "ProjectV2SingleSelectField", "id": "F_project", "name": "Project", "options": [{ "id": "p1", "name": "Widgets", "color": "BLUE" }] }
            ] } } } });
        let items = json!({ "repositoryOwner": { "projectV2": { "items": { "pageInfo": { "hasNextPage": false, "endCursor": null }, "nodes": [
            { "id": "PI_1", "fieldValues": { "nodes": [
                { "__typename": "ProjectV2ItemFieldTextValue" },
                { "__typename": "ProjectV2ItemFieldSingleSelectValue", "optionId": "todo", "field": named("Status") },
                { "__typename": "ProjectV2ItemFieldDateValue", "date": "2026-12-01", "field": named("Start date") },
                { "__typename": "ProjectV2ItemFieldIterationValue", "id": "s2", "title": "Sprint 2", "startDate": "2026-12-14", "duration": 12, "field": named("Sprint") },
                { "__typename": "ProjectV2ItemFieldSingleSelectValue", "optionId": "p1", "field": named("Project") }
              ] },
              "content": { "__typename": "Issue", "number": 7, "title": "Widgets flicker", "state": "OPEN",
                "url": "https://github.com/acme/widgets/issues/7", "repository": { "nameWithOwner": "acme/widgets" }, "assignees": { "nodes": [] } } }
        ] } } } });
        let fake = Fake::new(vec![meta.clone(), items.clone()]);
        let project = board(&fake, "acme", 1, None).await.unwrap();

        assert_eq!(project.fields.dates, ["Start date", "Deadline"], "only date fields, not Title");
        let titles: Vec<_> = project.fields.iterations[0].iterations.iter().map(|it| it.title.as_str()).collect();
        assert_eq!(titles, ["Sprint 1", "Sprint 2"], "completed iterations too, by start date");
        let selects: Vec<_> = project.fields.selects.iter().map(|field| field.name.as_str()).collect();
        assert_eq!(selects, ["Status", "Project"]);
        assert_eq!((project.field.as_str(), project.columns.len()), ("Status", 1));
        assert_eq!((project.id.as_str(), project.can_update), ("PVT_1", true));
        let ids: Vec<_> = project.fields.ids.iter().map(|(name, id)| (name.as_str(), id.as_str())).collect();
        assert_eq!(ids, [("Deadline", "F_deadline"), ("Project", "F_project"), ("Sprint", "F_sprint"), ("Start date", "F_start"), ("Status", "F_status")]);

        let card = &project.cards[0];
        assert_eq!(card.column.as_deref(), Some("todo"));
        assert_eq!(card.dates.get("Start date").map(String::as_str), Some("2026-12-01"));
        assert_eq!(card.iterations["Sprint"].start_date, "2026-12-14");
        assert_eq!(card.options.get("Project").map(String::as_str), Some("p1"));

        let sent = fake.calls.lock().unwrap().clone();
        assert_eq!(sent.len(), 2);
        assert_eq!(project.filter, "assignee:@me sprint:@current");
        assert_eq!(sent[1].1["filter"], project.filter);
        assert!(sent.iter().all(|(query, _)| query.trim_start().starts_with("query")), "the board only reads");

        for (filter, expected) in [(" -status:Done ", "-status:Done"), ("", "")] {
            let fake = Fake::new(vec![meta.clone(), items.clone()]);
            let project = board(&fake, "acme", 1, Some(filter)).await.unwrap();
            assert_eq!(project.filter, expected);
            assert_eq!(fake.calls.lock().unwrap()[1].1["filter"], expected);
        }
    }

    #[tokio::test]
    async fn a_field_is_changed_or_cleared_and_bad_input_never_reaches_github() {
        let fake = Fake::new(vec![]);
        let value = |value: serde_json::Value| Some(serde_json::from_value::<FieldValue>(value).unwrap());
        for new in [json!({ "singleSelectOptionId": "47fc9ee4" }), json!({ "iterationId": "s2" }), json!({ "date": "2026-12-31" })] {
            set_field(&fake, "PVT_1", "PVTI_1", "F_1", value(new.clone())).await.unwrap();
            let (query, variables) = fake.calls.lock().unwrap().last().unwrap().clone();
            assert!(query.starts_with("mutation") && query.contains(" updateProjectV2ItemFieldValue(input: $input)"), "{query}");
            assert_eq!(variables, json!({ "input": { "projectId": "PVT_1", "itemId": "PVTI_1", "fieldId": "F_1", "value": new } }));
        }
        set_field(&fake, "PVT_1", "PVTI_1", "F_1", None).await.unwrap();
        let (query, variables) = fake.calls.lock().unwrap().last().unwrap().clone();
        assert!(query.starts_with("mutation") && query.contains(" clearProjectV2ItemFieldValue(input: $input)"), "{query}");
        assert_eq!(variables, json!({ "input": { "projectId": "PVT_1", "itemId": "PVTI_1", "fieldId": "F_1" } }));

        assert!(set_field(&fake, "PVT_1", "PVTI_1 }", "F_1", None).await.is_err());
        assert_eq!(fake.calls.lock().unwrap().len(), 4);
        for bad in [json!({ "date": "31/12/2026" }), json!({ "date": "2026-02-30" }), json!({ "text": "x" })] {
            assert!(serde_json::from_value::<FieldValue>(bad).is_err());
        }
    }

    #[test]
    fn default_filter_uses_a_project_iteration_when_available() {
        let mut fields = Fields::default();
        assert_eq!(default_filter(&fields), "assignee:@me");
        fields.iterations.push(IterationField { name: "Delivery cycle".into(), iterations: vec![] });
        assert_eq!(default_filter(&fields), r#"assignee:@me "delivery cycle":@current"#);
        fields.iterations.push(IterationField { name: "SPRINT".into(), iterations: vec![] });
        assert_eq!(default_filter(&fields), "assignee:@me sprint:@current");
    }
}
