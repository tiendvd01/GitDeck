use anyhow::{anyhow, ensure, Context, Result};
use serde::{Deserialize, Serialize};
use sqlx::{FromRow, SqlitePool};
use tauri::State;

use crate::{command_error, AppState, CommandResult};

#[derive(FromRow, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AiAction {
    id: i64,
    /// `None` makes the action available in every repository.
    repository_id: Option<i64>,
    kind: String,
    name: String,
    prompt: String,
    /// The prompt GitDeck shipped with, for the actions it adds itself.
    default_prompt: Option<String>,
}

#[derive(Deserialize)]
pub struct AiActionInput {
    kind: String,
    name: String,
    prompt: String,
}

/// The actions available in a repository, or only those shared by every repository.
async fn list(db: &SqlitePool, repo_id: Option<i64>) -> Result<Vec<AiAction>> {
    sqlx::query_as(
        "SELECT * FROM ai_actions WHERE repository_id IS NULL OR repository_id = ? ORDER BY id",
    )
    .bind(repo_id)
    .fetch_all(db)
    .await
    .map_err(|_| anyhow!("Could not load AI actions. Try again."))
}

async fn save(
    db: &SqlitePool,
    repo_id: Option<i64>,
    action_id: Option<i64>,
    action: AiActionInput,
) -> Result<AiAction> {
    let name = action.name.trim();
    let prompt = action.prompt.trim();
    ensure!(!name.is_empty(), "Enter an action name.");
    ensure!(!prompt.is_empty(), "Enter a prompt.");
    ensure!(
        matches!(action.kind.as_str(), "issue" | "pull_request"),
        "Choose issues or pull requests."
    );

    let saved = match action_id {
        Some(id) => {
            sqlx::query_as(
                "UPDATE ai_actions SET kind = ?, name = ?, prompt = ?
             WHERE (repository_id IS NULL OR repository_id = ?) AND id = ? RETURNING *",
            )
            .bind(&action.kind)
            .bind(name)
            .bind(prompt)
            .bind(repo_id)
            .bind(id)
            .fetch_optional(db)
            .await
        }
        None => {
            sqlx::query_as(
                "INSERT INTO ai_actions (kind, name, prompt, repository_id)
             VALUES (?, ?, ?, ?) RETURNING *",
            )
            .bind(&action.kind)
            .bind(name)
            .bind(prompt)
            .bind(repo_id)
            .fetch_optional(db)
            .await
        }
    }
    .map_err(|_| anyhow!("Could not save the AI action. Try again."))?;
    saved.context("This AI action is no longer available. Reopen AI actions to refresh the list.")
}

async fn remove(db: &SqlitePool, repo_id: Option<i64>, action_id: i64) -> Result<()> {
    sqlx::query(
        "DELETE FROM ai_actions WHERE (repository_id IS NULL OR repository_id = ?) AND id = ?",
    )
    .bind(repo_id)
    .bind(action_id)
    .execute(db)
    .await
    .map_err(|_| anyhow!("Could not remove the AI action. Try again."))?;
    Ok(())
}

#[tauri::command]
pub async fn list_ai_actions(
    state: State<'_, AppState>,
    repo_id: Option<i64>,
) -> CommandResult<Vec<AiAction>> {
    list(&state.db, repo_id).await.map_err(command_error)
}

#[tauri::command]
pub async fn save_ai_action(
    state: State<'_, AppState>,
    repo_id: Option<i64>,
    action_id: Option<i64>,
    action: AiActionInput,
) -> CommandResult<AiAction> {
    save(&state.db, repo_id, action_id, action)
        .await
        .map_err(command_error)
}

#[tauri::command]
pub async fn remove_ai_action(
    state: State<'_, AppState>,
    repo_id: Option<i64>,
    action_id: i64,
) -> CommandResult<()> {
    remove(&state.db, repo_id, action_id)
        .await
        .map_err(command_error)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn action(kind: &str, name: &str, prompt: &str) -> AiActionInput {
        AiActionInput {
            kind: kind.into(),
            name: name.into(),
            prompt: prompt.into(),
        }
    }

    async fn names(db: &SqlitePool, repo_id: Option<i64>) -> Result<Vec<String>> {
        Ok(list(db, repo_id)
            .await?
            .into_iter()
            .map(|action| action.name)
            .collect())
    }

    const DEFAULTS: [&str; 4] = [
        "Summarize pull request",
        "Review changes",
        "Summarize issue",
        "Plan a fix",
    ];

    #[tokio::test]
    async fn the_migration_keeps_edited_prompts_and_repository_actions() -> Result<()> {
        let db = sqlx::sqlite::SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await?;
        for sql in [
            "CREATE TABLE repositories (id INTEGER PRIMARY KEY); INSERT INTO repositories VALUES (2);",
            include_str!("../migrations/0015_repository_ai_actions.sql"),
            include_str!("../migrations/0016_ai_action_template_prompts.sql"),
            "INSERT INTO repository_ai_actions (repository_id, kind, name, prompt)
                VALUES (2, 'pull_request', 'Review in T3', 'Review it');
             INSERT INTO ai_action_template_prompts VALUES ('t3', 'review-changes', 'My review {{pr_link}}');",
            include_str!("../migrations/0017_ai_actions.sql"),
        ] {
            sqlx::raw_sql(sql).execute(&db).await?;
        }

        let shared = list(&db, None).await?;
        assert_eq!(names(&db, None).await?, DEFAULTS);
        for action in &shared {
            let default = action.default_prompt.as_deref().unwrap();
            let token = if action.kind == "issue" {
                "\n\nLink: {{issue_link}}"
            } else {
                "\n\nLink: {{pr_link}}"
            };
            assert!(default.ends_with(token));
            if action.name == "Review changes" {
                assert_eq!(action.prompt, "My review {{pr_link}}");
            } else {
                assert_eq!(action.prompt, default);
            }
        }
        let all = list(&db, Some(2)).await?;
        assert_eq!(all.len(), 5);
        assert_eq!(all[4].repository_id, Some(2));
        assert_eq!(all[4].name, "Review in T3");
        assert_eq!(all[4].prompt, "Review it");
        assert_eq!(all[4].default_prompt, None);
        Ok(())
    }

    #[tokio::test]
    async fn default_actions_change_like_any_other_in_every_repository() -> Result<()> {
        let path = std::env::temp_dir().join(format!(
            "gitdeck-default-actions-{}.sqlite3",
            uuid::Uuid::new_v4()
        ));
        let db = crate::db::open(&path).await?;
        sqlx::query(
            "INSERT INTO repositories (id, slug, web_url, default_branch) VALUES
                (1, 'acme/widgets', 'https://github.com/acme/widgets', 'main')",
        )
        .execute(&db)
        .await?;
        let review = list(&db, Some(1)).await?.remove(1);
        let edited = save(
            &db,
            Some(1),
            Some(review.id),
            action("pull_request", "Review", "Review errors"),
        )
        .await?;
        assert_eq!(edited.repository_id, None);
        assert_eq!(edited.default_prompt, review.default_prompt);
        save(&db, None, None, action("issue", "Triage", "Triage it")).await?;
        remove(&db, Some(1), list(&db, None).await?[0].id).await?;
        db.close().await;

        let db = crate::db::open(&path).await?;
        for repo_id in [None, Some(1)] {
            assert_eq!(
                names(&db, repo_id).await?,
                ["Review", "Summarize issue", "Plan a fix", "Triage"]
            );
        }
        db.close().await;
        std::fs::remove_file(path)?;
        Ok(())
    }

    #[tokio::test]
    async fn actions_persist_and_writes_stay_with_their_repository() -> Result<()> {
        let path = std::env::temp_dir().join(format!(
            "gitdeck-ai-actions-{}.sqlite3",
            uuid::Uuid::new_v4()
        ));
        let db = crate::db::open(&path).await?;
        sqlx::query(
            "INSERT INTO repositories (id, slug, web_url, default_branch) VALUES
                (1, 'acme/widgets', 'https://github.com/acme/widgets', 'main'),
                (2, 'acme/gadgets', 'https://github.com/acme/gadgets', 'main')",
        )
        .execute(&db)
        .await?;
        assert!(save(&db, Some(1), None, action("issue", "  ", "Summarize"))
            .await
            .is_err());
        assert!(
            save(&db, Some(1), None, action("issue", "Summarize", "\n  "))
                .await
                .is_err()
        );
        assert!(save(
            &db,
            Some(1),
            None,
            action("draft_issue", "Summarize", "Describe")
        )
        .await
        .is_err());
        let first = save(
            &db,
            Some(1),
            None,
            action("issue", " Read issue ", " Find blockers "),
        )
        .await?;
        let second = save(
            &db,
            Some(2),
            None,
            action("issue", "Read issue", "List questions"),
        )
        .await?;
        assert_eq!(first.name, "Read issue");
        assert_eq!(first.prompt, "Find blockers");
        assert!(save(
            &db,
            Some(2),
            Some(first.id),
            action("issue", "Other", "Other")
        )
        .await
        .is_err());
        remove(&db, Some(2), first.id).await?;
        assert_eq!(list(&db, Some(2)).await?[4].id, second.id);
        let changed = save(
            &db,
            Some(1),
            Some(first.id),
            action(
                "pull_request",
                "Review",
                "Review behavior\nList missing tests",
            ),
        )
        .await?;
        assert_eq!(changed.id, first.id);
        db.close().await;

        let db = crate::db::open(&path).await?;
        let reloaded = list(&db, Some(1)).await?;
        assert_eq!(reloaded.len(), 5);
        assert_eq!(reloaded[4].kind, "pull_request");
        assert_eq!(reloaded[4].name, "Review");
        assert_eq!(reloaded[4].prompt, "Review behavior\nList missing tests");
        remove(&db, Some(1), first.id).await?;
        assert_eq!(names(&db, Some(1)).await?, DEFAULTS);
        sqlx::query("DELETE FROM repositories WHERE id = 2")
            .execute(&db)
            .await?;
        assert_eq!(names(&db, Some(2)).await?, DEFAULTS);
        db.close().await;
        std::fs::remove_file(path)?;
        Ok(())
    }
}
