# GitDeck

GitDeck is a desktop inbox for GitHub issues and pull requests, with a board that shows a GitHub project. React renders the workspace, Tauri handles desktop operations, and SQLite stores synchronized items and the local inbox state (read, pinned, snoozed, archived). GitHub tokens are stored in the system credential store.

## Use GitDeck

The window has the sidebar and the list (or the board). Opening an issue or pull request slides the detail panel in at the right. Select an Inbox view (⌘1), or the chosen GitHub project as a **Board** (⌘2) or a **Timeline**, in the sidebar.

1. Select **Add folder** and choose a local Git folder. GitDeck reads its GitHub.com remote (origin first), connects that repository, and links the folder as its checkout. To add a repository without a local folder, open **Settings › Repositories** and select **Connect by name**. GitDeck first uses the account signed in to the local GitHub CLI (`gh auth login`) and suggests that account's repositories. A token saved for a repository is tried next, so add one only when the gh account cannot open the repository; it needs read access to Issues and Pull requests. Each repository syncs independently. GitDeck saves each page and continues from the saved progress after a rate limit or interrupted sync. GitDeck syncs in the background every 5 minutes while its window has focus and every 20 minutes while the window is visible without focus; it pauses while the window is minimized or hidden, and syncs at once when the window regains focus and the last sync is 5 minutes old or more. After the first sync, GitDeck sends each repository's last ETag, so a repository with no changes costs no API quota. Read requests are retried twice after a 502, 503 or 504 response or a failed connection. When less than 10% of the REST quota remains, background sync stops until the quota resets; **Sync** (⌘R) still runs.
2. The sidebar's **Inbox** views list open work: **All**, **Assigned to me** and **Created by me** (from the gh account), **Pull requests** and **Issues**. Select a repository under **Repositories** to narrow any view to it. The list groups items into **Needs you** (unread work of yours, or a snooze that ended), **New activity**, **Yours** and **Everything else**; pinned items come first in each group. The filter field and the filter button narrow the view by text, status, label and assignee.
3. Click an item, or move to it with j and k and press ↩, to open it in the detail panel; it counts as read after a moment in the panel. While the panel is open, j and k change what it shows; while it is closed, they only move the selection. Esc, the panel's close button or ⌥⌘I closes it. **Archive** (e) hides it until it changes, **Snooze** (s) hides it until the time you pick, **Pin** (p) keeps it at the top of its group, and **u** marks it unread. ⌘Z puts back the last archive or snooze, also after its **Undo** notice has gone. These are saved locally in GitDeck's database and do not change anything on GitHub. **Snoozed** and **Archived** in the sidebar list the hidden items.

   The detail panel previews the issue or pull request read live from GitHub, laid out as GitHub's preview. The `owner/repo #N` link opens it on GitHub (o), and the comment count opens the **Timeline** tab. A pull request also shows its branches, **N files** (opens the **Code** tab), its checks (**X of Y passing**; each check opens its run), **Check out** (copies `gh pr checkout N` or the branch name, or starts T3) and, on a draft, **Ready for review**. **Reviewers** (or **Assignees** on an issue) and **Labels** have pickers, and the round button at the bottom writes a comment (⌘↩ posts it). These write actions change the item on GitHub as the GitHub CLI account, then reload the preview. Scrolling the panel folds its header into one row with the number and title; scrolling back to the top shows it in full. The expand button gives the preview the whole window; Esc shrinks it back.
4. **Board** shows one GitHub project (Projects, not Projects classic), read live from GitHub. Choose the project in the toolbar: the list holds open projects of the GitHub CLI account and of the owners of your repositories. Columns are the project's **Status** options. The filter bar above the board takes GitHub's project filter syntax (`status:Todo assignee:@me sprint:@current -status:Done label:bug is:open`) and GitHub applies it when you press ↩; ⌘F focuses it. Each project remembers its filter. Selecting a card opens its preview in the detail panel; inbox actions (pin, snooze, archive) appear when the item is in a synced repository. Draft issues have no page and do not open. The **Assignees** panel at the left lists everyone with cards in the view and their count, as GitHub's slice does; select a person or **No assignees** to narrow the board. Avatars are GitHub profile pictures. ⌘R reloads the project. The board itself is read-only and needs the GitHub CLI login with the `read:project` scope: `gh auth refresh -s read:project`.

   **Board** and **Timeline** at the right of the filter bar switch between columns and a timeline of the same items, with the same filter, Assignees panel and detail panel; GitDeck remembers the choice. On the timeline each item is a row. An item with a start and an end date is a bar between them, an item with only one of them is a marker on that day, an item with neither but with an iteration (such as a sprint) is a lighter dashed bar over that iteration, and the rest are listed under **Not scheduled** at the bottom. Rows are grouped by a single-select field, in the order of its options, with the items that have no value after them. GitDeck picks the fields by type and name: the first date field whose name contains *start* or *begin*, the first other date field whose name contains *deadline*, *target*, *due*, *end* or *finish*, the first iteration field, and the single-select field named *Project*. **Fields** changes any of them, or sets it to none, and GitDeck remembers the change for that project. The iterations of the chosen field shade the background, with their names along the top, a line marks today, and the timeline scrolls to today when it opens. Selecting a bar, a marker or a row title opens the item in the detail panel. The timeline is read-only like the board: it never changes dates or fields on GitHub.
5. In **Settings › T3 Code**, install the supervised workflow. In T3 Code, enable **Settings → Labs → Workflows**. The installer places the bundled definition in the local T3 workflows directory. It preserves an existing definition with different contents.
6. A repository added by name needs its local Git checkout: select **Link checkout** in **Settings › Repositories**. On an issue, select **Work in T3**. On a PR, select **Review in T3**. T3 runs the first turn with Supervised permissions in a worktree pinned to the chosen revision. The checkout needs read access to its remote.
7. For older threads or a workflow without an environment link, paste a thread link from the same T3 environment in **Settings › T3 Code › Configure link**.

Each linked checkout shows its Git status in **Settings › Repositories**: branch, ahead and behind against its upstream (or `origin/<branch>` when none is set), staged, changed, untracked and conflicted files with line counts, and any merge or rebase in progress. A dot next to a repository in the sidebar marks uncommitted changes. GitDeck never fetches; status is read locally with optional locks disabled. It refreshes within a few seconds when HEAD, the index or refs change, when the window regains focus, and every minute otherwise.

When the window is narrower than 1000 points, the detail panel opens over the list instead, with a dimmed backdrop; clicking the backdrop closes it. Drag the left edge of the detail panel or the right edge of the sidebar to resize it, or focus the edge and use the arrow keys; double-click it to restore the default width. The project's **Assignees** panel (160 to 360 points) and the timeline's item column (160 to 560 points) resize the same way and keep their width. The panel is 360 to 720 points wide (440 by default), always leaves 320 points for the list or board, and keeps its width in the list, on the board and after a restart. ⌃⌘S hides the sidebar and ⌥⌘I opens or closes the detail panel. Animations follow the system's reduced motion setting.

**Settings › Shortcuts** lists every key: j and k move through the list, ↩ opens, o opens in the browser, ⌘F filters, ⌘R syncs, and g followed by a, m, c, p, i or s jumps to a view.

⌘K opens the command palette: type a few words of a command, move with ↑ and ↓, and press ↩ to run it. It lists the commands that work at that moment (views, the board, sync, the actions on the selected item, every Settings page) with their keys. On macOS the menu bar has the same commands: **Settings…** in the app menu, **Go** (Inbox, Board, Command Palette…, Sync Now), and **Toggle Sidebar** and **Toggle Detail Panel** in **View**.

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

Tests use made-up data only: the frontend tests (Vitest, `src/**/*.test.{ts,tsx}`) mock the API module, and the Rust tests send GraphQL to a fake transport and read the CLI token from a fake `gh` script. No test reaches GitHub.

Build a macOS app bundle locally.

~~~sh
npm run tauri -- build --debug --bundles app
~~~

## Frontend components

GitDeck uses shadcn/ui with Tailwind CSS, and [Motion](https://motion.dev) (`motion/react`) for animation. Edit `src/styles.css` to change the shared colors for the light and dark themes, the accent colors, typography, and corner radius. Edit `src/components/ui` for shared control styles and variants, or `src/components/shared` for compositions such as search fields and form dialogs. Screen-specific components live in `src/features`. The shadcn CLI uses `components.json` when adding components.

## Integration interfaces

SourceProvider in src-tauri/src/github.rs maps hosting data to normalized work items. ActionIntegration in src-tauri/src/integrations.rs provides actions for a work item and its local checkout, and can launch, read, and open sessions. Register another implementation in src-tauri/src/main.rs to expose its actions in the item details.
