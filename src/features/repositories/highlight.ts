import { bundledLanguages, createHighlighter, type BundledLanguage } from 'shiki'
import { createJavaScriptRegexEngine } from 'shiki/engine/javascript'

export type ColorRange = { from: number; to: number; color: string }

const themes = { light: 'github-light', dark: 'github-dark' } as const
let highlighter: ReturnType<typeof createHighlighter> | undefined

/** Shiki's language for a file, from its extension or its whole name (Dockerfile, Makefile). */
export function languageOf(path: string) {
  const name = path.slice(path.lastIndexOf('/') + 1).toLowerCase()
  return [name.slice(name.lastIndexOf('.') + 1), name].find(id => Object.hasOwn(bundledLanguages, id)) as BundledLanguage | undefined
}

/**
 * The colored spans of `text`, as offsets into it. `text` must use \n line ends, so the offsets
 * match a CodeMirror document. Empty for an unknown language; text in the theme's plain color is left out.
 */
export async function highlight(text: string, path: string, dark: boolean): Promise<ColorRange[]> {
  const lang = languageOf(path)
  if (!lang) return []
  // The JavaScript regex engine: the app's CSP does not allow the default engine's WebAssembly.
  highlighter ??= createHighlighter({ themes: Object.values(themes), langs: [], engine: createJavaScriptRegexEngine({ forgiving: true }) })
  const shiki = await highlighter
  await shiki.loadLanguage(lang)
  const theme = themes[dark ? 'dark' : 'light']
  const plain = shiki.getTheme(theme).fg.toLowerCase()
  return shiki.codeToTokensBase(text, { lang, theme }).flat().flatMap(token =>
    token.color && token.color.toLowerCase() !== plain && token.content.trim()
      ? [{ from: token.offset, to: token.offset + token.content.length, color: token.color }] : [])
}
