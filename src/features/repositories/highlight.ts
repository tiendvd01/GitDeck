import { bundledLanguages, createCssVariablesTheme, createHighlighter, type BundledLanguage } from 'shiki'
import { createJavaScriptRegexEngine } from 'shiki/engine/javascript'

export type ColorRange = { from: number; to: number; color: string }
/** A piece of one line of code; `color` is a CSS color such as var(--token-keyword), absent for plain text. */
export type CodeToken = { text: string; color?: string }

// Colors are the app theme's own variables (var(--token-keyword), plain text var(--foreground)),
// so code follows the theme, custom ones included, and changes with it without coloring again.
const theme = createCssVariablesTheme({ name: 'gitdeck', variablePrefix: '--' })
const plain = 'var(--foreground)'
let highlighter: ReturnType<typeof createHighlighter> | undefined

/** Shiki's language for a file, from its extension or its whole name (Dockerfile, Makefile). */
export function languageOf(path: string) {
  const name = path.slice(path.lastIndexOf('/') + 1).toLowerCase()
  return [name.slice(name.lastIndexOf('.') + 1), name].find(id => Object.hasOwn(bundledLanguages, id)) as BundledLanguage | undefined
}

/** The tokens of each line for a file, or none for an unknown language. */
export async function tokenLines(text: string, path: string): Promise<CodeToken[][]> {
  return tokenLinesForLanguage(text, languageOf(path) ?? '')
}

/** The tokens of each line for a declared language or alias, such as a Markdown fence label. */
export async function tokenLinesForLanguage(text: string, language: string): Promise<CodeToken[][]> {
  const lang = language.toLowerCase() as BundledLanguage
  if (!Object.hasOwn(bundledLanguages, lang)) return []
  // The JavaScript regex engine: the app's CSP does not allow the default engine's WebAssembly.
  highlighter ??= createHighlighter({ themes: [theme], langs: [], engine: createJavaScriptRegexEngine({ forgiving: true }) })
  const shiki = await highlighter
  await shiki.loadLanguage(lang)
  return shiki.codeToTokensBase(text, { lang, theme }).map(line => line.map(token =>
    token.color && token.color !== plain && token.content.trim() ? { text: token.content, color: token.color } : { text: token.content }))
}

/** The colored spans of `text` (\n line ends) as offsets into it, for CodeMirror. Empty for an unknown language. */
export async function highlight(text: string, path: string): Promise<ColorRange[]> {
  const ranges: ColorRange[] = []
  let offset = 0
  for (const line of await tokenLines(text, path)) {
    for (const token of line) {
      if (token.color) ranges.push({ from: offset, to: offset + token.text.length, color: token.color })
      offset += token.text.length
    }
    offset += 1 // the \n
  }
  return ranges
}
