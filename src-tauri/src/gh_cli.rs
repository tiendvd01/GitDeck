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
