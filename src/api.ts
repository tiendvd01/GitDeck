import { Channel, invoke, isTauri } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'

export const desktop = isTauri()

export type Repository = {
  id: number
  provider: string
  host: string
  slug: string
  webUrl: string
  defaultBranch: string
  checkoutPath: string | null
  hasToken: boolean
  lastSyncedAt: string | null
  syncError: string | null
}
export type WorkItem = {
  id: number
  repositoryId: number
  kind: 'issue' | 'pull_request'
  number: number
  title: string
  body: string
  state: 'open' | 'closed' | 'draft' | 'merged'
  author: string | null
  labels: string[]
  assignees: string[]
  url: string
  updatedAt: string
  baseRef: string | null
  baseSha: string | null
  headSha: string | null
  /** Logins asked to review a pull request. */
  requestedReviewers: string[]
  /** null when GitHub gave none or it was not read yet. */
  reviewDecision: 'APPROVED' | 'CHANGES_REQUESTED' | 'REVIEW_REQUIRED' | null
  /** The CI result of a pull request's last commit; null when unknown. */
  checks: 'success' | 'failure' | 'pending' | null
  /** Available after the item has synced with filter metadata. */
  filterMetadata?: {
    createdAt: string | null
    closedAt: string | null
    mergedAt: string | null
    milestone: string | null
    issueType: string | null
    headRef: string | null
    locked: boolean | null
    stateReason: string | null
  } | null
}
export type AiAction = {
  id: number
  /** Null when the action is available in every repository. */
  repositoryId: number | null
  kind: WorkItem['kind']
  name: string
  prompt: string
  /** The prompt GitDeck shipped with, for the actions it adds itself. */
  defaultPrompt: string | null
}
/** Local inbox state. Timestamps compare as text with WorkItem.updatedAt. */
export type ItemTriage = {
  itemId: number
  pinnedAt: string | null
  /** The item's updatedAt when it was archived; it stays hidden until it changes. */
  archivedAt: string | null
  snoozedUntil: string | null
  /** The item's updatedAt when it was last opened. */
  seenAt: string | null
}
export type Label = { id: string; name: string; color: string }
export type Person = { id: string; login: string }
export type ReviewState = 'APPROVED' | 'CHANGES_REQUESTED' | 'COMMENTED' | 'DISMISSED' | 'PENDING'
export type ItemEvent = {
  id: string
  kind: 'comment' | 'review' | 'commit' | 'closed' | 'reopened' | 'merged' | 'ready' | 'draft' | 'review_requested' | 'labeled' | 'assigned' | 'referenced'
  actor: string | null
  at: string
  /** Markdown of a comment or review. */
  body: string | null
  /** A commit headline, label, reviewer, review state or referencing title. */
  detail: string | null
  url: string | null
}
export type ReviewComment = Pick<ItemEvent, 'id' | 'actor' | 'at'> & {
  body: string
  url: string
  /** The review the comment was sent with: the eventId of its notification. */
  reviewId: string | null
}
export type ReviewThread = {
  id: string
  path: string
  line: number | null
  startLine: number | null
  isOutdated: boolean
  isResolved: boolean
  diffHunk: string | null
  comments: ReviewComment[]
  commentCount: number
}
export type Check = { name: string; state: 'success' | 'failure' | 'pending' | 'skipped'; url: string | null }
/** A changed file of a pull request; GitHub sends no patch for a binary file, a very large diff or a plain rename. */
export type PullFilePatch = { path: string; patch: string | null }
export type FileChange = { path: string; additions: number; deletions: number; changeType: string }
export type PullDetails = {
  base: string
  head: string
  isDraft: boolean
  changedFiles: number
  additions: number
  deletions: number
  approved: boolean
  /** Reviews first (with their state), then requested reviewers (state null). */
  reviewers: { login: string; state: ReviewState | null }[]
  checks: Check[]
  discussion: { events: ItemEvent[]; hasOlder: boolean }
  reviewThreads: { threads: ReviewThread[]; hasOlder: boolean }
  files: FileChange[]
  /** UNKNOWN while GitHub is still working it out. */
  mergeable: 'MERGEABLE' | 'CONFLICTING' | 'UNKNOWN'
  /** The methods the repository allows. */
  mergeMethods: MergeMethod[]
  /** The GitHub CLI account has write access to the repository. */
  canMerge: boolean
  viewerDidAuthor: boolean
}
export type MergeMethod = 'MERGE' | 'SQUASH' | 'REBASE'
export type PlanningStatus = { id: string; name: string; category: { key: string; state: 'OPEN' | 'CLOSED' } }
export type IssueStatusUpdate = { state: 'open' | 'closed'; status: PlanningStatus; updatedAt: string }
/** An issue or pull request as the preview shows it, read live from GitHub. */
export type ItemDetails = {
  /** Node id, for the write actions. */
  id: string
  kind: 'issue' | 'pull_request'
  repo: string
  number: number
  url: string
  state: WorkItem['state']
  issuePlanning: { status: PlanningStatus | null; options: PlanningStatus[]; canSetStatus: boolean } | null
  createdAt: string
  updatedAt: string
  /** null when the preview can keep using the synced summary. */
  summary: { title: string; author: string | null; body: string; labels: Label[]; assignees: Person[] } | null
  comments: number
  timeline: ItemEvent[]
  /** The timeline starts later than the item. */
  timelineHasOlder: boolean
  pull: PullDetails | null
}
export type ProjectRef = { owner: string; number: number; title: string; url: string }
export type ProjectColor = 'GRAY' | 'BLUE' | 'GREEN' | 'YELLOW' | 'ORANGE' | 'RED' | 'PINK' | 'PURPLE'
export type ProjectCard = {
  id: string
  /** Option id of the column field; null when the item has no value. */
  column: string | null
  kind: 'issue' | 'pull_request' | 'draft_issue'
  number: number | null
  title: string
  state: WorkItem['state']
  repo: string | null
  url: string | null
  assignees: string[]
  labels?: string[]
  /** Values of the item's date (YYYY-MM-DD), iteration and single-select (option id) fields, by field name. */
  dates: Record<string, string>
  iterations: Record<string, ProjectIteration>
  options: Record<string, string>
}
export type ProjectOption = { id: string; name: string; color: ProjectColor }
export type ProjectIteration = { id: string; title: string; startDate: string; duration: number }
export type ProjectFieldValue = { singleSelectOptionId: string } | { iterationId: string } | { date: string }
/** A GitHub project read live: its Status options as columns, its fields for the timeline, and the cards the filter keeps. */
export type ProjectBoard = {
  id: string
  title: string
  url: string
  /** The GitHub CLI account may change the project's items. */
  canUpdate: boolean
  filter: string
  field: string
  columns: ProjectOption[]
  fields: {
    /** Node ids by field name, to change a value. */
    ids: Record<string, string>
    dates: string[]
    /** Completed, current and future iterations, by start date. */
    iterations: { name: string; iterations: ProjectIteration[] }[]
    selects: { name: string; options: ProjectOption[] }[]
  }
  cards: ProjectCard[]
  truncated: boolean
}
export type IntegrationRun = {
  id: number
  itemId: number
  integrationId: string
  actionId: string
  revision: string
  externalId: string
  externalKind: 'thread' | 'workflow'
  externalUrl: string | null
  projectPath: string
  createdAt: string
}
export type IntegrationRequest = {
  itemId: number
  integrationId: string
  actionId: string
  revision: string
  requestId: string
}
export type SessionDetails = {
  title: string
  status: string
  messages: { role: string; text: string }[]
}
export type ActionOption = {
  integrationId: string
  actionId: string
  revision: string | null
  title: string
  disabledReason: string | null
}
export type GitHubCliStatus = {
  installed: boolean
  login: string | null
  error: string | null
}
export type GitChange = {
  path: string
  oldPath: string | null
  area: 'staged' | 'unstaged' | 'untracked' | 'conflicted'
  kind: 'modified' | 'added' | 'deleted' | 'renamed' | 'copied' | 'untracked' | 'conflicted'
}
/** Both versions of a changed file. `unavailable` says why there is no text to show. */
export type FileDiff = { original: string; modified: string; unavailable: 'binary' | 'too-large' | null }
export type GitStatus = {
  repositoryId: number
  path: string
  head: string | null
  branch: string | null
  upstream: string | null
  upstreamConfigured: boolean
  ahead: number
  behind: number
  operation: 'merge' | 'rebase' | 'am' | 'cherry-pick' | 'revert' | null
  staged: number
  unstaged: number
  untracked: number
  conflicted: number
  added: number | null
  removed: number | null
  changes: GitChange[]
  hitLimit: boolean
  error: string | null
  checkedAt: string
}
export type Dashboard = {
  repositories: Repository[]
  items: WorkItem[]
  runs: IntegrationRun[]
  pendingRuns: IntegrationRequest[]
  triage: ItemTriage[]
  /** Verified GitHub activity, newest first. */
  notifications: NotifiedThread[]
}
export type NotifiedEvent = 'mention' | 'comment_mention' | 'assign' | 'unassign' | 'review_requested' | 'review_request_removed'
  | 'comment' | 'review_commented' | 'changes_requested' | 'approved' | 'merged' | 'closed' | 'reopened'
  | 'ready_for_review' | 'converted_to_draft'
/** An event from a GitHub issue or pull request timeline. */
export type NotifiedThread = {
  eventId: string
  /** The item's page on GitHub, as WorkItem.url. */
  url: string
  repo: string
  number: number
  title: string
  event: NotifiedEvent
  actor: string
  /** When the action happened on GitHub. */
  updatedAt: string
}
export type NotificationSettings = {
  enabled: boolean
  mention: boolean
  assign: boolean
  reviewRequested: boolean
  comment: boolean
  issueComment: boolean
  changesRequested: boolean
  approved: boolean
  merged: boolean
  statusChanges: boolean
  requestRemovals: boolean
  pullMention: boolean
  /** Closing the window hides it and the tray icon stays. */
  keepRunning: boolean
}

/** Listens to an event from the backend. Returns the function that stops listening. */
function on<T>(event: string, handler: (payload: T) => void) {
  if (!desktop) return () => {}
  const stop = listen<T>(event, incoming => handler(incoming.payload))
  return () => { void stop.then(off => off()) }
}

export const api = {
  dashboard: () => invoke<Dashboard>('dashboard'),
  removeRepository: (repoId: number) => invoke<Dashboard>('remove_repository', { repoId }),
  saveRepository: (slug: string, token: string) => invoke<Repository>('save_repository', { slug, token: token || null }),
  githubCli: () => invoke<GitHubCliStatus>('github_cli_status'),
  githubCliAccounts: () => invoke<string[]>('github_cli_accounts'),
  githubCliSignIn: (showCode: (code: string) => void) => {
    const onCode = new Channel<string>()
    onCode.onmessage = showCode
    return invoke<boolean>('github_cli_sign_in', { onCode })
  },
  cancelGitHubCliSignIn: () => invoke<void>('cancel_github_cli_sign_in'),
  removeGitHubCliAccount: (login: string) => invoke<void>('remove_github_cli_account', { login }),
  selectGitHubCliAccount: (login: string) => invoke<GitHubCliStatus>('select_github_cli_account', { login }),
  githubCliRepositories: () => invoke<string[]>('github_cli_repositories'),
  addRepositoryFolder: (path: string) => invoke<Repository>('add_repository_folder', { path }),
  gitStatus: (repoId: number) => invoke<GitStatus>('git_status', { repoId }),
  gitFileDiff: (repoId: number, change: GitChange) => invoke<FileDiff>('git_file_diff', { repoId, path: change.path, oldPath: change.oldPath, area: change.area }),
  gitStatusStamps: () => invoke<{ repositoryId: number; stamp: string }[]>('git_status_stamps'),
  /** `background` lets the backend skip repositories whose REST quota is nearly spent. */
  sync: (repoId: number | null = null, background = false) => invoke<Dashboard>('sync_repositories', { repoId, background }),
  chooseCheckout: () => invoke<string | null>('choose_checkout'),
  setCheckout: (repoId: number, path: string | null) => invoke<void>('set_checkout', { repoId, path }),
  aiActions: (repoId?: number) => invoke<AiAction[]>('list_ai_actions', { repoId }),
  saveAiAction: (repoId: number | undefined, action: Pick<AiAction, 'kind' | 'name' | 'prompt'>, actionId?: number) =>
    invoke<AiAction>('save_ai_action', { repoId, action, actionId }),
  removeAiAction: (repoId: number | undefined, actionId: number) => invoke<void>('remove_ai_action', { repoId, actionId }),
  projects: (search: string) => invoke<ProjectRef[]>('github_projects', { search }),
  /** GitHub applies this project filter. Pass null to use the project's default filter. */
  projectBoard: (owner: string, number: number, filter: string | null) => invoke<ProjectBoard>('project_board', { owner, number, filter }),
  /** Changes a field of an item on a GitHub project; null clears it. */
  setProjectField: (projectId: string, itemId: string, fieldId: string, value: ProjectFieldValue | null) =>
    invoke<void>('set_project_field', { projectId, itemId, fieldId, value }),
  pin: (itemId: number, pinned: boolean) => invoke<ItemTriage>('pin_item', { itemId, pinned }),
  archive: (itemId: number, archived: boolean) => invoke<ItemTriage>('archive_item', { itemId, archived }),
  snooze: (itemId: number, until: string | null) => invoke<ItemTriage>('snooze_item', { itemId, until }),
  markSeen: (itemId: number, seen: boolean) => invoke<ItemTriage>('mark_seen', { itemId, seen }),
  actions: (itemId: number) => invoke<ActionOption[]>('list_actions', { itemId }),
  launch: (itemId: number, action: Pick<ActionOption, 'integrationId' | 'actionId' | 'revision'>, requestId: string | null = null, newThread = false) =>
    invoke<IntegrationRun>('launch_action', {
      itemId, integrationId: action.integrationId, actionId: action.actionId,
      expectedRevision: action.revision, requestId, newThread,
    }),
  installT3Workflow: () => invoke<void>('install_t3_workflow'),
  openRun: (runId: number, waitForThread = false) => invoke<void>('open_run', { runId, waitForThread }),
  openT3Item: (url: string, prompt: string) => invoke<void>('open_t3_item', { url, prompt }),
  readRun: (runId: number) => invoke<SessionDetails>('read_run', { runId }),
  itemDetails: (url: string, syncedUpdatedAt?: string) => invoke<ItemDetails>('item_details', { url, syncedUpdatedAt }),
  attachmentImage: (url: string) => invoke<string>('attachment_image', { url }),
  pullFiles: (url: string) => invoke<PullFilePatch[]>('pull_files', { url }),
  repoLabels: (repo: string, search: string) => invoke<Label[]>('repo_labels', { repo, search }),
  repoPeople: (repo: string, search: string) => invoke<Person[]>('repo_people', { repo, search }),
  // Write actions: they change the issue or pull request on GitHub.
  markReady: (id: string) => invoke<void>('mark_ready', { id }),
  requestReviewer: (id: string, userId: string) => invoke<void>('request_reviewer', { id, userId }),
  setLabel: (id: string, labelId: string, on: boolean) => invoke<void>('set_label', { id, labelId, on }),
  setAssignee: (id: string, userId: string, on: boolean) => invoke<void>('set_assignee', { id, userId, on }),
  addComment: (id: string, body: string) => invoke<void>('add_comment', { id, body }),
  mergePull: (id: string, method: MergeMethod) => invoke<void>('merge_pull', { id, method }),
  /** Request changes needs a body. */
  reviewPull: (id: string, event: 'APPROVE' | 'REQUEST_CHANGES', body = '') => invoke<void>('review_pull', { id, event, body }),
  /** Closes (`open` false) or reopens an issue or a pull request. */
  setOpen: (id: string, kind: ItemDetails['kind'], open: boolean) => invoke<void>('set_open', { id, kind, open }),
  setIssueStatus: (id: string, statusId: string, repo: string, duplicate?: string) =>
    invoke<IssueStatusUpdate>('set_issue_status', { id, statusId, repo, duplicate }),
  /** Calls `handler` with the id of each item chosen in the macOS menu bar. Returns the function that stops listening. */
  onMenu: (handler: (id: string) => void) => {
    if (!desktop) return () => {}
    const stop = listen<string>('menu', event => handler(event.payload))
    return () => { void stop.then(off => off()) }
  },
  notificationSettings: () => invoke<NotificationSettings>('notification_settings'),
  saveNotificationSettings: (settings: NotificationSettings) => invoke<void>('save_notification_settings', { settings }),
  /** The number on the Dock or taskbar icon and next to the tray icon; 0 clears it. */
  setBadge: (count: number) => invoke<void>('set_badge', { count }),
  /** The version of the latest release when it is newer than this app, else null. */
  checkUpdate: () => invoke<string | null>('check_update'),
  /** Replaces the app with the latest release, then restarts it. */
  installUpdate: () => invoke<void>('install_update'),
  /** Calls `handler` after a notification poll raised events and synced their repositories. */
  onNotified: (handler: () => void) => on<null>('notified', handler),
  /** Calls `handler` with the GitHub URL of the item that a clicked notification or tray menu item is about. */
  onOpenActivity: (handler: (activity: NotifiedThread) => void) => on<NotifiedThread>('open-activity', handler),
  openLink: (url: string) => {
    if (desktop) return invoke<void>('open_link', { url })
    if (/^https?:\/\//i.test(url)) window.open(url, '_blank', 'noopener,noreferrer')
    return Promise.resolve()
  },
}
