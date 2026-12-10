export type DateFormat = 'short' | 'medium' | 'long' | 'full' | 'relative'

/** Every `Intl` style except `relative`, which only means something for dates. */
export type TimeFormat = Exclude<DateFormat, 'relative'>

const DATE_OPTIONS: Record<TimeFormat, Intl.DateTimeFormatOptions> = {
  short: { year: 'numeric', month: 'numeric', day: 'numeric' },
  medium: { year: 'numeric', month: 'short', day: 'numeric' },
  long: { year: 'numeric', month: 'long', day: 'numeric' },
  full: { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' },
}

/**
 * A fixed zone keeps the server and the browser rendering the same date. Without
 * one, a Server Component formats in the host's zone (usually UTC) and the
 * hydrated client in the visitor's, so a timestamp near midnight flips the day
 * and React reports a hydration mismatch.
 */
export type FormatOptions = { timeZone?: string }

const toDate = (value: Date | string | number): Date =>
  value instanceof Date ? value : new Date(value)

/**
 * `Intl` throws a RangeError for an invalid date, which would take the page
 * down over one bad row. An empty string is what every formatter here returns
 * instead — neutral, and it does not leak an English "Invalid Date".
 */
const isValid = (date: Date): boolean => !Number.isNaN(date.getTime())

/** Constructing an `Intl` formatter is not free and these render per list row. */
const dateFormats = new Map<string, Intl.DateTimeFormat>()
const numberFormats = new Map<string, Intl.NumberFormat>()
const relativeFormats = new Map<string, Intl.RelativeTimeFormat>()
const listFormats = new Map<string, Intl.ListFormat>()

// Locales can arrive from caller input: bound like every other such cache.
const FORMAT_CACHE_LIMIT = 200

function dateTimeFormat(
  locale: string,
  key: string,
  options: Intl.DateTimeFormatOptions
): Intl.DateTimeFormat {
  const cacheKey = `${locale}|${key}|${options.timeZone ?? ''}`
  let format = dateFormats.get(cacheKey)
  if (format === undefined) {
    format = new Intl.DateTimeFormat(locale, options)
    if (dateFormats.size >= FORMAT_CACHE_LIMIT) dateFormats.clear()
    dateFormats.set(cacheKey, format)
  }
  return format
}

export function formatDate(
  value: Date | string | number,
  locale: string,
  format: DateFormat = 'medium',
  options: FormatOptions = {}
): string {
  const date = toDate(value)
  if (!isValid(date)) return ''
  if (format === 'relative') return formatRelativeDate(date, locale)
  return dateTimeFormat(locale, `d:${format}`, {
    ...DATE_OPTIONS[format],
    ...(options.timeZone === undefined ? {} : { timeZone: options.timeZone }),
  }).format(date)
}

export function formatTime(
  value: Date | string | number,
  locale: string,
  format: TimeFormat = 'medium',
  options: FormatOptions = {}
): string {
  const date = toDate(value)
  if (!isValid(date)) return ''
  return dateTimeFormat(locale, `t:${format}`, {
    timeStyle: format,
    ...(options.timeZone === undefined ? {} : { timeZone: options.timeZone }),
  }).format(date)
}

export function formatDateTime(
  value: Date | string | number,
  locale: string,
  format: TimeFormat = 'medium',
  options: FormatOptions = {}
): string {
  const date = toDate(value)
  if (!isValid(date)) return ''
  return dateTimeFormat(locale, `dt:${format}`, {
    dateStyle: format,
    timeStyle: format,
    ...(options.timeZone === undefined ? {} : { timeZone: options.timeZone }),
  }).format(date)
}

/**
 * `now` exists so a server render and a client hydration can be pinned to the
 * same instant: computed from two different clocks, a timestamp near a minute
 * boundary renders "just now" on one side and "1 minute ago" on the other.
 */
export function formatRelativeDate(
  date: Date | string | number,
  locale: string,
  now: Date | number = Date.now()
): string {
  const target = toDate(date)
  const reference = now instanceof Date ? now.getTime() : now
  if (!isValid(target) || !Number.isFinite(reference)) return ''
  // Seconds are negative for a future date. Sizing the unit by the magnitude
  // is what makes "in 3 days" possible: comparing the signed value directly
  // put every future date in the "in N seconds" branch.
  const seconds = Math.trunc((reference - target.getTime()) / 1000)
  const magnitude = Math.abs(seconds)
  const direction = seconds < 0 ? 1 : -1
  const minutes = Math.floor(magnitude / 60)
  const hours = Math.floor(minutes / 60)
  const days = Math.floor(hours / 24)
  const months = Math.floor(days / 30)
  const years = Math.floor(days / 365)

  let rtf = relativeFormats.get(locale)
  if (rtf === undefined) {
    rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' })
    if (relativeFormats.size >= FORMAT_CACHE_LIMIT) relativeFormats.clear()
    relativeFormats.set(locale, rtf)
  }

  if (magnitude < 60) return rtf.format(direction * magnitude, 'second')
  if (minutes < 60) return rtf.format(direction * minutes, 'minute')
  if (hours < 24) return rtf.format(direction * hours, 'hour')
  if (days < 30) return rtf.format(direction * days, 'day')
  if (months < 12) return rtf.format(direction * months, 'month')
  return rtf.format(direction * years, 'year')
}

export type LocaleNameType =
  | 'language'
  | 'region'
  | 'script'
  | 'currency'
  | 'calendar'
  | 'dateTimeField'

/** A duration as `Intl.DurationFormat` takes it; every field is optional. */
export type Duration = {
  years?: number
  months?: number
  weeks?: number
  days?: number
  hours?: number
  minutes?: number
  seconds?: number
  milliseconds?: number
  microseconds?: number
  nanoseconds?: number
}

const displayNames = new Map<string, Intl.DisplayNames | null>()

/**
 * A language's name in another language: `formatLocaleName('zh', 'en')` is
 * `'Chinese'`. Falls back to the code when the runtime has no `DisplayNames`,
 * so a picker can render instead of throwing.
 */
export function formatLocaleName(
  code: string,
  inLocale: string,
  type: LocaleNameType = 'language'
): string {
  const key = `${inLocale}|${type}`
  let names = displayNames.get(key)
  if (names === undefined) {
    try {
      names = new Intl.DisplayNames(inLocale, { type })
    } catch {
      names = null
    }
    if (displayNames.size >= FORMAT_CACHE_LIMIT) displayNames.clear()
    displayNames.set(key, names)
  }
  if (names === null) return code
  try {
    return names.of(code) ?? code
  } catch {
    return code
  }
}

const DURATION_UNITS = [
  ['years', 'year'],
  ['months', 'month'],
  ['weeks', 'week'],
  ['days', 'day'],
  ['hours', 'hour'],
  ['minutes', 'minute'],
  ['seconds', 'second'],
  ['milliseconds', 'millisecond'],
  ['microseconds', 'microsecond'],
  ['nanoseconds', 'nanosecond'],
] as const satisfies ReadonlyArray<readonly [keyof Duration, string]>

type DurationFormatter = { format: (duration: Duration) => string }

const durationFormats = new Map<string, DurationFormatter | null>()

/** `Intl.DurationFormat` where it exists; the older API set is the fallback. */
export function formatDuration(duration: Duration, locale: string): string {
  let formatter = durationFormats.get(locale)
  if (formatter === undefined) {
    const Factory = (Intl as { DurationFormat?: new (l: string, o?: object) => DurationFormatter })
      .DurationFormat
    try {
      formatter = Factory === undefined ? null : new Factory(locale, { style: 'long' })
    } catch {
      formatter = null
    }
    if (durationFormats.size >= FORMAT_CACHE_LIMIT) durationFormats.clear()
    durationFormats.set(locale, formatter)
  }
  if (formatter !== null) return formatter.format(duration)

  // Fallback: one `unit` number each, joined as a unit list. Same CLDR data,
  // slightly different separators from DurationFormat.
  const parts: string[] = []
  for (const [field, unit] of DURATION_UNITS) {
    const value = duration[field]
    if (value === undefined) continue
    parts.push(formatNumber(value, locale, 'decimal', { style: 'unit', unit, unitDisplay: 'long' }))
  }
  return formatList(parts, locale, 'unit')
}

export type ListType = 'conjunction' | 'disjunction' | 'unit'

/** `Intl.ListFormat`: `['a', 'b', 'c']` → `'a, b, and c'`. */
export function formatList(
  items: readonly string[],
  locale: string,
  type: ListType = 'conjunction'
): string {
  const key = `${locale}|${type}`
  let formatter = listFormats.get(key)
  if (formatter === undefined) {
    formatter = new Intl.ListFormat(locale, { style: 'long', type })
    if (listFormats.size >= FORMAT_CACHE_LIMIT) listFormats.clear()
    listFormats.set(key, formatter)
  }
  return formatter.format(items)
}

export type NumberFormat = 'decimal' | 'currency' | 'percent'

const NUMBER_OPTIONS: Record<NumberFormat, Intl.NumberFormatOptions> = {
  decimal: {},
  currency: { style: 'currency', currency: 'USD' },
  percent: { style: 'percent' },
}

export function formatNumber(
  value: number,
  locale: string,
  format: NumberFormat = 'decimal',
  options?: Intl.NumberFormatOptions
): string {
  const merged = { ...NUMBER_OPTIONS[format], ...options }
  // The common call passes no options; stringifying the merged object on every
  // call would allocate just to build a key that never varies.
  const key =
    options === undefined ? `${locale}|${format}` : `${locale}|${format}|${JSON.stringify(merged)}`
  let formatter = numberFormats.get(key)
  if (formatter === undefined) {
    formatter = new Intl.NumberFormat(locale, merged)
    if (numberFormats.size >= FORMAT_CACHE_LIMIT) numberFormats.clear()
    numberFormats.set(key, formatter)
  }
  return formatter.format(value)
}

export function formatCurrency(value: number, locale: string, currency = 'USD'): string {
  return formatNumber(value, locale, 'currency', { currency })
}

export function formatCompactNumber(value: number, locale: string): string {
  return formatNumber(value, locale, 'decimal', { notation: 'compact', compactDisplay: 'short' })
}

/** The formatting functions bound to one locale, so call sites stay terse. */
export function createFormatter(locale: string, options: FormatOptions = {}) {
  return {
    date: (value: Date | string | number, format?: DateFormat) =>
      formatDate(value, locale, format, options),
    time: (value: Date | string | number, format?: TimeFormat) =>
      formatTime(value, locale, format, options),
    dateTime: (value: Date | string | number, format?: TimeFormat) =>
      formatDateTime(value, locale, format, options),
    relativeDate: (value: Date | string | number, now?: Date | number) =>
      formatRelativeDate(value, locale, now),
    list: (items: readonly string[], type?: ListType) => formatList(items, locale, type),
    localeName: (code: string, type?: LocaleNameType) => formatLocaleName(code, locale, type),
    duration: (duration: Duration) => formatDuration(duration, locale),
    number: (value: number, format?: NumberFormat, numberOptions?: Intl.NumberFormatOptions) =>
      formatNumber(value, locale, format, numberOptions),
    currency: (value: number, currency?: string) => formatCurrency(value, locale, currency),
    compact: (value: number) => formatCompactNumber(value, locale),
  }
}
