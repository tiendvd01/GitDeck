import { useState, type ReactNode } from 'react'
import { Check, CircleUser, ExternalLink, Plus, RefreshCw, Settings } from 'lucide-react'
import { api } from '@/api'
import { FormDialog } from '@/components/shared/form-dialog'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogTitle } from '@/components/ui/dialog'
import { MenuItem, Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { UserAvatar } from '@/features/work-items/work-item-meta'
import { errorText } from '@/lib/format'

export type GitHubAccountList = { accounts: string[] | null; error: string | null }

type AccountActions = {
  accountList: GitHubAccountList
  login: string | null
  onSwitch: (login: string) => void
  onAccountsChanged: (removed?: string) => void
}

type AccountView = { mode?: 'menu'; children: ReactNode; busy?: boolean; onSettings?: () => void; onAccountSettings?: () => void }
  | { mode: 'settings'; busy: boolean }

export function GitHubAccountMenu({ accountList: { accounts, error }, login, onSwitch, onAccountsChanged, ...view }: AccountActions & AccountView) {
  const [open, setOpen] = useState(false)
  const [signIn, setSignIn] = useState(false)
  const [waiting, setWaiting] = useState(false)
  const [code, setCode] = useState<string | null>(null)
  const [signInError, setSignInError] = useState<string | null>(null)
  const [removeAccount, setRemoveAccount] = useState<string | null>(null)
  const [removing, setRemoving] = useState(false)
  const [removeError, setRemoveError] = useState('')

  const startSignIn = async () => {
    setSignIn(true)
    setWaiting(true)
    setCode(null)
    setSignInError(null)
    try {
      const signedIn = await api.githubCliSignIn(setCode)
      setSignIn(false)
      if (signedIn) onAccountsChanged()
    } catch (failure) {
      setCode(null)
      setSignInError(errorText(failure))
    } finally {
      setWaiting(false)
    }
  }

  const closeSignIn = () => {
    if (!waiting) {
      setSignIn(false)
      return
    }
    void api.cancelGitHubCliSignIn().catch(failure => setSignInError(errorText(failure)))
  }

  const remove = async (account: string) => {
    setRemoving(true)
    setRemoveError('')
    try {
      await api.removeGitHubCliAccount(account)
      setRemoveAccount(null)
      onAccountsChanged(account)
    } catch (failure) {
      setRemoveError(errorText(failure))
    } finally {
      setRemoving(false)
    }
  }

  const isActive = (account: string) => account.toLowerCase() === login?.toLowerCase()

  return <>{view.mode === 'settings' ? <div className="border-t border-border-subtle">
    <div className="flex flex-wrap items-center justify-between gap-3 py-3">
      <h3 className="text-[13px] font-medium">
        {accounts ? `${accounts.length} GitHub ${accounts.length === 1 ? 'account' : 'accounts'}` : 'GitHub accounts'}
      </h3>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" disabled={view.busy} onClick={() => onAccountsChanged()}>
          <RefreshCw size={12} aria-hidden="true" className={view.busy ? 'animate-spin' : undefined} /> Refresh
        </Button>
        <Button size="sm" disabled={view.busy} onClick={() => void startSignIn()}>
          <Plus size={13} aria-hidden="true" /> Add account
        </Button>
      </div>
    </div>
    {error && <p role="alert" className="py-2 text-xs text-destructive">{error}</p>}
    {!error && !accounts && <p role="status" className="pb-3 text-xs text-muted-foreground">Loading accounts…</p>}
    {accounts?.length === 0 && <p className="pb-3 text-xs text-muted-foreground">Add an account to connect to GitHub.</p>}
    {login && accounts && !accounts.some(isActive) && <p className="pb-3 text-xs text-muted-foreground">Current GitDeck account <strong>@{login}</strong></p>}
    {!!accounts?.length && <ul aria-label="GitHub accounts" className="divide-y divide-border-subtle rounded-lg border border-border-subtle">
      {accounts.map(account => {
        const active = isActive(account)
        return <li key={account} className="flex flex-wrap items-center justify-between gap-3 px-3 py-2.5" aria-current={active || undefined}>
          <div className="flex min-w-0 items-center gap-2.5">
            <UserAvatar name={account} size={26} className="shrink-0" />
            <span className="truncate text-[13px] font-medium">@{account}</span>
            {active && <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs text-foreground">
              <span className="size-1.5 rounded-full bg-success" aria-hidden="true" /> Active
            </span>}
          </div>
          <div className="ml-auto flex shrink-0 items-center gap-2">
            {!active && <Button size="sm" aria-label={`Switch to @${account}`} disabled={view.busy} onClick={() => onSwitch(account)}>Switch</Button>}
            <Button size="sm" variant="ghost" aria-label={`Remove @${account}`} className="hover:text-destructive" disabled={view.busy} onClick={() => {
              setRemoveError('')
              setRemoveAccount(account)
            }}>Remove</Button>
          </div>
        </li>
      })}
    </ul>}
  </div> : <Popover open={open} onOpenChange={setOpen}>
    <PopoverTrigger asChild>{view.children}</PopoverTrigger>
    <PopoverContent side="top" align="start" className="w-56 p-1" aria-label="GitHub accounts">
      <div className="section-label px-2 py-1.5">GitHub accounts</div>
      {!accounts && error ? <p role="alert" className="px-2 py-1.5 text-xs text-destructive">{error}</p>
        : !accounts ? <p role="status" className="px-2 py-1.5 text-xs text-muted-foreground">Loading accounts…</p>
          : !accounts.length ? <p className="px-2 py-1.5 text-xs text-muted-foreground">No accounts signed in to GitHub CLI.</p>
            : <div className="max-h-56 overflow-y-auto">
              {accounts.map(account => {
                const active = isActive(account)
                return <MenuItem key={account} aria-label={`@${account}`} aria-current={active || undefined} disabled={view.busy} onClick={() => { if (!active) onSwitch(account) }}>
                    <UserAvatar name={account} size={18} />
                    <span className="min-w-0 flex-1 truncate">@{account}</span>
                    {active && <Check aria-hidden="true" />}
                </MenuItem>
              })}
            </div>}
      <div className="mt-1 border-t pt-1">
        <MenuItem disabled={view.busy} onClick={() => void startSignIn()}><Plus aria-hidden="true" /> Sign in to another account</MenuItem>
        {view.onAccountSettings && <MenuItem onClick={view.onAccountSettings}><CircleUser aria-hidden="true" /> Account settings</MenuItem>}
        {view.onSettings && <MenuItem onClick={view.onSettings}><Settings aria-hidden="true" /> Settings</MenuItem>}
      </div>
    </PopoverContent>
  </Popover>}
  <Dialog open={signIn} onOpenChange={next => { if (!next) closeSignIn() }}>
    <DialogContent className="gap-4 p-4" aria-describedby={undefined} onInteractOutside={event => event.preventDefault()}>
      <DialogTitle>Sign in to GitHub</DialogTitle>
      {code ? <>
        <p className="text-sm text-muted-foreground">Copy this code, then enter it on GitHub while signed in to the account you want to add.</p>
        <code className="select-all self-start rounded-md bg-muted px-3 py-2 font-mono text-lg">{code}</code>
      </> : waiting && <p role="status" className="text-sm text-muted-foreground">Requesting a sign-in code…</p>}
      {signInError && <p role="alert" className="text-sm text-destructive">{signInError}</p>}
      <DialogFooter>
        <Button size="sm" variant="ghost" onClick={closeSignIn}>{waiting ? 'Cancel' : 'Close'}</Button>
        {code && <Button size="sm" onClick={() => {
          void api.openLink('https://github.com/login/device').catch(failure => setSignInError(errorText(failure)))
        }}>
          Open GitHub <ExternalLink size={13} aria-hidden="true" />
        </Button>}
        {!waiting && signInError && <Button size="sm" onClick={() => void startSignIn()}>Try again</Button>}
      </DialogFooter>
    </DialogContent>
  </Dialog>
  {removeAccount && <FormDialog danger title="Remove GitHub account?" submitLabel="Remove account" busyLabel="Removing…"
    busy={removing} error={removeError} onClose={() => setRemoveAccount(null)} onSave={() => void remove(removeAccount)}>
    <p className="text-sm text-muted-foreground">
      This signs <strong className="font-medium text-foreground">@{removeAccount}</strong> out of GitHub CLI on this device.
      {removeAccount.toLowerCase() === login?.toLowerCase() && ' GitDeck will use the next active GitHub CLI account if one is available.'}
    </p>
  </FormDialog>}</>
}
