import { describe, it, expect } from 'vitest'
import { computed, defineComponent, h, nextTick, ref } from 'vue'
import { mount } from '@vue/test-utils'
import { useProvideForm, type FormContext } from '../../src/vue/useForm'
import { useField, type UseFieldOptions, type UseFieldReturn } from '../../src/vue/useField'
import * as rules from '../../src/headless/rules'
import type { Validator } from '../../src/headless/types'

function mountField(validators: UseFieldOptions['validators'], initial: unknown = '') {
  let api!: UseFieldReturn
  let ctx!: FormContext
  const model = ref<unknown>(initial)
  const Inner = defineComponent({
    setup() {
      api = useField({ attribute: 'name', modelValue: model, validators })
      return () => null
    },
  })
  const Host = defineComponent({
    setup() {
      ctx = useProvideForm()
      return () => h(Inner)
    },
  })
  mount(Host)
  return { api, ctx, model }
}

describe('useField: reactive validators', () => {
  it('a ref of validators is read at each validation', () => {
    const active = ref<Validator[]>([])
    const { api } = mountField(active)
    expect(api.validate()).toEqual([])

    active.value = [rules.required('Name')]
    expect(api.validate().map((e) => e.key)).toEqual(['required'])

    active.value = []
    expect(api.validate()).toEqual([])
  })

  it('a getter is read at each validation, as dynamic :required / :min props need', () => {
    const required = ref(false)
    const min = ref(0)
    const { api, model } = mountField(() => [
      ...(required.value ? [rules.required('Name')] : []),
      ...(min.value ? [rules.minLen(min.value, 'Name')] : []),
    ])
    expect(api.validate()).toEqual([])

    required.value = true
    expect(api.validate().map((e) => e.message)).toEqual(['Name cannot be blank'])

    model.value = 'ab'
    min.value = 3
    expect(api.validate().map((e) => e.message)).toEqual(['Name should contain at least 3 characters'])
    min.value = 5
    expect(api.validate().map((e) => e.message)).toEqual(['Name should contain at least 5 characters'])
  })

  it('a computed works like a ref, and the form validates with the current rules', () => {
    const required = ref(false)
    const { ctx } = mountField(computed(() => (required.value ? [rules.required('Name')] : [])))
    expect(ctx.validateAll()).toBe(true)
    required.value = true
    expect(ctx.validateAll()).toBe(false)
  })

  it('validateAsync reads the current validators', async () => {
    const active = ref<Validator[]>([])
    const { api } = mountField(active)
    active.value = [async () => ({ message: 'busy' })]
    expect(await api.validateAsync()).toEqual([{ message: 'busy' }])
  })

  it('a getter that returns undefined means no validators', () => {
    const props: { validators?: Validator[] } = {}
    const { api } = mountField(() => props.validators)
    expect(api.validate()).toEqual([])
    props.validators = [rules.required('Name')]
    expect(api.validate()).toHaveLength(1)
  })

  it('changing the validators does not re-validate by itself; shown errors stay until the next validation', async () => {
    const active = ref<Validator[]>([rules.required('Name')])
    const { api } = mountField(active)
    api.validate()
    active.value = []
    await nextTick()
    expect(api.errors.value).toHaveLength(1)
    expect(api.onBlur()).toEqual([])
  })

  it('validators added through the form run after the reactive ones', () => {
    const active = ref<Validator[]>([rules.required('Name')])
    const { api, ctx } = mountField(active)
    ctx.addFieldValidator('name', () => ({ message: 'added', key: 'added' }))
    const dispose = ctx.addFieldValidatorsByPattern('*', [() => ({ message: 'pattern', key: 'pattern' })])
    expect(api.validate().map((e) => e.key)).toEqual(['required', 'added', 'pattern'])

    active.value = []
    dispose()
    expect(api.validate().map((e) => e.key)).toEqual(['added'])
  })

  it('setFieldValidators replaces everything, including a ref or getter, which is no longer read', () => {
    const active = ref<Validator[]>([rules.required('Name')])
    const { api, ctx } = mountField(active)
    ctx.setFieldValidators('name', [() => ({ message: 'schema', key: 'schema' })])
    expect(api.validate().map((e) => e.key)).toEqual(['schema'])
    active.value = [rules.required('Name'), rules.minLen(3, 'Name')]
    expect(api.validate().map((e) => e.key)).toEqual(['schema'])
  })

  it('removeValidator on the field handle removes a validator that comes from the ref or getter', () => {
    const required = rules.required('Name')
    const short = rules.minLen(3, 'Name')
    const active = ref<Validator[]>([required, short])
    const { api, ctx, model } = mountField(active)
    ctx.getField('name')!.removeValidator?.(required)
    expect(api.validate()).toEqual([])

    model.value = 'ab'
    expect(api.validate().map((e) => e.key)).toEqual(['minLen'])
    active.value = [short, required]
    model.value = ''
    expect(api.validate()).toEqual([])
  })

  it.each([{ value: undefined }, { value: null }])(
    'getField(attribute).removeValidator($value) is ignored and does not throw',
    ({ value }) => {
      const required = rules.required('Name')
      const { api, ctx } = mountField(() => [required])
      const field = ctx.getField('name')!
      expect(() => field.removeValidator?.(value as never)).not.toThrow()
      expect(api.validate().map((e) => e.key)).toEqual(['required'])
    },
  )

  it('a plain array is still read once', () => {
    const list: Validator[] = []
    const { api } = mountField(list)
    list.push(rules.required('Name'))
    expect(api.validate()).toEqual([])
  })
})
