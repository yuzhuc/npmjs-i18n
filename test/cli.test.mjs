import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { main as cliMain } from '../dist/esm/cli.js'

const CLI = fileURLToPath(new URL('../dist/esm/cli.js', import.meta.url))

function withFramework(args) {
  return args[0] === 'init' && args.includes('--framework') === false
    ? [...args, '--framework', 'react']
    : args
}

// Runs the CLI in-process: same argv handling and exit codes as the bin, at a
// fraction of a spawn's cost. Mimics execFileSync: returns stdout, throws with
// stdout/stderr attached on a non-zero exit. chdir + console capture mean
// tests must stay sequential.
async function run(args, cwd) {
  const full = withFramework(args)
  const fwAt = full.indexOf('--framework')
  const fw = fwAt === -1 ? undefined : full[fwAt + 1]
  if (full[0] === 'init' && (fw === 'next' || fw === 'nuxt') && full.includes('--render') === false) {
    throw new Error('run cannot answer prompts; use runStdin')
  }
  const previous = process.cwd()
  const { log, error } = console
  let stdout = ''
  let stderr = ''
  console.log = (...parts) => { stdout += parts.join(' ') + '\n' }
  console.error = (...parts) => { stderr += parts.join(' ') + '\n' }
  try {
    process.chdir(cwd)
    const code = await cliMain(['node', 'yuc-i18n', ...full])
    if (code !== 0) {
      throw Object.assign(new Error(`yuc-i18n ${full.join(' ')} exited with ${code}`), { status: code, stdout, stderr })
    }
    return stdout
  } finally {
    process.chdir(previous)
    console.log = log
    console.error = error
  }
}

// Piped stdin cannot be faked in-process (it is the runner's own stdin), so
// the prompting tests keep a real child process.
function runStdin(args, cwd, input) {
  return execFileSync(process.execPath, [CLI, ...withFramework(args)], { cwd, encoding: 'utf8', input })
}

function freshDir() {
  return mkdtempSync(join(tmpdir(), 'yuc-i18n-'))
}

test('init writes config, index and empty dictionaries', async () => {
  const dir = freshDir()
  const out = await run(['init'], dir)
  assert.match(out, /wrote/)
  const root = join(dir, 'i18n')
  const config = readFileSync(join(root, 'config.ts'), 'utf8')
  assert.match(config, /export const locales = \['en', 'zh'\]/)
  assert.match(config, /export type Locale/)
  assert.match(config, /defaultLocale/)
  assert.match(config, /displayNames/)
  const index = readFileSync(join(root, 'index.ts'), 'utf8')
  assert.match(index, /defineI18n\(\{ locales, defaultLocale, messages/)
  assert.match(index, /from '@yuzhuc\/i18n'/)
  assert.equal(readFileSync(join(root, 'dictionaries', 'en.json'), 'utf8'), '{}\n')
  assert.equal(readFileSync(join(root, 'dictionaries', 'zh.json'), 'utf8'), '{}\n')
})

test('init writes a .gitignore that keeps --force backups out of git', async () => {
  const dir = freshDir()
  await run(['init'], dir)
  const target = join(dir, 'i18n', '.gitignore')
  assert.equal(readFileSync(target, 'utf8'), '# yuc-i18n --force backups\n/.backup/\n')
  writeFileSync(target, '# custom\n')
  await run(['init', '--force'], dir)
  assert.equal(readFileSync(target, 'utf8'), '# custom\n')
})

test('init accepts a custom directory', async () => {
  const dir = freshDir()
  await run(['init', 'src/i18n'], dir)
  assert.equal(existsSync(join(dir, 'src', 'i18n', 'config.ts')), true)
  assert.equal(existsSync(join(dir, 'src', 'i18n', 'dictionaries', 'zh.json')), true)
})

test('init keeps existing files unless --force is passed', async () => {
  const dir = freshDir()
  await run(['init'], dir)
  const target = join(dir, 'i18n', 'config.ts')
  writeFileSync(target, '// custom\n')
  const out = await run(['init'], dir)
  assert.match(out, /skip/)
  assert.equal(readFileSync(target, 'utf8'), '// custom\n')
  await run(['init', '--force'], dir)
  assert.match(readFileSync(target, 'utf8'), /export const locales/)
})

test('init rejects unknown options and extra directories', async () => {
  const dir = freshDir()
  await assert.rejects(async () => await run(['init', '--nope'], dir))
  await assert.rejects(async () => await run(['init', 'a', 'b'], dir))
  await assert.rejects(async () => await run(['init', '--framework', 'svelte'], dir))
  await assert.rejects(async () => await run(['init', '--framework'], dir))
  await assert.rejects(async () => await run(['init', '--render', 'edge'], dir))
  await assert.rejects(async () => await run(['init', '--framework', 'vue', '--render', 'static'], dir))
})

test('a bare call prints usage', async () => {
  const out = await run([], freshDir())
  assert.match(out, /usage: yuc-i18n init/)
})

test('check passes when dictionaries match', async () => {
  const dir = freshDir()
  writeFileSync(join(dir, 'en.json'), '{"a":"A {n}","b":{"c":"C"}}')
  writeFileSync(join(dir, 'zh.json'), '{"a":"A {n}","b":{"c":"C"}}')
  const out = await run(['check', '.'], dir)
  assert.match(out, /check ok: 2 locale/)
})

test('check reports missing keys, surplus keys and placeholder drift', async () => {
  const dir = freshDir()
  writeFileSync(join(dir, 'en.json'), '{"a":"A {n}","b":"B"}')
  writeFileSync(join(dir, 'zh.json'), '{"a":"A","extra":"E"}')
  try {
    await run(['check', '.'], dir)
    assert.fail('check should have failed')
  } catch (error) {
    assert.match(error.stdout, /missing: b/)
    assert.match(error.stdout, /surplus: extra/)
    assert.match(error.stdout, /drift: a/)
    assert.match(error.stdout, /check failed/)
  }
})

test('check rejects invalid JSON and bad arguments', async () => {
  const dir = freshDir()
  writeFileSync(join(dir, 'en.json'), '{"a":')
  writeFileSync(join(dir, 'zh.json'), '{}')
  await assert.rejects(async () => await run(['check', '.'], dir))
  await assert.rejects(async () => await run(['check', '--nope'], freshDir()))
  await assert.rejects(async () => await run(['check', 'a', 'b'], freshDir()))
  await assert.rejects(async () => await run(['check', '--default'], freshDir()))
})

test('check honors --default and the init layout', async () => {
  const dir = freshDir()
  await run(['init'], dir)
  writeFileSync(join(dir, 'i18n', 'dictionaries', 'en.json'), '{"a":"A"}')
  writeFileSync(join(dir, 'i18n', 'dictionaries', 'zh.json'), '{"a":"A"}')
  const out = await run(['check', 'i18n', '--default', 'zh'], dir)
  assert.match(out, /all keys match zh/)
})

test('check passes on the bundled examples', async () => {
  const root = fileURLToPath(new URL('..', import.meta.url))
  assert.match(await run(['check', 'examples/next/i18n'], root), /check ok/)
  assert.match(await run(['check', 'examples/nuxt/i18n'], root), /check ok/)
})
test('sync previews missing keys without writing', async () => {
  const dir = freshDir()
  writeFileSync(join(dir, 'en.json'), '{"a":"A","b":"B"}')
  writeFileSync(join(dir, 'zh.json'), '{"a":"A"}')
  const out = await run(['sync', '.'], dir)
  assert.match(out, /would fill 1 keys/)
  assert.match(out, /pass --write/)
  assert.equal(readFileSync(join(dir, 'zh.json'), 'utf8'), '{"a":"A"}')
})

test('sync --write fills missing keys including a nested subtree', async () => {
  const dir = freshDir()
  writeFileSync(join(dir, 'en.json'), '{"a":"A","b":{"c":"C"}}')
  writeFileSync(join(dir, 'zh.json'), '{"a":"A"}')
  const out = await run(['sync', '.', '--write'], dir)
  assert.match(out, /filled 1 keys/)
  assert.deepEqual(JSON.parse(readFileSync(join(dir, 'zh.json'), 'utf8')), { a: 'A', b: { c: 'C' } })
})

test('sync never overwrites a shape mismatch', async () => {
  const dir = freshDir()
  writeFileSync(join(dir, 'en.json'), '{"b":{"c":"C"}}')
  writeFileSync(join(dir, 'zh.json'), '{"b":"flat"}')
  const out = await run(['sync', '.', '--write'], dir)
  assert.match(out, /nothing to fill/)
  assert.equal(JSON.parse(readFileSync(join(dir, 'zh.json'), 'utf8')).b, 'flat')
})

test('sync rejects bad arguments', async () => {
  await assert.rejects(async () => await run(['sync', '--nope'], freshDir()))
  await assert.rejects(async () => await run(['sync', 'a', 'b'], freshDir()))
  await assert.rejects(async () => await run(['sync', '--default'], freshDir()))
})

test('pseudo previews without writing', async () => {
  const dir = freshDir()
  writeFileSync(join(dir, 'en.json'), '{"a":"Hello"}')
  const out = await run(['pseudo', '.'], dir)
  assert.match(out, /would write/)
  assert.match(out, /pass --write/)
  assert.equal(existsSync(join(dir, 'qps-ploc.json')), false)
})

test('pseudo --write scaffolds an accented locale and keeps placeholders', async () => {
  const dir = freshDir()
  writeFileSync(join(dir, 'en.json'), '{"a":"Hi {name}"}')
  const out = await run(['pseudo', '.', '--write'], dir)
  assert.match(out, /wrote/)
  const text = JSON.parse(readFileSync(join(dir, 'qps-ploc.json'), 'utf8')).a
  assert.match(text, /^\[!! .* !!\]$/)
  assert.match(text, /\{name\}/)
})

test('pseudo keeps an existing file unless --force is passed', async () => {
  const dir = freshDir()
  writeFileSync(join(dir, 'en.json'), '{"a":"Hello"}')
  await run(['pseudo', '.', '--write'], dir)
  const target = join(dir, 'qps-ploc.json')
  writeFileSync(target, '{"a":"custom"}\n')
  const out = await run(['pseudo', '.', '--write'], dir)
  assert.match(out, /skip/)
  assert.equal(readFileSync(target, 'utf8'), '{"a":"custom"}\n')
  await run(['pseudo', '.', '--write', '--force'], dir)
  assert.match(readFileSync(target, 'utf8'), /\[!!/)
})

test('pseudo rejects a locale code that could escape the directory', async () => {
  const dir = freshDir()
  writeFileSync(join(dir, 'en.json'), '{"a":"Hello"}')
  await assert.rejects(async () => await run(['pseudo', '.', '--locale', '../x'], dir))
  assert.equal(existsSync(join(dir, 'x.json')), false)
  await assert.rejects(async () => await run(['pseudo', '.', '--locale'], freshDir()))
  await assert.rejects(async () => await run(['pseudo', '--nope'], freshDir()))
})

test('check reports translation coverage', async () => {
  const dir = freshDir()
  writeFileSync(join(dir, 'en.json'), '{"a":"A","b":"B"}')
  writeFileSync(join(dir, 'zh.json'), '{"a":"A"}')
  try {
    await run(['check', '.'], dir)
    assert.fail('check should have failed')
  } catch (error) {
    assert.match(error.stdout, /50% translated/)
  }
  const full = freshDir()
  writeFileSync(join(full, 'en.json'), '{"a":"A"}')
  writeFileSync(join(full, 'zh.json'), '{"a":"A"}')
  assert.match(await run(['check', '.'], full), /100% translated/)
  const single = freshDir()
  writeFileSync(join(single, 'en.json'), '{"a":"A"}')
  assert.doesNotMatch(await run(['check', '.'], single), /% translated/)
})
test('keys passes when every referenced key exists', async () => {
  const dir = freshDir()
  writeFileSync(join(dir, 'en.json'), '{"home":{"title":"T","bye":"B"},"top":"T"}')
  mkdirSync(join(dir, 'src'))
  writeFileSync(
    join(dir, 'src', 'a.ts'),
    "const t = useTranslations(i18n, 'home')\nt('title')\nt('home.bye')\nstore.t('top')\n"
  )
  const out = await run(['keys', '.', '--source', 'src'], dir)
  assert.match(out, /keys ok: 3 reference/)
  assert.match(out, /3 of 3 en key\(s\) used/)
})

test('keys reports a referenced key the dictionary lacks', async () => {
  const dir = freshDir()
  writeFileSync(join(dir, 'en.json'), '{"home":{"title":"T"}}')
  mkdirSync(join(dir, 'src'))
  writeFileSync(join(dir, 'src', 'a.ts'), "t('home.gone')\n")
  try {
    await run(['keys', '.', '--source', 'src'], dir)
    assert.fail('keys should have failed')
  } catch (error) {
    assert.match(error.stdout, /missing: home\.gone/)
    assert.match(error.stdout, /keys failed/)
  }
})

test('keys reports the full path for a lone namespace', async () => {
  const dir = freshDir()
  writeFileSync(join(dir, 'en.json'), '{"home":{"title":"T"}}')
  mkdirSync(join(dir, 'src'))
  writeFileSync(join(dir, 'src', 'a.ts'), "useTranslations(i18n, 'home')\nt('gone')\n")
  try {
    await run(['keys', '.', '--source', 'src'], dir)
    assert.fail('keys should have failed')
  } catch (error) {
    assert.match(error.stdout, /missing: home\.gone/)
  }
})

test('keys warns on unused keys without failing', async () => {
  const dir = freshDir()
  writeFileSync(join(dir, 'en.json'), '{"home":{"title":"T","old":"O"}}')
  mkdirSync(join(dir, 'src'))
  writeFileSync(join(dir, 'src', 'a.ts'), "t('home.title')\n")
  const out = await run(['keys', '.', '--source', 'src'], dir)
  assert.match(out, /unused: home\.old/)
  assert.match(out, /keys ok/)
})

test('keys skips dynamic keys and dotless Trans ids', async () => {
  const dir = freshDir()
  writeFileSync(join(dir, 'en.json'), '{"home":{"title":"T"}}')
  mkdirSync(join(dir, 'src'))
  writeFileSync(join(dir, 'src', 'a.tsx'), 't(`home.${name}`)\n<Trans id="submit" />\n')
  const out = await run(['keys', '.', '--source', 'src'], dir)
  assert.match(out, /keys ok: 0 reference/)
  assert.match(out, /unused: home\.title/)
})

test('keys reads dotted Trans ids and Vue templates', async () => {
  const dir = freshDir()
  writeFileSync(join(dir, 'en.json'), '{"home":{"title":"T"}}')
  mkdirSync(join(dir, 'src'))
  writeFileSync(join(dir, 'src', 'b.tsx'), '<Trans id="home.title" />\n')
  writeFileSync(join(dir, 'src', 'c.vue'), "<template>{{ $t('home.title') }}</template>\n")
  const out = await run(['keys', '.', '--source', 'src'], dir)
  assert.match(out, /keys ok: 2 reference/)
})

test('keys ignores test files and declaration files', async () => {
  const dir = freshDir()
  writeFileSync(join(dir, 'en.json'), '{"home":{"title":"T"}}')
  mkdirSync(join(dir, 'src'))
  writeFileSync(join(dir, 'src', 'a.test.ts'), "t('home.title')\n")
  writeFileSync(join(dir, 'src', 'b.d.ts'), "t('home.title')\n")
  const out = await run(['keys', '.', '--source', 'src'], dir)
  assert.match(out, /keys ok: 0 reference/)
})

test('keys rejects bad arguments and a missing source', async () => {
  await assert.rejects(async () => await run(['keys', '--nope'], freshDir()))
  await assert.rejects(async () => await run(['keys', 'a', 'b'], freshDir()))
  await assert.rejects(async () => await run(['keys', '--source'], freshDir()))
  const dir = freshDir()
  writeFileSync(join(dir, 'en.json'), '{}')
  await assert.rejects(async () => await run(['keys', '.'], dir))
})
test('a version flag prints the package version', async () => {
  const { version } = JSON.parse(readFileSync('package.json', 'utf8'))
  assert.equal((await run(['--version'], freshDir())).trim(), version)
  assert.equal((await run(['-V'], freshDir())).trim(), version)
})

test('sync --write keeps the file indent style', async () => {
  const dir = freshDir()
  writeFileSync(join(dir, 'en.json'), '{\n    "a": "A",\n    "b": "B"\n}\n')
  writeFileSync(join(dir, 'zh.json'), '{\n    "a": "A"\n}\n')
  await run(['sync', '.', '--write'], dir)
  assert.equal(readFileSync(join(dir, 'zh.json'), 'utf8'), '{\n    "a": "A",\n    "b": "B"\n}\n')
})
test('init follows a src layout into src/i18n', async () => {
  const dir = freshDir()
  mkdirSync(join(dir, 'src', 'app'), { recursive: true })
  await run(['init'], dir)
  assert.equal(existsSync(join(dir, 'src', 'i18n', 'config.ts')), true)
  assert.equal(existsSync(join(dir, 'i18n')), false)
})

test('init takes an explicit directory over the detected layout', async () => {
  const dir = freshDir()
  mkdirSync(join(dir, 'src', 'app'), { recursive: true })
  await run(['init', 'lib/i18n'], dir)
  assert.equal(existsSync(join(dir, 'lib', 'i18n', 'config.ts')), true)
})

test('check defaults to src/i18n when it exists', async () => {
  const dir = freshDir()
  mkdirSync(join(dir, 'src', 'i18n', 'dictionaries'), { recursive: true })
  writeFileSync(join(dir, 'src', 'i18n', 'dictionaries', 'en.json'), '{"a":"A"}')
  writeFileSync(join(dir, 'src', 'i18n', 'dictionaries', 'zh.json'), '{"a":"A"}')
  assert.match(await run(['check'], dir), /check ok: 2 locale/)
})

test('init follows a Nuxt app layout into app/i18n', async () => {
  const dir = freshDir()
  mkdirSync(join(dir, 'app', 'pages'), { recursive: true })
  writeFileSync(join(dir, 'nuxt.config.ts'), 'export default {}\n')
  await run(['init'], dir)
  assert.equal(existsSync(join(dir, 'app', 'i18n', 'config.ts')), true)
  assert.equal(existsSync(join(dir, 'i18n')), false)
})
test('check defaults to app/i18n when it exists', async () => {
  const dir = freshDir()
  mkdirSync(join(dir, 'app', 'i18n', 'dictionaries'), { recursive: true })
  writeFileSync(join(dir, 'app', 'i18n', 'dictionaries', 'en.json'), '{"a":"A"}')
  writeFileSync(join(dir, 'app', 'i18n', 'dictionaries', 'zh.json'), '{"a":"A"}')
  assert.match(await run(['check'], dir), /check ok: 2 locale/)
})
test('init wires index.ts for a Next.js app', async () => {
  const dir = freshDir()
  mkdirSync(join(dir, 'src', 'app'), { recursive: true })
  const out = await run(['init', '--framework', 'next', '--render', 'server'], dir)
  assert.match(out, /scaffolding for next/)
  const index = readFileSync(join(dir, 'src', 'i18n', 'index.ts'), 'utf8')
  assert.match(index, /from '@yuzhuc\/i18n\/next'/)
  assert.match(index, /localeMetadata/)
  assert.match(index, /from '@yuzhuc\/i18n\/react-trans'/)
})

test('init wires index.ts for a Nuxt app', async () => {
  const dir = freshDir()
  mkdirSync(join(dir, 'app', 'pages'), { recursive: true })
  writeFileSync(join(dir, 'nuxt.config.ts'), 'export default {}\n')
  const out = await run(['init', '--framework', 'nuxt', '--render', 'server'], dir)
  assert.match(out, /scaffolding for nuxt/)
  const index = readFileSync(join(dir, 'app', 'i18n', 'index.ts'), 'utf8')
  assert.match(index, /from '@yuzhuc\/i18n\/nuxt'/)
  assert.match(index, /from '@yuzhuc\/i18n\/head'/)
})

test('init keeps a root-mode Next.js app at the root i18n', async () => {
  const dir = freshDir()
  mkdirSync(join(dir, 'app', '[locale]'), { recursive: true })
  await run(['init'], dir)
  assert.equal(existsSync(join(dir, 'i18n', 'config.ts')), true)
  assert.equal(existsSync(join(dir, 'app', 'i18n')), false)
})

test('init keeps a root-mode Nuxt app at the root i18n', async () => {
  const dir = freshDir()
  mkdirSync(join(dir, 'pages'), { recursive: true })
  writeFileSync(join(dir, 'nuxt.config.ts'), 'export default {}\n')
  await run(['init'], dir)
  assert.equal(existsSync(join(dir, 'i18n', 'config.ts')), true)
})
test('init --force overwrites scaffolded files but keeps dictionaries', async () => {
  const dir = freshDir()
  await run(['init'], dir)
  writeFileSync(join(dir, 'i18n', 'config.ts'), '// custom\n')
  writeFileSync(join(dir, 'i18n', 'dictionaries', 'en.json'), '{"a":"A"}\n')
  const out = await run(['init', '--force'], dir)
  assert.match(out, /your content is kept/)
  assert.match(readFileSync(join(dir, 'i18n', 'config.ts'), 'utf8'), /export const locales/)
  assert.equal(readFileSync(join(dir, 'i18n', 'dictionaries', 'en.json'), 'utf8'), '{"a":"A"}\n')
})

test('init backs up the existing directory by default', async () => {
  const dir = freshDir()
  await run(['init'], dir)
  writeFileSync(join(dir, 'i18n', 'config.ts'), '// custom\n')
  const out = await run(['init', '--force'], dir)
  assert.match(out, /backup .*\.backup.\d{8}-\d{6}/)
  const [stamp] = readdirSync(join(dir, 'i18n', '.backup'))
  assert.match(stamp, /^\d{8}-\d{6}/)
  assert.equal(
    readFileSync(join(dir, 'i18n', '.backup', stamp, 'config.ts'), 'utf8'),
    '// custom\n'
  )
  assert.equal(
    readFileSync(join(dir, 'i18n', '.backup', stamp, 'dictionaries', 'en.json'), 'utf8'),
    '{}\n'
  )
})

test('init --no-backup skips the copy', async () => {
  const dir = freshDir()
  await run(['init'], dir)
  await run(['init', '--force', '--no-backup'], dir)
  assert.equal(existsSync(join(dir, 'i18n', '.backup')), false)
})

test('init skips the backup when nothing will be written', async () => {
  const dir = freshDir()
  await run(['init'], dir)
  await run(['init'], dir)
  assert.equal(existsSync(join(dir, 'i18n', '.backup')), false)
})

test('init keeps multiple backups side by side', async () => {
  const dir = freshDir()
  await run(['init'], dir)
  await run(['init', '--force'], dir)
  await run(['init', '--force'], dir)
  assert.equal(readdirSync(join(dir, 'i18n', '.backup')).length, 2)
})

test('init writes a README documenting the framework imports', async () => {
  const dir = freshDir()
  await run(['init'], dir)
  const readme = readFileSync(join(dir, 'i18n', 'README.md'), 'utf8')
  assert.match(readme, /## Import from here/)
  assert.match(readme, /@yuzhuc\/i18n\/seo/)
  assert.match(readme, /switchLocalePath/)
  assert.match(readme, /@yuzhuc\/i18n\/react/)
  assert.doesNotMatch(readme, /@yuzhuc\/i18n\/next/)
  assert.doesNotMatch(readme, /@yuzhuc\/i18n\/vue/)
  assert.match(readme, /localeParam/)
  assert.match(readme, /## Add a language/)
  assert.match(readme, /## Commands/)
})

test('init scaffolds a Nuxt plugin for the app layout', async () => {
  const dir = freshDir()
  mkdirSync(join(dir, 'app', 'pages'), { recursive: true })
  writeFileSync(join(dir, 'nuxt.config.ts'), 'export default {}\n')
  const out = await run(['init', '--framework', 'nuxt', '--render', 'server'], dir)
  assert.match(out, /wrote .*plugins.*i18n\.ts/)
  const plugin = readFileSync(join(dir, 'app', 'plugins', 'i18n.ts'), 'utf8')
  assert.match(plugin, /createNuxtI18nPlugin/)
  assert.match(plugin, /from '~\/i18n'/)
  assert.match(plugin, /checkMessages/)
})

test('init scaffolds a Nuxt plugin at the root layout', async () => {
  const dir = freshDir()
  mkdirSync(join(dir, 'pages'), { recursive: true })
  writeFileSync(join(dir, 'nuxt.config.ts'), 'export default {}\n')
  await run(['init', '--framework', 'nuxt', '--render', 'server'], dir)
  assert.equal(existsSync(join(dir, 'plugins', 'i18n.ts')), true)
  assert.equal(existsSync(join(dir, 'i18n', 'config.ts')), true)
})

test('init never overwrites the Nuxt plugin', async () => {
  const dir = freshDir()
  mkdirSync(join(dir, 'app', 'pages'), { recursive: true })
  writeFileSync(join(dir, 'nuxt.config.ts'), 'export default {}\n')
  await run(['init', '--framework', 'nuxt', '--render', 'server'], dir)
  const target = join(dir, 'app', 'plugins', 'i18n.ts')
  writeFileSync(target, '// custom\n')
  const out = await run(['init', '--framework', 'nuxt', '--render', 'server', '--force'], dir)
  assert.match(out, /skip .*plugins.*i18n\.ts/)
  assert.equal(readFileSync(target, 'utf8'), '// custom\n')
})

test('init writes no plugin for other frameworks', async () => {
  const dir = freshDir()
  await run(['init', '--framework', 'next', '--render', 'server'], dir)
  assert.equal(existsSync(join(dir, 'plugins', 'i18n.ts')), false)
  assert.equal(existsSync(join(dir, 'app', 'plugins', 'i18n.ts')), false)
  assert.equal(existsSync(join(dir, 'i18n', 'README.md')), true)
})

test('init scaffolds head.ts for a Nuxt app', async () => {
  const dir = freshDir()
  mkdirSync(join(dir, 'app', 'pages'), { recursive: true })
  writeFileSync(join(dir, 'nuxt.config.ts'), 'export default {}\n')
  await run(['init', '--framework', 'nuxt', '--render', 'server'], dir)
  const head = readFileSync(join(dir, 'app', 'i18n', 'head.ts'), 'utf8')
  assert.match(head, /useLocalePageMeta/)
  assert.match(head, /localeHead/)
  assert.match(head, /from '\.\/index\.js'/)
  const index = readFileSync(join(dir, 'app', 'i18n', 'index.ts'), 'utf8')
  assert.match(index, /useLocalePageMeta.*from '\.\/head\.js'/)
})

test('init writes no head for Next', async () => {
  const next = freshDir()
  await run(['init', '--framework', 'next', '--render', 'server'], next)
  assert.equal(existsSync(join(next, 'i18n', 'head.ts')), false)
})

test('init writes framework-specific READMEs', async () => {
  const next = freshDir()
  await run(['init', '--framework', 'next', '--render', 'server'], next)
  const nextReadme = readFileSync(join(next, 'i18n', 'README.md'), 'utf8')
  assert.match(nextReadme, /for \*\*next\*\* \(server\)/)
  assert.match(nextReadme, /@yuzhuc\/i18n\/next/)
  assert.doesNotMatch(nextReadme, /@yuzhuc\/i18n\/nuxt/)
  assert.doesNotMatch(nextReadme, /@yuzhuc\/i18n\/vue/)
  assert.doesNotMatch(nextReadme, /useLocalePageMeta/)
  assert.doesNotMatch(nextReadme, /head\.ts/)
  const nextZh = readFileSync(join(next, 'i18n', 'README_zh.md'), 'utf8')
  assert.match(nextZh, /\*\*next\*\* 专版·服务端导出/)
  assert.doesNotMatch(nextZh, /useLocalePageMeta/)
  assert.doesNotMatch(nextZh, /@yuzhuc\/i18n\/nuxt/)
  const nuxt = freshDir()
  mkdirSync(join(nuxt, 'app', 'pages'), { recursive: true })
  writeFileSync(join(nuxt, 'nuxt.config.ts'), 'export default {}\n')
  await run(['init', '--framework', 'nuxt', '--render', 'static'], nuxt)
  const nuxtReadme = readFileSync(join(nuxt, 'app', 'i18n', 'README.md'), 'utf8')
  assert.match(nuxtReadme, /for \*\*nuxt\*\* \(static\)/)
  assert.match(nuxtReadme, /useLocalePageMeta/)
  assert.match(nuxtReadme, /head\.ts extra/)
  assert.doesNotMatch(nuxtReadme, /@yuzhuc\/i18n\/next/)
  assert.doesNotMatch(nuxtReadme, /@yuzhuc\/i18n\/react/)
  assert.doesNotMatch(nuxtReadme, /TransFromContext/)
})

test('init writes a Chinese README twin', async () => {
  const dir = freshDir()
  await run(['init'], dir)
  const zh = readFileSync(join(dir, 'i18n', 'README_zh.md'), 'utf8')
  assert.match(zh, /## 从这里导入/)
  assert.match(zh, /## config\.ts 字段/)
  assert.match(zh, /switchLocalePath/)
  assert.match(zh, /## 加语言/)
  assert.match(zh, /## 命令/)
})

test('init asks for framework and render over piped stdin', async () => {
  const dir = freshDir()
  const out = execFileSync(process.execPath, [CLI, 'init'], { cwd: dir, encoding: 'utf8', input: 'nuxt\nstatic\n' })
  assert.match(out, /scaffolding for nuxt \(static\)/)
  assert.equal(existsSync(join(dir, 'i18n', 'templates')), false)
  assert.equal(existsSync(join(dir, 'i18n', 'head.ts')), true)
})

test('init takes numbers for the piped answers', async () => {
  const dir = freshDir()
  const out = execFileSync(process.execPath, [CLI, 'init'], { cwd: dir, encoding: 'utf8', input: '1\n2\n' })
  assert.match(out, /scaffolding for next \(static\)/)
  assert.equal(existsSync(join(dir, 'i18n', 'templates')), false)
})

test('init asks only the missing question', async () => {
  const dir = freshDir()
  const out = runStdin(['init', '--framework', 'nuxt'], dir, 'server\n')
  assert.match(out, /scaffolding for nuxt \(server\)/)
  assert.equal(existsSync(join(dir, 'i18n', 'templates')), false)
})

test('init errors when stdin cannot answer', async () => {
  try {
    execFileSync(process.execPath, [CLI, 'init'], { cwd: freshDir(), encoding: 'utf8', input: '' })
    assert.fail('init should have failed')
  } catch (error) {
    assert.match(error.stderr, /--framework/)
  }
  try {
    runStdin(['init', '--framework', 'next'], freshDir(), '')
    assert.fail('init should have failed')
  } catch (error) {
    assert.match(error.stderr, /--render/)
  }
})

test('init scaffolds no templates directory', async () => {
  const cases = [
    ['--framework', 'next', '--render', 'server'],
    ['--framework', 'next', '--render', 'static'],
    ['--framework', 'nuxt', '--render', 'server'],
    ['--framework', 'nuxt', '--render', 'static'],
    ['--framework', 'react'],
    ['--framework', 'vue'],
  ]
  for (const args of cases) {
    const dir = freshDir()
    await run(['init', ...args], dir)
    assert.equal(existsSync(join(dir, 'i18n', 'templates')), false)
    assert.equal(existsSync(join(dir, 'i18n', 'config.ts')), true)
    assert.equal(existsSync(join(dir, 'i18n', 'index.ts')), true)
    assert.doesNotMatch(readFileSync(join(dir, 'i18n', 'README.md'), 'utf8'), /## templates/)
  }
})

test('init scaffolds config guides', async () => {
  const server = freshDir()
  await run(['init', '--framework', 'next', '--render', 'server'], server)
  const guide = readFileSync(join(server, 'i18n', 'CONFIG.md'), 'utf8')
  assert.match(guide, /Wiring i18n - Next\.js \(server\)/)
  assert.match(guide, /createLocaleMiddleware/)
  assert.match(guide, /## Don't/)
  assert.match(guide, /trailingSlash/)
  assert.match(guide, /xxx/)
  assert.doesNotMatch(guide, /rootRedirectScript/)
  assert.match(readFileSync(join(server, 'i18n', 'CONFIG_zh.md'), 'utf8'), /## 不该做/)
  const statik = freshDir()
  await run(['init', '--framework', 'nuxt', '--render', 'static'], statik)
  const nuxtGuide = readFileSync(join(statik, 'i18n', 'CONFIG.md'), 'utf8')
  assert.match(nuxtGuide, /pages\/index\.vue/)
  assert.match(nuxtGuide, /prerender/)
  assert.match(nuxtGuide, /slashless/)
  assert.match(nuxtGuide, /xxx/)
  assert.match(nuxtGuide, /rootRedirectScript/)
  const nextStatic = freshDir()
  await run(['init', '--framework', 'next', '--render', 'static'], nextStatic)
  const nextGuide = readFileSync(join(nextStatic, 'i18n', 'CONFIG.md'), 'utf8')
  assert.match(nextGuide, /rootRedirectScript/)
  assert.match(nextGuide, /dangerouslySetInnerHTML/)
  assert.doesNotMatch(nextGuide, /root-redirect/)
  const vue = freshDir()
  await run(['init', '--framework', 'vue'], vue)
  assert.match(readFileSync(join(vue, 'i18n', 'CONFIG.md'), 'utf8'), /createI18nPlugin/)
  const react = freshDir()
  await run(['init', '--framework', 'react'], react)
  assert.match(readFileSync(join(react, 'i18n', 'CONFIG.md'), 'utf8'), /I18nProvider/)
})
