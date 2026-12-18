import type { GitHubCliStatus, Repository } from '@/api'
import { FormDialog, type FormDialogState } from '@/components/shared/form-dialog'
import { FormField } from '@/components/shared/form-field'
import { Input } from '@/components/ui/input'

export function ConnectionDialog({ repo, cli, suggestions, ...form }: FormDialogState & {
  repo?: Repository
  cli: GitHubCliStatus | null
  suggestions: string[]
}) {
  const tokenHint = repo?.hasToken ? 'Leave blank to keep the saved token'
    : cli?.login ? 'Optional: GitHub CLI access is used first' : 'Optional for public repositories'
  return <FormDialog title={repo ? 'Repository connection' : 'Connect GitHub repository'} submitLabel={repo ? 'Save' : 'Connect'} {...form}>
    <FormField label="Repository">
      <Input data-initial-focus={!repo ? '' : undefined} name="slug" placeholder="owner/repository" required defaultValue={repo?.slug} readOnly={!!repo}
        list={!repo && suggestions.length ? 'gitdeck-cli-repositories' : undefined} autoComplete="off" />
      {!repo && <datalist id="gitdeck-cli-repositories">{suggestions.map(slug => <option key={slug} value={slug} />)}</datalist>}
    </FormField>
    <FormField label="GitHub token">
      <Input data-initial-focus={repo ? '' : undefined} name="token" type="password" placeholder={tokenHint} autoComplete="off" />
    </FormField>
    <p className="text-xs leading-relaxed text-muted-foreground">
      {cli?.login
        ? <>GitDeck reads issues and pull requests with the GitHub CLI account <strong className="text-foreground">{cli.login}</strong>. Add a token only if that account cannot open this repository.</>
        : 'Sign in with gh auth login to use your GitHub CLI account, or use a token with read access to Issues and Pull requests for private repositories.'}
    </p>
  </FormDialog>
}
