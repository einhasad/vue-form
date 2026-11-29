import { describe, it, expect } from 'vitest'
import { computed, defineComponent, h, nextTick, ref, type PropType } from 'vue'
import { mount } from '@vue/test-utils'
import { useProvideForm, type FormContext } from '../../src/vue/useForm'
import { useField } from '../../src/vue/useField'
import type { Validator } from '../../src/headless/types'

interface Part {
  id: number
  sku: string
}

// Nested rows the way applications render them: a stable :key per row and an
// attribute built from the row index, which shifts when a row above is deleted.
function mountRows(attributeOf: (props: { attribute: string }) => string | (() => string)) {
  const rows = ref<Part[]>([
    { id: 1, sku: 'A' },
    { id: 2, sku: 'B' },
    { id: 3, sku: 'C' },
  ])
  let ctx!: FormContext

  const Cell = defineComponent({
    props: {
      modelValue: { type: String, required: true },
      attribute: { type: String, required: true },
      validators: { type: Array as PropType<Validator[]>, default: () => [] },
    },
    setup(props) {
      const value = computed(() => props.modelValue)
      const f = useField({ attribute: attributeOf(props), modelValue: value, validators: props.validators })
      return () => h('span', { class: 'cell' }, `${props.modelValue}:${f.firstError.value?.message ?? ''}`)
    },
  })

  const Host = defineComponent({
    setup() {
      ctx = useProvideForm()
      return () =>
        rows.value.map((row, index) =>
          h(Cell, { key: row.id, modelValue: row.sku, attribute: `parts.${index}.sku` }),
        )
    },
  })

  const wrapper = mount(Host)
  const cells = () => wrapper.findAll('.cell').map((cell) => cell.text())
  return { rows, ctx, cells }
}

describe('useField: reactive attribute', () => {
  it('reproduces the stale index: a plain string attribute is read once, so after a row delete a server error for a shifted row matches no field', async () => {
    const { rows, ctx, cells } = mountRows((props) => props.attribute)
    rows.value.splice(0, 1)
    await nextTick()

    expect(ctx.fields.value.map((f) => f.attribute)).toEqual(['parts.1.sku', 'parts.2.sku'])
    expect(ctx.setFieldErrors('parts.0.sku', [{ message: 'B is discontinued' }])).toBe(false)
    expect(cells()).toEqual(['B:', 'C:'])
  })

  it('a getter attribute follows the row index: the server error for the shifted row reaches its field', async () => {
    const { rows, ctx, cells } = mountRows((props) => () => props.attribute)
    rows.value.splice(0, 1)
    await nextTick()

    expect(ctx.fields.value.map((f) => f.attribute)).toEqual(['parts.0.sku', 'parts.1.sku'])
    expect(ctx.getField('parts.2.sku')).toBeUndefined()
    expect(ctx.setFieldErrors('parts.0.sku', [{ message: 'B is discontinued' }])).toBe(true)
    expect(ctx.setFieldErrors('parts.1.sku', [{ message: 'C is discontinued' }])).toBe(true)
    await nextTick()
    expect(cells()).toEqual(['B:B is discontinued', 'C:C is discontinued'])
  })

  it('errors stay with the row when its index shifts', async () => {
    const { rows, ctx, cells } = mountRows((props) => () => props.attribute)
    ctx.setFieldErrors('parts.2.sku', [{ message: 'C is discontinued' }])
    rows.value.splice(0, 1)
    await nextTick()

    expect(cells()).toEqual(['B:', 'C:C is discontinued'])
    expect(ctx.getField('parts.1.sku')!.errors).toEqual([{ message: 'C is discontinued' }])
  })

  it('pattern validators stay single after an index shift', async () => {
    const { rows, ctx } = mountRows((props) => () => props.attribute)
    ctx.addFieldValidatorsByPattern('parts.*.sku', [() => ({ message: 'pattern' })])
    rows.value.splice(0, 1)
    await nextTick()

    expect(ctx.validateAll()).toBe(false)
    expect(ctx.getField('parts.0.sku')!.errors).toEqual([{ message: 'pattern' }])
    expect(ctx.getField('parts.1.sku')!.errors).toEqual([{ message: 'pattern' }])
  })
})

describe('useField: attribute as a ref', () => {
  function mountNamed(initial: string, renameInSetup?: string) {
    const attribute = ref(initial)
    const model = ref('')
    let ctx!: FormContext
    let api!: ReturnType<typeof useField>
    const Inner = defineComponent({
      setup() {
        api = useField({ attribute, modelValue: model })
        if (renameInSetup) attribute.value = renameInSetup
        return () => null
      },
    })
    const Host = defineComponent({
      setup() {
        ctx = useProvideForm()
        return () => h(Inner)
      },
    })
    const wrapper = mount(Host)
    return { attribute, ctx, api, wrapper }
  }

  it('re-registers under the new attribute as soon as the ref changes', () => {
    const { attribute, ctx } = mountNamed('draft')
    const handle = ctx.getField('draft')
    const before = ctx.fields.value

    attribute.value = 'name'

    expect(ctx.getField('draft')).toBeUndefined()
    expect(ctx.getField('name')).toBe(handle)
    expect(ctx.fields.value).not.toBe(before)
    expect(ctx.fields.value).toHaveLength(1)
  })

  it('pattern validators re-match: gained under a matching attribute, dropped under another', () => {
    const { attribute, ctx, api } = mountNamed('draft')
    ctx.addFieldValidatorsByPattern('parts.*.sku', [() => ({ message: 'pattern' })])
    expect(api.validate()).toEqual([])

    attribute.value = 'parts.0.sku'
    expect(api.validate()).toEqual([{ message: 'pattern' }])

    attribute.value = 'parts.1.sku'
    expect(api.validate()).toEqual([{ message: 'pattern' }])

    attribute.value = 'draft'
    expect(api.validate()).toEqual([])
  })

  it('a rename between setup and mount registers once, under the latest attribute', () => {
    const { ctx } = mountNamed('draft', 'name')
    expect(ctx.fields.value.map((f) => f.attribute)).toEqual(['name'])
  })

  it('a rename after unmount does not register the field again', () => {
    const { attribute, ctx, wrapper } = mountNamed('draft')
    wrapper.unmount()
    attribute.value = 'name'
    expect(ctx.fields.value).toEqual([])
  })

  it('outside a form a changing attribute is harmless', () => {
    const attribute = ref('draft')
    const model = ref('')
    let api!: ReturnType<typeof useField>
    const Inner = defineComponent({
      setup() {
        api = useField({ attribute, modelValue: model, validators: [() => ({ message: 'always' })] })
        return () => null
      },
    })
    mount(Inner)
    attribute.value = 'name'
    expect(api.validate()).toEqual([{ message: 'always' }])
  })
})
