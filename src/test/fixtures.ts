// Made-up GitHub data for tests. Nothing here exists on GitHub.
import type { Dashboard, ItemDetails, Label, Person, ProjectBoard } from '@/api'
import type { PreviewSubject } from '@/features/work-items/inspector'

export const emptyDashboard: Dashboard = { repositories: [], items: [], runs: [], pendingRuns: [], triage: [] }

export const fakePull: ItemDetails = {
  id: 'PR_fake42',
  kind: 'pull_request',
  repo: 'acme/widgets',
  number: 42,
  title: 'Add the widget picker',
  url: 'https://github.com/acme/widgets/pull/42',
  state: 'draft',
  author: 'ann',
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-02T00:00:00Z',
  body: '## Summary\nA picker for widgets.',
  labels: [{ id: 'LA_ui', name: 'ui', color: 'a2eeef' }],
  assignees: [],
  comments: 2,
  timeline: [
    { id: 'E1', kind: 'commit', actor: 'ann', at: '2026-01-01T01:00:00Z', body: null, detail: 'Add picker', url: 'https://github.com/acme/widgets/commit/abc' },
    { id: 'E2', kind: 'comment', actor: 'bob', at: '2026-01-01T02:00:00Z', body: 'Nice work', detail: null, url: null },
  ],
  pull: {
    base: 'main',
    head: 'feature/picker',
    isDraft: true,
    changedFiles: 3,
    additions: 120,
    deletions: 8,
    reviewers: [{ login: 'cy', state: 'APPROVED' }, { login: 'bob', state: null }],
    checks: [
      { name: 'test', state: 'success', url: 'https://github.com/acme/widgets/runs/1' },
      { name: 'lint', state: 'failure', url: 'https://github.com/acme/widgets/runs/2' },
      { name: 'deploy', state: 'skipped', url: null },
      { name: 'e2e', state: 'pending', url: null },
    ],
    files: [
      { path: 'src/picker.tsx', additions: 100, deletions: 0, changeType: 'added' },
      { path: 'src/app.tsx', additions: 12, deletions: 8, changeType: 'modified' },
      { path: 'README.md', additions: 8, deletions: 0, changeType: 'modified' },
    ],
  },
}

export const fakeIssue: ItemDetails = {
  ...fakePull,
  id: 'I_fake7',
  kind: 'issue',
  number: 7,
  title: 'Widgets flicker',
  url: 'https://github.com/acme/widgets/issues/7',
  state: 'open',
  assignees: [{ id: 'U_ann', login: 'ann' }],
  pull: null,
}

export const subjectOf = (details: ItemDetails): PreviewSubject =>
  ({ url: details.url, kind: details.kind, number: details.number, title: details.title, repo: details.repo, state: details.state })

export const fakeLabels: Label[] = [{ id: 'LA_ui', name: 'ui', color: 'a2eeef' }, { id: 'LA_bug', name: 'bug', color: 'd73a4a' }]
export const fakePeople: Person[] = [{ id: 'U_bob', login: 'bob' }, { id: 'U_dee', login: 'dee' }, { id: 'U_ann', login: 'ann' }]

export const fakeBoard: ProjectBoard = {
  title: 'Widgets roadmap',
  url: 'https://github.com/orgs/acme/projects/1',
  field: 'Status',
  columns: [{ id: 'todo', name: 'Todo', color: 'GRAY' }, { id: 'doing', name: 'In Progress', color: 'YELLOW' }],
  cards: [
    { id: 'PI_1', column: 'todo', kind: 'pull_request', number: 42, title: 'Add the widget picker', state: 'draft', repo: 'acme/widgets', url: fakePull.url, assignees: ['ann'] },
    { id: 'PI_2', column: 'doing', kind: 'issue', number: 7, title: 'Widgets flicker', state: 'open', repo: 'acme/widgets', url: fakeIssue.url, assignees: [] },
    { id: 'PI_3', column: 'todo', kind: 'draft_issue', number: null, title: 'Think about themes', state: 'open', repo: null, url: null, assignees: [] },
  ],
  truncated: false,
}
