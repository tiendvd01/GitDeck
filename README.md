# GitDeck

GitDeck is a desktop inbox for GitHub issues and pull requests, with a board that shows a GitHub project. React renders the workspace, Tauri handles desktop operations, and SQLite stores synchronized items and the local inbox state (read, pinned, snoozed, archived). GitHub tokens are stored in the system credential store.

## Use GitDeck

The window has three columns: the sidebar, the list and the inspector. Select an Inbox view (⌘1) or **Board** (⌘2) in the sidebar.

1. Select **Add folder** and choose a local Git folder. GitDeck reads its GitHub.com remote (origin first), connects that repository, and links the folder as its checkout. To add a repository without a local folder, open **Settings › Repositories** and select **Connect by name**. GitDeck first uses the account signed in to the local GitHub CLI (`gh auth login`) and suggests that account's repositories. A token saved for a repository is tried next, so add one only when the gh account cannot open the repository; it needs read access to Issues and Pull requests. Each repository syncs independently. GitDeck saves each page and continues from the saved progress after a rate limit or interrupted sync.
2. The sidebar's **Inbox** views list open work: **All**, **Assigned to me** and **Created by me** (from the gh account), **Pull requests** and **Issues**. Select a repository under **Repositories** to narrow any view to it. The list groups items into **Needs you** (unread work of yours, or a snooze that ended), **New activity**, **Yours** and **Everything else**; pinned items come first in each group. The filter field and the filter button narrow the view by text, status, label and assignee.
3. Select an item to open it in the inspector; it counts as read after a moment. **Archive** (e) hides it until it changes, **Snooze** (s) hides it until the time you pick, **Pin** (p) keeps it at the top of its group, and **u** marks it unread. These are saved locally in GitDeck's database and do not change anything on GitHub. **Snoozed** and **Archived** in the sidebar list the hidden items.

   The inspector previews the issue or pull request read live from GitHub, laid out as GitHub's preview. The `owner/repo #N` link opens it on GitHub (o), and the comment count opens the **Timeline** tab. A pull request also shows its branches, **N files** (opens the **Code** tab), its checks (**X of Y passing**; each check opens its run), **Check out** (copies `gh pr checkout N` or the branch name, or starts T3) and, on a draft, **Ready for review**. **Reviewers** (or **Assignees** on an issue) and **Labels** have pickers, and the round button at the bottom writes a comment (⌘↩ posts it). These write actions change the item on GitHub as the GitHub CLI account, then reload the preview. The expand button gives the preview the whole window; Esc shrinks it back.
4. **Board** shows one GitHub project (Projects, not Projects classic), read live from GitHub. Choose the project in the toolbar: the list holds open projects of the GitHub CLI account and of the owners of your repositories. Columns are the project's **Status** options. The filter bar above the board takes GitHub's project filter syntax (`status:Todo assignee:@me sprint:@current -status:Done label:bug is:open`) and GitHub applies it when you press ↩; ⌘F focuses it. Each project remembers its filter. Selecting a card opens its preview in the inspector; inbox actions (pin, snooze, archive) appear when the item is in a synced repository. Draft issues have no page and do not open. The **Assignees** panel at the left lists everyone with cards in the view and their count, as GitHub's slice does; select a person or **No assignees** to narrow the board. Avatars are GitHub profile pictures. ⌘R reloads the project. The board itself is read-only and needs the GitHub CLI login with the `read:project` scope: `gh auth refresh -s read:project`.
5. In **Settings › T3 Code**, install the supervised workflow. In T3 Code, enable **Settings → Labs → Workflows**. The installer places the bundled definition in the local T3 workflows directory. It preserves an existing definition with different contents.
6. A repository added by name needs its local Git checkout: select **Link checkout** in **Settings › Repositories**. On an issue, select **Work in T3**. On a PR, select **Review in T3**. T3 runs the first turn with Supervised permissions in a worktree pinned to the chosen revision. The checkout needs read access to its remote.
7. For older threads or a workflow without an environment link, paste a thread link from the same T3 environment in **Settings › T3 Code › Configure link**.

Each linked checkout shows its Git status in **Settings › Repositories**: branch, ahead and behind against its upstream (or `origin/<branch>` when none is set), staged, changed, untracked and conflicted files with line counts, and any merge or rebase in progress. A dot next to a repository in the sidebar marks uncommitted changes. GitDeck never fetches; status is read locally with optional locks disabled. It refreshes within a few seconds when HEAD, the index or refs change, when the window regains focus, and every minute otherwise.

When the window is narrower than 1000 points, the inspector opens over the list instead (↩ opens it, Esc closes it). Drag the right edge of the sidebar or the list to resize it, or focus the edge and use the arrow keys; double-click it to restore the default width. ⌃⌘S hides the sidebar and ⌥⌘I the inspector. Animations follow the system's reduced motion setting.

**Settings › Shortcuts** lists every key: j and k move through the list, ↩ opens, o opens in the browser, ⌘F filters, ⌘R syncs, and g followed by a, m, c, p, i or s jumps to a view.

Use **Settings › Appearance** to choose a light, dark, or system theme and an accent color, and **Settings › GitHub** to check which GitHub CLI account GitDeck uses.

## Develop and build

Requires Node.js, pnpm, Rust, Git, and the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for your OS. The integration uses the T3 CLI and uses Workflows as available in T3 v0.1.16. Set GITDECK_T3 to the executable path if the CLI is installed elsewhere. GitDeck looks for the GitHub CLI in the usual install locations; set GITDECK_GH to its path otherwise. Workflows install under the T3 home directory or the T3CODE_WORKFLOWS directory when set. On Linux, storing tokens requires secret-tool and a running Secret Service.

~~~sh
pnpm install --frozen-lockfile
npm run tauri -- dev
npm run build
pnpm test
cargo test --locked --manifest-path src-tauri/Cargo.toml
~~~

Tests use made-up data only: the frontend tests (Vitest, `src/**/*.test.tsx`) mock the API module, and the Rust tests send GraphQL to a fake transport. No test reaches GitHub.

Build a macOS app bundle locally.

~~~sh
npm run tauri -- build --debug --bundles app
~~~

## Frontend components

GitDeck uses shadcn/ui with Tailwind CSS, and [Motion](https://motion.dev) (`motion/react`) for animation. Edit `src/styles.css` to change the shared colors for the light and dark themes, the accent colors, typography, and corner radius. Edit `src/components/ui` for shared control styles and variants, or `src/components/shared` for compositions such as search fields and form dialogs. Screen-specific components live in `src/features`. The shadcn CLI uses `components.json` when adding components.

## Integration interfaces

SourceProvider in src-tauri/src/github.rs maps hosting data to normalized work items. ActionIntegration in src-tauri/src/integrations.rs provides actions for a work item and its local checkout, and can launch, read, and open sessions. Register another implementation in src-tauri/src/main.rs to expose its actions in the item details.
