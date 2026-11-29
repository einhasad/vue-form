import { describe, it, expect } from 'vitest'
import { computed, defineComponent, h, nextTick, reactive, ref } from 'vue'
import { mount } from '@vue/test-utils'
import { useProvideForm, type FormContext } from '../../src/vue/useForm'
import { useField } from '../../src/vue/useField'
import { useFieldArray } from '../../src/vue/useFieldArray'

interface Part {
  id?: number | null
  sku: string
}

describe('useFieldArray', () => {
  it('gives rows without an id a key that stays with the row through delete, insert and reorder', () => {
    const list = ref<Part[]>([{ sku: 'A' }, { sku: 'B' }, { sku: 'C' }])
    const rows = useFieldArray(list)
    const keyOf = (sku: string) => rows.value.find((r) => r.row.sku === sku)!.key
    const [a, b, c] = ['A', 'B', 'C'].map(keyOf)
    expect(new Set([a, b, c]).size).toBe(3)

    list.value.splice(0, 1)
    expect(rows.value.map((r) => [r.index, r.row.sku, r.key])).toEqual([
      [0, 'B', b],
      [1, 'C', c],
    ])

    list.value.unshift({ sku: 'D' })
    list.value.reverse()
    expect(rows.value.map((r) => r.row.sku)).toEqual(['C', 'B', 'D'])
    expect(keyOf('B')).toBe(b)
    expect(keyOf('C')).toBe(c)
    expect([a, b, c]).not.toContain(keyOf('D'))
  })

  it('exposes the reactive row, so v-model on it writes to the list', () => {
    const list = ref<Part[]>([{ sku: 'A' }])
    const rows = useFieldArray(list)
    rows.value[0].row.sku = 'changed'
    expect(list.value[0].sku).toBe('changed')
  })

  it('key as a property name uses that property and falls back to a generated key while it is empty', () => {
    const list = ref<Part[]>([{ id: 7, sku: 'saved' }, { sku: 'new' }, { id: null, sku: 'new too' }, { id: 0, sku: 'zero' }])
    const rows = useFieldArray(list, { key: 'id' })
    const keys = rows.value.map((r) => r.key)
    expect(keys[0]).toBe(7)
    expect(keys[3]).toBe(0)
    expect(typeof keys[1]).toBe('string')
    expect(typeof keys[2]).toBe('string')
    expect(keys[1]).not.toBe(keys[2])

    list.value.splice(0, 1)
    expect(rows.value.map((r) => r.key)).toEqual([keys[1], keys[2], 0])
  })

  it('key as a function receives the row', () => {
    const list = ref<Part[]>([{ id: 7, sku: 'A' }, { sku: 'B' }])
    const rows = useFieldArray(list, { key: (row) => (row.id ? `part-${row.id}` : undefined) })
    expect(rows.value[0].key).toBe('part-7')
    expect(typeof rows.value[1].key).toBe('string')
    expect(rows.value[1].key).not.toBe('part-7')
  })

  it('rows that are not objects are keyed by index', () => {
    const rows = useFieldArray(ref(['a', 'b', null]))
    expect(rows.value.map((r) => r.key)).toEqual([0, 1, 2])
  })

  it('accepts a getter and treats a missing list as empty', () => {
    const data = reactive<{ parts?: Part[] | null }>({})
    const rows = useFieldArray(() => data.parts)
    expect(rows.value).toEqual([])
    data.parts = null
    expect(rows.value).toEqual([])
    data.parts = [{ sku: 'A' }]
    expect(rows.value.map((r) => r.row.sku)).toEqual(['A'])
  })

  it('a row replaced by another object is a new row with a new key', () => {
    const list = ref<Part[]>([{ sku: 'A' }])
    const rows = useFieldArray(list)
    const before = rows.value[0].key
    list.value[0] = { sku: 'A' }
    expect(rows.value[0].key).not.toBe(before)
  })

  it('with a getter attribute keeps errors on their row and server paths on the visible index after a delete', async () => {
    const list = ref<Part[]>([{ sku: 'A' }, { sku: 'B' }, { sku: 'C' }])
    let ctx!: FormContext

    const Cell = defineComponent({
      props: {
        modelValue: { type: String, required: true },
        attribute: { type: String, required: true },
      },
      setup(props) {
        const f = useField({ attribute: () => props.attribute, modelValue: computed(() => props.modelValue) })
        return () => h('span', { class: 'cell' }, `${props.modelValue}:${f.firstError.value?.message ?? ''}`)
      },
    })
    const Host = defineComponent({
      setup() {
        ctx = useProvideForm()
        const rows = useFieldArray(list)
        return () =>
          rows.value.map(({ key, index, row }) =>
            h(Cell, { key, modelValue: row.sku, attribute: `parts.${index}.sku` }),
          )
      },
    })
    const wrapper = mount(Host)
    const cells = () => wrapper.findAll('.cell').map((cell) => cell.text())

    ctx.setFieldErrors('parts.2.sku', [{ message: 'C is discontinued' }])
    list.value.splice(0, 1)
    await nextTick()
    expect(cells()).toEqual(['B:', 'C:C is discontinued'])

    expect(ctx.setFieldErrors('parts.0.sku', [{ message: 'B is discontinued' }])).toBe(true)
    await nextTick()
    expect(cells()).toEqual(['B:B is discontinued', 'C:C is discontinued'])
  })
})
