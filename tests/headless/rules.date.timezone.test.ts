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

  it('a date-only bound is the first millisecond of that local day', () => {
    expect(rules.minDate('2026-11-29')(new Date(2026, 10, 28, 23, 59, 59, 999))?.key).toBe('minDate')
    expect(rules.maxDate('2026-11-29')(new Date(2026, 10, 29, 0, 0, 0, 1))?.key).toBe('maxDate')
    expect(rules.minDate('2026-11-29')(new Date(2026, 10, 29, 23, 59))).toBeUndefined()
    expect(rules.maxDate('2026-11-29')(new Date(2026, 10, 28, 23, 59))).toBeUndefined()
  })

  it('two date-only texts compare by calendar day', () => {
    expect(rules.minDate('2026-11-29')('2026-11-29')).toBeUndefined()
    expect(rules.maxDate('2026-11-29')('2026-11-29')).toBeUndefined()
    expect(rules.minDate('2026-11-29')('2026-11-28')?.key).toBe('minDate')
    expect(rules.maxDate('2026-11-29')('2026-11-30')?.key).toBe('maxDate')
  })

  it('date-only text equals the same day at 00:00 written without an offset', () => {
    expect(rules.minDate('2026-11-29')('2026-11-29T00:00')).toBeUndefined()
    expect(rules.maxDate('2026-11-29')('2026-11-29T00:00')).toBeUndefined()
    expect(rules.maxDate('2026-11-29')('2026-11-29T00:01')?.key).toBe('maxDate')
    expect(rules.minDate('2026-11-29T00:01')('2026-11-29')?.key).toBe('minDate')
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
