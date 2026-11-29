import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { defineComponent, h, nextTick, ref, type PropType } from 'vue'
import { mount } from '@vue/test-utils'
import { useProvideForm, type FormContext } from '../../src/vue/useForm'
import { useField, type UseFieldOptions, type UseFieldReturn } from '../../src/vue/useField'
import * as rules from '../../src/headless/rules'

// jsdom has no PointerEvent constructor: a plain event that carries the pointerType a browser sets.
const pointerEvent = (type: string, pointerType: string): Event =>
  Object.assign(new Event(type, { bubbles: true }), { pointerType })

function mountForm(validateOn?: UseFieldOptions['validateOn']) {
  const model = ref('')
  let ctx!: FormContext
  let api!: UseFieldReturn

  const NameInput = defineComponent({
    props: { validateOn: { type: null as unknown as PropType<UseFieldOptions['validateOn']>, default: undefined } },
    setup(props) {
      api = useField({
        attribute: 'name',
        modelValue: model,
        validators: [rules.required('Name')],
        validateOn: props.validateOn,
      })
      return () => h('input', { class: 'name', onBlur: api.onBlur })
    },
  })

  const Host = defineComponent({
    setup() {
      ctx = useProvideForm()
      return () =>
        h('form', { ...ctx.submitIntentListeners }, [
          h(NameInput, { validateOn }),
          h('input', { class: 'other' }),
          h('button', { class: 'save' }, [h('span', { class: 'save-label' }, 'Save')]),
          h('button', { class: 'save-disabled', type: 'submit', disabled: true }, 'Save'),
          h('button', { class: 'cancel', type: 'button' }, 'Cancel'),
          h('input', { class: 'input-submit', type: 'submit' }),
          h('input', { class: 'input-image', type: 'image', alt: 'Save' }),
          h('a', { class: 'link', href: '#' }, 'Help'),
        ])
    },
  })

  const wrapper = mount(Host, { attachTo: document.body })
  const fire = (selector: string, type: string) =>
    wrapper.find(selector).element.dispatchEvent(new Event(type, { bubbles: true }))
  const firePointer = (selector: string, type: string, pointerType: string) =>
    wrapper.find(selector).element.dispatchEvent(pointerEvent(type, pointerType))
  return { ctx, api, model, wrapper, fire, firePointer }
}

describe('submit intent', () => {
  it('pressing the submit button turns submitIntent on, so the blur it causes does not validate; the click releases it', async () => {
    const { ctx, api, wrapper, fire } = mountForm()
    expect(ctx.submitIntent.value).toBe(false)

    fire('.save', 'pointerdown')
    expect(ctx.submitIntent.value).toBe(true)
    await wrapper.find('.name').trigger('blur')
    expect(api.errors.value).toEqual([])

    fire('.save', 'click')
    expect(ctx.submitIntent.value).toBe(false)
    await wrapper.find('.name').trigger('blur')
    expect(api.errors.value.map((e) => e.key)).toEqual(['required'])
    wrapper.unmount()
  })

  it('a press on an element inside the submit button counts', () => {
    const { ctx, wrapper, fire } = mountForm()
    fire('.save-label', 'pointerdown')
    expect(ctx.submitIntent.value).toBe(true)
    wrapper.unmount()
  })

  it.each(['.input-submit', '.input-image'])('a press on %s counts as a submit control', (selector) => {
    const { ctx, wrapper, fire } = mountForm()
    fire(selector, 'pointerdown')
    expect(ctx.submitIntent.value).toBe(true)
    wrapper.unmount()
  })

  it.each(['.cancel', '.other', '.link', '.save-disabled', 'form'])(
    'a press on %s is no submit intent and resets an earlier one',
    (selector) => {
      const { ctx, wrapper, fire } = mountForm()
      ctx.submitIntent.value = true
      fire(selector, 'pointerdown')
      expect(ctx.submitIntent.value).toBe(false)
      wrapper.unmount()
    },
  )

  it('focus moving to another element of the form releases the intent', () => {
    const { ctx, wrapper, fire } = mountForm()
    fire('.save', 'pointerdown')
    fire('.other', 'focusin')
    expect(ctx.submitIntent.value).toBe(false)
    wrapper.unmount()
  })

  it('an event without an element target is no submit intent', () => {
    const { ctx, wrapper } = mountForm()
    ctx.submitIntent.value = true
    ctx.submitIntentListeners.onPointerdownCapture(new Event('pointerdown'))
    expect(ctx.submitIntent.value).toBe(false)
    wrapper.unmount()
  })

  it('a custom submit control sets the flag itself: onBlur is skipped, validate() and validateAll() still run', () => {
    const { ctx, api, wrapper } = mountForm()
    ctx.submitIntent.value = true
    expect(api.onBlur()).toEqual([])
    expect(api.validate().map((e) => e.key)).toEqual(['required'])
    ctx.clearErrors()
    expect(ctx.validateAll()).toBe(false)
    wrapper.unmount()
  })

  it('submit() releases the intent', async () => {
    const { ctx, wrapper } = mountForm()
    ctx.submitIntent.value = true
    await ctx.submit(async () => 'sent')
    expect(ctx.submitIntent.value).toBe(false)
    wrapper.unmount()
  })

  it('outside a form onBlur validates as before', () => {
    const model = ref('')
    let api!: UseFieldReturn
    const Standalone = defineComponent({
      setup() {
        api = useField({ attribute: 'name', modelValue: model, validators: [rules.required('Name')] })
        return () => null
      },
    })
    mount(Standalone)
    expect(api.onBlur().map((e) => e.key)).toEqual(['required'])
  })
})

describe('submit intent: a mouse press that ends without a click', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  const endPressOutsideTheForm = (type: string, pointerType = 'mouse') =>
    document.body.dispatchEvent(pointerEvent(type, pointerType))

  it.each(['pointerup', 'pointercancel'])(
    '%s outside the button releases the intent, so the next blur validates again',
    async (type) => {
      const { ctx, api, wrapper, firePointer } = mountForm()
      firePointer('.save', 'pointerdown', 'mouse')
      endPressOutsideTheForm(type)
      vi.runAllTimers()
      expect(ctx.submitIntent.value).toBe(false)

      await wrapper.find('.name').trigger('blur')
      expect(api.errors.value.map((e) => e.key)).toEqual(['required'])
      wrapper.unmount()
    },
  )

  it('the release is deferred: the click that follows pointerup still sees the intent', () => {
    const { ctx, wrapper, fire, firePointer } = mountForm()
    let seenByClick: boolean | undefined
    document.addEventListener('click', () => (seenByClick = ctx.submitIntent.value), { capture: true, once: true })

    firePointer('.save', 'pointerdown', 'mouse')
    firePointer('.save', 'pointerup', 'mouse')
    expect(ctx.submitIntent.value).toBe(true)
    fire('.save', 'click')
    expect(seenByClick).toBe(true)
    expect(ctx.submitIntent.value).toBe(false)

    vi.runAllTimers()
    expect(ctx.submitIntent.value).toBe(false)
    wrapper.unmount()
  })

  it('a new press that starts before the deferred release keeps its intent', () => {
    const { ctx, wrapper, firePointer } = mountForm()
    firePointer('.save', 'pointerdown', 'mouse')
    endPressOutsideTheForm('pointerup')
    firePointer('.save', 'pointerdown', 'mouse')
    vi.runAllTimers()
    expect(ctx.submitIntent.value).toBe(true)
    wrapper.unmount()
  })

  it('a pointerup that belongs to no submit press changes nothing', () => {
    const { ctx, wrapper, firePointer } = mountForm()
    firePointer('.cancel', 'pointerdown', 'mouse')
    ctx.submitIntent.value = true
    endPressOutsideTheForm('pointerup')
    vi.runAllTimers()
    expect(ctx.submitIntent.value).toBe(true)
    wrapper.unmount()
  })

  it.each(['mouse', 'touch'])('listens on the document only while a submit press lasts (%s)', (pointerType) => {
    const added = vi.spyOn(document, 'addEventListener')
    const removed = vi.spyOn(document, 'removeEventListener')
    const listeners = (calls: unknown[][]) => calls.map(([type, listener, capture]) => ({ type, listener, capture }))
    const { wrapper, fire, firePointer } = mountForm()

    firePointer('.cancel', 'pointerdown', pointerType)
    expect(added).not.toHaveBeenCalled()

    firePointer('.save', 'pointerdown', pointerType)
    expect(added.mock.calls.map(([type]) => type)).toEqual(['pointerup', 'pointercancel'])
    expect(removed).not.toHaveBeenCalled()
    fire('.save', 'click')
    expect(listeners(removed.mock.calls)).toEqual(listeners(added.mock.calls))

    added.mockClear()
    removed.mockClear()
    firePointer('.save', 'pointerdown', pointerType)
    endPressOutsideTheForm('pointerup', pointerType)
    expect(listeners(removed.mock.calls)).toEqual(listeners(added.mock.calls))
    wrapper.unmount()
  })
})

// Touch: the browser sends pointerup first and the compat mousedown, which moves
// focus and blurs the field, in a later task. Pen and unknown pointer types are
// handled like touch, so the pen cases replay the same order of events.
describe('submit intent: touch and pen', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it.each(['touch', 'pen'])(
    'a %s tap: the field blurs after pointerup and after pending timers, and that blur does not validate',
    async (pointerType) => {
      const { ctx, api, wrapper, fire, firePointer } = mountForm()
      firePointer('.save', 'pointerdown', pointerType)
      firePointer('.save', 'pointerup', pointerType)
      vi.runAllTimers()

      await wrapper.find('.name').trigger('blur')
      expect(api.errors.value).toEqual([])
      expect(ctx.submitIntent.value).toBe(true)

      fire('.save', 'click')
      expect(ctx.submitIntent.value).toBe(false)
      wrapper.unmount()
    },
  )

  it('a tap that moves focus to the button is released by that focusin, after the blur', async () => {
    const { ctx, api, wrapper, fire, firePointer } = mountForm()
    firePointer('.save', 'pointerdown', 'touch')
    firePointer('.save', 'pointerup', 'touch')
    vi.runAllTimers()

    await wrapper.find('.name').trigger('blur')
    fire('.save', 'focusin')
    expect(api.errors.value).toEqual([])
    expect(ctx.submitIntent.value).toBe(false)
    wrapper.unmount()
  })

  it('a pointerup of an unknown pointer type is handled like touch', () => {
    const { ctx, wrapper, firePointer } = mountForm()
    firePointer('.save', 'pointerdown', '')
    firePointer('.save', 'pointerup', '')
    vi.runAllTimers()
    expect(ctx.submitIntent.value).toBe(true)
    wrapper.unmount()
  })

  it('a plain pointerup event without a pointerType does not release either, a click does', () => {
    const { ctx, wrapper, fire } = mountForm()
    fire('.save', 'pointerdown')
    fire('.save', 'pointerup')
    vi.runAllTimers()
    expect(ctx.submitIntent.value).toBe(true)

    fire('.save', 'click')
    expect(ctx.submitIntent.value).toBe(false)
    wrapper.unmount()
  })

  it('a touch press that ends with pointerup and no click keeps the intent until the next press in the form', () => {
    const { ctx, wrapper, firePointer } = mountForm()
    firePointer('.save', 'pointerdown', 'touch')
    document.body.dispatchEvent(pointerEvent('pointerup', 'touch'))
    vi.runAllTimers()
    expect(ctx.submitIntent.value).toBe(true)

    firePointer('.other', 'pointerdown', 'touch')
    expect(ctx.submitIntent.value).toBe(false)
    wrapper.unmount()
  })

  it.each(['touch', 'pen'])('a cancelled %s press is released', (pointerType) => {
    const { ctx, wrapper, firePointer } = mountForm()
    firePointer('.save', 'pointerdown', pointerType)
    document.body.dispatchEvent(pointerEvent('pointercancel', pointerType))
    expect(ctx.submitIntent.value).toBe(true)
    vi.runAllTimers()
    expect(ctx.submitIntent.value).toBe(false)
    wrapper.unmount()
  })
})

describe('useField: validateOn', () => {
  it("default ('blur'): blur validates, a model change validates only while errors are shown", async () => {
    const { api, model, wrapper } = mountForm()
    model.value = 'a'
    model.value = ''
    await nextTick()
    expect(api.errors.value).toEqual([])
    await wrapper.find('.name').trigger('blur')
    expect(api.errors.value).toHaveLength(1)
    model.value = 'Ada'
    await nextTick()
    expect(api.errors.value).toEqual([])
    wrapper.unmount()
  })

  it("'submit': blur does not validate; validateAll does, and then edits update the errors", async () => {
    const { ctx, api, model, wrapper } = mountForm('submit')
    await wrapper.find('.name').trigger('blur')
    expect(api.onBlur('')).toEqual([])
    expect(api.errors.value).toEqual([])

    expect(ctx.validateAll()).toBe(false)
    expect(api.errors.value).toHaveLength(1)
    model.value = 'Ada'
    await nextTick()
    expect(api.errors.value).toEqual([])
    wrapper.unmount()
  })

  it("'input': every model change validates, also before any error is shown; blur validates too", async () => {
    const { api, model, wrapper } = mountForm('input')
    model.value = 'Ada'
    await nextTick()
    expect(api.errors.value).toEqual([])
    model.value = ''
    await nextTick()
    expect(api.errors.value.map((e) => e.key)).toEqual(['required'])

    model.value = 'Ada'
    await nextTick()
    model.value = ''
    expect(api.onBlur().map((e) => e.key)).toEqual(['required'])
    wrapper.unmount()
  })

  it('accepts a ref or getter and follows it', async () => {
    const mode = ref<'blur' | 'input' | 'submit' | undefined>('submit')
    const { api, model, wrapper } = mountForm(() => mode.value)
    expect(api.onBlur()).toEqual([])

    mode.value = undefined
    expect(api.onBlur()).toHaveLength(1)

    model.value = 'Ada'
    await nextTick()
    mode.value = 'input'
    model.value = ''
    await nextTick()
    expect(api.errors.value).toHaveLength(1)
    wrapper.unmount()
  })
})
