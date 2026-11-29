import { describe, it, expect } from 'vitest'
import { Form } from '../../src/headless/Form'
import { Field } from '../../src/headless/Field'

function formWith(...attributes: string[]) {
  const form = new Form()
  const fields = attributes.map((attribute) => new Field(attribute, [], ''))
  for (const field of fields) form.register(field)
  return { form, fields }
}

describe('Form.applyErrors', () => {
  it('sets the error on the field with that attribute and returns nothing unmatched', () => {
    const { form, fields } = formWith('name', 'email')
    const unmatched = form.applyErrors([{ attribute: 'email', message: 'Email is taken' }])
    expect(unmatched).toEqual([])
    expect(fields[1].errors).toEqual([{ message: 'Email is taken' }])
    expect(fields[0].errors).toEqual([])
  })

  it('sets the error on every field registered under that attribute', () => {
    const { form, fields } = formWith('address', 'address', 'name')
    form.applyErrors([{ attribute: 'address', message: 'Address is incomplete' }])
    expect(fields[0].errors).toEqual([{ message: 'Address is incomplete' }])
    expect(fields[1].errors).toEqual([{ message: 'Address is incomplete' }])
    expect(fields[2].errors).toEqual([])
  })

  it('returns the unmatched entries unchanged, in list order', () => {
    const { form } = formWith('name')
    const list = [
      { attribute: 'ghost', message: 'No such field' },
      { attribute: 'name', message: 'Name is taken' },
      { attribute: 'other', message: 'Also unknown' },
    ]
    expect(form.applyErrors(list)).toEqual([list[0], list[2]])
  })

  it('collects several messages for one attribute on the field', () => {
    const { form, fields } = formWith('password')
    form.applyErrors([
      { attribute: 'password', message: 'Too short' },
      { attribute: 'password', message: 'Needs a digit' },
    ])
    expect(fields[0].errors).toEqual([{ message: 'Too short' }, { message: 'Needs a digit' }])
  })

  it('keeps extra error properties and drops only the attribute', () => {
    const { form, fields } = formWith('email')
    const list = [{ attribute: 'email', message: 'Email is taken', key: 'unique', code: 1060 }]
    form.applyErrors(list)
    expect(fields[0].errors).toEqual([{ message: 'Email is taken', key: 'unique', code: 1060 }])
  })

  it('replaces the errors of matched fields and leaves the other fields alone', () => {
    const { form, fields } = formWith('name', 'email')
    fields[0].setErrors([{ message: 'old name error' }])
    fields[1].setErrors([{ message: 'old email error' }])
    form.applyErrors([{ attribute: 'name', message: 'new name error' }])
    expect(fields[0].errors).toEqual([{ message: 'new name error' }])
    expect(fields[1].errors).toEqual([{ message: 'old email error' }])
  })

  it('the errors live like server errors: kept through validation until the value changes', () => {
    const { form, fields } = formWith('email')
    form.applyErrors([{ attribute: 'email', message: 'Email is taken' }])
    expect(form.validateAll()).toBe(false)
    fields[0].value = 'other@example.com'
    expect(form.validateAll()).toBe(true)
  })

  it('normalize is applied to the error attribute and to each field attribute before comparing', () => {
    const { form, fields } = formWith('parts-0-partNumberId', 'Name')
    const normalize = (attribute: string) =>
      attribute.toLowerCase().replace(/\[(\d+)\]/g, '-$1').replace(/\./g, '-')
    const unmatched = form.applyErrors(
      [
        { attribute: 'Parts[0].partNumberId', message: 'Part is discontinued' },
        { attribute: 'name', message: 'Name is taken' },
        { attribute: 'Parts[1].partNumberId', message: 'Row is gone' },
      ],
      { normalize },
    )
    expect(fields[0].errors).toEqual([{ message: 'Part is discontinued' }])
    expect(fields[1].errors).toEqual([{ message: 'Name is taken' }])
    expect(unmatched).toEqual([{ attribute: 'Parts[1].partNumberId', message: 'Row is gone' }])
  })

  it('without normalize the comparison is exact', () => {
    const { form, fields } = formWith('Name')
    expect(form.applyErrors([{ attribute: 'name', message: 'x' }])).toHaveLength(1)
    expect(fields[0].errors).toEqual([])
  })

  it('a field registered without an attribute never matches: an entry with an empty attribute comes back unmatched', () => {
    const { form, fields } = formWith('', 'name', '')
    const list = [
      { attribute: '', message: 'Request is invalid' },
      { attribute: 'name', message: 'Name is taken' },
    ]
    expect(form.applyErrors(list)).toEqual([list[0]])
    expect(fields[0].errors).toEqual([])
    expect(fields[2].errors).toEqual([])
    expect(fields[1].errors).toEqual([{ message: 'Name is taken' }])
  })

  it('a field without an attribute does not match an entry that normalize turns into an empty attribute', () => {
    const { form, fields } = formWith('')
    const list = [{ attribute: 'data.', message: 'Request is invalid' }]
    expect(form.applyErrors(list, { normalize: (attribute) => attribute.replace(/^data\./, '') })).toEqual(list)
    expect(fields[0].errors).toEqual([])
  })

  it('an empty list changes nothing', () => {
    const { form, fields } = formWith('name')
    fields[0].setErrors([{ message: 'kept' }])
    expect(form.applyErrors([])).toEqual([])
    expect(fields[0].errors).toEqual([{ message: 'kept' }])
  })
})
