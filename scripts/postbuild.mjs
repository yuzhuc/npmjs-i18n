import { chmodSync, copyFileSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

// Resolved from this file, not the working directory.
const root = dirname(dirname(fileURLToPath(import.meta.url)))

// tsc never emits the marker files, and without them Node reads dist/cjs as ESM.
copyFileSync(join(root, 'cjs.package.json'), join(root, 'dist/cjs/package.json'))
copyFileSync(join(root, 'esm.package.json'), join(root, 'dist/esm/package.json'))

// The ESM build already starts with 'use client'. The CJS build gets
// `"use strict";` first and `Object.defineProperty(exports, "__esModule", …)`
// right after, so the directive ends up on line 2 — recognisable to SWC, but
// not to bundlers that only look at the first line. Moving it to line 1 keeps
// both directives in the prologue, so strict mode still applies.
const file = join(root, 'dist/cjs/react.js')
const source = readFileSync(file, 'utf8')
const directive = "'use client';"
if (!source.includes(directive)) {
  throw new Error(`[i18n] expected a 'use client' directive in ${file} — the build layout changed.`)
}
const withoutDirective = source.replace(directive, '').trimStart()
writeFileSync(file, `${directive}\n${withoutDirective}`)

// The published bin must be executable; tsc emits it without the bit.
chmodSync(join(root, 'dist/esm/cli.js'), 0o755)
