import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { api } from '@/api'
import { GitHubAccountMenu } from './github-account-menu'

it('reopens with the cached accounts and switches to the chosen login', async () => {
  const accounts = vi.spyOn(api, 'githubCliAccounts')
  const onSwitch = vi.fn()
  try {
    render(<GitHubAccountMenu login="personal" accountList={{ accounts: ['personal', 'work'], error: null }} onSwitch={onSwitch} onAccountsChanged={vi.fn()}>
      <button type="button">Switch GitHub account</button>
    </GitHubAccountMenu>)
    const trigger = screen.getByRole('button', { name: 'Switch GitHub account' })
    expect(accounts).not.toHaveBeenCalled()
    fireEvent.click(trigger)
    expect(screen.getByRole('dialog', { name: 'GitHub accounts' })).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: '@personal' })).toHaveAttribute('aria-current', 'true')
    expect(screen.queryByRole('button', { name: 'Remove @personal' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '@work' }))
    expect(onSwitch).toHaveBeenCalledWith('work')
    await waitFor(() => expect(trigger).toHaveAttribute('aria-expanded', 'false'))
    fireEvent.click(trigger)
    expect(screen.getByRole('button', { name: '@work' })).toBeVisible()
    expect(accounts).not.toHaveBeenCalled()
  } finally {
    accounts.mockRestore()
  }
})

it('lists account count and active account in settings, and confirms removal', async () => {
  const remove = vi.spyOn(api, 'removeGitHubCliAccount').mockResolvedValue()
  const onAccountsChanged = vi.fn()
  try {
    const onSwitch = vi.fn()
    const settings = (accounts: string[], login: string) => <GitHubAccountMenu mode="settings" busy={false}
      login={login} accountList={{ accounts, error: null }} onSwitch={onSwitch} onAccountsChanged={onAccountsChanged} />
    const { rerender } = render(settings(['personal', 'work'], 'personal'))
    expect(await screen.findByRole('heading', { name: '2 GitHub accounts' })).toBeVisible()
    expect(screen.getAllByRole('listitem')).toHaveLength(2)
    expect(screen.getByRole('listitem', { current: true })).toHaveTextContent('@personal')
    expect(screen.getByRole('listitem', { current: true })).toHaveTextContent('Active')
    fireEvent.click(screen.getByRole('button', { name: 'Switch to @work' }))
    expect(onSwitch).toHaveBeenCalledWith('work')
    fireEvent.click(await screen.findByRole('button', { name: 'Remove @work' }))
    expect(await screen.findByRole('dialog', { name: 'Remove GitHub account?' })).toHaveTextContent('@work')
    expect(remove).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(remove).not.toHaveBeenCalled()
    fireEvent.click(await screen.findByRole('button', { name: 'Remove @personal' }))
    const confirm = await screen.findByRole('button', { name: 'Remove account' })
    expect(confirm).toHaveClass('text-destructive')
    expect(confirm).not.toHaveClass('bg-primary-solid')
    fireEvent.click(confirm)
    expect(remove).toHaveBeenCalledExactlyOnceWith('personal')
    await waitFor(() => expect(onAccountsChanged).toHaveBeenCalledExactlyOnceWith('personal'))
    rerender(settings(['work'], 'work'))
    expect(await screen.findByRole('heading', { name: '1 GitHub account' })).toBeVisible()
  } finally {
    remove.mockRestore()
  }
})

it('shows the device code and refreshes the account after browser sign-in', async () => {
  let finish = (_signedIn: boolean) => {}
  const signIn = vi.spyOn(api, 'githubCliSignIn').mockImplementation(showCode => {
    showCode('ABCD-1234')
    return new Promise(resolve => { finish = resolve })
  })
  const open = vi.spyOn(api, 'openLink').mockResolvedValue()
  const onAccountsChanged = vi.fn()
  try {
    render(<GitHubAccountMenu login={null} accountList={{ accounts: [], error: null }} onSwitch={vi.fn()} onAccountsChanged={onAccountsChanged}>
      <button type="button">Show GitHub accounts</button>
    </GitHubAccountMenu>)
    fireEvent.click(screen.getByRole('button', { name: 'Show GitHub accounts' }))
    await screen.findByText('No accounts signed in to GitHub CLI.')
    fireEvent.click(screen.getByRole('button', { name: 'Sign in to another account' }))
    expect(await screen.findByText('ABCD-1234')).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Open GitHub' }))
    expect(open).toHaveBeenCalledWith('https://github.com/login/device')
    expect(onAccountsChanged).not.toHaveBeenCalled()
    finish(true)
    await waitFor(() => expect(onAccountsChanged).toHaveBeenCalledOnce())
  } finally {
    signIn.mockRestore()
    open.mockRestore()
  }
})
