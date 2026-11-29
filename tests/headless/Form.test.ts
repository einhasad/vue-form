import { describe, it, expect } from 'vitest'
import { Form } from '../../src/headless/Form'
import { Field } from '../../src/headless/Field'
import type { FieldHandle, Validator } from '../../src/headless/types'

describe('Form', () => {
  it('register / unregister updates getFields', () => {
    const form = new Form()
    const a = new Field('a')
    const b = new Field('b')
    form.register(a)
    form.register(b)
    expect(form.getFields()).toEqual([a, b])
    form.unregister(a)
    expect(form.getFields()).toEqual([b])
  })

  it('getField looks up by attribute', () => {
    const form = new Form()
    const a = new Field('a')
    form.register(a)
    expect(form.getField('a')).toBe(a)
    expect(form.getField('zzz')).toBeUndefined()
  })

  it('validateAll returns false when any field has errors and runs every field', () => {
    const form = new Form()
    const a = new Field('a', [() => ({ message: 'a-bad' })])
    const b = new Field('b', [])
    form.register(a)
    form.register(b)
    expect(form.validateAll()).toBe(false)
    expect(a.errors).toEqual([{ message: 'a-bad' }])
    expect(b.errors).toEqual([])
  })

  it('validateAll returns true when no field has errors', () => {
    const form = new Form()
    form.register(new Field('a', [() => undefined]))
    expect(form.validateAll()).toBe(true)
  })

  it('validateAll skips Promise-returning validators (sync path stays sync)', () => {
    const form = new Form()
    const f = new Field('a', [async () => ({ message: 'async-fail' })])
    form.register(f)
    expect(form.validateAll()).toBe(true)
    expect(f.errors).toEqual([])
  })

  it('validateAllAsync awaits Promise-returning validators', async () => {
    const form = new Form()
    const f = new Field('a', [async () => ({ message: 'async-fail' })])
    form.register(f)
    expect(await form.validateAllAsync()).toBe(false)
    expect(f.errors).toEqual([{ message: 'async-fail' }])
  })

  it('hasErrors reflects field state', () => {
    const form = new Form()
    const f = new Field('a')
    form.register(f)
    expect(form.hasErrors()).toBe(false)
    f.addError({ message: 'x' })
    expect(form.hasErrors()).toBe(true)
  })

  it('clearErrors empties every registered field', () => {
    const form = new Form()
    const a = new Field('a')
    const b = new Field('b')
    a.addError({ message: 'A' })
    b.addError({ message: 'B' })
    form.register(a)
    form.register(b)
    form.clearErrors()
    expect(a.errors).toEqual([])
    expect(b.errors).toEqual([])
  })

  it('setFieldValidators replaces validators on a registered field', () => {
    const form = new Form()
    const f = new Field('a', [() => ({ message: 'old' })])
    form.register(f)
    form.setFieldValidators('a', [() => ({ message: 'new' })])
    f.validate()
    expect(f.errors).toEqual([{ message: 'new' }])
  })

  it('addFieldValidator appends a validator to a registered field', () => {
    const form = new Form()
    const f = new Field('a', [() => ({ message: 'first' })])
    form.register(f)
    form.addFieldValidator('a', () => ({ message: 'second' }))
    f.validate()
    expect(f.errors).toEqual([{ message: 'first' }, { message: 'second' }])
  })

  it('setFieldValidators on unknown attribute is a no-op', () => {
    const form = new Form()
    expect(() => form.setFieldValidators('missing', [])).not.toThrow()
  })

  it('addFieldValidator on unknown attribute is a no-op', () => {
    const form = new Form()
    expect(() => form.addFieldValidator('missing', () => undefined)).not.toThrow()
  })

  describe('addFieldValidatorsByPattern', () => {
    it('applies pattern validators to fields registered after the pattern', () => {
      const form = new Form()
      form.addFieldValidatorsByPattern('parts.*.sku', [
        () => ({ message: 'sku-bad' }),
      ])
      const f = new Field('parts.0.sku')
      form.register(f)
      f.validate()
      expect(f.errors).toEqual([{ message: 'sku-bad' }])
    })

    it('applies pattern validators to fields registered before the pattern', () => {
      const form = new Form()
      const f = new Field('parts.0.sku')
      form.register(f)
      form.addFieldValidatorsByPattern('parts.*.sku', [
        () => ({ message: 'sku-bad' }),
      ])
      f.validate()
      expect(f.errors).toEqual([{ message: 'sku-bad' }])
    })

    it('only matches one dotted segment for *', () => {
      const form = new Form()
      form.addFieldValidatorsByPattern('parts.*.sku', [
        () => ({ message: 'matched' }),
      ])
      const shallow = new Field('parts.0.sku')
      const deeper = new Field('parts.0.attrs.sku')
      const sibling = new Field('skus.0.sku')
      form.register(shallow)
      form.register(deeper)
      form.register(sibling)
      shallow.validate(); deeper.validate(); sibling.validate()
      expect(shallow.errors).toHaveLength(1)
      expect(deeper.errors).toHaveLength(0)
      expect(sibling.errors).toHaveLength(0)
    })

    it('layers pattern validators on top of inline validators (additive)', () => {
      const form = new Form()
      const inline = (): undefined => undefined
      const f = new Field('parts.0.sku', [
        () => ({ message: 'inline' }),
        inline,
      ])
      form.register(f)
      form.addFieldValidatorsByPattern('parts.*.sku', [
        () => ({ message: 'pattern' }),
      ])
      f.validate()
      expect(f.errors).toEqual([{ message: 'inline' }, { message: 'pattern' }])
    })

    it('a field re-registering picks up the pattern once: unregister takes the pattern validators back', () => {
      const form = new Form()
      form.addFieldValidatorsByPattern('parts.*.sku', [
        () => ({ message: 'p' }),
      ])
      const f = new Field('parts.0.sku', [() => ({ message: 'inline' })])
      form.register(f)
      expect(f.validate()).toEqual([{ message: 'inline' }, { message: 'p' }])
      form.unregister(f)
      expect(f.validate()).toEqual([{ message: 'inline' }])
      form.register(f)
      expect(f.validate()).toEqual([{ message: 'inline' }, { message: 'p' }])
    })

    describe('registering a handle that is already registered', () => {
      function namedHandle(attribute: string): FieldHandle & { validators: Validator[] } {
        const validators: Validator[] = []
        return {
          attribute,
          errors: [],
          validators,
          validate: () => [],
          validateAsync: async () => [],
          setValidators: () => undefined,
          addValidator: (v) => {
            validators.push(v)
          },
          removeValidator: (v) => {
            validators.splice(validators.indexOf(v), 1)
          },
          setErrors: () => undefined,
          addError: () => undefined,
          clearErrors: () => undefined,
        }
      }

      it('keeps one entry at the same position', () => {
        const form = new Form()
        const a = namedHandle('a')
        const b = namedHandle('b')
        form.register(a)
        form.register(b)
        form.register(a)
        expect(form.getFields()).toEqual([a, b])
      })

      it('re-matches the patterns for the changed attribute', () => {
        const form = new Form()
        form.addFieldValidatorsByPattern('parts.*.sku', [() => ({ message: 'sku' })])
        form.addFieldValidatorsByPattern('parts.*.qty', [() => ({ message: 'qty' }), () => ({ message: 'qty-2' })])
        const h = namedHandle('parts.0.sku')
        form.register(h)
        expect(h.validators).toHaveLength(1)

        h.attribute = 'parts.0.qty'
        form.register(h)
        expect(h.validators.map((v) => v(''))).toEqual([{ message: 'qty' }, { message: 'qty-2' }])
        expect(form.getField('parts.0.qty')).toBe(h)
        expect(form.getField('parts.0.sku')).toBeUndefined()

        h.attribute = 'note'
        form.register(h)
        expect(h.validators).toEqual([])
      })

      it('a disposer still removes its validators from a handle whose attribute changed since', () => {
        const form = new Form()
        const dispose = form.addFieldValidatorsByPattern('parts.*.sku', [() => ({ message: 'sku' })])
        const h = namedHandle('parts.0.sku')
        form.register(h)
        h.attribute = 'note'
        dispose()
        expect(h.validators).toEqual([])
      })

      it('a pattern added later reaches the handle once and is taken back on unregister', () => {
        const form = new Form()
        const h = namedHandle('parts.0.sku')
        form.register(h)
        form.addFieldValidatorsByPattern('parts.*.sku', [() => ({ message: 'sku' })])
        form.register(h)
        expect(h.validators).toHaveLength(1)
        form.unregister(h)
        expect(h.validators).toEqual([])
      })
    })

    it('unregister of a handle that is not registered changes nothing', () => {
      const form = new Form()
      form.addFieldValidatorsByPattern('parts.*.sku', [() => ({ message: 'p' })])
      const registered = new Field('parts.0.sku')
      const stranger = new Field('parts.1.sku', [() => ({ message: 'own' })])
      form.register(registered)
      form.unregister(stranger)
      expect(form.getFields()).toEqual([registered])
      expect(stranger.validate()).toEqual([{ message: 'own' }])
    })

    describe('disposer', () => {
      const skuBad: Validator = () => ({ message: 'sku-bad' })

      it('removes the pattern validators from registered fields and keeps inline ones', () => {
        const form = new Form()
        const f = new Field('parts.0.sku', [() => ({ message: 'inline' })])
        form.register(f)
        const dispose = form.addFieldValidatorsByPattern('parts.*.sku', [skuBad])
        dispose()
        expect(f.validate()).toEqual([{ message: 'inline' }])
      })

      it('stops applying the pattern to fields registered later', () => {
        const form = new Form()
        form.addFieldValidatorsByPattern('parts.*.sku', [skuBad])()
        const f = new Field('parts.0.sku')
        form.register(f)
        expect(f.validate()).toEqual([])
      })

      it('lets a schema reload replace a pattern without duplicating errors', () => {
        const form = new Form()
        const f = new Field('parts.0.sku')
        form.register(f)
        const dispose = form.addFieldValidatorsByPattern('parts.*.sku', [skuBad])
        dispose()
        form.addFieldValidatorsByPattern('parts.*.sku', [skuBad])
        expect(f.validate()).toEqual([{ message: 'sku-bad' }])
      })

      it('keeps the same validator function when it is also passed inline', () => {
        const form = new Form()
        const f = new Field('parts.0.sku', [skuBad])
        form.register(f)
        form.addFieldValidatorsByPattern('parts.*.sku', [skuBad])()
        expect(f.validate()).toEqual([{ message: 'sku-bad' }])
      })

      it('removes every copy added by re-registering the same field', () => {
        const form = new Form()
        const dispose = form.addFieldValidatorsByPattern('parts.*.sku', [skuBad])
        const f = new Field('parts.0.sku')
        form.register(f)
        form.unregister(f)
        form.register(f)
        dispose()
        expect(f.validate()).toEqual([])
      })

      it('only removes its own pattern and is idempotent', () => {
        const form = new Form()
        const f = new Field('parts.0.sku')
        form.register(f)
        const disposeA = form.addFieldValidatorsByPattern('parts.*.sku', [skuBad])
        form.addFieldValidatorsByPattern('parts.*.sku', [() => ({ message: 'other' })])
        disposeA()
        disposeA()
        expect(f.validate()).toEqual([{ message: 'other' }])
      })

      it('does not throw for handles without removeValidator', () => {
        const form = new Form()
        const added: Validator[] = []
        const handle: FieldHandle = {
          attribute: 'parts.0.sku',
          errors: [],
          validate: () => [],
          validateAsync: async () => [],
          setValidators: () => undefined,
          addValidator: (v) => {
            added.push(v)
          },
          setErrors: () => undefined,
          addError: () => undefined,
          clearErrors: () => undefined,
        }
        form.register(handle)
        const dispose = form.addFieldValidatorsByPattern('parts.*.sku', [skuBad])
        expect(added).toHaveLength(1)
        expect(() => dispose()).not.toThrow()
        form.addFieldValidatorsByPattern('parts.*.sku', [skuBad])
        expect(() => form.unregister(handle)).not.toThrow()
      })
    })
  })

  it('clearErrors drops errors set from outside for later validations', () => {
    const form = new Form()
    const f = new Field('email', [], 'taken@x.y')
    form.register(f)
    form.getField('email')!.setErrors([{ message: 'server' }])
    expect(form.validateAll()).toBe(false)
    form.clearErrors()
    expect(form.validateAll()).toBe(true)
  })
})
