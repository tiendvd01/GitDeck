import { describe, expect, it } from 'vitest'
import { linkReferences } from './references'

type Node = { type: string; value?: string; url?: string; children?: Node[] }

const text = (value: string): Node => ({ type: 'text', value })
const link = (repo: string, number: number, label: string): Node =>
  ({ type: 'link', url: `https://github.com/${repo}/issues/${number}`, children: [text(label)] })
/** Runs the plugin on one paragraph and returns the paragraph's children. */
const run = (children: Node[], slug?: string) => {
  const tree: Node = { type: 'root', children: [{ type: 'paragraph', children }] }
  linkReferences(slug)()(tree)
  return tree.children![0].children
}

describe('linkReferences', () => {
  it('links #N to the current repository and owner/repo#N to that repository', () => {
    expect(run([text('Fixes #12 and acme/other#3.')], 'acme/widgets')).toEqual([
      text('Fixes '), link('acme/widgets', 12, '#12'), text(' and '), link('acme/other', 3, 'acme/other#3'), text('.'),
    ])
  })
  it('leaves #N as text when there is no repository to link it to', () => {
    expect(run([text('#12 and acme/other#3')])).toEqual([text('#12 and '), link('acme/other', 3, 'acme/other#3')])
    expect(run([text('see #12')])).toEqual([text('see #12')])
  })
  it('links usernames without needing a repository and keeps surrounding punctuation', () => {
    expect(run([text('(@sora-tien), @Tiendvd01.')])).toEqual([
      text('('), { type: 'link', url: 'https://github.com/sora-tien', children: [text('@sora-tien')] },
      text('), '), { type: 'link', url: 'https://github.com/Tiendvd01', children: [text('@Tiendvd01')] }, text('.'),
    ])
  })
  it('skips mentions inside email addresses, paths, inline code and existing links', () => {
    const plain = text('dev@example.com @@dev path/@dev @types/node @example.com')
    const code: Node = { type: 'inlineCode', value: '@dev' }
    const existing: Node = { type: 'link', url: 'https://example.com', children: [text('@dev')] }
    expect(run([plain, code, existing])).toEqual([plain, code, existing])
  })
  it('skips references inside words, paths, URLs and longer tokens', () => {
    const value = 'a#1 x/#2 page.html#3 foo-#4 ##5 #6abc https://github.com/acme/widgets#7'
    expect(run([text(value)], 'acme/widgets')).toEqual([text(value)])
  })
  it('does not touch text that is already a link, but looks inside other nodes', () => {
    // A fresh node each time: the plugin edits the tree in place.
    const existing = (): Node => ({ type: 'link', url: 'https://example.com', children: [text('#12')] })
    expect(run([existing()], 'acme/widgets')).toEqual([existing()])
    expect(run([{ type: 'emphasis', children: [text('#12')] }], 'acme/widgets')).toEqual([
      { type: 'emphasis', children: [link('acme/widgets', 12, '#12')] },
    ])
  })
})
