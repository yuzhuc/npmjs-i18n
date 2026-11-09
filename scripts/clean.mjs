import { rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

// Paths are resolved from this file, not the working directory: the app runs
// this from its own root.
const root = dirname(dirname(fileURLToPath(import.meta.url)))

// On Windows a directory can stay locked for a moment after another process
// read it (npm pack, a running test), so plain rmSync occasionally throws EPERM.
rmSync(join(root, 'dist'), { recursive: true, force: true, maxRetries: 10, retryDelay: 100 })
