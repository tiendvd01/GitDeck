import { api, type ItemDetails, type PullFilePatch } from '@/api'
import { ChangeDialog } from '@/features/repositories/change-dialog'
import { patchSides } from './patch'

// The patches of the pull request last opened: one request serves all its files until it is updated.
let cached: { key: string; files: Promise<PullFilePatch[]> } | undefined

function patches(details: ItemDetails) {
  const key = `${details.url}|${details.updatedAt}`
  if (cached?.key !== key) {
    const files = api.pullFiles(details.url)
    cached = { key, files }
    // A failed read is not kept: opening a file again asks GitHub again.
    files.catch(() => { if (cached?.files === files) cached = undefined })
  }
  return cached.files
}

const noPatch = 'GitHub has no text diff for this file: it is binary, too large or only renamed. Open the pull request on GitHub to see it.'

/** The changes of one file of a pull request, as GitHub's Files changed shows them. */
export function PullFileDialog({ details, path, onClose }: { details: ItemDetails; path: string; onClose: () => void }) {
  return <ChangeDialog title={path} onClose={onClose} read={async () => {
    const patch = (await patches(details)).find(file => file.path === path)?.patch
    return patch ? patchSides(patch) : { original: '', modified: '', message: noPatch }
  }} />
}
