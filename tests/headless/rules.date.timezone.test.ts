import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import * as rules from '../../src/headless/rules'

const original = process.env.TZ

// Offsets in minutes (getTimezoneOffset sign) on January 15 and April 10, 2026: they prove the
// zone switch took effect. Two dates, because in January Cairo equals every other UTC+2 zone.
const zones = [
  { zone: 'America/Los_Angeles', januaryOffset: 480, aprilOffset: 420 },
  { zone: 'Pacific/Honolulu', januaryOffset: 600, aprilOffset: 600 },
  { zone: 'UTC', januaryOffset: 0, aprilOffset: 0 },
  { zone: 'Asia/Tokyo', januaryOffset: -540, aprilOffset: -540 },
  { zone: 'Pacific/Kiritimati', januaryOffset: -840, aprilOffset: -840 },
  // The clock changes at midnight here: on the day summer time starts there is no 00:00.
  { zone: 'America/Havana', januaryOffset: 300, aprilOffset: 240 },
  { zone: 'Africa/Cairo', januaryOffset: -120, aprilOffset: -120 },
  // Midnight changes too, and from 1931 to 1946 summer time started at 23:00: that hour did not exist.
  { zone: 'Atlantic/Azores', januaryOffset: 60, aprilOffset: 0 },
]

type DayParts = [year: number, monthIndex: number, date: number]

const pad = (part: number) => String(part).padStart(2, '0')
const dateOnly = ([year, monthIndex, date]: DayParts) => `${year}-${pad(monthIndex + 1)}-${pad(date)}`
const dayParts = (bound: string): DayParts => {
  const [year, month, date] = bound.split('-').map(Number)
  return [year, month - 1, date]
}

// The days next to every change of the UTC offset in this timezone, found by probing each local noon.
function daysAroundClockChanges(fromYear: number, toYear: number): DayParts[] {
  const days: DayParts[] = []
  const noon = new Date(fromYear, 0, 1, 12)
  let offset = noon.getTimezoneOffset()
  while (noon.getFullYear() <= toYear) {
    noon.setDate(noon.getDate() + 1)
    if (noon.getTimezoneOffset() === offset) continue
    offset = noon.getTimezoneOffset()
    for (const shift of [-2, -1, 0, 1]) {
      const near = new Date(noon.getFullYear(), noon.getMonth(), noon.getDate() + shift, 12)
      days.push([near.getFullYear(), near.getMonth(), near.getDate()])
    }
  }
  return days
}

// The oracle is the Date constructor: the first instant of a local day and of the day after it.
function expectBoundToCoverItsLocalDay(day: DayParts): void {
  const bound = dateOnly(day)
  const [year, monthIndex, date] = day
  const firstMoment = new Date(year, monthIndex, date).getTime()
  const nextDay = new Date(year, monthIndex, date + 1).getTime()
  expect(rules.minDate(bound)(firstMoment), `${bound}: first moment >= bound`).toBeUndefined()
  expect(rules.minDate(bound)(firstMoment - 1)?.key, `${bound}: the moment before the day < bound`).toBe('minDate')
  expect(rules.maxDate(bound)(firstMoment), `${bound}: first moment <= bound`).toBeUndefined()
  expect(rules.maxDate(bound)(nextDay - 1), `${bound}: last moment <= bound`).toBeUndefined()
  expect(rules.maxDate(bound)(nextDay)?.key, `${bound}: next day > bound`).toBe('maxDate')
}

describe.each(zones)('minDate / maxDate in $zone', ({ zone, januaryOffset, aprilOffset }) => {
  beforeAll(() => {
    process.env.TZ = zone
  })
  afterAll(() => {
    if (original === undefined) delete process.env.TZ
    else process.env.TZ = original
  })

  it('runs in that timezone', () => {
    expect(new Date(2026, 0, 15).getTimezoneOffset()).toBe(januaryOffset)
    expect(new Date(2026, 3, 10).getTimezoneOffset()).toBe(aprilOffset)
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

  // Day texts, not Date objects: a Date built while the file loads would use the timezone of that moment.
  it.each([
    { bound: '2026-12-31', why: 'year end' },
    { bound: '2026-02-28', why: 'month end' },
    { bound: '2024-02-29', why: 'leap day' },
    { bound: '2026-03-07', why: 'the next day has no 00:00 in Havana' },
    { bound: '2026-03-08', why: 'clock change in the USA, no 00:00 in Havana' },
    { bound: '2026-10-31', why: 'the next day has two 00:00 in Havana' },
    { bound: '2026-11-01', why: 'clock change in the USA, two 00:00 in Havana' },
    { bound: '2026-04-23', why: 'the next day has no 00:00 in Cairo' },
    { bound: '2026-04-24', why: 'no 00:00 in Cairo' },
    { bound: '2026-10-29', why: '25 hours in Cairo, 23:00 comes twice' },
    { bound: '2026-10-30', why: 'the day after the clock change in Cairo' },
    { bound: '2026-03-29', why: 'no 00:00 in the Azores' },
    { bound: '1931-04-17', why: 'the next day has no 23:00 in the Azores' },
    { bound: '1931-04-18', why: 'no 23:00 in the Azores' },
  ])('a bound of $bound covers that local day from its first to its last millisecond ($why)', ({ bound }) => {
    const [year, monthIndex, date] = dayParts(bound)
    expectBoundToCoverItsLocalDay([year, monthIndex, date])

    // Where a clock change skips 23:00, the Date for 23:59 of that day is already the next day.
    const lateEvening = new Date(year, monthIndex, date, 23, 59, 59, 999)
    const lateEveningExists = lateEvening.getDate() === date
    expect(rules.maxDate(bound)(lateEvening)?.key).toBe(lateEveningExists ? undefined : 'maxDate')
    expect(rules.minDate(bound)(new Date(year, monthIndex, date - 1, 23, 59, 59, 999))?.key).toBe('minDate')
  })

  it('around every clock change this timezone had or plans, a date-only bound covers exactly its local day', () => {
    for (const day of daysAroundClockChanges(1900, 2040)) expectBoundToCoverItsLocalDay(day)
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
