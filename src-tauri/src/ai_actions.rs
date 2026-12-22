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

#[derive(FromRow, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AiActionTemplatePrompt {
    provider_id: String,
    template_id: String,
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

async fn list_template_prompts(db: &SqlitePool) -> Result<Vec<AiActionTemplatePrompt>> {
    sqlx::query_as("SELECT provider_id, template_id, prompt FROM ai_action_template_prompts")
        .fetch_all(db)
        .await
        .map_err(|_| anyhow!("Could not load AI action templates. Try again."))
}

async fn set_template_prompt(
    db: &SqlitePool,
    provider_id: &str,
    template_id: &str,
    prompt: Option<&str>,
) -> Result<()> {
    ensure!(
        !provider_id.trim().is_empty() && !template_id.trim().is_empty(),
        "Choose an AI action template."
    );
    let result = if let Some(prompt) = prompt {
        let prompt = prompt.trim();
        ensure!(!prompt.is_empty(), "Enter a prompt.");
        sqlx::query(
            "INSERT INTO ai_action_template_prompts (provider_id, template_id, prompt)
             VALUES (?, ?, ?)
             ON CONFLICT (provider_id, template_id)
             DO UPDATE SET prompt = excluded.prompt",
        )
        .bind(provider_id)
        .bind(template_id)
        .bind(prompt)
        .execute(db)
        .await
    } else {
        sqlx::query(
            "DELETE FROM ai_action_template_prompts WHERE provider_id = ? AND template_id = ?",
        )
        .bind(provider_id)
        .bind(template_id)
        .execute(db)
        .await
    };
    result.map_err(|_| anyhow!("Could not update the prompt template. Try again."))?;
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

#[tauri::command]
pub async fn list_ai_action_template_prompts(
    state: State<'_, AppState>,
) -> CommandResult<Vec<AiActionTemplatePrompt>> {
    list_template_prompts(&state.db)
        .await
        .map_err(command_error)
}

#[tauri::command]
pub async fn set_ai_action_template_prompt(
    state: State<'_, AppState>,
    provider_id: String,
    template_id: String,
    prompt: Option<String>,
) -> CommandResult<()> {
    set_template_prompt(&state.db, &provider_id, &template_id, prompt.as_deref())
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
    async fn shared_template_prompts_persist_and_reset_by_provider_and_template() -> Result<()> {
        let path = std::env::temp_dir().join(format!(
            "gitdeck-template-prompts-{}.sqlite3",
            uuid::Uuid::new_v4()
        ));
        let db = crate::db::open(&path).await?;
        let template = "review-changes";
        assert!(set_template_prompt(&db, "t3", template, Some(" \n "))
            .await
            .is_err());
        set_template_prompt(
            &db,
            "t3",
            template,
            Some("Review behavior\nLink: {{pr_link}}"),
        )
        .await?;
        set_template_prompt(
            &db,
            "t3",
            template,
            Some(" Review errors\nLink: {{pr_link}} "),
        )
        .await?;
        set_template_prompt(
            &db,
            "another-provider",
            template,
            Some("Review {{pr_link}}"),
        )
        .await?;
        db.close().await;

        let db = crate::db::open(&path).await?;
        let prompts = list_template_prompts(&db).await?;
        assert_eq!(prompts.len(), 2);
        let t3 = prompts
            .iter()
            .find(|prompt| prompt.provider_id == "t3")
            .unwrap();
        assert_eq!(t3.template_id, template);
        assert_eq!(t3.prompt, "Review errors\nLink: {{pr_link}}");
        set_template_prompt(&db, "t3", template, None).await?;
        let remaining = list_template_prompts(&db).await?;
        assert_eq!(remaining.len(), 1);
        assert_eq!(remaining[0].provider_id, "another-provider");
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
