import { describe, it, expect, vi, afterEach } from 'vitest'
import { defineComponent, h, nextTick, ref, type Ref } from 'vue'
import { mount } from '@vue/test-utils'
import type { Validator } from '../../src/headless/types'
import {
  useForm,
  useFormLoading,
  useFormOptional,
  type FormContext,
} from '../../src/vue/useForm'
import { useField } from '../../src/vue/useField'
import { withForm as withFormHost } from '../../src/testing/index'
import * as rules from '../../src/headless/rules'

// The helper consumers get from the ./testing entry, mounted with @vue/test-utils.
function withForm(child: ReturnType<typeof defineComponent>): {
  ctx: FormContext
  wrapper: ReturnType<typeof mount>
} {
  const { host, form } = withFormHost(child)
  return { ctx: form, wrapper: mount(host) }
}

describe('useForm', () => {
  it('throws when called outside useProvideForm()', () => {
    const Inner = defineComponent({
      setup() {
        useForm()
        return () => null
      },
    })
    expect(() => mount(Inner)).toThrow(/useForm/)
  })

  it('returns the provided context under useProvideForm', () => {
    let found!: FormContext
    const Inner = defineComponent({
      setup() {
        found = useForm()
        return () => null
      },
    })
    const { ctx } = withForm(Inner)
    expect(found).toBe(ctx)
  })

  it('useProvideForm returns a usable context', () => {
    const Probe = defineComponent({
      setup() {
        return () => null
      },
    })
    const { ctx } = withForm(Probe)
    expect(ctx.fields.value).toEqual([])
    expect(ctx.hasErrors()).toBe(false)
    expect(ctx.formErrors.value).toEqual([])
    expect(ctx.loading.value).toBe(false)
  })
})

describe('useField (mounted under a form)', () => {
  it('registers on mount and unregisters on unmount', () => {
    const Inner = defineComponent({
      setup() {
        const m = ref('')
        useField({ attribute: 'name', modelValue: m })
        return () => h('input')
      },
    })
    const { ctx, wrapper } = withForm(Inner)
    expect(ctx.getField('name')).toBeTruthy()
    expect(ctx.fields.value).toHaveLength(1)
    wrapper.unmount()
    expect(ctx.fields.value).toHaveLength(0)
  })

  it('validateAll triggers field validation and surfaces errors', () => {
    const Inner = defineComponent({
      setup() {
        const m = ref('')
        useField({
          attribute: 'name',
          modelValue: m,
          validators: [rules.required('Name')],
        })
        return () => h('input')
      },
    })
    const { ctx } = withForm(Inner)
    expect(ctx.validateAll()).toBe(false)
    expect(ctx.getField('name')!.errors[0].message).toBe('Name cannot be blank')
  })

  it('updating modelValue while errors are shown re-validates inline', async () => {
    const m = ref('')
    const Inner = defineComponent({
      setup() {
        useField({
          attribute: 'name',
          modelValue: m,
          validators: [rules.required('Name')],
        })
        return () => h('input')
      },
    })
    const { ctx } = withForm(Inner)
    ctx.validateAll()
    expect(ctx.getField('name')!.errors).toHaveLength(1)
    m.value = 'filled'
    await new Promise((r) => setTimeout(r, 0))
    expect(ctx.getField('name')!.errors).toEqual([])
  })

  it('setFieldValidators replaces validators on a registered field', () => {
    const Inner = defineComponent({
      setup() {
        const m = ref('x')
        useField({ attribute: 'a', modelValue: m })
        return () => null
      },
    })
    const { ctx } = withForm(Inner)
    ctx.setFieldValidators('a', [rules.required('A')])
    expect(ctx.validateAll()).toBe(true)
    ctx.setFieldValidators('a', [() => ({ message: 'always-fail' })])
    expect(ctx.validateAll()).toBe(false)
    expect(ctx.getField('a')!.errors).toEqual([{ message: 'always-fail' }])
  })

  it('addFieldValidator appends a validator to a registered field', () => {
    const Inner = defineComponent({
      setup() {
        const m = ref('xy')
        useField({
          attribute: 'a',
          modelValue: m,
          validators: [rules.minLen(3, 'A')],
        })
        return () => null
      },
    })
    const { ctx } = withForm(Inner)
    ctx.validateAll()
    expect(ctx.getField('a')!.errors).toHaveLength(1)
    ctx.addFieldValidator('a', () => ({ message: 'extra' }))
    ctx.validateAll()
    expect(ctx.getField('a')!.errors).toHaveLength(2)
  })

  it('validateAllAsync awaits Promise-returning validators', async () => {
    const Inner = defineComponent({
      setup() {
        const m = ref('taken')
        useField({
          attribute: 'a',
          modelValue: m,
          validators: [
            async (v) => (v === 'taken' ? { message: 'busy' } : undefined),
          ],
        })
        return () => null
      },
    })
    const { ctx } = withForm(Inner)
    expect(await ctx.validateAllAsync()).toBe(false)
    expect(ctx.getField('a')!.errors).toEqual([{ message: 'busy' }])
  })

  it('setFieldErrors attaches errors to a specific field (consumer-driven)', () => {
    const Inner = defineComponent({
      setup() {
        const m = ref('')
        useField({ attribute: 'a', modelValue: m })
        return () => null
      },
    })
    const { ctx } = withForm(Inner)
    ctx.setFieldErrors('a', [{ message: 'server says no' }])
    expect(ctx.getField('a')!.errors).toEqual([{ message: 'server says no' }])
    expect(ctx.hasErrors()).toBe(true)
  })

  it('useField return value: validate / validateAsync / onBlur / firstError / isInvalid', async () => {
    let api!: ReturnType<typeof useField>
    const Inner = defineComponent({
      setup() {
        const m = ref('')
        api = useField({
          attribute: 'a',
          modelValue: m,
          validators: [
            rules.required('A'),
            async (v) => (v === '' ? { message: 'async-bad', key: 'async' } : undefined),
          ],
        })
        return () => null
      },
    })
    withForm(Inner)
    expect(api.isInvalid.value).toBe(false)
    expect(api.firstError.value).toBeUndefined()
    const sync = api.validate()
    expect(sync[0].message).toBe('A cannot be blank')
    expect(api.isInvalid.value).toBe(true)
    expect(api.firstError.value?.message).toBe('A cannot be blank')
    api.onBlur()
    expect(api.errors.value[0].message).toBe('A cannot be blank')
    const async_ = await api.validateAsync()
    expect(async_.map((e) => e.key)).toEqual(['required', 'async'])
  })

  it('handle.addError / handle.setErrors update local Vue errors reactively', () => {
    let api!: ReturnType<typeof useField>
    const Inner = defineComponent({
      setup() {
        const m = ref('')
        api = useField({ attribute: 'a', modelValue: m })
        return () => null
      },
    })
    const { ctx } = withForm(Inner)
    const handle = ctx.getField('a')!
    handle.addError({ message: 'one' })
    expect(api.errors.value).toEqual([{ message: 'one' }])
    handle.setErrors([{ message: 'two' }])
    expect(api.errors.value).toEqual([{ message: 'two' }])
    handle.clearErrors()
    expect(api.errors.value).toEqual([])
  })

  it('addFieldValidatorsByPattern propagates through the context', () => {
    const Inner = defineComponent({
      setup() {
        const m = ref('')
        useField({ attribute: 'parts.0.sku', modelValue: m })
        return () => null
      },
    })
    const { ctx } = withForm(Inner)
    ctx.addFieldValidatorsByPattern('parts.*.sku', [() => ({ message: 'pat' })])
    expect(ctx.validateAll()).toBe(false)
    expect(ctx.getField('parts.0.sku')!.errors).toEqual([{ message: 'pat' }])
  })

  it('addFieldValidatorsByPattern disposer removes the validators; re-adding gives a single error', () => {
    const Inner = defineComponent({
      setup() {
        const m = ref('')
        useField({ attribute: 'parts.0.sku', modelValue: m })
        return () => null
      },
    })
    const { ctx } = withForm(Inner)
    const pat: Validator = () => ({ message: 'pat' })
    const dispose = ctx.addFieldValidatorsByPattern('parts.*.sku', [pat])
    dispose()
    expect(ctx.validateAll()).toBe(true)
    ctx.addFieldValidatorsByPattern('parts.*.sku', [pat])
    expect(ctx.validateAll()).toBe(false)
    expect(ctx.getField('parts.0.sku')!.errors).toEqual([{ message: 'pat' }])
  })

  it('setFieldErrors returns true for a registered field and false otherwise', () => {
    const Inner = defineComponent({
      setup() {
        const m = ref('')
        useField({ attribute: 'a', modelValue: m })
        return () => null
      },
    })
    const { ctx } = withForm(Inner)
    expect(ctx.setFieldErrors('a', [{ message: 'x' }])).toBe(true)
    expect(ctx.setFieldErrors('missing', [{ message: 'y' }])).toBe(false)
    expect(ctx.getField('missing')).toBeUndefined()
  })

  it('validateAll in the same tick as a model change validates the new value', () => {
    const m = ref('')
    let api!: ReturnType<typeof useField>
    const Inner = defineComponent({
      setup() {
        api = useField({ attribute: 'name', modelValue: m, validators: [rules.required('Name')] })
        return () => null
      },
    })
    const { ctx } = withForm(Inner)
    m.value = 'filled'
    expect(ctx.validateAll()).toBe(true)
    m.value = ''
    expect(api.validate()[0].message).toBe('Name cannot be blank')
  })

  it('validateAllAsync in the same tick as a model change validates the new value', async () => {
    const m = ref('taken')
    const Inner = defineComponent({
      setup() {
        useField({
          attribute: 'a',
          modelValue: m,
          validators: [async (v) => (v === 'taken' ? { message: 'busy' } : undefined)],
        })
        return () => null
      },
    })
    const { ctx } = withForm(Inner)
    m.value = 'free'
    expect(await ctx.validateAllAsync()).toBe(true)
  })

  it('errors from setFieldErrors survive blur and validateAll until the value changes', async () => {
    const m = ref('taken@example.com')
    let api!: ReturnType<typeof useField>
    const Inner = defineComponent({
      setup() {
        api = useField({ attribute: 'email', modelValue: m, validators: [rules.required('Email')] })
        return () => null
      },
    })
    const { ctx } = withForm(Inner)
    ctx.setFieldErrors('email', [{ message: 'already taken' }])
    api.onBlur()
    expect(api.errors.value).toEqual([{ message: 'already taken' }])
    expect(ctx.validateAll()).toBe(false)
    m.value = 'other@example.com'
    await nextTick()
    expect(api.errors.value).toEqual([])
    expect(ctx.getField('email')!.errors).toEqual([])
  })

  it('setFieldErrors after a same-tick model change keeps the errors for the new value', async () => {
    const m = ref('old')
    let api!: ReturnType<typeof useField>
    const Inner = defineComponent({
      setup() {
        api = useField({ attribute: 'a', modelValue: m })
        return () => null
      },
    })
    const { ctx } = withForm(Inner)
    m.value = 'new'
    ctx.setFieldErrors('a', [{ message: 'server says no' }])
    await nextTick()
    expect(api.errors.value).toEqual([{ message: 'server says no' }])
  })

  it('setFormErrors writes form-level errors', () => {
    const Probe = defineComponent({ setup() { return () => null } })
    const { ctx } = withForm(Probe)
    ctx.setFormErrors([{ message: 'top' }])
    expect(ctx.formErrors.value).toEqual([{ message: 'top' }])
  })

  it('clearErrors empties fields and form-level errors', () => {
    const Inner = defineComponent({
      setup() {
        const m = ref('')
        useField({
          attribute: 'a',
          modelValue: m,
          validators: [rules.required()],
        })
        return () => null
      },
    })
    const { ctx } = withForm(Inner)
    ctx.validateAll()
    ctx.formErrors.value = [{ message: 'top-level' }]
    expect(ctx.hasErrors()).toBe(true)
    ctx.clearErrors()
    expect(ctx.hasErrors()).toBe(false)
    expect(ctx.formErrors.value).toEqual([])
  })
})

describe('useFormOptional', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('returns undefined without a provider and does not warn', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    let found: FormContext | undefined = {} as FormContext
    const Inner = defineComponent({
      setup() {
        found = useFormOptional()
        return () => null
      },
    })
    expect(() => mount(Inner)).not.toThrow()
    expect(found).toBeUndefined()
    expect(warn).not.toHaveBeenCalled()
  })

  it('returns undefined without warning when called outside setup', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(useFormOptional()).toBeUndefined()
    expect(warn).not.toHaveBeenCalled()
  })

  it('returns the provided context under useProvideForm', () => {
    let found: FormContext | undefined
    const Inner = defineComponent({
      setup() {
        found = useFormOptional()
        return () => null
      },
    })
    const { ctx } = withForm(Inner)
    expect(found).toBe(ctx)
  })
})

describe('useFormLoading', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  const SaveButton = defineComponent({
    setup() {
      const loading = useFormLoading()
      return () => h('button', { disabled: loading.value }, loading.value ? 'Saving' : 'Save')
    },
  })

  it('inside a form it is the loading ref of that form', async () => {
    let found!: Ref<boolean>
    const Probe = defineComponent({
      setup() {
        found = useFormLoading()
        return () => h(SaveButton)
      },
    })
    const { ctx, wrapper } = withForm(Probe)
    expect(found).toBe(ctx.loading)
    expect(wrapper.find('button').text()).toBe('Save')

    ctx.loading.value = true
    await nextTick()
    expect(wrapper.find('button').text()).toBe('Saving')
    expect(wrapper.find('button').attributes('disabled')).toBeDefined()
  })

  it('outside a form it is false and does not warn', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const wrapper = mount(SaveButton)
    expect(wrapper.find('button').text()).toBe('Save')
    expect(warn).not.toHaveBeenCalled()
  })

  it('outside setup it is a false ref', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(useFormLoading().value).toBe(false)
    expect(warn).not.toHaveBeenCalled()
  })

  it('two controls outside a form do not share their ref', () => {
    const first = useFormLoading()
    first.value = true
    expect(useFormLoading().value).toBe(false)
  })
})

describe('useField outside a form', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  function mountStandalone(model: Ref<unknown>, validators: Validator[] = [rules.required('Name')]) {
    let api!: ReturnType<typeof useField>
    const Inner = defineComponent({
      setup() {
        api = useField({ attribute: 'name', modelValue: model, validators })
        return () => h('input')
      },
    })
    const wrapper = mount(Inner)
    return { api, wrapper }
  }

  it('mounts and unmounts without a provider, never throws or warns', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const model = ref<unknown>('')
    let mounted!: ReturnType<typeof mountStandalone>
    expect(() => {
      mounted = mountStandalone(model)
    }).not.toThrow()
    expect(() => mounted.wrapper.unmount()).not.toThrow()
    expect(warn).not.toHaveBeenCalled()
  })

  it('validates locally and returns the same shape as under a form', async () => {
    const model = ref<unknown>('')
    const { api } = mountStandalone(model, [
      rules.required('Name'),
      async (v) => (v === '' ? { message: 'async-bad', key: 'async' } : undefined),
    ])
    expect(Object.keys(api).sort()).toEqual(
      ['errors', 'firstError', 'isInvalid', 'onBlur', 'validate', 'validateAsync'],
    )
    expect(api.isInvalid.value).toBe(false)
    expect(api.validate()[0].message).toBe('Name cannot be blank')
    expect(api.isInvalid.value).toBe(true)
    expect(api.firstError.value?.message).toBe('Name cannot be blank')
    expect((await api.validateAsync()).map((e) => e.key)).toEqual(['required', 'async'])
  })

  it('onBlur validates and model changes re-validate while errors are shown', async () => {
    const model = ref<unknown>('')
    const { api } = mountStandalone(model)
    api.onBlur()
    expect(api.errors.value).toHaveLength(1)
    model.value = 'filled'
    await nextTick()
    expect(api.errors.value).toEqual([])
    expect(api.isInvalid.value).toBe(false)
  })
})
