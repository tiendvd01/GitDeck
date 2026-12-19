use std::{
    ffi::OsString,
    path::{Path, PathBuf},
    process::Stdio,
    time::Duration,
};

use anyhow::{Context, Result, bail};
use serde::Deserialize;
use sqlx::SqlitePool;
use tokio::{
    io::{AsyncBufReadExt, BufReader},
    process::Command,
    time::timeout,
};

/// Finds the GitHub CLI. Desktop apps on macOS do not inherit the shell PATH,
/// so the usual install locations are checked before falling back to `gh`.
fn gh_path() -> OsString {
    if let Some(path) = std::env::var_os("GITDECK_GH") {
        return path;
    }
    let home = std::env::var_os("HOME").map(PathBuf::from);
    if let Some(path) = home
        .map(|home| home.join(".local/bin/gh"))
        .filter(|path| path.is_file())
    {
        return path.into_os_string();
    }
    for path in ["/opt/homebrew/bin/gh", "/usr/local/bin/gh", "/usr/bin/gh"] {
        if Path::new(path).is_file() {
            return path.into();
        }
    }
    "gh".into()
}

pub enum CliToken {
    /// The CLI is not installed or could not be started.
    Missing,
    /// The CLI is installed but has no github.com login.
    SignedOut,
    Token(String),
}

impl CliToken {
    pub fn value(&self) -> Option<&str> {
        match self {
            Self::Token(token) => Some(token),
            _ => None,
        }
    }
}

fn command() -> Command {
    let mut command = Command::new(gh_path());
    command
        .env("GH_PROMPT_DISABLED", "1")
        .kill_on_drop(true)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null());
    command
}

#[derive(Deserialize)]
struct Account {
    login: String,
}

#[derive(Deserialize)]
struct AuthStatus {
    hosts: std::collections::HashMap<String, Vec<Account>>,
}

pub async fn accounts() -> Result<Vec<String>> {
    let output = timeout(
        Duration::from_secs(20),
        command()
            .env_remove("GH_TOKEN")
            .env_remove("GITHUB_TOKEN")
            .args(["auth", "status", "--hostname", "github.com", "--json", "hosts"])
            .output(),
    )
    .await
    .context("GitHub CLI took too long to list accounts")?
    .context("Could not start the GitHub CLI")?;
    if !output.status.success() {
        bail!("Could not list accounts. Check that your GitHub CLI supports `gh auth status --json hosts`.");
    }
    let mut status: AuthStatus = serde_json::from_slice(&output.stdout)
        .context("Could not read the GitHub CLI account list")?;
    Ok(status.hosts.remove("github.com").unwrap_or_default()
        .into_iter().map(|account| account.login).collect())
}

fn device_code(line: &str) -> Option<&str> {
    let code = line.split_once("First copy your one-time code:")?.1.trim();
    let (first, second) = code.split_once('-')?;
    [first, second]
        .iter()
        .all(|part| part.len() == 4 && part.bytes().all(|byte| byte.is_ascii_uppercase() || byte.is_ascii_digit()))
        .then_some(code)
}

pub async fn login(mut show_code: impl FnMut(&str) -> Result<()>) -> Result<()> {
    let mut child = command()
        .args(["auth", "login", "--hostname", "github.com", "--web", "--skip-ssh-key", "--clipboard=false"])
        .env_remove("GH_TOKEN")
        .env_remove("GITHUB_TOKEN")
        .env_remove("CLICOLOR_FORCE")
        .env("NO_COLOR", "1")
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .spawn()
        .context("Install the GitHub CLI to sign in")?;

    let mut lines = BufReader::new(child.stderr.take().context("Could not read GitHub CLI output")?).lines();
    timeout(Duration::from_secs(16 * 60), async {
        let mut shown = false;
        while let Some(line) = lines.next_line().await? {
            if !shown {
                if let Some(code) = device_code(&line) {
                    show_code(code)?;
                    shown = true;
                }
            }
        }
        if !child.wait().await?.success() {
            bail!("GitHub CLI could not complete sign-in. Try again, or run `gh auth login --web` for details.");
        }
        Ok(())
    })
    .await
    .context("GitHub sign-in timed out. Start again to get a new code")?
}

pub async fn logout(login: &str) -> Result<()> {
    if login.trim().is_empty() {
        bail!("Choose an account to remove.");
    }
    let status = timeout(
        Duration::from_secs(10),
        command()
            .args(["auth", "logout", "--hostname", "github.com", "--user", login])
            .env_remove("GH_TOKEN")
            .env_remove("GITHUB_TOKEN")
            .stdout(Stdio::null())
            .status(),
    )
    .await
    .context("GitHub CLI took too long to remove the account")?
    .context("Could not start the GitHub CLI")?;
    if !status.success() {
        bail!("GitHub CLI could not remove @{login}. Check that the account is still signed in and try again.");
    }
    Ok(())
}

pub async fn selected_account(db: &SqlitePool) -> Result<Option<String>> {
    Ok(sqlx::query_scalar("SELECT login FROM github_cli_account")
        .fetch_optional(db)
        .await?)
}

pub async fn token_for_app(db: &SqlitePool) -> Result<CliToken> {
    let login = selected_account(db).await?;
    Ok(token(login.as_deref()).await)
}

pub async fn token(login: Option<&str>) -> CliToken {
    let mut command = command();
    command.args(["auth", "token", "--hostname", "github.com"]);
    if let Some(login) = login {
        command
            .args(["--user", login])
            .env_remove("GH_TOKEN")
            .env_remove("GITHUB_TOKEN");
    }
    let output = match timeout(Duration::from_secs(10), command.output()).await {
        Ok(Ok(output)) => output,
        _ => return CliToken::Missing,
    };
    let token = String::from_utf8_lossy(&output.stdout).trim().to_owned();
    if output.status.success() && !token.is_empty() {
        CliToken::Token(token)
    } else {
        CliToken::SignedOut
    }
}

#[cfg(all(test, unix))]
mod tests {
    use super::*;
    use std::os::unix::fs::PermissionsExt;

    fn fake_gh(dir: &Path, name: &str, body: &str) -> PathBuf {
        let path = dir.join(name);
        std::fs::write(&path, format!("#!/bin/sh\n{body}\n")).unwrap();
        std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o755)).unwrap();
        path
    }

    // One test, because GITDECK_GH is process-wide and the cases must not run in parallel.
    #[tokio::test]
    async fn tells_a_missing_cli_from_a_signed_out_one_and_trims_the_token() {
        let dir = std::env::temp_dir().join(format!("gitdeck-gh-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        // Every script is written before any runs, so none is still open for writing when executed.
        let signed_out = fake_gh(&dir, "signed-out", "exit 1");
        let empty = fake_gh(&dir, "empty", "exit 0");
        let signed_in = fake_gh(
            &dir,
            "signed-in",
            r#"case "$*" in
                "auth token --hostname github.com") printf '  gho_fake \n' ;;
                "auth token --hostname github.com --user work") printf 'gho_work\n' ;;
                "auth status --hostname github.com --json hosts")
                    printf '%s\n' '{"hosts":{"github.com":[{"login":"personal"},{"login":"work"}]}}' ;;
                "auth login --hostname github.com --web --skip-ssh-key --clipboard=false")
                    printf '%s\n' '! First copy your one-time code: ABCD-1234' >&2 ;;
                "auth logout --hostname github.com --user work") exit 0 ;;
                *) exit 1 ;;
            esac"#,
        );

        std::env::set_var("GITDECK_GH", dir.join("missing"));
        assert!(matches!(token(None).await, CliToken::Missing));
        std::env::set_var("GITDECK_GH", &signed_out);
        assert!(matches!(token(None).await, CliToken::SignedOut));
        std::env::set_var("GITDECK_GH", &empty);
        assert!(matches!(token(None).await, CliToken::SignedOut));
        std::env::set_var("GITDECK_GH", &signed_in);
        assert_eq!(token(None).await.value(), Some("gho_fake"));
        assert_eq!(accounts().await.unwrap(), ["personal", "work"]);
        assert_eq!(token(Some("work")).await.value(), Some("gho_work"));
        let mut code = None;
        login(|value| {
            code = Some(value.to_owned());
            Ok(())
        })
        .await
        .unwrap();
        assert_eq!(code.as_deref(), Some("ABCD-1234"));
        assert!(logout("work").await.is_ok());
        assert!(logout("unknown").await.is_err());

        std::env::remove_var("GITDECK_GH");
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
