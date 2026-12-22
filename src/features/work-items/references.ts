type MdNode = { type: string; value?: string; url?: string; children?: MdNode[] }

// Match references and mentions at token boundaries, outside paths and email addresses.
const reference = /(?<![\w/#.-])(?:(?<repo>[\w.-]+\/[\w.-]+))?#(?<number>\d+)\b|(?<![\w@/#.+-])@(?<login>[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?)(?![\w/-]|\.[\w-])/gi

/** Link issue and pull request references and @mentions in Markdown text to GitHub. */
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
      const { repo = slug, number, login } = match.groups!
      const url = login ? `https://github.com/${login}` : repo && `https://github.com/${repo}/issues/${number}`
      if (!url) continue
      if (match.index > last) parts.push({ type: 'text', value: text.slice(last, match.index) })
      parts.push({ type: 'link', url, children: [{ type: 'text', value: match[0] }] })
      last = match.index + match[0].length
    }
    if (!parts.length) return [node]
    if (last < text.length) parts.push({ type: 'text', value: text.slice(last) })
    return parts
  }
  return () => (tree: MdNode) => { visit(tree) }
}
