# Security

## Scope

@yuzhuc/i18n ships translations with the app: dictionaries are developer- or
translator-provided JSON/TS objects, rendered through framework components.
This policy covers what the package guarantees about that flow.

## Guarantees

- **No code generation.** Messages are parsed by a hand-written renderer, never
  `eval` / `new Function`. Dictionaries load through `JSON.parse` or static
  imports; there is no network or storage access except the locale cookie.
- **Prototype-safe lookups.** Dictionary walks, `Trans` component maps, and
  placeholder resolution only read own properties, so keys like
  `<constructor>` or `{toString}` degrade to literal text instead of reaching
  `Object.prototype`.
- **Same-origin redirects.** The routing helpers only build path strings, and
  every locale input resolves to a declared locale or the default: a hostile
  `Accept-Language`, cookie, or URL segment cannot redirect off-site.
- **Escaped structured data.** `serializeJsonLd` escapes `<`, so translated
  strings inside JSON-LD cannot break out of the `<script>` block.
- **Conservative cookies.** The locale cookie defaults to `SameSite=Lax`,
  `Secure` on https, and an encoded value; its content only selects among
  declared locales.

## Non-goals

- Message templates are trusted input. Do not render untrusted strings as
  templates alongside sensitive interpolation values.
- Translation *content* is not sanitized: translators can write any text,
  which frameworks escape at render time. If you inject translations into
  HTML yourself (e.g. `dangerouslySetInnerHTML`), sanitize first.

## Reporting

Use GitHub private vulnerability reporting (the repository Security tab).
