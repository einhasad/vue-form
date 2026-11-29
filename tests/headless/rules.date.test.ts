import { describe, it, expect, afterEach } from 'vitest'
import * as rules from '../../src/headless/rules'
import { resetStrings, setStrings } from '../../src/headless/strings'

afterEach(() => resetStrings())

const cases = (values: unknown[]) => values.map((value) => ({ value }))

const dayjsLike = (iso: string) => ({ valueOf: () => Date.parse(iso), toString: () => `dayjs(${iso})` })

describe('minDate / maxDate', () => {
  it('minDate fails for a date before the bound and passes on the bound and after it', () => {
    const v = rules.minDate('2026-03-10', 'Start')
    expect(v('2026-03-09')).toEqual({ message: 'Start must be no earlier than 2026-03-10', key: 'minDate' })
    expect(v('2026-03-10')).toBeUndefined()
    expect(v('2026-03-11')).toBeUndefined()
  })

  it('maxDate fails for a date after the bound and passes on the bound and before it', () => {
    const v = rules.maxDate('2026-03-10', 'End')
    expect(v('2026-03-11')).toEqual({ message: 'End must be no later than 2026-03-10', key: 'maxDate' })
    expect(v('2026-03-10')).toBeUndefined()
    expect(v('2026-03-09')).toBeUndefined()
  })

  it.each(cases(['', null, undefined, []]))('skips the empty value $value', ({ value }) => {
    expect(rules.minDate('2026-03-10')(value)).toBeUndefined()
    expect(rules.maxDate('2026-03-10')(value)).toBeUndefined()
  })

  it('reads ISO dates and date-times, Date objects, epoch milliseconds and objects with a numeric valueOf()', () => {
    const v = rules.minDate('2026-03-10T12:00:00Z')
    const early = '2026-03-10T11:59:59Z'
    const late = '2026-03-10T12:00:01.500+00:00'
    expect(v(early)?.key).toBe('minDate')
    expect(v(late)).toBeUndefined()
    expect(v(new Date(early))?.key).toBe('minDate')
    expect(v(new Date(late))).toBeUndefined()
    expect(v(Date.parse(early))?.key).toBe('minDate')
    expect(v(Date.parse(late))).toBeUndefined()
    expect(v(dayjsLike(early))?.key).toBe('minDate')
    expect(v(dayjsLike(late))).toBeUndefined()
  })

  it('reads a date-time without an offset as local time, like Date does', () => {
    const local = new Date(2026, 2, 10, 12, 0)
    const v = rules.maxDate(local)
    expect(v('2026-03-10T12:00')).toBeUndefined()
    expect(v('2026-03-10T12:01')?.key).toBe('maxDate')
  })

  it('the bound may be a Date, a number or a date-like object too', () => {
    expect(rules.maxDate(new Date('2026-03-10T00:00:00Z'))('2026-03-11')?.key).toBe('maxDate')
    expect(rules.maxDate(Date.parse('2026-03-10'))('2026-03-11')?.key).toBe('maxDate')
    expect(rules.maxDate(dayjsLike('2026-03-10'))('2026-03-11')?.key).toBe('maxDate')
  })

  it.each(cases([
    'abc',
    '10.03.2026',
    '03/10/2026',
    '2026-3-1',
    '2026-02-30',
    '2026-13-01',
    '2026-03-10T25:00',
    '1772409600000',
    Number.NaN,
    Number.POSITIVE_INFINITY,
    new Date('nope'),
    true,
    {},
    ['2020-01-01'],
    { valueOf: () => 'text' },
  ]))('passes on $value, which the default parser does not read as a date', ({ value }) => {
    expect(rules.minDate('2030-01-01')(value)).toBeUndefined()
    expect(rules.maxDate('2000-01-01')(value)).toBeUndefined()
  })

  it.each(cases(['', null, undefined, 'soon', new Date('nope')]))('passes when the bound $value is not a date', ({ value }) => {
    expect(rules.minDate(value)('2000-01-01')).toBeUndefined()
    expect(rules.maxDate(value)('2999-01-01')).toBeUndefined()
  })

  it('a getter bound is read at each validation, for a range between two fields', () => {
    const range = { start: '' as string, end: '2026-03-05' }
    const endAfterStart = rules.minDate(() => range.start, 'End')
    expect(endAfterStart(range.end)).toBeUndefined()
    range.start = '2026-03-10'
    expect(endAfterStart(range.end)?.message).toBe('End must be no earlier than 2026-03-10')
    range.start = '2026-03-01'
    expect(endAfterStart(range.end)).toBeUndefined()
  })

  it('uses the fallback attribute name, the override template and setStrings', () => {
    expect(rules.minDate('2026-03-10')('2026-01-01')?.message).toBe('This field must be no earlier than 2026-03-10')
    expect(rules.maxDate('2026-03-10', 'End', 'Pick {max} or earlier')('2026-12-01')?.message).toBe(
      'Pick 2026-03-10 or earlier',
    )
    setStrings({ minDate: '{attr}: nicht vor {min}', maxDate: '{attr}: nicht nach {max}' })
    expect(rules.minDate('2026-03-10', 'Start')('2026-01-01')?.message).toBe('Start: nicht vor 2026-03-10')
    expect(rules.maxDate('2026-03-10', 'Ende')('2026-12-01')?.message).toBe('Ende: nicht nach 2026-03-10')
  })

  it('puts a string bound into the message as given, a Date as ISO text, anything else through String()', () => {
    expect(rules.minDate('2026-03-10T08:00:00Z', 'Start')('2026-01-01')?.message).toBe(
      'Start must be no earlier than 2026-03-10T08:00:00Z',
    )
    expect(rules.minDate(new Date('2026-03-10T08:00:00Z'), 'Start')('2026-01-01')?.message).toBe(
      'Start must be no earlier than 2026-03-10T08:00:00.000Z',
    )
    expect(rules.maxDate(dayjsLike('2026-03-10'), 'End')('2026-12-01')?.message).toBe(
      'End must be no later than dayjs(2026-03-10)',
    )
  })

  it('options.format words the bound in the message', () => {
    const format = (bound: unknown) => new Date(String(bound)).toLocaleDateString('en-GB', { timeZone: 'UTC' })
    expect(rules.minDate('2026-03-10', 'Start', undefined, { format })('2026-01-01')?.message).toBe(
      'Start must be no earlier than 10/03/2026',
    )
    expect(rules.maxDate(() => '2026-03-10', 'End', undefined, { format })('2026-12-01')?.message).toBe(
      'End must be no later than 10/03/2026',
    )
  })

  describe('options.parse', () => {
    const dayMonthYear = (value: unknown): Date | undefined => {
      const match = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(String(value))
      return match ? new Date(Date.UTC(Number(match[3]), Number(match[2]) - 1, Number(match[1]))) : undefined
    }

    it('reads the value and the bound with the injected parser', () => {
      const v = rules.minDate('10.03.2026', 'Start', undefined, { parse: dayMonthYear })
      expect(v('09.03.2026')?.message).toBe('Start must be no earlier than 10.03.2026')
      expect(v('10.03.2026')).toBeUndefined()
      expect(v('01.04.2026')).toBeUndefined()
      expect(rules.maxDate('10.03.2026', 'End', undefined, { parse: dayMonthYear })('11.03.2026')?.key).toBe('maxDate')
    })

    it('what the parser does not read passes, also a format the default parser knows', () => {
      const v = rules.minDate('10.03.2026', 'Start', undefined, { parse: dayMonthYear })
      expect(v('2020-01-01')).toBeUndefined()
      expect(v('soon')).toBeUndefined()
    })

    it('a parser may return a Date, epoch milliseconds, null or undefined', () => {
      const byReturn = (returned: Date | number | null | undefined) =>
        rules.maxDate(0, 'End', undefined, { parse: (value) => (value === 0 ? 0 : returned) })('x')
      expect(byReturn(new Date(1))?.key).toBe('maxDate')
      expect(byReturn(1)?.key).toBe('maxDate')
      expect(byReturn(null)).toBeUndefined()
      expect(byReturn(undefined)).toBeUndefined()
      expect(byReturn(new Date('nope'))).toBeUndefined()
    })
  })
})
