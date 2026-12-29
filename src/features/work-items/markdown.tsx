import { Fragment, useEffect, useMemo, useRef, useState, type ComponentProps, type ReactNode } from 'react'
import ReactMarkdown, { type Components } from 'react-markdown'
import rehypeRaw from 'rehype-raw'
import rehypeSanitize from 'rehype-sanitize'
import remarkGfm from 'remark-gfm'
import { api, desktop } from '@/api'
import { tokenLinesForLanguage, type CodeToken } from '@/features/repositories/highlight'
import { linkReferences } from './references'

const maxHighlightChars = 100_000

function HighlightedCode({ className, children }: { className?: string; children?: ReactNode }) {
  const text = typeof children === 'string' ? children : null
  const language = /(?:^|\s)language-(\S+)/.exec(className ?? '')?.[1]
  const [highlight, setHighlight] = useState<{ text: string; language: string; lines: CodeToken[][] }>()

  useEffect(() => {
    if (!language || !text || text.length > maxHighlightChars) return
    let live = true
    tokenLinesForLanguage(text, language).then(
      lines => { if (live) setHighlight({ text, language, lines }) },
      () => { /* Keep the original text if a grammar fails. */ },
    )
    return () => { live = false }
  }, [language, text])

  const lines = highlight?.text === text && highlight.language === language ? highlight.lines : undefined
  return <code className={className}>{lines?.length ? lines.map((line, index) => <Fragment key={index}>
    {index > 0 && '\n'}{line.map((token, offset) => token.color
      ? <span key={offset} style={{ color: token.color }}>{token.text}</span>
      : token.text)}
  </Fragment>) : children}</code>
}

function attachmentUrl(src: string | undefined) {
  if (!src) return undefined
  try {
    const url = new URL(src, 'https://github.com')
    if (url.username || url.password) return undefined
    if (url.origin === 'https://user-images.githubusercontent.com' || url.origin === 'https://private-user-images.githubusercontent.com') return url.href
    if (url.origin === 'https://github.com' && /^\/(?:user-attachments\/(?:assets|files)|[\w.-]+\/[\w.-]+\/assets)\/[^/]+/.test(url.pathname)) return url.href
  } catch { /* An invalid URL has no preview. */ }
}

function AttachmentImage({ src, alt, width, height }: { src: string; alt?: string; width?: number | string; height?: number | string }) {
  const [image, setImage] = useState<'original' | 'resolving' | 'failed' | { resolved: string }>('original')
  useEffect(() => {
    if (image !== 'resolving') return
    let live = true
    api.attachmentImage(src).then(
      resolved => { if (live) setImage({ resolved }) },
      () => { if (live) setImage('failed') },
    )
    return () => { live = false }
  }, [image, src])

  const label = alt || 'GitHub attachment'
  if (image === 'failed') return <span className="text-muted-foreground">{label} (view on GitHub)</span>
  if (image === 'resolving') return <span className="text-muted-foreground">Loading image…</span>

  return <img src={image === 'original' ? src : image.resolved} alt={label} width={width} height={height} loading="lazy" decoding="async" referrerPolicy="no-referrer"
    className="h-auto max-w-full rounded-md" onError={() => setImage(
      image === 'original' && desktop && src.startsWith('https://github.com/') ? 'resolving' : 'failed',
    )} />
}

function MarkdownImage({ src, alt, width, height }: ComponentProps<'img'>) {
  const url = attachmentUrl(src)
  return url ? <AttachmentImage key={url} src={url} alt={alt} width={width} height={height} /> : null
}

/** The same Markdown renderer serves issue and PR descriptions, comments and reviews. */
export function Markdown({ text, repo, onOpenLink }: { text: string; repo?: string; onOpenLink: (url: string) => void }) {
  const openLink = useRef(onOpenLink)
  openLink.current = onOpenLink
  // New functions here would mount every link and table anew on each draw, and the images in them would load again.
  const components = useMemo<Components>(() => ({
    a: ({ href, children }) => href && /^https?:\/\//i.test(href)
      ? <a href={href} onClick={event => { event.preventDefault(); openLink.current(href) }}>{children}</a> : <span>{children}</span>,
    code: HighlightedCode,
    img: MarkdownImage,
    table: ({ children }) => <div className="overflow-x-auto"><table>{children}</table></div>,
  }), [])
  return <div className="work-markdown">
    <ReactMarkdown remarkPlugins={[remarkGfm, linkReferences(repo)]} rehypePlugins={[rehypeRaw, rehypeSanitize]}
      disallowedElements={['picture', 'source']} unwrapDisallowed components={components}>{text}</ReactMarkdown>
  </div>
}
