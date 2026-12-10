import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const CLI = fileURLToPath(new URL('../dist/esm/cli.js', import.meta.url))

function run(args, cwd) {
  return execFileSync(process.execPath, [CLI, ...args], { cwd, encoding: 'utf8' })
}

function freshDir() {
  return mkdtempSync(join(tmpdir(), 'yuc-i18n-'))
}

test('init writes config, index and empty dictionaries', () => {
  const dir = freshDir()
  const out = run(['init'], dir)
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

test('init accepts a custom directory', () => {
  const dir = freshDir()
  run(['init', 'src/i18n'], dir)
  assert.equal(existsSync(join(dir, 'src', 'i18n', 'config.ts')), true)
  assert.equal(existsSync(join(dir, 'src', 'i18n', 'dictionaries', 'zh.json')), true)
})

test('init keeps existing files unless --force is passed', () => {
  const dir = freshDir()
  run(['init'], dir)
  const target = join(dir, 'i18n', 'config.ts')
  writeFileSync(target, '// custom\n')
  const out = run(['init'], dir)
  assert.match(out, /skip/)
  assert.equal(readFileSync(target, 'utf8'), '// custom\n')
  run(['init', '--force'], dir)
  assert.match(readFileSync(target, 'utf8'), /export const locales/)
})

test('init rejects unknown options and extra directories', () => {
  const dir = freshDir()
  assert.throws(() => run(['init', '--nope'], dir))
  assert.throws(() => run(['init', 'a', 'b'], dir))
})

test('a bare call prints usage', () => {
  const out = run([], freshDir())
  assert.match(out, /usage: yuc-i18n init/)
})

test('check passes when dictionaries match', () => {
  const dir = freshDir()
  writeFileSync(join(dir, 'en.json'), '{"a":"A {n}","b":{"c":"C"}}')
  writeFileSync(join(dir, 'zh.json'), '{"a":"A {n}","b":{"c":"C"}}')
  const out = run(['check', '.'], dir)
  assert.match(out, /check ok: 2 locale/)
})

test('check reports missing keys, surplus keys and placeholder drift', () => {
  const dir = freshDir()
  writeFileSync(join(dir, 'en.json'), '{"a":"A {n}","b":"B"}')
  writeFileSync(join(dir, 'zh.json'), '{"a":"A","extra":"E"}')
  try {
    run(['check', '.'], dir)
    assert.fail('check should have failed')
  } catch (error) {
    assert.match(error.stdout, /missing: b/)
    assert.match(error.stdout, /surplus: extra/)
    assert.match(error.stdout, /drift: a/)
    assert.match(error.stdout, /check failed/)
  }
})

test('check rejects invalid JSON and bad arguments', () => {
  const dir = freshDir()
  writeFileSync(join(dir, 'en.json'), '{"a":')
  writeFileSync(join(dir, 'zh.json'), '{}')
  assert.throws(() => run(['check', '.'], dir))
  assert.throws(() => run(['check', '--nope'], freshDir()))
  assert.throws(() => run(['check', 'a', 'b'], freshDir()))
  assert.throws(() => run(['check', '--default'], freshDir()))
})

test('check honors --default and the init layout', () => {
  const dir = freshDir()
  run(['init'], dir)
  writeFileSync(join(dir, 'i18n', 'dictionaries', 'en.json'), '{"a":"A"}')
  writeFileSync(join(dir, 'i18n', 'dictionaries', 'zh.json'), '{"a":"A"}')
  const out = run(['check', 'i18n', '--default', 'zh'], dir)
  assert.match(out, /all keys match zh/)
})

test('check passes on the bundled examples', () => {
  const root = fileURLToPath(new URL('..', import.meta.url))
  assert.match(run(['check', 'examples/next/i18n'], root), /check ok/)
  assert.match(run(['check', 'examples/nuxt/i18n'], root), /check ok/)
})
test('sync previews missing keys without writing', () => {
  const dir = freshDir()
  writeFileSync(join(dir, 'en.json'), '{"a":"A","b":"B"}')
  writeFileSync(join(dir, 'zh.json'), '{"a":"A"}')
  const out = run(['sync', '.'], dir)
  assert.match(out, /would fill 1 keys/)
  assert.match(out, /pass --write/)
  assert.equal(readFileSync(join(dir, 'zh.json'), 'utf8'), '{"a":"A"}')
})

test('sync --write fills missing keys including a nested subtree', () => {
  const dir = freshDir()
  writeFileSync(join(dir, 'en.json'), '{"a":"A","b":{"c":"C"}}')
  writeFileSync(join(dir, 'zh.json'), '{"a":"A"}')
  const out = run(['sync', '.', '--write'], dir)
  assert.match(out, /filled 1 keys/)
  assert.deepEqual(JSON.parse(readFileSync(join(dir, 'zh.json'), 'utf8')), { a: 'A', b: { c: 'C' } })
})

test('sync never overwrites a shape mismatch', () => {
  const dir = freshDir()
  writeFileSync(join(dir, 'en.json'), '{"b":{"c":"C"}}')
  writeFileSync(join(dir, 'zh.json'), '{"b":"flat"}')
  const out = run(['sync', '.', '--write'], dir)
  assert.match(out, /nothing to fill/)
  assert.equal(JSON.parse(readFileSync(join(dir, 'zh.json'), 'utf8')).b, 'flat')
})

test('sync rejects bad arguments', () => {
  assert.throws(() => run(['sync', '--nope'], freshDir()))
  assert.throws(() => run(['sync', 'a', 'b'], freshDir()))
  assert.throws(() => run(['sync', '--default'], freshDir()))
})

test('pseudo previews without writing', () => {
  const dir = freshDir()
  writeFileSync(join(dir, 'en.json'), '{"a":"Hello"}')
  const out = run(['pseudo', '.'], dir)
  assert.match(out, /would write/)
  assert.match(out, /pass --write/)
  assert.equal(existsSync(join(dir, 'qps-ploc.json')), false)
})

test('pseudo --write scaffolds an accented locale and keeps placeholders', () => {
  const dir = freshDir()
  writeFileSync(join(dir, 'en.json'), '{"a":"Hi {name}"}')
  const out = run(['pseudo', '.', '--write'], dir)
  assert.match(out, /wrote/)
  const text = JSON.parse(readFileSync(join(dir, 'qps-ploc.json'), 'utf8')).a
  assert.match(text, /^\[!! .* !!\]$/)
  assert.match(text, /\{name\}/)
})

test('pseudo keeps an existing file unless --force is passed', () => {
  const dir = freshDir()
  writeFileSync(join(dir, 'en.json'), '{"a":"Hello"}')
  run(['pseudo', '.', '--write'], dir)
  const target = join(dir, 'qps-ploc.json')
  writeFileSync(target, '{"a":"custom"}\n')
  const out = run(['pseudo', '.', '--write'], dir)
  assert.match(out, /skip/)
  assert.equal(readFileSync(target, 'utf8'), '{"a":"custom"}\n')
  run(['pseudo', '.', '--write', '--force'], dir)
  assert.match(readFileSync(target, 'utf8'), /\[!!/)
})

test('pseudo rejects a locale code that could escape the directory', () => {
  const dir = freshDir()
  writeFileSync(join(dir, 'en.json'), '{"a":"Hello"}')
  assert.throws(() => run(['pseudo', '.', '--locale', '../x'], dir))
  assert.equal(existsSync(join(dir, 'x.json')), false)
  assert.throws(() => run(['pseudo', '.', '--locale'], freshDir()))
  assert.throws(() => run(['pseudo', '--nope'], freshDir()))
})

test('check reports translation coverage', () => {
  const dir = freshDir()
  writeFileSync(join(dir, 'en.json'), '{"a":"A","b":"B"}')
  writeFileSync(join(dir, 'zh.json'), '{"a":"A"}')
  try {
    run(['check', '.'], dir)
    assert.fail('check should have failed')
  } catch (error) {
    assert.match(error.stdout, /50% translated/)
  }
  const full = freshDir()
  writeFileSync(join(full, 'en.json'), '{"a":"A"}')
  writeFileSync(join(full, 'zh.json'), '{"a":"A"}')
  assert.match(run(['check', '.'], full), /100% translated/)
  const single = freshDir()
  writeFileSync(join(single, 'en.json'), '{"a":"A"}')
  assert.doesNotMatch(run(['check', '.'], single), /% translated/)
})
test('keys passes when every referenced key exists', () => {
  const dir = freshDir()
  writeFileSync(join(dir, 'en.json'), '{"home":{"title":"T","bye":"B"},"top":"T"}')
  mkdirSync(join(dir, 'src'))
  writeFileSync(
    join(dir, 'src', 'a.ts'),
    "const t = useTranslations(i18n, 'home')\nt('title')\nt('home.bye')\nstore.t('top')\n"
  )
  const out = run(['keys', '.', '--source', 'src'], dir)
  assert.match(out, /keys ok: 3 reference/)
  assert.match(out, /3 of 3 en key\(s\) used/)
})

test('keys reports a referenced key the dictionary lacks', () => {
  const dir = freshDir()
  writeFileSync(join(dir, 'en.json'), '{"home":{"title":"T"}}')
  mkdirSync(join(dir, 'src'))
  writeFileSync(join(dir, 'src', 'a.ts'), "t('home.gone')\n")
  try {
    run(['keys', '.', '--source', 'src'], dir)
    assert.fail('keys should have failed')
  } catch (error) {
    assert.match(error.stdout, /missing: home\.gone/)
    assert.match(error.stdout, /keys failed/)
  }
})

test('keys reports the full path for a lone namespace', () => {
  const dir = freshDir()
  writeFileSync(join(dir, 'en.json'), '{"home":{"title":"T"}}')
  mkdirSync(join(dir, 'src'))
  writeFileSync(join(dir, 'src', 'a.ts'), "useTranslations(i18n, 'home')\nt('gone')\n")
  try {
    run(['keys', '.', '--source', 'src'], dir)
    assert.fail('keys should have failed')
  } catch (error) {
    assert.match(error.stdout, /missing: home\.gone/)
  }
})

test('keys warns on unused keys without failing', () => {
  const dir = freshDir()
  writeFileSync(join(dir, 'en.json'), '{"home":{"title":"T","old":"O"}}')
  mkdirSync(join(dir, 'src'))
  writeFileSync(join(dir, 'src', 'a.ts'), "t('home.title')\n")
  const out = run(['keys', '.', '--source', 'src'], dir)
  assert.match(out, /unused: home\.old/)
  assert.match(out, /keys ok/)
})

test('keys skips dynamic keys and dotless Trans ids', () => {
  const dir = freshDir()
  writeFileSync(join(dir, 'en.json'), '{"home":{"title":"T"}}')
  mkdirSync(join(dir, 'src'))
  writeFileSync(join(dir, 'src', 'a.tsx'), 't(`home.${name}`)\n<Trans id="submit" />\n')
  const out = run(['keys', '.', '--source', 'src'], dir)
  assert.match(out, /keys ok: 0 reference/)
  assert.match(out, /unused: home\.title/)
})

test('keys reads dotted Trans ids and Vue templates', () => {
  const dir = freshDir()
  writeFileSync(join(dir, 'en.json'), '{"home":{"title":"T"}}')
  mkdirSync(join(dir, 'src'))
  writeFileSync(join(dir, 'src', 'b.tsx'), '<Trans id="home.title" />\n')
  writeFileSync(join(dir, 'src', 'c.vue'), "<template>{{ $t('home.title') }}</template>\n")
  const out = run(['keys', '.', '--source', 'src'], dir)
  assert.match(out, /keys ok: 2 reference/)
})

test('keys ignores test files and declaration files', () => {
  const dir = freshDir()
  writeFileSync(join(dir, 'en.json'), '{"home":{"title":"T"}}')
  mkdirSync(join(dir, 'src'))
  writeFileSync(join(dir, 'src', 'a.test.ts'), "t('home.title')\n")
  writeFileSync(join(dir, 'src', 'b.d.ts'), "t('home.title')\n")
  const out = run(['keys', '.', '--source', 'src'], dir)
  assert.match(out, /keys ok: 0 reference/)
})

test('keys rejects bad arguments and a missing source', () => {
  assert.throws(() => run(['keys', '--nope'], freshDir()))
  assert.throws(() => run(['keys', 'a', 'b'], freshDir()))
  assert.throws(() => run(['keys', '--source'], freshDir()))
  const dir = freshDir()
  writeFileSync(join(dir, 'en.json'), '{}')
  assert.throws(() => run(['keys', '.'], dir))
})
test('a version flag prints the package version', () => {
  const { version } = JSON.parse(readFileSync('package.json', 'utf8'))
  assert.equal(run(['--version'], freshDir()).trim(), version)
  assert.equal(run(['-V'], freshDir()).trim(), version)
})

test('sync --write keeps the file indent style', () => {
  const dir = freshDir()
  writeFileSync(join(dir, 'en.json'), '{\n    "a": "A",\n    "b": "B"\n}\n')
  writeFileSync(join(dir, 'zh.json'), '{\n    "a": "A"\n}\n')
  run(['sync', '.', '--write'], dir)
  assert.equal(readFileSync(join(dir, 'zh.json'), 'utf8'), '{\n    "a": "A",\n    "b": "B"\n}\n')
})
