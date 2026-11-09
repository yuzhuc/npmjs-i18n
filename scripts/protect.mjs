/**
 * Minifies the built output in place: `npm run build:protected`.
 *
 * This is **not encryption** — shipped JavaScript must be readable by the
 * runtime that ships next to it, so any key would travel with the code. What
 * it does is strip comments, whitespace and local names, so the distributable
 * is not a readable copy of the source.
 *
 * Declaration files get their comments stripped too: a `.d.ts` holds no
 * implementation, only signatures and JSDoc prose — the prose is the part worth
 * not shipping. Type names stay, because that is what callers' types resolve
 * against. Source maps are not produced.
 */
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { transformSync } from 'esbuild'
import ts from 'typescript'

const root = dirname(dirname(fileURLToPath(import.meta.url)))

/** Every file under a directory whose name ends with `suffix`. */
function filesEndingWith(dir, suffix) {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry)
    if (statSync(path).isDirectory()) return filesEndingWith(path, suffix)
    return path.endsWith(suffix) ? [path] : []
  })
}

/** Reprints a declaration file without comments; every type stays intact. */
function stripDeclarationComments(file) {
  const source = ts.createSourceFile(
    file,
    readFileSync(file, 'utf8'),
    ts.ScriptTarget.Latest,
    /* setParentNodes */ true,
    ts.ScriptKind.TS
  )
  return ts.createPrinter({ removeComments: true }).printFile(source)
}

let scripts = 0
let declarations = 0

for (const format of ['esm', 'cjs']) {
  const dir = join(root, 'dist', format)

  for (const file of filesEndingWith(dir, '.js')) {
    const { code } = transformSync(readFileSync(file, 'utf8'), {
      minify: true,
      format,
      target: 'es2022',
      legalComments: 'none',
    })
    // Bundlers that only read line 1 must still see the client directive.
    writeFileSync(file, code.replace(/^(?:"use client";|'use client';)/, "'use client';\n"))
    scripts++
  }

  for (const file of filesEndingWith(dir, '.d.ts')) {
    writeFileSync(file, stripDeclarationComments(file))
    declarations++
  }
}

console.log(`[i18n] minified ${scripts} scripts, stripped ${declarations} declaration files`)
