/** A dictionary: nested objects whose leaves are translated strings. */
export type MessageTree = { readonly [key: string]: string | MessageTree }

/**
 * Interpolation values. `Date` is here because ICU `{d, date}` formats one;
 * anything else is stringified as-is.
 */
export type Values = Record<string, string | number | Date>

/** Dotted key paths of a message dictionary, e.g. 'common.title'. */
export type KeysOf<T> = {
  [K in keyof T & string]: T[K] extends string ? K : `${K}.${KeysOf<T[K]>}`
}[keyof T & string]

/** Keys whose value is an object rather than a message: they can be namespaces. */
export type NamespaceOf<T> = {
  [K in keyof T & string]: T[K] extends string ? never : K
}[keyof T & string]

/** Dotted key paths below one namespace, relative to that namespace. */
export type KeysUnder<T extends MessageTree, NS extends keyof T & string> = T[NS] extends string
  ? never
  : T[NS] extends MessageTree
    ? KeysOf<T[NS]>
    : string

/**
 * The message stored under a dotted path, so `t()` can type its values from
 * the message's own placeholders.
 */
export type PathValue<D, P extends string> = P extends `${infer Head}.${infer Rest}`
  ? Head extends keyof D
    ? PathValue<D[Head], Rest>
    : never
  : P extends keyof D
    ? D[P]
    : never

type Trim<S extends string> = S extends ` ${infer R}`
  ? Trim<R>
  : S extends `${infer R} `
    ? Trim<R>
    : S

type PlaceholderName<S extends string> = S extends '' | `#${string}` | `${string} ${string}` | `${string}{${string}`
  ? never
  : S

/**
 * Placeholder names in a message, e.g. `'Hi {name}'` → `'name'`.
 *
 * Scans for `{name` and keeps the part before the first `,` or `}`. Branch
 * text (`one {# item}`) and anything containing a space is rejected, which is
 * what keeps `#` from being read as a name.
 */
export type MessageParams<S extends string> = S extends `${string}{${infer Name},${infer Rest}`
  ? PlaceholderName<Trim<Name>> | MessageParams<Rest>
  : S extends `${string}{${infer Name}}${infer Rest}`
    ? [PlaceholderName<Trim<Name>>] extends [never]
      ? // The match swallowed a brace — `{{name} replied}` — so put it back and
        // keep scanning, or the placeholder inside the first branch is lost.
        MessageParams<`${Name}}${Rest}`>
      : PlaceholderName<Trim<Name>> | MessageParams<Rest>
    : never

/**
 * What `t(key, values)` accepts for one message: an object with the message's
 * placeholders. A message without placeholders keeps the loose `Values`, so
 * hand-written dictionaries still type-check.
 *
 * `count` stays optional: `t(key, {}, { count })` and `t(key, { count })` both
 * feed plural forms, so requiring it would only get in the way. Every other
 * placeholder is required — a forgotten `{name}` is the bug this catches.
 */
export type ValuesFor<S> = [MessageParams<S & string>] extends [never]
  ? Values
  : 'count' extends MessageParams<S & string>
    ? { [K in Exclude<MessageParams<S & string>, 'count'>]: string | number | Date } & {
        count?: number
      }
    : { [K in MessageParams<S & string>]: string | number | Date }

export type TranslateOptions = {
  /** Selects a plural form, in either `one:…|other:…` or ICU syntax. */
  count?: number
  /** Default locale-aware formatting in ICU `number` / `date` placeholders. */
  locale?: string
  /** IANA zone for `date` / `time` placeholders, e.g. `'Asia/Shanghai'`. */
  timeZone?: string
}

/**
 * `D extends MessageTree` resolves eagerly: a translator typed without a
 * dictionary falls back to the loose `Values` instead of a deferred
 * `ValuesFor<PathValue<unknown, Key>>` that no concrete function satisfies.
 */
type MessageAt<D, Key extends string> = D extends MessageTree ? PathValue<D, Key> : never

/**
 * The argument list for one message: `values` becomes required exactly when
 * the message has a placeholder other than `count`. A tuple, not an optional
 * parameter, because that is the only way to make an argument required.
 */
export type ValuesArgs<V> = [MessageParams<V & string>] extends [never]
  ? [values?: Values, options?: TranslateOptions]
  : Exclude<MessageParams<V & string>, 'count'> extends never
    ? [values?: ValuesFor<V>, options?: TranslateOptions]
    : [values: ValuesFor<V>, options?: TranslateOptions]

/**
 * `D` is the dictionary the translator was built from. It is what makes the
 * `values` argument depend on the message behind `key`; omit it and every
 * message accepts the loose `Values`.
 */
export type TFunction<K extends string = string, D = unknown> = <Key extends K>(
  key: Key,
  ...args: ValuesArgs<MessageAt<D, Key>>
) => string

/** Return type of a `t()` that is scoped to an optional namespace. */
export type TranslatorFor<D, NS extends string | undefined> = NS extends string
  ? TFunction<KeysUnder<D & MessageTree, NS & keyof D>, D>
  : TFunction<KeysOf<D>, D>

/**
 * A dictionary with its message literals widened to `string`.
 *
 * `M[D]` is the *default* locale's dictionary, so `getMessages('zh')` typed as
 * `M[D]` would claim its values are the English literals. Keys stay intact;
 * only the leaves change.
 */
export type Widen<T> = T extends string ? string : { [K in keyof T]: Widen<T[K]> }

/** How a locale is shown in a language picker. */
export type LocaleLabel = { native: string; english: string }

/** What a locale's dictionary is missing or carries extra, versus the default. */
export type MessageReport = { missing: string[]; surplus: string[] }

/** A message whose placeholders disagree with the default locale's version. */
export type PlaceholderMismatch = {
  /** Dotted key path. */
  key: string
  /** Placeholders the default locale uses and this one dropped. */
  missing: string[]
  /** Placeholders this locale uses and the default locale does not. */
  surplus: string[]
}

export type MessagesByLocale<L extends string> = Record<L, MessageTree>

export type I18nConfig<M extends { readonly [K in string]: MessageTree }, D extends keyof M & string> = {
  locales: readonly (keyof M & string)[]
  defaultLocale: D
  messages: M
  /** Optional display names for a language picker. */
  displayNames?: Partial<Record<keyof M & string, LocaleLabel>>
}

/**
 * Rejects a dictionary whose key set differs from the default locale's.
 *
 * Compares dotted key paths, not shapes: `const M` narrows message values to
 * string literals, so `{ title: 'Hello' }` is not assignable to
 * `{ title: '你好' }` even though both are dictionaries of the same shape.
 */
type SameKeySet<A, B> = [KeysOf<A>] extends [KeysOf<B>]
  ? [KeysOf<B>] extends [KeysOf<A>]
    ? true
    : false
  : false

export type DictionaryParity<
  M extends { readonly [K in string]: MessageTree },
  D extends keyof M & string,
> = false extends { [K in keyof M]: SameKeySet<M[K], M[D]> }[keyof M]
  ? { readonly __dictionaryMismatch: `Every locale needs the same keys as "${D}"` }
  : unknown

/**
 * `L` is the union of declared locales; `D` the default one. Key types come
 * from `M[D]` so that a mixed-locale dictionary cannot widen them.
 */
export type I18n<
  L extends string,
  M extends { readonly [K in L]: MessageTree },
  D extends L = L,
> = {
  locales: readonly L[]
  defaultLocale: L
  /** The default locale's dictionary, which defines the key types. */
  defaultMessages: M[D]
  messages: M
  hasLocale: (value: string) => value is L
  resolveLocale: (value?: string | null) => L
  /** The locale's dictionary: same keys as `defaultMessages`, values widened. */
  getMessages: (locale: string) => Widen<M[D]>
  /** Whether this locale's dictionary has a message at `key`. */
  hasKey: (locale: string, key: string) => boolean
  /** Dotted paths the default dictionary has and this locale does not. */
  missingKeys: (locale: string) => string[]
  /** Dotted paths this locale has and the default dictionary does not. */
  surplusKeys: (locale: string) => string[]
  /** Both directions at once, for a locale other than the default. */
  messageReport: (locale: string) => MessageReport
  /** Messages whose `{placeholders}` disagree with the default locale's. */
  placeholderReport: (locale: string) => PlaceholderMismatch[]
  /** Logs missing keys and placeholder drift for every locale. Development only. */
  checkMessages: () => void
  /** Native and English name, falling back to the locale code itself. */
  getLocaleLabel: (locale: string) => LocaleLabel
  /** English name only, e.g. `'Chinese'`. Falls back to the code. */
  getLocaleName: (locale: string) => string
  /** Only declared locales are accepted; unknown values resolve at runtime. */
  createTranslator: <NS extends string | undefined = undefined>(
    locale: L,
    namespace?: NS
  ) => TranslatorFor<M[D], NS>
}

/**
 * `M[L]` does not narrow inside a generic function — TypeScript widens `L` back
 * to the whole union, so `KeysOf<M[L]>` would distribute over every dictionary.
 * Indexing through `keyof M` keeps the result a single shape.
 */
export type MessagesAt<M, L extends string> = M[L & keyof M]

/** Next.js `params` for a `[locale]` segment, awaited or not. */
export type LocaleParams = Promise<Record<string, string | string[]>> | Record<string, string | string[]>

/**
 * Names used by hand-written i18n layers, kept as aliases so a migration does
 * not have to rename types at every call site.
 */
/** A dictionary. */
export type Dictionary<T extends MessageTree = MessageTree> = T
/** Top-level keys of a dictionary. */
export type DictionaryKeys<T extends MessageTree = MessageTree> = keyof T
/** Dotted key paths of a dictionary. */
export type TranslationKey<T extends MessageTree = MessageTree> = KeysOf<T>
/** Alias of `KeysOf`. */
export type NestedKeyOf<T = MessageTree> = KeysOf<T>
/** Interpolation values. */
export type TranslationVars = Values
