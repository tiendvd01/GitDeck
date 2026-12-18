use anyhow::{Context, Result};

pub struct TokenEntry {
    slug: String,
}

impl TokenEntry {
    pub fn new(slug: &str) -> Self {
        Self {
            slug: slug.to_owned(),
        }
    }

    #[cfg(any(target_os = "macos", target_os = "windows"))]
    fn entry(&self) -> Result<keyring::Entry> {
        keyring::Entry::new("app.gitdeck.desktop.github", &self.slug)
            .context("Could not access the operating system's credential store")
    }

    #[cfg(any(target_os = "macos", target_os = "windows"))]
    pub fn read(&self) -> Result<Option<String>> {
        match self.entry()?.get_password() {
            Ok(token) => Ok(Some(token)),
            Err(keyring::Error::NoEntry) => Ok(None),
            Err(error) => Err(error).context("Could not read the saved GitHub token"),
        }
    }

    #[cfg(any(target_os = "macos", target_os = "windows"))]
    pub fn save(&self, value: &str) -> Result<()> {
        self.entry()?
            .set_password(value)
            .context("Could not save the token in the credential store")
    }

    #[cfg(any(target_os = "macos", target_os = "windows"))]
    pub fn remove(&self) -> Result<()> {
        self.entry()?
            .delete_credential()
            .context("Could not remove the token from the credential store")
    }
}

#[cfg(target_os = "linux")]
impl TokenEntry {
    fn command(&self, action: &str) -> std::process::Command {
        let mut command = std::process::Command::new("secret-tool");
        command.arg(action);
        if action == "store" {
            command.arg("--label=GitDeck GitHub token");
        }
        command.args([
            "application",
            "app.gitdeck.desktop.github",
            "repository",
            &self.slug,
        ]);
        command
    }

    pub fn read(&self) -> Result<Option<String>> {
        let output = match self.command("lookup").output() {
            Ok(output) => output,
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(None),
            Err(error) => return Err(error).context("Could not open the Linux Secret Service"),
        };
        if output.status.success() {
            return Ok(Some(
                String::from_utf8(output.stdout)?.trim_end().to_owned(),
            ));
        }
        if output.stderr.is_empty() && output.status.code() == Some(1) {
            return Ok(None);
        }
        anyhow::bail!("Could not read the GitHub token from Linux Secret Service")
    }

    pub fn save(&self, value: &str) -> Result<()> {
        use std::{io::Write, process::Stdio};
        let mut child = self
            .command("store")
            .stdin(Stdio::piped())
            .stdout(Stdio::null())
            .spawn()
            .context("Install secret-tool to save a GitHub token on Linux")?;
        child
            .stdin
            .take()
            .context("Could not open the credential input")?
            .write_all(value.as_bytes())?;
        anyhow::ensure!(
            child.wait()?.success(),
            "Could not store the GitHub token in Linux Secret Service"
        );
        Ok(())
    }

    pub fn remove(&self) -> Result<()> {
        anyhow::ensure!(
            self.command("clear").status()?.success(),
            "Could not remove the token from Linux Secret Service"
        );
        Ok(())
    }
}
