import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { computed, createApp, defineComponent, h, nextTick } from 'vue'
import { mount } from '@vue/test-utils'
import * as testing from '../../src/testing/index'
import { withForm, type FormHost } from '../../src/testing/index'
import { useField, useForm, rules, type FormContext } from '../../src/index'

const TextInput = defineComponent({
  props: {
    modelValue: { type: String, default: '' },
    attribute: { type: String, required: true },
    label: { type: String, default: '' },
  },
  emits: ['update:modelValue'],
  setup(props, { emit, slots }) {
    const value = computed({ get: () => props.modelValue, set: (v) => emit('update:modelValue', v) })
    const f = useField({
      attribute: () => props.attribute,
      modelValue: value,
      validators: [rules.required(props.label)],
    })
    return () =>
      h('label', [
        props.label,
        h('input', {
          value: value.value,
          onInput: (event: Event) => (value.value = (event.target as HTMLInputElement).value),
          onBlur: f.onBlur,
        }),
        h('span', { class: 'error' }, f.firstError.value?.message ?? ''),
        slots.hint?.(),
      ])
  },
})

describe('testing entry', () => {
  it('exports exactly withForm at runtime', () => {
    expect(Object.keys(testing)).toEqual(['withForm'])
  })

  it('imports nothing but vue and the library itself, so no test runner reaches a consumer bundle', () => {
    const source = readFileSync(resolve(__dirname, '../../src/testing/index.ts'), 'utf8')
    const imported = [...source.matchAll(/from\s+'([^']+)'/g)].map((match) => match[1])
    expect(imported.length).toBeGreaterThan(0)
    expect(imported.filter((specifier) => specifier !== 'vue' && !specifier.startsWith('.'))).toEqual([])
  })
})

describe('withForm', () => {
  it('returns a host component and the form context its child finds with useForm()', () => {
    let found!: FormContext
    const Probe = defineComponent({
      setup() {
        found = useForm()
        return () => null
      },
    })
    const { host, form } = withForm(Probe)
    mount(host)
    expect(found).toBe(form)
  })

  it('the form context is usable before the host is mounted', () => {
    const { form }: FormHost = withForm(TextInput)
    expect(form.fields.value).toEqual([])
    expect(form.validateAll()).toBe(true)
    expect(form.loading.value).toBe(false)
  })

  it('props, listeners and slots given to the host reach the child', async () => {
    const updates: string[] = []
    const { host, form } = withForm(TextInput)
    const wrapper = mount(host, {
      props: {
        modelValue: '',
        attribute: 'email',
        label: 'Email',
        'onUpdate:modelValue': (v: string) => updates.push(v),
      },
      slots: { hint: () => h('em', 'We never share it') },
    })

    expect(form.fields.value.map((f) => f.attribute)).toEqual(['email'])
    expect(wrapper.find('em').text()).toBe('We never share it')

    await wrapper.find('input').setValue('ada@example.com')
    expect(updates).toEqual(['ada@example.com'])

    expect(form.validateAll()).toBe(false)
    await nextTick()
    expect(wrapper.find('.error').text()).toBe('Email cannot be blank')
  })

  it('setProps on the host updates the child', async () => {
    const { host, form } = withForm(TextInput)
    const wrapper = mount(host, { props: { modelValue: '', attribute: 'parts.1.sku' } })
    await wrapper.setProps({ attribute: 'parts.0.sku', modelValue: 'A-1' })
    expect(form.fields.value.map((f) => f.attribute)).toEqual(['parts.0.sku'])
    expect((wrapper.find('input').element as HTMLInputElement).value).toBe('A-1')
  })

  it('server errors set through the form show in the child', async () => {
    const { host, form } = withForm(TextInput)
    const wrapper = mount(host, { props: { modelValue: 'ada@example.com', attribute: 'email' } })
    expect(form.applyErrors([{ attribute: 'email', message: 'Email is taken' }])).toEqual([])
    await nextTick()
    expect(wrapper.find('.error').text()).toBe('Email is taken')
  })

  it('needs no test library: the host mounts with createApp', () => {
    const { host, form } = withForm(TextInput)
    const root = document.createElement('div')
    const app = createApp(host, { attribute: 'name', label: 'Name' })
    app.mount(root)
    expect(form.getField('name')).toBeTruthy()
    expect(root.querySelector('label')!.textContent).toContain('Name')
    app.unmount()
    expect(form.fields.value).toEqual([])
  })

  it('each call has its own form', () => {
    const first = withForm(TextInput)
    const second = withForm(TextInput)
    mount(first.host, { props: { attribute: 'a' } })
    mount(second.host, { props: { attribute: 'b' } })
    expect(first.form.fields.value.map((f) => f.attribute)).toEqual(['a'])
    expect(second.form.fields.value.map((f) => f.attribute)).toEqual(['b'])
  })
})
