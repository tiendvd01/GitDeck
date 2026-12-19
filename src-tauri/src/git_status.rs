//! Reads the Git state of a linked checkout: branch, upstream, ahead/behind,
//! changed files, line counts and any merge or rebase in progress.
//!
//! Every read is local: nothing here fetches. Commands run with
//! GIT_OPTIONAL_LOCKS=0 so a status read never takes the index lock away from
//! a git command the user is running.

use std::{
    io::Read,
    path::{Component, Path, PathBuf},
    process::Stdio,
    sync::Mutex,
    time::Duration,
};

use anyhow::{bail, Context, Result};
use serde::Serialize;
use tokio::{
    io::{AsyncBufReadExt, AsyncReadExt, BufReader},
    process::Command,
    time::{sleep, timeout, Instant},
};

/// Status records read before git is stopped. Line counts are skipped past it.
pub const ENTRY_LIMIT: u32 = 1_000;
/// Changed files returned for display.
const FILE_LIST_LIMIT: usize = 200;
/// Untracked files larger than this count as no lines.
const UNTRACKED_LINE_BYTES: u64 = 2 * 1024 * 1024;
/// Largest version of a file the diff view reads. A larger file shows no content.
const DIFF_SIDE_BYTES: usize = 1024 * 1024;
const READ_TIMEOUT: Duration = Duration::from_secs(30);
const LOCK_POLL: Duration = Duration::from_millis(50);
const LOCK_WAIT: Duration = Duration::from_secs(1);

#[derive(Clone, Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GitStatus {
    pub repository_id: i64,
    pub path: String,
    /// Commit of HEAD; none before the first commit.
    pub head: Option<String>,
    /// Checked-out branch; none when HEAD is detached.
    pub branch: Option<String>,
    pub upstream: Option<String>,
    /// False when `upstream` is `origin/<branch>` found without tracking config.
    pub upstream_configured: bool,
    pub ahead: u32,
    pub behind: u32,
    /// merge, rebase, am, cherry-pick or revert.
    pub operation: Option<&'static str>,
    pub staged: u32,
    pub unstaged: u32,
    pub untracked: u32,
    pub conflicted: u32,
    pub added: Option<u64>,
    pub removed: Option<u64>,
    pub changes: Vec<GitChange>,
    pub hit_limit: bool,
    pub error: Option<String>,
    pub checked_at: String,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GitChange {
    pub path: String,
    pub old_path: Option<String>,
    /// staged, unstaged, untracked or conflicted.
    pub area: &'static str,
    /// modified, added, deleted, renamed, copied, untracked or conflicted.
    pub kind: &'static str,
}

fn git(directory: &Path, args: &[&str]) -> Command {
    let mut command = Command::new("git");
    command
        .args(["-c", "core.quotePath=false"])
        .args(args)
        .current_dir(directory)
        .env("GIT_OPTIONAL_LOCKS", "0")
        .env("GIT_TERMINAL_PROMPT", "0")
        .env("GIT_ASKPASS", "")
        .env("SSH_ASKPASS", "")
        .env("GCM_INTERACTIVE", "never")
        // English messages, so errors read the same everywhere.
        .env("LANGUAGE", "en")
        .env("LC_ALL", "en_US.UTF-8")
        .kill_on_drop(true)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    command
}

fn failure(stderr: &[u8], fallback: &str) -> anyhow::Error {
    let text: String = String::from_utf8_lossy(stderr)
        .trim()
        .chars()
        .take(1_000)
        .collect();
    anyhow::anyhow!(if text.is_empty() {
        fallback.to_owned()
    } else {
        text
    })
}

async fn run(directory: &Path, args: &[&str]) -> Result<String> {
    let output = timeout(READ_TIMEOUT, git(directory, args).output())
        .await
        .context("git timed out")?
        .context("Could not start git")?;
    if !output.status.success() {
        return Err(failure(&output.stderr, "git failed"));
    }
    Ok(String::from_utf8_lossy(&output.stdout).into_owned())
}

pub struct GitDirs {
    /// The checkout's own git directory (per worktree).
    pub git_dir: PathBuf,
    /// Shared refs, config and packed-refs.
    pub common_dir: PathBuf,
}

/// Resolves `.git`, following the `gitdir:` file of a linked worktree.
pub fn git_dirs(checkout: &Path) -> Option<GitDirs> {
    let dot_git = checkout.join(".git");
    let git_dir = if dot_git.is_dir() {
        dot_git
    } else {
        let text = std::fs::read_to_string(&dot_git).ok()?;
        let target = PathBuf::from(
            text.lines()
                .find_map(|line| line.strip_prefix("gitdir:"))?
                .trim(),
        );
        if target.is_absolute() {
            target
        } else {
            checkout.join(target)
        }
    };
    let common_dir = std::fs::read_to_string(git_dir.join("commondir"))
        .ok()
        .map(|text| {
            let path = PathBuf::from(text.trim());
            if path.is_absolute() {
                path
            } else {
                git_dir.join(path)
            }
        })
        .unwrap_or_else(|| git_dir.clone());
    Some(GitDirs {
        git_dir,
        common_dir,
    })
}

/// A cheap fingerprint of the git metadata that changes on commit, checkout,
/// stage, fetch, push and merge or rebase steps. Compare two stamps to decide
/// whether a full status read is worth it.
pub fn metadata_stamp(checkout: &Path) -> String {
    let Some(dirs) = git_dirs(checkout) else {
        return "missing".into();
    };
    let mut files = vec![
        dirs.git_dir.join("HEAD"),
        dirs.git_dir.join("index"),
        dirs.git_dir.join("logs/HEAD"),
        dirs.git_dir.join("config.worktree"),
        dirs.git_dir.join("MERGE_HEAD"),
        dirs.git_dir.join("CHERRY_PICK_HEAD"),
        dirs.git_dir.join("REVERT_HEAD"),
        dirs.git_dir.join("rebase-merge"),
        dirs.git_dir.join("rebase-apply"),
        dirs.common_dir.join("packed-refs"),
        dirs.common_dir.join("config"),
        dirs.common_dir.join("FETCH_HEAD"),
    ];
    // A push or fetch moves the remote branch without touching HEAD.
    if let Some(branch) = std::fs::read_to_string(dirs.git_dir.join("HEAD"))
        .ok()
        .and_then(|head| {
            head.trim()
                .strip_prefix("ref: refs/heads/")
                .map(str::to_owned)
        })
    {
        files.push(dirs.common_dir.join("refs/remotes/origin").join(&branch));
        files.push(
            dirs.common_dir
                .join("logs/refs/remotes/origin")
                .join(&branch),
        );
    }
    files
        .iter()
        .map(|path| match std::fs::metadata(path) {
            Ok(meta) => format!(
                "{}:{}",
                meta.len(),
                meta.modified()
                    .ok()
                    .and_then(|time| time.duration_since(std::time::UNIX_EPOCH).ok())
                    .map_or(0, |time| time.as_nanos())
            ),
            Err(_) => "-".into(),
        })
        .collect::<Vec<_>>()
        .join("|")
}

/// Index locks that outlived a full wait, keyed by path with their size and
/// mtime, so later reads skip waiting on the same abandoned lock.
static STALE_LOCKS: Mutex<Vec<(PathBuf, String)>> = Mutex::new(Vec::new());

fn lock_identity(meta: &std::fs::Metadata) -> String {
    format!("{}:{:?}", meta.len(), meta.modified().ok())
}

/// Waits up to a second for a running git command to release `index.lock`.
async fn wait_for_index_lock(git_dir: &Path) {
    let lock = git_dir.join("index.lock");
    let Ok(meta) = std::fs::metadata(&lock) else {
        return;
    };
    let identity = lock_identity(&meta);
    if STALE_LOCKS.lock().is_ok_and(|stale| {
        stale
            .iter()
            .any(|(path, id)| *path == lock && *id == identity)
    }) {
        return;
    }
    let deadline = Instant::now() + LOCK_WAIT;
    loop {
        sleep(LOCK_POLL).await;
        match std::fs::metadata(&lock) {
            Err(_) => {
                if let Ok(mut stale) = STALE_LOCKS.lock() {
                    stale.retain(|(path, _)| *path != lock);
                }
                return;
            }
            Ok(meta) if Instant::now() >= deadline => {
                if let Ok(mut stale) = STALE_LOCKS.lock() {
                    stale.retain(|(path, _)| *path != lock);
                    stale.push((lock, lock_identity(&meta)));
                }
                return;
            }
            Ok(_) => {}
        }
    }
}

/// The operation in progress, from the marker files git leaves in its directory.
fn operation(git_dir: &Path) -> Option<&'static str> {
    if git_dir.join("MERGE_HEAD").exists() {
        Some("merge")
    } else if git_dir.join("rebase-merge").exists() {
        Some("rebase")
    } else if git_dir.join("rebase-apply").exists() {
        Some(if git_dir.join("rebase-apply/applying").exists() {
            "am"
        } else {
            "rebase"
        })
    } else if git_dir.join("CHERRY_PICK_HEAD").exists() {
        Some("cherry-pick")
    } else if git_dir.join("REVERT_HEAD").exists() {
        Some("revert")
    } else {
        None
    }
}

fn change_kind(code: u8) -> &'static str {
    match code {
        b'A' => "added",
        b'D' => "deleted",
        b'R' => "renamed",
        b'C' => "copied",
        _ => "modified",
    }
}

/// Parses `git status --porcelain=v2 --branch -z`, one NUL-separated field at a time.
#[derive(Default)]
struct Porcelain {
    head: Option<String>,
    branch: Option<String>,
    upstream: Option<String>,
    ahead: u32,
    behind: u32,
    has_ab: bool,
    staged: u32,
    unstaged: u32,
    untracked: u32,
    conflicted: u32,
    records: u32,
    changes: Vec<GitChange>,
    untracked_paths: Vec<String>,
    /// Changes of the last rename or copy record, waiting for its original path.
    rename_from: Option<usize>,
}

impl Porcelain {
    fn record(&mut self, path: &str, area: &'static str, kind: &'static str) {
        if self.changes.len() < FILE_LIST_LIMIT {
            self.changes.push(GitChange {
                path: path.to_owned(),
                old_path: None,
                area,
                kind,
            });
        }
    }

    fn tracked(&mut self, xy: &str, path: &str) {
        let &[x, y] = xy.as_bytes() else { return };
        if x != b'.' {
            self.staged += 1;
            self.record(path, "staged", change_kind(x));
        }
        if y != b'.' {
            self.unstaged += 1;
            self.record(path, "unstaged", change_kind(y));
        }
    }

    fn push(&mut self, field: &str) {
        if let Some(start) = self.rename_from.take() {
            for change in self.changes.iter_mut().skip(start) {
                change.old_path = Some(field.to_owned());
            }
            return;
        }
        if let Some(header) = field.strip_prefix("# ") {
            let (key, value) = header.split_once(' ').unwrap_or((header, ""));
            match key {
                "branch.oid" if value != "(initial)" => self.head = Some(value.to_owned()),
                "branch.head" if value != "(detached)" => self.branch = Some(value.to_owned()),
                "branch.upstream" => self.upstream = Some(value.to_owned()),
                "branch.ab" => {
                    let mut counts = value.split(' ').map(|count| {
                        count
                            .trim_start_matches(['+', '-'])
                            .parse::<u32>()
                            .unwrap_or(0)
                    });
                    self.ahead = counts.next().unwrap_or(0);
                    self.behind = counts.next().unwrap_or(0);
                    self.has_ab = true;
                }
                _ => {}
            }
            return;
        }
        match field.as_bytes().first() {
            Some(b'1') => {
                let parts: Vec<_> = field.splitn(9, ' ').collect();
                if let [_, xy, .., path] = parts[..] {
                    self.records += 1;
                    self.tracked(xy, path);
                }
            }
            Some(b'2') => {
                let parts: Vec<_> = field.splitn(10, ' ').collect();
                if let [_, xy, .., path] = parts[..] {
                    self.records += 1;
                    let start = self.changes.len();
                    self.tracked(xy, path);
                    self.rename_from = Some(start);
                }
            }
            Some(b'u') => {
                let parts: Vec<_> = field.splitn(11, ' ').collect();
                if let Some(path) = parts.get(10) {
                    self.records += 1;
                    self.conflicted += 1;
                    self.record(path, "conflicted", "conflicted");
                }
            }
            Some(b'?') => {
                if let Some(path) = field.get(2..) {
                    self.records += 1;
                    self.untracked += 1;
                    self.untracked_paths.push(path.to_owned());
                    self.record(path, "untracked", "untracked");
                }
            }
            _ => {}
        }
    }
}

/// Streams the porcelain output and stops git once the record limit is passed.
async fn read_porcelain(checkout: &Path) -> Result<(Porcelain, bool)> {
    let mut child = git(
        checkout,
        &[
            "status",
            "--porcelain=v2",
            "--branch",
            "--untracked-files=all",
            "-z",
        ],
    )
    .spawn()
    .context("Could not start git. Install Git and make sure it is on PATH.")?;
    let mut reader = BufReader::new(child.stdout.take().context("Could not read git output")?);
    let mut parser = Porcelain::default();
    let mut field = Vec::new();
    loop {
        field.clear();
        if reader.read_until(0, &mut field).await? == 0 {
            break;
        }
        if field.last() == Some(&0) {
            field.pop();
        }
        parser.push(&String::from_utf8_lossy(&field));
        if parser.records > ENTRY_LIMIT {
            let _ = child.kill().await;
            return Ok((parser, true));
        }
    }
    let output = child.wait_with_output().await?;
    if !output.status.success() {
        return Err(failure(&output.stderr, "git status failed"));
    }
    Ok((parser, false))
}

async fn numstat(checkout: &Path, cached: bool) -> Result<(u64, u64)> {
    let mut args = vec![
        "-c",
        "diff.autoRefreshIndex=false",
        "diff",
        "--numstat",
        "--no-ext-diff",
    ];
    if cached {
        args.push("--cached");
    }
    let output = run(checkout, &args).await?;
    Ok(output.lines().fold((0, 0), |(added, removed), line| {
        let mut parts = line.split('\t');
        // Binary files report "-" and count as no lines.
        let count = |part: Option<&str>| {
            part.and_then(|value| value.parse::<u64>().ok())
                .unwrap_or(0)
        };
        (added + count(parts.next()), removed + count(parts.next()))
    }))
}

/// Lines in untracked text files. Binary and large files count as none and a
/// symlink as one.
fn untracked_lines(checkout: &Path, paths: &[String]) -> u64 {
    paths
        .iter()
        .map(|path| {
            let full = checkout.join(path);
            let Ok(meta) = std::fs::symlink_metadata(&full) else {
                return 0;
            };
            if meta.file_type().is_symlink() {
                return 1;
            }
            if !meta.is_file() || meta.len() > UNTRACKED_LINE_BYTES {
                return 0;
            }
            let Ok(bytes) = std::fs::read(&full) else {
                return 0;
            };
            if bytes[..bytes.len().min(8_000)].contains(&0) {
                return 0;
            }
            let lines = bytes.iter().filter(|byte| **byte == b'\n').count() as u64;
            lines + u64::from(bytes.last().is_some_and(|byte| *byte != b'\n'))
        })
        .sum()
}

/// Ahead/behind against `origin/<branch>` when the branch tracks nothing.
async fn origin_fallback(checkout: &Path, branch: &str) -> Result<(String, u32, u32)> {
    let reference = format!("refs/remotes/origin/{branch}");
    run(checkout, &["rev-parse", "--verify", "--quiet", &reference]).await?;
    let counts = run(
        checkout,
        &[
            "rev-list",
            "--left-right",
            "--count",
            &format!("HEAD...{reference}"),
        ],
    )
    .await?;
    let mut parts = counts.split_whitespace().map(|value| value.parse::<u32>());
    match (parts.next(), parts.next()) {
        (Some(Ok(ahead)), Some(Ok(behind))) => Ok((format!("origin/{branch}"), ahead, behind)),
        _ => bail!("Unexpected rev-list output"),
    }
}

/// Reads the status of a checkout. Failures are reported in `error` rather
/// than returned, so the caller can keep showing the last good state.
pub async fn read(repository_id: i64, checkout: &Path) -> GitStatus {
    let mut status = GitStatus {
        repository_id,
        path: checkout.to_string_lossy().into_owned(),
        checked_at: chrono::Utc::now().to_rfc3339(),
        ..GitStatus::default()
    };
    let Some(dirs) = git_dirs(checkout) else {
        status.error =
            Some("This folder is no longer a Git checkout. Link the checkout again.".into());
        return status;
    };
    wait_for_index_lock(&dirs.git_dir).await;
    status.operation = operation(&dirs.git_dir);

    let (parser, hit_limit) = match timeout(READ_TIMEOUT, read_porcelain(checkout)).await {
        Ok(Ok(result)) => result,
        Ok(Err(error)) => {
            status.error = Some(format!("{error:#}"));
            return status;
        }
        Err(_) => {
            status.error = Some("git status timed out".into());
            return status;
        }
    };
    status.head = parser.head;
    status.branch = parser.branch;
    status.upstream_configured = parser.upstream.is_some();
    status.upstream = parser.upstream;
    status.ahead = parser.ahead;
    status.behind = parser.behind;
    status.staged = parser.staged;
    status.unstaged = parser.unstaged;
    status.untracked = parser.untracked;
    status.conflicted = parser.conflicted;
    status.changes = parser.changes;
    status.hit_limit = hit_limit;
    if hit_limit {
        return status;
    }

    if status.upstream.is_none() && status.head.is_some() {
        if let Some(branch) = status.branch.clone() {
            if let Ok((upstream, ahead, behind)) = origin_fallback(checkout, &branch).await {
                status.upstream = Some(upstream);
                status.ahead = ahead;
                status.behind = behind;
            }
        }
    }

    let (staged, unstaged) = tokio::join!(numstat(checkout, true), numstat(checkout, false));
    let path = checkout.to_owned();
    let untracked = parser.untracked_paths;
    let untracked = tokio::task::spawn_blocking(move || untracked_lines(&path, &untracked))
        .await
        .unwrap_or(0);
    if let (Ok(staged), Ok(unstaged)) = (staged, unstaged) {
        status.added = Some(staged.0 + unstaged.0 + untracked);
        status.removed = Some(staged.1 + unstaged.1);
    }
    status
}

/// Both versions of one changed file, for the diff view.
#[derive(Clone, Debug, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileDiff {
    pub original: String,
    pub modified: String,
    /// binary or too-large. Both versions are empty then.
    pub unavailable: Option<&'static str>,
}

/// True when every part of `path` is a plain name: not absolute and no `..`.
fn inside_checkout(path: &str) -> bool {
    !path.is_empty()
        && Path::new(path)
            .components()
            .all(|part| matches!(part, Component::Normal(_)))
}

/// A blob such as `HEAD:path` or `:0:path` (the index), read to one byte past
/// the limit. A blob that does not exist reads as empty, which covers added
/// and deleted files and a checkout with no commit yet.
async fn blob(checkout: &Path, object: &str) -> Result<Vec<u8>> {
    let mut child = git(checkout, &["cat-file", "blob", object])
        .stderr(Stdio::null())
        .spawn()
        .context("Could not start git. Install Git and make sure it is on PATH.")?;
    let stdout = child.stdout.take().context("Could not read git output")?;
    let mut bytes = Vec::new();
    timeout(
        READ_TIMEOUT,
        stdout
            .take(DIFF_SIDE_BYTES as u64 + 1)
            .read_to_end(&mut bytes),
    )
    .await
    .context("git timed out")??;
    let _ = child.kill().await;
    Ok(bytes)
}

/// The file on disk, read to one byte past the limit. A symlink reads as its
/// target path, as git stores it, and a missing file as empty.
fn working_file(checkout: &Path, path: &str) -> Result<Vec<u8>> {
    let full = checkout.join(path);
    let Ok(meta) = std::fs::symlink_metadata(&full) else {
        return Ok(Vec::new());
    };
    if meta.file_type().is_symlink() {
        return Ok(std::fs::read_link(&full)?
            .to_string_lossy()
            .into_owned()
            .into_bytes());
    }
    let mut bytes = Vec::new();
    if meta.is_file() {
        std::fs::File::open(&full)
            .with_context(|| format!("Could not read {path}"))?
            .take(DIFF_SIDE_BYTES as u64 + 1)
            .read_to_end(&mut bytes)
            .with_context(|| format!("Could not read {path}"))?;
    }
    Ok(bytes)
}

/// Reads the two versions of a changed file that its `area` compares: staged
/// is HEAD against the index, unstaged the index against the file on disk,
/// untracked nothing against the file, conflicted HEAD against the file.
pub async fn file_diff(
    checkout: &Path,
    path: &str,
    old_path: Option<&str>,
    area: &str,
) -> Result<FileDiff> {
    let from = old_path.unwrap_or(path);
    if !inside_checkout(path) || !inside_checkout(from) {
        bail!("This path is outside the checkout.");
    }
    if git_dirs(checkout).is_none() {
        bail!("This folder is no longer a Git checkout. Link the checkout again.");
    }
    let (original, modified) = match area {
        "staged" => (
            blob(checkout, &format!("HEAD:{from}")).await?,
            blob(checkout, &format!(":0:{path}")).await?,
        ),
        "unstaged" => (
            blob(checkout, &format!(":0:{from}")).await?,
            working_file(checkout, path)?,
        ),
        "untracked" => (Vec::new(), working_file(checkout, path)?),
        "conflicted" => (
            blob(checkout, &format!("HEAD:{path}")).await?,
            working_file(checkout, path)?,
        ),
        _ => bail!("Unknown change area"),
    };
    let sides = [&original, &modified];
    let unavailable = if sides.iter().any(|side| side.len() > DIFF_SIDE_BYTES) {
        Some("too-large")
    } else if sides
        .iter()
        .any(|side| side[..side.len().min(8_000)].contains(&0))
    {
        Some("binary")
    } else {
        None
    };
    if unavailable.is_some() {
        return Ok(FileDiff {
            unavailable,
            ..FileDiff::default()
        });
    }
    Ok(FileDiff {
        original: String::from_utf8_lossy(&original).into_owned(),
        modified: String::from_utf8_lossy(&modified).into_owned(),
        unavailable: None,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    const COMMIT: [&str; 6] = [
        "-c",
        "commit.gpgsign=false",
        "commit",
        "-q",
        "--no-verify",
        "-m",
    ];

    async fn temp_checkout() -> Result<PathBuf> {
        let directory =
            std::env::temp_dir().join(format!("gitdeck-status-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&directory)?;
        for args in [
            vec!["init", "-q", "-b", "main"],
            vec!["config", "user.email", "test@example.com"],
            vec!["config", "user.name", "Test"],
        ] {
            run(&directory, &args).await?;
        }
        Ok(directory)
    }

    fn parse(output: &str) -> Porcelain {
        let mut parser = Porcelain::default();
        for field in output.split('\0').filter(|field| !field.is_empty()) {
            parser.push(field);
        }
        parser
    }

    #[test]
    fn parses_branch_headers_and_every_record_type() {
        let parser = parse(concat!(
            "# branch.oid 1234abcd\0# branch.head feature/x\0# branch.upstream origin/feature/x\0# branch.ab +2 -1\0",
            "1 M. N... 100644 100644 100644 aaa bbb src/a file.rs\0",
            "1 .M N... 100644 100644 100644 aaa bbb b.rs\0",
            "2 R. N... 100644 100644 100644 aaa bbb R100 new name.rs\0old name.rs\0",
            "u UU N... 100644 100644 100644 100644 aaa bbb ccc conflict.rs\0",
            "? notes/todo.md\0",
        ));
        assert_eq!(parser.head.as_deref(), Some("1234abcd"));
        assert_eq!(parser.branch.as_deref(), Some("feature/x"));
        assert_eq!(parser.upstream.as_deref(), Some("origin/feature/x"));
        assert_eq!((parser.ahead, parser.behind), (2, 1));
        assert_eq!(
            (
                parser.staged,
                parser.unstaged,
                parser.untracked,
                parser.conflicted
            ),
            (2, 1, 1, 1)
        );
        assert_eq!(parser.records, 5);
        assert_eq!(parser.changes[0].path, "src/a file.rs");
        let rename = &parser.changes[2];
        assert_eq!(
            (
                rename.path.as_str(),
                rename.old_path.as_deref(),
                rename.kind
            ),
            ("new name.rs", Some("old name.rs"), "renamed")
        );
        assert_eq!(parser.changes[3].area, "conflicted");
        assert_eq!(parser.untracked_paths, ["notes/todo.md"]);
    }

    #[test]
    fn detached_and_unborn_heads_have_no_branch_or_commit() {
        let parser = parse("# branch.oid (initial)\0# branch.head (detached)\0");
        assert_eq!((parser.head, parser.branch), (None, None));
    }

    #[tokio::test]
    async fn reads_a_real_checkout() -> Result<()> {
        let directory = temp_checkout().await?;
        std::fs::write(directory.join("a.txt"), "one\ntwo\n")?;
        run(&directory, &["add", "a.txt"]).await?;
        run(&directory, &[&COMMIT[..], &["first"]].concat()).await?;
        std::fs::write(directory.join("a.txt"), "one\n")?;
        std::fs::write(directory.join("new.txt"), "x\ny")?;
        let before = metadata_stamp(&directory);
        run(&directory, &["add", "a.txt"]).await?;
        assert_ne!(metadata_stamp(&directory), before);

        let status = read(1, &directory).await;
        std::fs::remove_dir_all(&directory)?;
        assert_eq!(status.error, None);
        assert_eq!(status.branch.as_deref(), Some("main"));
        assert_eq!(
            (status.staged, status.unstaged, status.untracked),
            (1, 0, 1)
        );
        assert_eq!((status.added, status.removed), (Some(2), Some(1)));
        assert_eq!(status.operation, None);
        assert!(status.upstream.is_none());
        Ok(())
    }

    #[tokio::test]
    async fn reads_both_versions_of_a_changed_file() -> Result<()> {
        let directory = temp_checkout().await?;
        let write = |name: &str, text: &str| std::fs::write(directory.join(name), text);
        write("a.txt", "one\n")?;
        write("gone.txt", "bye\n")?;
        write("old.rs", "fn main() {}\n")?;
        run(&directory, &["add", "."]).await?;
        run(&directory, &[&COMMIT[..], &["first"]].concat()).await?;

        write("a.txt", "two\n")?;
        run(&directory, &["add", "a.txt"]).await?;
        write("a.txt", "three\n")?;
        std::fs::remove_file(directory.join("gone.txt"))?;
        run(&directory, &["mv", "old.rs", "new.rs"]).await?;
        write("new.txt", "x\n")?;
        std::fs::write(directory.join("bin.dat"), [1, 0, 2])?;
        std::fs::write(directory.join("big.txt"), vec![b'a'; DIFF_SIDE_BYTES + 1])?;
        #[cfg(unix)]
        std::os::unix::fs::symlink("/etc/hosts", directory.join("link"))?;

        let text = |original: &str, modified: &str| FileDiff {
            original: original.into(),
            modified: modified.into(),
            unavailable: None,
        };
        let diff = |path: &'static str, old_path: Option<&'static str>, area: &'static str| {
            file_diff(&directory, path, old_path, area)
        };
        assert_eq!(diff("a.txt", None, "staged").await?, text("one\n", "two\n"));
        assert_eq!(
            diff("a.txt", None, "unstaged").await?,
            text("two\n", "three\n")
        );
        assert_eq!(diff("new.txt", None, "untracked").await?, text("", "x\n"));
        assert_eq!(diff("gone.txt", None, "unstaged").await?, text("bye\n", ""));
        assert_eq!(
            diff("new.rs", Some("old.rs"), "staged").await?,
            text("fn main() {}\n", "fn main() {}\n")
        );
        // Without the old path there is nothing at HEAD under the new name.
        assert_eq!(diff("new.rs", None, "staged").await?.original, "");
        assert_eq!(
            diff("bin.dat", None, "untracked").await?.unavailable,
            Some("binary")
        );
        assert_eq!(
            diff("big.txt", None, "untracked").await?,
            FileDiff {
                unavailable: Some("too-large"),
                ..FileDiff::default()
            }
        );
        #[cfg(unix)]
        assert_eq!(
            diff("link", None, "untracked").await?.modified,
            "/etc/hosts"
        );
        for outside in ["../x", "/etc/hosts", "a/../../x", ""] {
            assert!(diff(outside, None, "untracked").await.is_err());
        }
        assert!(diff("a.txt", Some("../x"), "staged").await.is_err());
        assert!(diff("a.txt", None, "elsewhere").await.is_err());

        std::fs::remove_dir_all(&directory)?;
        assert!(diff("a.txt", None, "staged").await.is_err());
        Ok(())
    }
}
