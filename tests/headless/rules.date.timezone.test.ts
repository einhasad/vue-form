import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import * as rules from '../../src/headless/rules'

const original = process.env.TZ

// January offsets in minutes (getTimezoneOffset sign): proves the zone switch took effect.
const zones = [
  { zone: 'America/Los_Angeles', januaryOffset: 480 },
  { zone: 'Pacific/Honolulu', januaryOffset: 600 },
  { zone: 'UTC', januaryOffset: 0 },
  { zone: 'Asia/Tokyo', januaryOffset: -540 },
  { zone: 'Pacific/Kiritimati', januaryOffset: -840 },
]

describe.each(zones)('minDate / maxDate in $zone', ({ zone, januaryOffset }) => {
  beforeAll(() => {
    process.env.TZ = zone
  })
  afterAll(() => {
    if (original === undefined) delete process.env.TZ
    else process.env.TZ = original
  })

  it('runs in that timezone', () => {
    expect(new Date(2026, 0, 15).getTimezoneOffset()).toBe(januaryOffset)
  })

  it('date-only text is local midnight: a local Date on the bound day is on the bound', () => {
    const localMidnight = new Date(2026, 10, 29)
    expect(rules.maxDate('2026-11-29')(localMidnight)).toBeUndefined()
    expect(rules.minDate('2026-11-29')(localMidnight)).toBeUndefined()
    expect(rules.maxDate(localMidnight)('2026-11-29')).toBeUndefined()
    expect(rules.minDate(localMidnight)('2026-11-29')).toBeUndefined()
    expect(rules.maxDate('2026-11-29')(localMidnight.getTime())).toBeUndefined()
    expect(rules.minDate('2026-11-29')(localMidnight.getTime())).toBeUndefined()
  })

  it('a date-only maxDate bound accepts the whole local day and rejects the next day from 00:00', () => {
    const v = rules.maxDate('2026-11-29')
    expect(v(new Date(2026, 10, 29, 9, 0))).toBeUndefined()
    expect(v(new Date(2026, 10, 29, 23, 59, 59, 999))).toBeUndefined()
    expect(v(new Date(2026, 10, 29, 23, 59, 59, 999).getTime())).toBeUndefined()
    expect(v(new Date(2026, 10, 30).getTime() - 0.5)).toBeUndefined()
    expect(v('2026-11-29T23:59')).toBeUndefined()
    expect(v(new Date(2026, 10, 28, 23, 59))).toBeUndefined()

    expect(v(new Date(2026, 10, 30, 0, 0, 0, 0))?.key).toBe('maxDate')
    expect(v(new Date(2026, 10, 30).getTime())?.key).toBe('maxDate')
    expect(v('2026-11-30T00:00')?.key).toBe('maxDate')
  })

  it('a date-only minDate bound accepts the local day from 00:00 and rejects the day before', () => {
    const v = rules.minDate('2026-11-29')
    expect(v(new Date(2026, 10, 29, 0, 0, 0, 0))).toBeUndefined()
    expect(v(new Date(2026, 10, 29, 23, 59))).toBeUndefined()
    expect(v('2026-11-29T00:00')).toBeUndefined()
    expect(v(new Date(2026, 10, 28, 23, 59, 59, 999))?.key).toBe('minDate')
    expect(v('2026-11-28T23:59')?.key).toBe('minDate')
  })

  // Day parts, not Date objects: a Date built while the file loads would use the timezone of that moment.
  it.each([
    { bound: '2026-12-31', day: [2026, 11, 31], nextDay: [2027, 0, 1] },
    { bound: '2026-02-28', day: [2026, 1, 28], nextDay: [2026, 2, 1] },
    { bound: '2024-02-29', day: [2024, 1, 29], nextDay: [2024, 2, 1] },
    { bound: '2026-03-08', day: [2026, 2, 8], nextDay: [2026, 2, 9] },
    { bound: '2026-11-01', day: [2026, 10, 1], nextDay: [2026, 10, 2] },
  ] as const)('the day of maxDate($bound) ends where the next local day starts', ({ bound, day, nextDay }) => {
    expect(rules.maxDate(bound)(new Date(day[0], day[1], day[2], 23, 59, 59, 999))).toBeUndefined()
    expect(rules.maxDate(bound)(new Date(nextDay[0], nextDay[1], nextDay[2]))?.key).toBe('maxDate')
  })

  it('a getter that returns date-only text is a whole-day bound too', () => {
    const end = { day: '2026-11-29' }
    const v = rules.maxDate(() => end.day)
    expect(v(new Date(2026, 10, 29, 18, 0))).toBeUndefined()
    end.day = '2026-11-28'
    expect(v(new Date(2026, 10, 29, 18, 0))?.key).toBe('maxDate')
  })

  it('two date-only texts compare by calendar day', () => {
    expect(rules.minDate('2026-11-29')('2026-11-29')).toBeUndefined()
    expect(rules.maxDate('2026-11-29')('2026-11-29')).toBeUndefined()
    expect(rules.minDate('2026-11-29')('2026-11-28')?.key).toBe('minDate')
    expect(rules.maxDate('2026-11-29')('2026-11-30')?.key).toBe('maxDate')
  })

  it('a bound that carries a time is one instant, compared to the millisecond', () => {
    const midnight = new Date(2026, 10, 29)
    const justAfter = new Date(2026, 10, 29, 0, 0, 0, 1)
    const justBefore = new Date(2026, 10, 28, 23, 59, 59, 999)
    for (const bound of [midnight, midnight.getTime(), '2026-11-29T00:00', () => midnight, () => '2026-11-29T00:00:00.000']) {
      expect(rules.maxDate(bound)(midnight), `max ${String(bound)}`).toBeUndefined()
      expect(rules.maxDate(bound)(justAfter)?.key, `max ${String(bound)}`).toBe('maxDate')
      expect(rules.minDate(bound)(midnight), `min ${String(bound)}`).toBeUndefined()
      expect(rules.minDate(bound)(justBefore)?.key, `min ${String(bound)}`).toBe('minDate')
    }
  })

  it('a date-only value is local midnight of its day against a bound with a time', () => {
    expect(rules.maxDate('2026-11-29T00:00')('2026-11-29')).toBeUndefined()
    expect(rules.minDate('2026-11-29T00:00')('2026-11-29')).toBeUndefined()
    expect(rules.minDate('2026-11-29T00:01')('2026-11-29')?.key).toBe('minDate')
    expect(rules.maxDate(new Date(2026, 10, 28, 23, 59))('2026-11-29')?.key).toBe('maxDate')
  })

  it('with options.parse the parser decides: a date-only bound is the instant it returns', () => {
    const utc = { parse: (value: unknown) => (typeof value === 'string' ? Date.parse(value) : (value as number)) }
    const utcMidnight = Date.UTC(2026, 10, 29)
    expect(rules.maxDate('2026-11-29', '', undefined, utc)(utcMidnight)).toBeUndefined()
    expect(rules.maxDate('2026-11-29', '', undefined, utc)(utcMidnight + 1)?.key).toBe('maxDate')
  })

  it('text with Z or an offset stays that instant', () => {
    const utcMidnight = Date.UTC(2026, 10, 29)
    expect(rules.minDate('2026-11-29T00:00:00Z')(utcMidnight)).toBeUndefined()
    expect(rules.maxDate('2026-11-29T00:00:00Z')(utcMidnight)).toBeUndefined()
    expect(rules.minDate('2026-11-29T02:00:00+02:00')(utcMidnight - 1)?.key).toBe('minDate')
    expect(rules.maxDate('2026-11-29T02:00:00+02:00')(utcMidnight + 1)?.key).toBe('maxDate')
  })

  it('years below 100 are not moved into the 1900s', () => {
    expect(rules.minDate('1900-01-01')('0099-12-31')?.key).toBe('minDate')
    expect(rules.maxDate('0100-01-01')('0099-12-31')).toBeUndefined()
    expect(rules.minDate('0000-02-29')('0000-02-28')?.key).toBe('minDate')
  })

  it.each(['2026-02-30', '2026-02-30T10:00', '2026-13-01', '2026-00-10', '2026-04-31', '2026-01-00'])(
    '%s is not a date and passes',
    (text) => {
      expect(rules.maxDate('2000-01-01')(text)).toBeUndefined()
      expect(rules.minDate('2100-01-01')(text)).toBeUndefined()
    },
  )
})
