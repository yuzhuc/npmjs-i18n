/**
 * Route-param helpers. Deliberately free of `node:async_hooks`: `next.js`
 * imports this module, and a client component that imports a barrel re-exporting
 * that entry must not pull a Node builtin into a browser chunk.
 */

/**
 * Validates a `[locale]` / `[language]` route param. Accepts a plain string, an
 * array (catch-all segments), or the `Promise` Next.js hands to layouts, so the
 * same call works whether the param is awaited at the call site or not.
 */
export async function resolveLocaleParam(
  value: unknown,
  paramName = 'locale'
): Promise<string> {
  const awaited = value !== null && typeof value === 'object' && 'then' in value ? await value : value
  const params = awaited as Record<string, unknown> | undefined
  let raw: unknown = params?.[paramName]
  if (raw === undefined && paramName !== 'locale') raw = params?.locale
  if (Array.isArray(raw)) raw = raw[0]
  if (typeof raw !== 'string' || raw.length === 0) {
    throw new Error(
      `[i18n] missing "${paramName}" route param; expected app/[${paramName}]/… structure.`
    )
  }
  return raw
}

/**
 * Synchronous variant for code that already has the param value. Kept separate
 * so callers that never deal with Promises are not forced into `await`.
 */
export function assertLocaleParam(value: unknown, paramName = 'locale'): string {
  if (value !== null && typeof value === 'object' && 'then' in value) {
    throw new Error(
      `[i18n] "${paramName}" is a Promise here; await it first or use resolveLocaleParam().`
    )
  }
  const params = value as Record<string, unknown> | undefined
  let raw: unknown = typeof value === 'string' ? value : params?.[paramName]
  if (raw === undefined && paramName !== 'locale') raw = params?.locale
  if (Array.isArray(raw)) raw = raw[0]
  if (typeof raw !== 'string' || raw.length === 0) {
    throw new Error(`[i18n] missing "${paramName}" route param; expected app/[${paramName}]/… structure.`)
  }
  return raw
}
