import { getStrings, interpolate } from './strings'
import type { FieldError, SyncValidator } from './types'

const isEmpty = (v: unknown): boolean =>
  v === '' || v === null || v === undefined || (Array.isArray(v) && v.length === 0)

const isBlank = (v: unknown): boolean =>
  isEmpty(v) || (typeof v === 'string' && v.trim() === '')

const NON_DECIMAL_PREFIX = /^\s*[+-]?0[box]/i

const toNumber = (v: unknown): number => {
  if (typeof v === 'number') return v
  if (typeof v === 'string' && (v.trim() === '' || NON_DECIMAL_PREFIX.test(v))) return NaN
  return Number(v)
}

const fail = (
  key: string,
  template: string,
  attr: string,
  params: Record<string, unknown> = {},
): FieldError => ({
  message: interpolate(template, { ...params, attr: attr || getStrings().fieldFallback }),
  key,
})

export const required =
  (attr = '', override?: string): SyncValidator =>
  (v) =>
    isBlank(v) ? fail('required', override ?? getStrings().required, attr) : undefined

export const minLen =
  (n: number, attr = '', override?: string): SyncValidator =>
  (v) => {
    if (isEmpty(v)) return undefined
    return typeof v === 'string' && v.length < n
      ? fail('minLen', override ?? getStrings().minLen, attr, { min: n })
      : undefined
  }

export const maxLen =
  (n: number, attr = '', override?: string): SyncValidator =>
  (v) => {
    if (isEmpty(v)) return undefined
    return typeof v === 'string' && v.length > n
      ? fail('maxLen', override ?? getStrings().maxLen, attr, { max: n })
      : undefined
  }

export const minNum =
  (n: number, attr = '', override?: string): SyncValidator =>
  (v) => {
    if (isEmpty(v)) return undefined
    const num = toNumber(v)
    return Number.isFinite(num) && num < n
      ? fail('minNum', override ?? getStrings().minNum, attr, { min: n })
      : undefined
  }

export const maxNum =
  (n: number, attr = '', override?: string): SyncValidator =>
  (v) => {
    if (isEmpty(v)) return undefined
    const num = toNumber(v)
    return Number.isFinite(num) && num > n
      ? fail('maxNum', override ?? getStrings().maxNum, attr, { max: n })
      : undefined
  }

export type DateParser = (value: unknown) => Date | number | null | undefined

export interface DateRuleOptions {
  parse?: DateParser
  format?: (bound: unknown) => string
}

const ISO_DATE =
  /^(\d{4})-(\d{2})-(\d{2})(T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})?)?$/

// Date rolls '2026-02-30' over into March; such a day is not a date here.
const isCalendarDay = (year: number, month: number, day: number): boolean => {
  const calendar = new Date(0)
  calendar.setUTCFullYear(year, month, day)
  return calendar.getUTCMonth() === month && calendar.getUTCDate() === day
}

// setFullYear, not the Date constructor: the constructor moves years 0-99 into the 1900s.
// The day is set on a local noon: a time of day near midnight can be an hour that a clock
// change skips on that day, and the Date then slips into the next day.
const localMidnight = (year: number, month: number, day: number): number => {
  const date = new Date(2000, 0, 1, 12)
  date.setFullYear(year, month, day)
  date.setHours(0, 0, 0, 0)
  return date.getTime()
}

interface IsoDate {
  year: number
  month: number
  day: number
  dateOnly: boolean
}

const readIsoDate = (text: string): IsoDate | undefined => {
  const parts = ISO_DATE.exec(text)
  if (!parts) return undefined
  const [year, month, day] = [Number(parts[1]), Number(parts[2]) - 1, Number(parts[3])]
  return isCalendarDay(year, month, day) ? { year, month, day, dateOnly: parts[4] === undefined } : undefined
}

// Date.parse reads date-only text as UTC midnight, while a date picker gives a
// local Date: the same day would then differ by the timezone offset. Date-only
// text is local midnight here, like a date-time without an offset.
const parseIsoDate = (text: string): number => {
  const iso = readIsoDate(text)
  if (!iso) return NaN
  return iso.dateOnly ? localMidnight(iso.year, iso.month, iso.day) : Date.parse(text)
}

// A date-only bound names its whole local day, which ends where the next day
// starts. A bound that carries a time is one instant and has no such day.
const dayAfterDateOnly = (bound: unknown): number | undefined => {
  const iso = typeof bound === 'string' ? readIsoDate(bound) : undefined
  return iso?.dateOnly ? localMidnight(iso.year, iso.month, iso.day + 1) : undefined
}

// No date library: Date, epoch milliseconds, ISO 8601 text and any object
// whose valueOf() is epoch milliseconds (dayjs, moment, luxon).
const parseDate: DateParser = (value) => {
  if (typeof value === 'number') return value
  if (typeof value === 'string') return parseIsoDate(value)
  if (typeof value !== 'object' || value === null) return NaN
  const time: unknown = value.valueOf()
  return typeof time === 'number' ? time : NaN
}

const toTime = (parsed: Date | number | null | undefined): number =>
  parsed instanceof Date ? parsed.getTime() : parsed ?? NaN

const describeBound = (bound: unknown): string =>
  bound instanceof Date ? bound.toISOString() : String(bound)

const dateRule =
  (
    key: 'minDate' | 'maxDate',
    param: 'min' | 'max',
    outOfRange: (value: number, limit: number, dayAfterLimit: number | undefined) => boolean,
  ) =>
  (bound: unknown, attr = '', override?: string, options: DateRuleOptions = {}): SyncValidator =>
  (v) => {
    if (isEmpty(v)) return undefined
    const parse = options.parse ?? parseDate
    const current: unknown = typeof bound === 'function' ? bound() : bound
    const value = toTime(parse(v))
    const limit = toTime(parse(current))
    if (!Number.isFinite(value) || !Number.isFinite(limit)) return undefined
    const dayAfterLimit = options.parse ? undefined : dayAfterDateOnly(current)
    if (!outOfRange(value, limit, dayAfterLimit)) return undefined
    const format = options.format ?? describeBound
    return fail(key, override ?? getStrings()[key], attr, { [param]: format(current) })
  }

/**
 * `min` / `max` is anything the parser reads, or a getter of it that is
 * called on every validation (a range between two fields). Values and bounds
 * that are not dates pass. A date-only bound ('2026-03-10') is the whole local
 * day, a bound with a time is one instant.
 */
export const minDate = dateRule('minDate', 'min', (value, limit) => value < limit)

export const maxDate = dateRule('maxDate', 'max', (value, limit, dayAfterLimit) =>
  dayAfterLimit === undefined ? value > limit : value >= dayAfterLimit,
)

export const pattern = (re: RegExp, attr = '', override?: string): SyncValidator => {
  const matcher = new RegExp(re)
  return (v) => {
    if (isEmpty(v)) return undefined
    matcher.lastIndex = 0
    return typeof v === 'string' && !matcher.test(v)
      ? fail('pattern', override ?? getStrings().pattern, attr)
      : undefined
  }
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export const email =
  (attr = '', override?: string): SyncValidator =>
  (v) => {
    if (isEmpty(v)) return undefined
    return typeof v === 'string' && !EMAIL_RE.test(v)
      ? fail('email', override ?? getStrings().email, attr)
      : undefined
  }

const isHttpUrl = (v: string): boolean => {
  try {
    const { protocol } = new URL(v)
    return protocol === 'http:' || protocol === 'https:'
  } catch {
    return false
  }
}

export const url =
  (attr = '', override?: string): SyncValidator =>
  (v) => {
    if (isEmpty(v)) return undefined
    if (typeof v !== 'string') return undefined
    return isHttpUrl(v) ? undefined : fail('url', override ?? getStrings().url, attr)
  }

export const integer =
  (attr = '', override?: string): SyncValidator =>
  (v) => {
    if (isEmpty(v)) return undefined
    const num = toNumber(v)
    if (!Number.isFinite(num)) return undefined
    return Number.isInteger(num)
      ? undefined
      : fail('integer', override ?? getStrings().integer, attr)
  }

export const numeric =
  (attr = '', override?: string): SyncValidator =>
  (v) => {
    if (isEmpty(v)) return undefined
    const isNumber = (typeof v === 'number' || typeof v === 'string') && Number.isFinite(toNumber(v))
    return isNumber ? undefined : fail('numeric', override ?? getStrings().numeric, attr)
  }

export const between =
  (min: number, max: number, attr = '', override?: string): SyncValidator =>
  (v) => {
    if (isEmpty(v)) return undefined
    const num = toNumber(v)
    if (!Number.isFinite(num)) return undefined
    return num < min || num > max
      ? fail('between', override ?? getStrings().between, attr, { min, max })
      : undefined
  }

export const lengthBetween =
  (min: number, max: number, attr = '', override?: string): SyncValidator =>
  (v) => {
    if (isEmpty(v)) return undefined
    if (typeof v !== 'string') return undefined
    return v.length < min || v.length > max
      ? fail('lengthBetween', override ?? getStrings().lengthBetween, attr, { min, max })
      : undefined
  }

export const oneOf =
  <T>(allowed: readonly T[], attr = '', override?: string): SyncValidator =>
  (v) => {
    if (isEmpty(v)) return undefined
    return allowed.includes(v as T)
      ? undefined
      : fail('oneOf', override ?? getStrings().oneOf, attr, { values: allowed.join(', ') })
  }

/**
 * Cross-field equality. `other` may be a plain value or a Vue-ref-like
 * `{ value: unknown }` — same duck-typed pattern as `uniqueIn`.
 */
export const sameAs =
  (other: unknown, attr = '', override?: string): SyncValidator =>
  (v) => {
    if (isEmpty(v)) return undefined
    const target =
      other != null && typeof other === 'object' && 'value' in (other as Record<string, unknown>)
        ? (other as { value: unknown }).value
        : other
    return v === target ? undefined : fail('sameAs', override ?? getStrings().sameAs, attr)
  }

/**
 * Conditionally apply `required`. Predicate is called on every validation;
 * when it returns truthy, blank values fail. Use a closure to read other
 * field values without coupling to Vue.
 */
export const requiredIf =
  (predicate: () => unknown, attr = '', override?: string): SyncValidator =>
  (v) => {
    if (!predicate()) return undefined
    return isBlank(v) ? fail('requiredIf', override ?? getStrings().required, attr) : undefined
  }

const UUID_RE =
  /^(?:[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}|0{8}-0{4}-0{4}-0{4}-0{12}|f{8}-f{4}-f{4}-f{4}-f{12})$/i

export const uuid =
  (attr = '', override?: string): SyncValidator =>
  (v) => {
    if (isEmpty(v)) return undefined
    if (typeof v !== 'string') return undefined
    return UUID_RE.test(v) ? undefined : fail('uuid', override ?? getStrings().uuid, attr)
  }

/**
 * Sibling-uniqueness validator for nested rows.
 * `siblings` may be a Vue ref ({ value: T[] }), a reactive array, or a plain
 * array — the helper unwraps `.value` if present.
 *
 * Compares `s[key]` of every sibling at index !== currentIndex against the
 * current value (strict equality) and emits a collision error. Empty values
 * are skipped like in every other rule.
 */
export const uniqueIn =
  <T extends Record<string, unknown>>(
    siblings: { value: T[] } | T[],
    currentIndex: number,
    key: keyof T,
    override?: string,
  ): SyncValidator =>
  (value) => {
    if (isEmpty(value)) return undefined
    const arr = Array.isArray(siblings) ? siblings : (siblings as { value: T[] }).value
    if (!Array.isArray(arr)) return undefined
    const collision = arr.some((s, i) => i !== currentIndex && s != null && s[key] === value)
    return collision
      ? {
          message: interpolate(override ?? getStrings().unique, { value: String(value) }),
          key: 'unique',
        }
      : undefined
  }
