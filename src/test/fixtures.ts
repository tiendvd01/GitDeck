// Made-up GitHub data for tests. Nothing here exists on GitHub.
import type { Dashboard, ItemDetails, Label, Person, ProjectBoard } from '@/api'
import type { PreviewSubject } from '@/features/work-items/inspector'

export const emptyDashboard: Dashboard = { repositories: [], items: [], runs: [], pendingRuns: [], triage: [], notifications: [] }

type FullItemDetails = ItemDetails & { summary: NonNullable<ItemDetails['summary']> }

export const fakePull: FullItemDetails = {
  id: 'PR_fake42',
  kind: 'pull_request',
  repo: 'acme/widgets',
  number: 42,
  url: 'https://github.com/acme/widgets/pull/42',
  state: 'draft',
  issuePlanning: null,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-02T00:00:00Z',
  summary: {
    title: 'Add the widget picker',
    author: 'ann',
    body: '## Summary\nA picker for widgets.',
    labels: [{ id: 'LA_ui', name: 'ui', color: 'a2eeef' }],
    assignees: [],
  },
  comments: 2,
  timeline: [
    { id: 'E1', kind: 'commit', actor: 'ann', at: '2026-01-01T01:00:00Z', body: null, detail: 'Add picker', url: 'https://github.com/acme/widgets/commit/abc' },
    { id: 'E2', kind: 'comment', actor: 'bob', at: '2026-01-01T02:00:00Z', body: 'Nice work', detail: null, url: null },
  ],
  timelineHasOlder: false,
  pull: {
    base: 'main',
    head: 'feature/picker',
    isDraft: true,
    changedFiles: 3,
    additions: 120,
    deletions: 8,
    approved: false,
    reviewers: [{ login: 'cy', state: 'APPROVED' }, { login: 'bob', state: null }],
    checks: [
      { name: 'test', state: 'success', url: 'https://github.com/acme/widgets/runs/1' },
      { name: 'lint', state: 'failure', url: 'https://github.com/acme/widgets/runs/2' },
      { name: 'deploy', state: 'skipped', url: null },
      { name: 'e2e', state: 'pending', url: null },
    ],
    discussion: {
      events: [
        { id: 'E2', kind: 'comment', actor: 'bob', at: '2026-01-01T02:00:00Z', body: '**Nice work**', detail: null, url: null },
        { id: 'E3', kind: 'review', actor: 'cy', at: '2026-01-01T03:00:00Z', body: null, detail: 'APPROVED', url: 'https://github.com/acme/widgets/pull/42#pullrequestreview-3' },
      ],
      hasOlder: false,
    },
    reviewThreads: { threads: [], hasOlder: false },
    files: [
      { path: 'src/picker.tsx', additions: 100, deletions: 0, changeType: 'added' },
      { path: 'src/app.tsx', additions: 12, deletions: 8, changeType: 'modified' },
      { path: 'README.md', additions: 8, deletions: 0, changeType: 'modified' },
    ],
    mergeable: 'MERGEABLE',
    mergeMethods: ['MERGE', 'SQUASH'],
    canMerge: true,
    viewerDidAuthor: false,
  },
}

export const fakeIssue: FullItemDetails = {
  ...fakePull,
  id: 'I_fake7',
  kind: 'issue',
  number: 7,
  url: 'https://github.com/acme/widgets/issues/7',
  state: 'open',
  summary: { ...fakePull.summary, title: 'Widgets flicker', assignees: [{ id: 'U_ann', login: 'ann' }] },
  pull: null,
}

export const subjectOf = (details: ItemDetails): PreviewSubject =>
  ({ url: details.url, kind: details.kind, number: details.number, title: details.summary?.title ?? '', repo: details.repo, state: details.state })

export const fakeLabels: Label[] = [{ id: 'LA_ui', name: 'ui', color: 'a2eeef' }, { id: 'LA_bug', name: 'bug', color: 'd73a4a' }]
export const fakePeople: Person[] = [{ id: 'U_bob', login: 'bob' }, { id: 'U_dee', login: 'dee' }, { id: 'U_ann', login: 'ann' }]

const sprint1 = { id: 'it1', title: 'Sprint 1', startDate: '2026-11-30', duration: 12 }
const sprint2 = { id: 'it2', title: 'Sprint 2', startDate: '2026-12-14', duration: 12 }

export const fakeBoard: ProjectBoard = {
  id: 'PVT_1',
  title: 'Widgets roadmap',
  url: 'https://github.com/orgs/acme/projects/1',
  canUpdate: true,
  filter: 'assignee:@me sprint:@current',
  field: 'Status',
  columns: [{ id: 'todo', name: 'Todo', color: 'GRAY' }, { id: 'doing', name: 'In Progress', color: 'YELLOW' }],
  fields: {
    ids: { 'Start date': 'F_start', Deadline: 'F_deadline', Sprint: 'F_sprint', Status: 'F_status', Project: 'F_project', Priority: 'F_priority' },
    dates: ['Start date', 'Deadline'],
    iterations: [{ name: 'Sprint', iterations: [sprint1, sprint2] }],
    selects: [
      { name: 'Status', options: [{ id: 'todo', name: 'Todo', color: 'GRAY' }, { id: 'doing', name: 'In Progress', color: 'YELLOW' }] },
      { name: 'Project', options: [{ id: 'widgets', name: 'Widgets', color: 'BLUE' }, { id: 'gadgets', name: 'Gadgets', color: 'GREEN' }] },
      { name: 'Priority', options: [{ id: 'high', name: 'High', color: 'RED' }, { id: 'low', name: 'Low', color: 'GRAY' }] },
    ],
  },
  cards: [
    { id: 'PI_1', column: 'todo', kind: 'pull_request', number: 42, title: 'Add the widget picker', state: 'draft', repo: 'acme/widgets', url: fakePull.url, assignees: ['ann'],
      dates: { 'Start date': '2026-12-01', Deadline: '2026-12-05' }, iterations: { Sprint: sprint1 }, options: { Status: 'todo', Project: 'widgets' } },
    { id: 'PI_2', column: 'doing', kind: 'issue', number: 7, title: 'Widgets flicker', state: 'open', repo: 'acme/widgets', url: fakeIssue.url, assignees: [],
      dates: { Deadline: '2026-12-12' }, iterations: {}, options: { Status: 'doing', Project: 'gadgets' } },
    { id: 'PI_3', column: 'todo', kind: 'draft_issue', number: null, title: 'Think about themes', state: 'open', repo: null, url: null, assignees: [],
      dates: {}, iterations: { Sprint: sprint2 }, options: { Status: 'todo', Project: 'widgets' } },
    { id: 'PI_4', column: null, kind: 'issue', number: 9, title: 'Write the docs', state: 'open', repo: 'acme/widgets', url: 'https://github.com/acme/widgets/issues/9', assignees: ['ann'],
      dates: {}, iterations: {}, options: {} },
  ],
  truncated: false,
}
