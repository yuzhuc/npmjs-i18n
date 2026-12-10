# Examples

Minimal apps wiring `@yuzhuc/i18n`, one per framework. Each installs the
workspace package via `file:../..`, so no publish is needed to try them:

```sh
cd examples/next && npm install && npm run dev
cd examples/nuxt && npm install && npm run dev
```

The examples are integration references, not fixtures: CI does not run them.
Keep them minimal - one page, one middleware, two tiny dictionaries.
