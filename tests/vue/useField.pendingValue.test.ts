import { describe, it, expect } from 'vitest'
import { computed, defineComponent, h, nextTick, ref } from 'vue'
import { mount } from '@vue/test-utils'
import { useProvideForm, type FormContext } from '../../src/vue/useForm'
import { useField, type UseFieldReturn } from '../../src/vue/useField'
import * as rules from '../../src/headless/rules'

interface Mounted {
  api: UseFieldReturn
  ctx: FormContext
  wrapper: ReturnType<typeof mount>
  model: ReturnType<typeof ref<unknown>>
}

// A v-model widget that validates in the same tick as its emit: the prop is
// still the old value at that point, exactly like a real <Widget v-model>.
function mountWidget(
  initial: unknown,
  options: { acceptUpdates?: boolean; bindBlurDirectly?: boolean; asyncRule?: boolean } = {},
): Mounted {
  const { acceptUpdates = true, bindBlurDirectly = false, asyncRule = false } = options
  const model = ref<unknown>(initial)
  let api!: UseFieldReturn
  let ctx!: FormContext

  const Widget = defineComponent({
    props: { modelValue: { type: null, default: undefined } },
    emits: ['update:modelValue'],
    setup(props, { emit }) {
      const value = computed({
        get: () => props.modelValue as unknown,
        set: (v) => emit('update:modelValue', v),
      })
      api = useField({
        attribute: 'name',
        modelValue: value,
        validators: asyncRule
          ? [async (v) => (v === 'taken' ? { message: 'busy' } : undefined)]
          : [rules.required('Name')],
      })
      const onInput = (event: Event) => {
        const typed = (event.target as HTMLInputElement).value
        emit('update:modelValue', typed)
        api.validate(typed)
      }
      const onBlurValue = (event: Event) => api.onBlur((event.target as HTMLInputElement).value)
      return () =>
        h('input', {
          value: props.modelValue,
          onInput,
          onBlur: bindBlurDirectly ? api.onBlur : onBlurValue,
        })
    },
  })

  const Host = defineComponent({
    setup() {
      ctx = useProvideForm()
      return () =>
        h(Widget, {
          modelValue: model.value,
          'onUpdate:modelValue': (v: unknown) => {
            if (acceptUpdates) model.value = v
          },
        })
    },
  })

  const wrapper = mount(Host)
  return { api, ctx, wrapper, model }
}

async function type(wrapper: ReturnType<typeof mount>, text: string): Promise<void> {
  const input = wrapper.find('input')
  ;(input.element as HTMLInputElement).value = text
  await input.trigger('input')
}

describe('useField: validating a value that has not reached the model yet', () => {
  it('validate(value) right after an emit validates the emitted value, not the old prop', () => {
    const { api, wrapper } = mountWidget('')
    api.validate()
    expect(api.errors.value.map((e) => e.message)).toEqual(['Name cannot be blank'])

    const input = wrapper.find('input')
    ;(input.element as HTMLInputElement).value = 'Ada'
    void input.trigger('input')

    expect(api.errors.value).toEqual([])
  })

  it('validate(value) reports the error of an emitted blank value while the prop is still filled', () => {
    const { api, wrapper, model } = mountWidget('Ada')
    const input = wrapper.find('input')
    ;(input.element as HTMLInputElement).value = ''
    void input.trigger('input')

    expect(api.errors.value.map((e) => e.message)).toEqual(['Name cannot be blank'])
    expect(model.value).toBe('')
  })

  it('keeps the result once the model catches up', async () => {
    const { api, wrapper } = mountWidget('Ada')
    await type(wrapper, '')
    await nextTick()
    expect(api.errors.value.map((e) => e.message)).toEqual(['Name cannot be blank'])
    await type(wrapper, 'Grace')
    await nextTick()
    expect(api.errors.value).toEqual([])
  })

  it('validate(undefined) validates undefined instead of falling back to the model', () => {
    const { api } = mountWidget('Ada')
    expect(api.validate(undefined).map((e) => e.key)).toEqual(['required'])
  })

  it('validate() without an argument reads the model again', () => {
    const { api, wrapper } = mountWidget('Ada', { acceptUpdates: false })
    const input = wrapper.find('input')
    ;(input.element as HTMLInputElement).value = ''
    void input.trigger('input')
    expect(api.errors.value).toHaveLength(1)

    expect(api.validate()).toEqual([])
  })

  it('onBlur(value) validates the passed value', async () => {
    const { api, wrapper } = mountWidget('Ada')
    const input = wrapper.find('input')
    ;(input.element as HTMLInputElement).value = ''
    await input.trigger('blur')
    expect(api.errors.value.map((e) => e.message)).toEqual(['Name cannot be blank'])
  })

  it('onBlur bound directly to a DOM event keeps validating the model value', async () => {
    const { api, wrapper } = mountWidget('', { bindBlurDirectly: true })
    await wrapper.find('input').trigger('blur')
    expect(api.errors.value.map((e) => e.message)).toEqual(['Name cannot be blank'])
  })

  it('validate bound directly to a DOM event keeps validating the model value', () => {
    const { api } = mountWidget('')
    expect(api.validate(new Event('change')).map((e) => e.key)).toEqual(['required'])
  })

  it('a passed value that differs from the model drops server errors, as an edit does', () => {
    const { api, ctx } = mountWidget('Ada')
    ctx.setFieldErrors('name', [{ message: 'already taken' }])
    expect(api.validate('Ada')).toEqual([{ message: 'already taken' }])
    expect(api.validate('Grace')).toEqual([])
  })

  it('onBlur with the DOM string of a non-string model counts as an edit and drops a server error; onBlur() keeps it', () => {
    const { api, ctx } = mountWidget(5)
    ctx.setFieldErrors('name', [{ message: 'quantity exceeds stock' }])
    expect(api.onBlur()).toEqual([{ message: 'quantity exceeds stock' }])
    expect(api.onBlur(5)).toEqual([{ message: 'quantity exceeds stock' }])
    expect(api.onBlur('5')).toEqual([])
  })

  it('validateAsync(value) awaits the validators for the passed value', async () => {
    const { api } = mountWidget('free', { asyncRule: true })
    expect(await api.validateAsync('taken')).toEqual([{ message: 'busy' }])
    expect(await api.validateAsync()).toEqual([])
    expect(await api.validateAsync(new Event('change'))).toEqual([])
  })
})
