use std::{
    ffi::OsString,
    path::{Path, PathBuf},
    process::Stdio,
    time::Duration,
};

use tokio::{process::Command, time::timeout};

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

/// Reads the token of the active github.com account from the local GitHub CLI.
pub async fn token() -> CliToken {
    let mut command = Command::new(gh_path());
    command
        .args(["auth", "token", "--hostname", "github.com"])
        .env("GH_PROMPT_DISABLED", "1")
        .kill_on_drop(true)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null());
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
            r#"[ "$*" = "auth token --hostname github.com" ] && printf '  gho_fake \n'"#,
        );

        std::env::set_var("GITDECK_GH", dir.join("missing"));
        assert!(matches!(token().await, CliToken::Missing));
        std::env::set_var("GITDECK_GH", &signed_out);
        assert!(matches!(token().await, CliToken::SignedOut));
        std::env::set_var("GITDECK_GH", &empty);
        assert!(matches!(token().await, CliToken::SignedOut));
        std::env::set_var("GITDECK_GH", &signed_in);
        assert_eq!(token().await.value(), Some("gho_fake"));

        std::env::remove_var("GITDECK_GH");
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
