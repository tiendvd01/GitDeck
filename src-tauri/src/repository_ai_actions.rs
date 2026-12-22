use anyhow::{anyhow, ensure, Context, Result};
use serde::{Deserialize, Serialize};
use sqlx::{FromRow, SqlitePool};
use tauri::State;

use crate::{command_error, AppState, CommandResult};

#[derive(FromRow, Serialize)]
pub struct RepositoryAiAction {
    id: i64,
    kind: String,
    name: String,
    prompt: String,
}

#[derive(Deserialize)]
pub struct AiActionInput {
    kind: String,
    name: String,
    prompt: String,
}

async fn list(db: &SqlitePool, repo_id: i64) -> Result<Vec<RepositoryAiAction>> {
    sqlx::query_as(
        "SELECT id, kind, name, prompt FROM repository_ai_actions WHERE repository_id = ? ORDER BY id",
    )
    .bind(repo_id)
    .fetch_all(db)
    .await
    .map_err(|_| anyhow!("Could not load AI actions. Try again."))
}

async fn save(
    db: &SqlitePool,
    repo_id: i64,
    action_id: Option<i64>,
    action: AiActionInput,
) -> Result<RepositoryAiAction> {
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
                "UPDATE repository_ai_actions SET kind = ?, name = ?, prompt = ?
             WHERE repository_id = ? AND id = ? RETURNING id, kind, name, prompt",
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
                "INSERT INTO repository_ai_actions (kind, name, prompt, repository_id)
             VALUES (?, ?, ?, ?) RETURNING id, kind, name, prompt",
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

async fn remove(db: &SqlitePool, repo_id: i64, action_id: i64) -> Result<()> {
    sqlx::query("DELETE FROM repository_ai_actions WHERE repository_id = ? AND id = ?")
        .bind(repo_id)
        .bind(action_id)
        .execute(db)
        .await
        .map_err(|_| anyhow!("Could not remove the AI action. Try again."))?;
    Ok(())
}

#[tauri::command]
pub async fn list_repository_ai_actions(
    state: State<'_, AppState>,
    repo_id: i64,
) -> CommandResult<Vec<RepositoryAiAction>> {
    list(&state.db, repo_id).await.map_err(command_error)
}

#[tauri::command]
pub async fn save_repository_ai_action(
    state: State<'_, AppState>,
    repo_id: i64,
    action_id: Option<i64>,
    action: AiActionInput,
) -> CommandResult<RepositoryAiAction> {
    save(&state.db, repo_id, action_id, action)
        .await
        .map_err(command_error)
}

#[tauri::command]
pub async fn remove_repository_ai_action(
    state: State<'_, AppState>,
    repo_id: i64,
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
        assert!(save(&db, 1, None, action("issue", "  ", "Summarize"))
            .await
            .is_err());
        assert!(save(&db, 1, None, action("issue", "Summarize", "\n  "))
            .await
            .is_err());
        assert!(
            save(&db, 1, None, action("draft_issue", "Summarize", "Describe"))
                .await
                .is_err()
        );
        let first = save(
            &db,
            1,
            None,
            action("issue", " Read issue ", " Find blockers "),
        )
        .await?;
        let second = save(
            &db,
            2,
            None,
            action("issue", "Read issue", "List questions"),
        )
        .await?;
        assert_eq!(first.name, "Read issue");
        assert_eq!(first.prompt, "Find blockers");
        assert!(
            save(&db, 2, Some(first.id), action("issue", "Other", "Other"))
                .await
                .is_err()
        );
        remove(&db, 2, first.id).await?;
        assert_eq!(list(&db, 2).await?[0].id, second.id);
        let changed = save(
            &db,
            1,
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
        let reloaded = list(&db, 1).await?;
        assert_eq!(reloaded.len(), 1);
        assert_eq!(reloaded[0].kind, "pull_request");
        assert_eq!(reloaded[0].name, "Review");
        assert_eq!(reloaded[0].prompt, "Review behavior\nList missing tests");
        remove(&db, 1, first.id).await?;
        assert!(list(&db, 1).await?.is_empty());
        sqlx::query("DELETE FROM repositories WHERE id = 2")
            .execute(&db)
            .await?;
        assert!(list(&db, 2).await?.is_empty());
        db.close().await;
        std::fs::remove_file(path)?;
        Ok(())
    }
}
