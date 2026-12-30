import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { getVersion } from '@tauri-apps/api/app'
import { ArrowLeft, Bell, Check, ChevronDown, CircleUser, Download, FolderGit2, Keyboard, Minus, Monitor, Moon, Palette, Plus, Search, Sparkles, Sun, Terminal, TriangleAlert, type LucideIcon } from 'lucide-react'
import { api, type GitHubCliStatus, type NotificationSettings } from '@/api'
import { Notice } from '@/components/shared/notice'
import { SearchInput } from '@/components/shared/search-input'
import { Button, IconButton } from '@/components/ui/button'
import { controlStyles } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { AiActionSettings } from '@/features/repositories/ai-action-settings'
import { AddRepositoryButtons, Repositories } from '@/features/repositories/repositories'
import { GitHubAccountMenu, type GitHubAccountList } from '@/features/workspace/github-account-menu'
import { CODE_SIZE, ZOOM_STEPS, defaultFontLabel, fontChoices, fontFamilies, nextCodeSize, nextZoom, setDisplay, useDisplay, type FontKind } from '@/lib/display'
import { errorText } from '@/lib/format'
import { keys, overlayTitleBar } from '@/lib/platform'
import { GLASS, pickTheme, resolveColors, themeModes, type Appearance, type ThemeMode, type ThemeState } from '@/lib/theme'
import { cn } from '@/lib/utils'

export const pages = {
  appearance: { group: 'App', title: 'Appearance', icon: Palette, description: `Theme, ${overlayTitleBar ? 'window glass, ' : ''}fonts and zoom, saved on this device.`, terms: 'theme dark light system color custom palette json font typeface monospace code size zoom scale glass transparency transparent opacity blur background' },
  shortcuts: { group: 'App', title: 'Shortcuts', icon: Keyboard, description: 'Keys that work in the main window.', terms: 'keyboard keys shortcut j k archive snooze pin' },
  notifications: { group: 'App', title: 'Notifications', icon: Bell, description: 'Get GitHub notifications for your account, even while the window is closed.', terms: 'notification alert mention assign review request comment badge dock tray menu bar background close quit' },
  updates: { group: 'App', title: 'Updates', icon: Download, description: 'Get new versions of GitDeck.', terms: 'update upgrade version release check about' },
  accounts: { group: 'Sources', title: 'Account settings', icon: CircleUser, description: 'Manage the accounts GitDeck uses to connect to your repositories.', terms: 'github account login gh cli token sign in switch' },
  repositories: { group: 'Sources', title: 'Repositories', icon: FolderGit2, description: 'Manage repository connections, local checkouts and AI actions.', terms: 'repository project folder checkout sync token connect git status' },
  'ai-actions': { group: 'Integrations', title: 'AI actions', icon: Sparkles, description: 'Edit the actions available in every repository.', terms: 'ade provider t3 code action prompt template shared default review summary' },
} satisfies Record<string, { group: string; title: string; icon: LucideIcon; description: string; terms: string }>

export type SettingsPage = keyof typeof pages

const modeIcons = { system: Monitor, light: Sun, dark: Moon }

function Group({ title, children }: { title: string; children: ReactNode }) {
  return <section className="mt-[26px]">
    <h2 className="mb-1.5 text-[13px] font-semibold">{title}</h2>
    <div>{children}</div>
  </section>
}

function Row({ label, description, children }: { label: string; description?: ReactNode; children?: ReactNode }) {
  return <div className="flex items-center gap-6 border-t border-border-subtle py-[11px]">
    <div className="min-w-0 flex-1">
      <div className="text-[13px] font-medium">{label}</div>
      {description && <div className="mt-0.5 text-xs leading-[17px] text-subtle-foreground wrap-anywhere">{description}</div>}
    </div>
    {children && <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">{children}</div>}
  </div>
}

function Keys({ value }: { value: string[] }) {
  return <span className="flex items-center gap-1">{value.map((key, index) => key === 'then' || key === 'or'
    ? <span key={index} className="px-0.5 text-[11px] text-muted-foreground">{key}</span>
    : <kbd key={index} className="kbd h-5 min-w-5 text-[11px]">{key}</kbd>)}</span>
}

/** `columns` sets short rows side by side. */
const shortcutGroups: { title: string; columns?: boolean; rows: [string, string[]][] }[] = [
  { title: 'Navigation', rows: [
    ['Next item / previous item', ['j', 'or', 'k']],
    ['Open the selected item in the detail panel', ['↩']],
    ['Inbox / Board', [keys('⌘', '1'), 'or', keys('⌘', '2')]],
    ['Filter the current view', [keys('⌘', 'F')]],
    ['Command palette', [keys('⌘', 'K')]],
    ['Settings', [keys('⌘', ',')]],
  ] },
  { title: 'Go to a view', columns: true, rows: [
    ['All', ['g', 'a']], ['Assigned to me', ['g', 'm']], ['Created by me', ['g', 'c']], ['Review requests', ['g', 'r']], ['Pull requests', ['g', 'p']],
    ['Issues', ['g', 'i']], ['Notifications', ['g', 'n']], ['Snoozed', ['g', 's']], ['Archived', ['g', 'e']],
  ] },
  { title: 'Actions', rows: [
    ['Archive until there is new activity', ['e']],
    ['Snooze…', ['s']],
    ['Pin to the top of its group', ['p']],
    ['Mark as read / unread', ['u']],
    ['Select for a batch action (shift-click a checkbox for a range)', ['x']],
    ['Undo the last archive or snooze', [keys('⌘', 'Z')]],
    ['Open on GitHub', ['o']],
    ['Post the comment you are writing', [keys('⌘', '↩')]],
    ['Sync now (and reload the project board)', [keys('⌘', 'R')]],
  ] },
  { title: 'Window', rows: [
    ['Open or close the detail panel', [keys('⌥', '⌘', 'I')]],
    ['Collapse or expand the sidebar', [keys('⌘', 'B')]],
    ['Shrink an expanded preview, close the detail panel or settings', ['esc']],
    ['Zoom in / zoom out / actual size', [keys('⌘', '='), 'or', keys('⌘', '-'), 'or', keys('⌘', '0')]],
  ] },
]

const previewColors = ['primary', 'destructive', 'success', 'warning', 'violet'] as const

/** Theme cards for one appearance: window color, a text bar and the accent and status colors. */
function ThemeChoices({ state, appearance }: { state: ThemeState; appearance: Appearance }) {
  const { theme, setTheme, themes } = state
  const value = pickTheme(theme, themes.filter(set => set.custom), appearance === 'dark').id
  const label = appearance === 'dark' ? 'Dark' : 'Light'
  return <section className="mt-[26px]">
    <h2 className="mb-2.5 text-[13px] font-semibold">{label} theme</h2>
    <div role="radiogroup" aria-label={`${label} themes`} className="grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-3">
      {themes.filter(set => set.appearance === appearance).map(set => {
        const colors = resolveColors(set)
        const selected = set.id === value
        return <button key={set.id} type="button" role="radio" aria-checked={selected} title={set.custom ? `${set.name} · ${set.id.slice(7)}.json` : set.name}
          onClick={() => setTheme({ [appearance]: set.id })}
          className="flex min-w-0 flex-col gap-2 rounded-[14px] bg-muted p-2 text-left outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring aria-checked:shadow-[0_0_0_2px_var(--primary)]">
          <span aria-hidden="true" className="flex h-14 w-full flex-col gap-2 overflow-hidden rounded-[8px] border p-2" style={{ backgroundColor: colors.background, borderColor: colors.border }}>
            <span className="h-1 w-1/2 rounded-full" style={{ backgroundColor: colors.foreground }} />
            <span className="flex gap-1">{previewColors.map(key => <span key={key} className="size-2.5 rounded-full" style={{ backgroundColor: colors[key] }} />)}</span>
          </span>
          <span className="flex w-full items-center gap-1.5 text-[12.5px]">
            <span className="truncate">{set.name}</span>
            {selected && <Check size={13} aria-hidden="true" className="shrink-0 text-primary" />}
          </span>
        </button>
      })}
    </div>
  </section>
}

/** Searchable list of the installed families; the first entry restores the default stack. */
function FontPicker({ kind, value, onChange }: { kind: FontKind; value: string; onChange: (family: string) => void }) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [families, setFamilies] = useState<string[]>([])
  useEffect(() => { if (open) void fontFamilies().then(setFamilies) }, [open])
  const choices = useMemo(() => fontChoices(kind, families), [kind, families])
  const needle = query.trim().toLowerCase()
  const shown = ['', ...choices].filter(family => !needle || (family || defaultFontLabel[kind]).toLowerCase().includes(needle))
  const generic = kind === 'ui' ? 'sans-serif' : 'monospace'
  const label = kind === 'ui' ? 'Interface font' : 'Code font'
  const pick = (family: string) => { onChange(family); setOpen(false) }

  return <Popover open={open} onOpenChange={next => { setOpen(next); if (!next) setQuery('') }}>
    <PopoverTrigger aria-label={label} className={cn(controlStyles, 'flex w-[220px] items-center justify-between gap-2 rounded-full border-transparent bead hover:brightness-110')}>
      <span className="truncate" style={value ? { fontFamily: `'${value}', ${generic}` } : undefined}>{value || defaultFontLabel[kind]}</span>
      <ChevronDown size={13} aria-hidden="true" className="shrink-0 text-muted-foreground" />
    </PopoverTrigger>
    <PopoverContent align="end" aria-label={label} className="flex w-[280px] flex-col gap-1.5 p-1.5">
      <SearchInput autoFocus containerClassName="h-7" aria-label={`Search ${label.toLowerCase()}`} placeholder="Search fonts" value={query}
        onChange={event => setQuery(event.target.value)}
        onKeyDown={event => { if (event.key === 'Enter' && shown.length) { event.preventDefault(); pick(shown[0]) } }} />
      <div role="listbox" aria-label={label} className="max-h-72 overflow-y-auto">
        {shown.map(family => {
          const selected = family === value
          return <button key={family || 'default'} type="button" role="option" aria-selected={selected} onClick={() => pick(family)}
            className="flex h-7 w-full items-center gap-2 rounded-md px-2 text-left text-[13px] outline-none hover:bg-accent focus-visible:bg-accent focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
            <span className="min-w-0 flex-1 truncate" style={family ? { fontFamily: `'${family}', ${generic}` } : undefined}>{family || defaultFontLabel[kind]}</span>
            {!family && <span className="text-[11px] text-muted-foreground">Default</span>}
            {selected ? <Check size={13} aria-hidden="true" className="shrink-0 text-primary" /> : <span className="w-[13px] shrink-0" />}
          </button>
        })}
        {!shown.length && <p className="px-2 py-3 text-center text-xs text-muted-foreground">No fonts found</p>}
      </div>
    </PopoverContent>
  </Popover>
}

/** − value + control, with Reset when the value is not the default. */
function Stepper({ label, value, onStep, onReset, atMin, atMax }: {
  label: string; value: string; onStep: (dir: 1 | -1) => void; onReset?: () => void; atMin: boolean; atMax: boolean
}) {
  return <>
    {onReset && <Button variant="ghost" size="sm" onClick={onReset} aria-label={`Reset ${label.toLowerCase()}`}>Reset</Button>}
    <div role="group" aria-label={label} className="bead grid w-28 grid-cols-[auto_1fr_auto] items-center rounded-full p-0.5">
      <IconButton size="icon-sm" label={`Decrease ${label.toLowerCase()}`} disabled={atMin} onClick={() => onStep(-1)}><Minus size={13} /></IconButton>
      <output aria-label={`Current ${label.toLowerCase()}`} className="text-center text-xs font-medium tabular-nums">{value}</output>
      <IconButton size="icon-sm" label={`Increase ${label.toLowerCase()}`} disabled={atMax} onClick={() => onStep(1)}><Plus size={13} /></IconButton>
    </div>
  </>
}

/** A slider with its value, and Reset when the value is not the default. */
function Slider({ label, unit, value, range: { min, max, step, base }, disabled, onChange }: {
  label: string; unit: string; value: number; range: typeof GLASS[keyof typeof GLASS]; disabled: boolean; onChange: (value: number) => void
}) {
  return <>
    {value !== base && !disabled && <Button variant="ghost" size="sm" onClick={() => onChange(base)} aria-label={`Reset ${label.toLowerCase()}`}>Reset</Button>}
    <input type="range" className="slider w-48" aria-label={label} aria-valuetext={`${value}${unit}`} min={min} max={max} step={step} value={value} disabled={disabled}
      style={{ '--at': `${(value - min) / (max - min) * 100}%` } as CSSProperties} onChange={event => onChange(event.target.valueAsNumber)} />
    {/* The slider itself says the value. */}
    <span aria-hidden="true" className="w-11 text-right text-xs font-medium tabular-nums">{value}{unit}</span>
  </>
}

function GlassSettings({ state: { theme, setTheme, solid } }: { state: ThemeState }) {
  return <Group title="Window glass">
    <Row label="Transparency" description={solid ? 'The window is solid while your Mac reduces transparency (System Settings › Accessibility › Display).'
      : 'How much of the desktop and the windows behind shows through. At 0% the window is solid.'}>
      <Slider label="Transparency" unit="%" value={theme.transparency} range={GLASS.transparency} disabled={solid} onChange={transparency => setTheme({ transparency })} />
    </Row>
    <Row label="Blur" description="Added to the glass's own blur. More makes a busy desktop calmer.">
      <Slider label="Blur" unit=" px" value={theme.blur} range={GLASS.blur} disabled={solid} onChange={blur => setTheme({ blur })} />
    </Row>
  </Group>
}

function DisplaySettings() {
  const display = useDisplay()
  const codeSize = display.codeSize ?? CODE_SIZE.base
  return <Group title="Fonts and zoom">
    <Row label="Zoom" description={<>Scales the whole window. Also {keys('⌘', '=')} / {keys('⌘', '-')} / {keys('⌘', '0')}.</>}>
      <Stepper label="Zoom" value={`${Math.round(display.zoom * 100)}%`} onStep={dir => setDisplay({ zoom: nextZoom(display.zoom, dir) })}
        onReset={display.zoom !== 1 ? () => setDisplay({ zoom: 1 }) : undefined}
        atMin={display.zoom <= ZOOM_STEPS[0]} atMax={display.zoom >= ZOOM_STEPS[ZOOM_STEPS.length - 1]} />
    </Row>
    <Row label="Interface font" description="Menus, sidebar, lists and item text.">
      <FontPicker kind="ui" value={display.ui} onChange={family => setDisplay({ ui: family })} />
    </Row>
    <Row label="Code font" description="Code blocks, branch names, paths and shortcut keys.">
      <FontPicker kind="code" value={display.code} onChange={family => setDisplay({ code: family })} />
    </Row>
    <Row label="Code font size" description="Code blocks in descriptions and comments, local changes and checkout paths.">
      <Stepper label="Code font size" value={String(codeSize)} onStep={dir => setDisplay({ codeSize: nextCodeSize(codeSize, dir) })}
        onReset={display.codeSize !== null ? () => setDisplay({ codeSize: null }) : undefined}
        atMin={codeSize <= CODE_SIZE.min} atMax={codeSize >= CODE_SIZE.max} />
    </Row>
  </Group>
}

function AppearanceSettings({ state }: { state: ThemeState }) {
  const { theme, setTheme, folder, reload } = state
  useEffect(() => void reload(), [reload]) // pick up files added since launch
  const code = (text: string) => <code className="rounded-sm bg-code px-1 font-mono text-[11.5px]">{text}</code>
  return <>
    <Group title="Theme">
      <Row label="Mode" description="System follows the light or dark setting of your computer.">
        <ToggleGroup type="single" aria-label="Theme" value={theme.mode} onValueChange={value => value && setTheme({ mode: value as ThemeMode })}>
          {themeModes.map(({ value, label }) => {
            const Icon = modeIcons[value]
            return <ToggleGroupItem key={value} value={value}><Icon aria-hidden="true" /> {label}</ToggleGroupItem>
          })}
        </ToggleGroup>
      </Row>
    </Group>
    {overlayTitleBar && <GlassSettings state={state} />}
    <ThemeChoices state={state} appearance="dark" />
    <ThemeChoices state={state} appearance="light" />
    <DisplaySettings />
    <Group title="Custom themes">
      <Row label="Themes folder" description={<>Drop a {code('.json')} file with {code('background')} and {code('foreground')} in {folder ? code(folder.dir) : 'the themes folder of the desktop app'}. Reopen Settings to reload.</>}>
        {!folder?.problems.length && <span className="text-xs text-muted-foreground">{folder ? 'No problems found' : 'Desktop app only'}</span>}
      </Row>
      {!!folder?.problems.length && <ul aria-label="Theme problems" className="flex flex-col gap-1 text-xs wrap-anywhere">
        {folder.problems.map((problem, index) => <li key={index} className={problem.skipped ? 'text-destructive' : 'text-warning'}>
          {problem.file} · {problem.message}{problem.skipped && ' (skipped)'}
        </li>)}
      </ul>}
    </Group>
  </>
}

/** An on/off switch, 24px high so it is easy to hit. */
function Switch({ label, checked, disabled, onChange }: { label: string; checked: boolean; disabled?: boolean; onChange: (checked: boolean) => void }) {
  return <button type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled} onClick={() => onChange(!checked)}
    className="flex h-6 w-10 shrink-0 items-center rounded-full bg-foreground/18 p-0.5 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-(--background) disabled:opacity-50 aria-checked:bg-primary-solid">
    <span aria-hidden="true" className={cn('size-5 rounded-full bg-white shadow-sm transition-transform', checked && 'translate-x-4')} />
  </button>
}

const notificationEvents: { title: string; events: [keyof NotificationSettings, string, string][] }[] = [
  { title: 'Mentions and comments', events: [
    ['mention', 'Mentions', 'Someone mentions you in an issue or a comment.'],
    ['comment', 'Pull request comments', 'Someone comments on a pull request you are involved in.'],
    ['issueComment', 'Issue comments', 'Someone comments on an issue you are involved in.'],
    ['pullMention', 'Other pull request mentions', 'Mentions in pull request descriptions and older PR mentions with an unknown location.'],
  ] },
  { title: 'Assignments and reviews', events: [
    ['assign', 'Assignments', 'Someone assigns work to you.'],
    ['reviewRequested', 'Review requests', 'Someone requests your review.'],
    ['changesRequested', 'Changes requested', 'Someone requests changes on a pull request you are involved in.'],
    ['approved', 'Approvals', 'Someone approves a pull request you are involved in.'],
    ['requestRemovals', 'Removed assignments and review requests', 'Someone unassigns you or removes a request for your review.'],
  ] },
  { title: 'Status updates', events: [
    ['merged', 'Merged pull requests', 'Someone merges a pull request you are involved in.'],
    ['statusChanges', 'Other status changes', 'Someone closes, reopens, or changes the draft status of an item you are involved in.'],
  ] },
]

/** The last run of saves. It goes on when the page closes, and the page reads what is stored only after it. */
let saving = Promise.resolve()

function NotificationsSettings({ desktop }: { desktop: boolean }) {
  const [settings, setSettings] = useState<NotificationSettings | null>(null)
  const [error, setError] = useState('')
  /** What is stored, and the changes on screen that are not yet. */
  const saved = useRef<NotificationSettings | null>(null)
  const changes = useRef<Partial<NotificationSettings>[]>([])
  useEffect(() => {
    if (desktop) void saving.then(api.notificationSettings).then(value => { saved.current = value; setSettings(value) }, () => setError('Could not load the notification settings. Reopen Settings to try again.'))
  }, [desktop])
  /** Saves the changes one after the other: each save writes every setting, so two at once would undo each other. */
  async function save() {
    while (changes.current.length) {
      const next = { ...saved.current!, ...changes.current[0] }
      try {
        await api.saveNotificationSettings(next)
        saved.current = next
      } catch (cause) { setError(errorText(cause)) }
      changes.current.shift()
      // A switch that could not be saved goes back to the stored value.
      setSettings(Object.assign({}, saved.current, ...changes.current))
    }
  }
  const change = (key: keyof NotificationSettings, value: boolean) => {
    setSettings(current => current && { ...current, [key]: value })
    setError('')
    if (changes.current.push({ [key]: value }) === 1) saving = save()
  }
  const toggle = (key: keyof NotificationSettings, label: string, off = false) =>
    <Switch label={label} checked={!!settings?.[key]} disabled={!settings || off} onChange={value => change(key, value)} />

  return <>
    {error && <div className="mt-4"><Notice notice={{ message: error, error: true }} /></div>}
    <Group title="GitHub notifications">
      <Row label="Notify me" description={desktop
        ? 'Enabled activity appears in desktop alerts, unread badges, and Inbox › Notifications.'
        : 'Available in the desktop app.'}>
        {toggle('enabled', 'Notify me')}
      </Row>
    </Group>
    {notificationEvents.map(({ title, events }) => <Group key={title} title={title}>
      {events.map(([key, label, description]) => <Row key={key} label={label} description={description}>{toggle(key, label, !settings?.enabled)}</Row>)}
    </Group>)}
    <Group title="Background">
      <Row label="Keep running in the background when the window is closed"
        description={<>GitDeck stays in the menu bar or system tray, so notifications keep arriving. Quit it from there or with {keys('⌘', 'Q')}.</>}>
        {toggle('keepRunning', 'Keep running in the background when the window is closed')}
      </Row>
    </Group>
  </>
}

export function UpdateSettings({ version }: { version: string }) {
  /** The newer version, null when there is none, undefined before a check. */
  const [update, setUpdate] = useState<string | null>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function run(action: () => Promise<void>) {
    setBusy(true)
    setError('')
    try { await action() } catch (cause) { setError(errorText(cause)) }
    setBusy(false)
  }

  return <>
    {error && <div className="mt-4"><Notice notice={{ message: error, error: true }} /></div>}
    <Group title="App version">
      <Row label={`GitDeck ${version}`} description={<span role="status">{
        update ? `Version ${update} is available. GitDeck restarts to finish, and a comment you have not posted is lost.`
          : update === null ? 'This is the latest version.' : 'New versions come from the GitDeck releases on GitHub.'}</span>}>
        {update
          ? <Button variant="default" disabled={busy} onClick={() => void run(api.installUpdate)}>{busy ? 'Updating…' : 'Update and restart'}</Button>
          : <Button disabled={busy} onClick={() => void run(async () => setUpdate(await api.checkUpdate()))}>{busy ? 'Checking…' : 'Check for updates'}</Button>}
      </Row>
    </Group>
  </>
}

export type RepositoriesSettings = Parameters<typeof Repositories>[0]

export function Settings({ page, onPage, onBack, appearance, cli, accountList, checkingCli, onCheckCli, onSwitchAccount, desktop, repositories }: {
  page: SettingsPage
  onPage: (page: SettingsPage) => void
  onBack: () => void
  appearance: ThemeState
  cli: GitHubCliStatus | null
  checkingCli: boolean
  accountList: GitHubAccountList
  onCheckCli: (removed?: string) => void
  onSwitchAccount: (login: string) => void
  desktop: boolean
  repositories: RepositoriesSettings
}) {
  const [query, setQuery] = useState('')
  const [version, setVersion] = useState('')
  const search = useRef<HTMLInputElement>(null)
  useEffect(() => { if (desktop) void getVersion().then(setVersion, () => {}) }, [desktop])
  useEffect(() => {
    const keyboard = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'f') { event.preventDefault(); search.current?.focus() }
    }
    document.addEventListener('keydown', keyboard)
    return () => document.removeEventListener('keydown', keyboard)
  }, [])

  const terms = query.trim().toLowerCase()
  const matching = (Object.keys(pages) as SettingsPage[]).filter(key => !terms || `${pages[key].title} ${pages[key].description} ${pages[key].terms}`.toLowerCase().includes(terms))
  const groups = [...new Set(matching.map(key => pages[key].group))]
  const current = pages[page]
  const repoErrors = repositories.repositories.some(repo => repo.syncError)
  const repositoryPage = page === 'repositories'

  return <div data-tauri-drag-region className="flex h-full min-h-0 min-w-0 flex-1 gap-2">
    <nav aria-label="Settings sections" className="glass flex w-(--workspace-sidebar-width) min-w-56 shrink-0 flex-col rounded-pane px-2 pb-2">
      <div data-tauri-drag-region className="mb-1.5 flex h-9 shrink-0 items-center pl-1.5">
        {!overlayTitleBar && <span data-tauri-drag-region className="text-[13px] font-semibold">Settings</span>}
      </div>
      <button type="button" onClick={onBack} className="flex h-7 w-full items-center gap-2 rounded-md px-2 text-[12.5px] text-subtle-foreground outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring">
        <ArrowLeft size={14} aria-hidden="true" /><span className="flex-1 text-left">Back</span><kbd className="kbd">esc</kbd>
      </button>
      <div className="relative mt-2 flex h-[30px] items-center rounded-full bg-well text-[12.5px] shadow-[inset_0_0_0_0.5px_var(--line)] focus-within:ring-2 focus-within:ring-ring">
        <Search size={13} aria-hidden="true" className="pointer-events-none absolute left-[11px] text-muted-foreground" />
        <input ref={search} type="search" aria-label="Search settings" placeholder="Search settings" value={query} onChange={event => setQuery(event.target.value)}
          onKeyDown={event => {
            if (event.key === 'Enter' && matching[0]) onPage(matching[0])
            if (event.key === 'Escape' && query) { event.stopPropagation(); setQuery('') }
          }}
          className="h-full w-full bg-transparent pr-9 pl-[30px] outline-none [&::-webkit-search-cancel-button]:hidden" />
        {!query && <kbd className="kbd pointer-events-none absolute right-2.5">{keys('⌘', 'F')}</kbd>}
      </div>
      <div className="mt-0.5 min-h-0 flex-1 overflow-y-auto">
        {groups.map(group => <div key={group}>
          <div className="section-label px-2 pt-3.5 pb-[5px]">{group}</div>
          <div className="flex flex-col gap-px">
            {matching.filter(key => pages[key].group === group).map(key => {
              const { title, icon: Icon } = pages[key]
              const selected = key === page
              return <button key={key} type="button" aria-current={selected ? 'page' : undefined} onClick={() => onPage(key)}
                className={cn('flex h-[30px] w-full items-center gap-[9px] rounded-[10px] px-2 text-left text-[13px] outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring',
                  selected && 'bg-selection font-medium hover:bg-selection')}>
                <Icon size={16} strokeWidth={1.8} aria-hidden="true" className={selected ? 'text-primary' : 'text-subtle-foreground'} />
                <span className="min-w-0 flex-1 truncate">{title}</span>
                {key === 'repositories' && repoErrors && <TriangleAlert size={14} className="text-warning" role="img" aria-label="A repository failed to sync" />}
                {key === 'accounts' && cli && !cli.login && <TriangleAlert size={14} className="text-warning" role="img" aria-label="GitHub account unavailable" />}
              </button>
            })}
          </div>
        </div>)}
        {!matching.length && <p className="px-2 pt-4 text-xs text-muted-foreground">No settings match “{query}”.</p>}
      </div>
      <div className="mt-2 flex items-center gap-2 border-t px-2 pt-2.5 text-[11.5px] text-muted-foreground">GitDeck {version}</div>
    </nav>

    <main className="plate rim flex min-w-0 flex-1 flex-col overflow-hidden rounded-pane">
      <div className={cn('min-h-0 flex-1', repositoryPage ? '@container flex flex-col' : 'overflow-y-auto')}>
      <div data-tauri-drag-region className="h-9 shrink-0" />
      <div className={repositoryPage ? 'flex min-h-0 flex-1 flex-col' : 'max-w-[880px] px-8 pb-10'}>
        <div className={cn('flex flex-wrap items-start gap-4', repositoryPage && 'shrink-0 px-8 pb-5')}>
          <div className="min-w-0 flex-1">
            <h1 className="text-[22px] font-semibold tracking-[-0.01em]">{current.title}</h1>
            <p className="mt-1.5 text-[13px] leading-[19px] text-subtle-foreground">{current.description}</p>
          </div>
          {repositoryPage && repositories.repositories.length > 0 &&
            <AddRepositoryButtons adding={repositories.adding} onAddFolder={repositories.onAddFolder} onConnect={() => repositories.onConnect()} />}
        </div>

        {page === 'appearance' && <AppearanceSettings state={appearance} />}

        {page === 'shortcuts' && shortcutGroups.map(group => <Group key={group.title} title={group.title}>
          {group.columns ? <ul className="grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-x-8 border-t border-border-subtle pt-1.5">
            {group.rows.map(([label, value]) => <li key={label} className="flex h-8 items-center justify-between text-[13px]">{label}<Keys value={value} /></li>)}
          </ul> : group.rows.map(([label, value]) => <Row key={label} label={label}><Keys value={value} /></Row>)}
        </Group>)}

        {page === 'notifications' && <NotificationsSettings desktop={desktop} />}

        {page === 'updates' && (overlayTitleBar ? <UpdateSettings version={version} />
          : <p className="mt-6 text-xs text-muted-foreground">Available in the macOS app.</p>)}

        {page === 'accounts' && <>
          <Group title="GitHub">
            {desktop ? <GitHubAccountMenu mode="settings" login={cli?.login ?? null} accountList={accountList} busy={checkingCli} onSwitch={onSwitchAccount} onAccountsChanged={onCheckCli} />
              : <Row label="GitHub accounts" description="Available in the desktop app." />}
            {desktop && cli && !cli.installed && <div className="mt-3 flex items-start gap-2 rounded-lg bg-muted p-3 text-xs leading-relaxed text-subtle-foreground">
              <Terminal size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
              <span>Install GitHub CLI, then select Refresh. Set GITDECK_GH if gh is installed outside the usual locations.</span>
            </div>}
            {cli?.error && <Notice notice={{ message: cli.error, error: true }} />}
          </Group>
          <Group title="Tokens">
            <Row label="Tokens saved for repositories" description="Stored in the system credential store. Add or replace one from Repositories › Connection.">
              <span className="text-xs text-muted-foreground">{repositories.repositories.filter(repo => repo.hasToken).length} saved</span>
              <Button size="sm" onClick={() => onPage('repositories')}>Repositories</Button>
            </Row>
          </Group>
        </>}

        {repositoryPage && <Repositories {...repositories} />}

        {page === 'ai-actions' && <div className="mt-6">
          {desktop ? <AiActionSettings /> : <p className="text-xs text-muted-foreground">Available in the desktop app.</p>}
        </div>}
      </div>
      </div>
    </main>
  </div>
}
