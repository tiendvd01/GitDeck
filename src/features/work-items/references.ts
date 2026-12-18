type MdNode = { type: string; value?: string; url?: string; children?: MdNode[] }

// #12 or owner/repo#12, not in the middle of a word, path or URL fragment.
const reference = /(?<![\w/#.-])(?:([\w.-]+\/[\w.-]+))?#(\d+)\b/g

/** Remark plugin: links issue and pull request references in text to GitHub. GitHub redirects /issues/N to the PR when N is one. */
export function linkReferences(slug?: string) {
  const visit = (node: MdNode): MdNode[] => {
    if (node.type !== 'text') {
      if (node.children && node.type !== 'link' && node.type !== 'linkReference') node.children = node.children.flatMap(visit)
      return [node]
    }
    const text = node.value ?? ''
    const parts: MdNode[] = []
    let last = 0
    for (const match of text.matchAll(reference)) {
      const repo = match[1] ?? slug
      if (!repo) continue
      if (match.index > last) parts.push({ type: 'text', value: text.slice(last, match.index) })
      parts.push({ type: 'link', url: `https://github.com/${repo}/issues/${match[2]}`, children: [{ type: 'text', value: match[0] }] })
      last = match.index + match[0].length
    }
    if (!parts.length) return [node]
    if (last < text.length) parts.push({ type: 'text', value: text.slice(last) })
    return parts
  }
  return () => (tree: MdNode) => { visit(tree) }
}
