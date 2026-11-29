import { describe, it, expect, vi } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import { mount } from '@vue/test-utils'
import { useProvideForm, type FormContext } from '../../src/vue/useForm'
import { useField } from '../../src/vue/useField'
import * as rules from '../../src/headless/rules'
import type { Validator } from '../../src/headless/types'

function mountForm(initial: string, extra: Validator[] = []) {
  const model = ref(initial)
  let ctx!: FormContext
  const Inner = defineComponent({
    setup() {
      useField({ attribute: 'name', modelValue: model, validators: [rules.required('Name'), ...extra] })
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
  return { ctx, model }
}

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

describe('FormContext.submit', () => {
  it('clears old errors, validates, toggles loading around send and resolves with its result', async () => {
    const { ctx } = mountForm('Ada')
    ctx.setFieldErrors('name', [{ message: 'taken on the last submit' }])
    ctx.setFormErrors([{ message: 'last submit failed' }])
    const pending = deferred<{ id: number }>()
    const send = vi.fn(() => pending.promise)

    const submitted = ctx.submit(send)
    expect(ctx.formErrors.value).toEqual([])
    expect(ctx.hasErrors()).toBe(false)
    expect(ctx.loading.value).toBe(true)
    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1))
    expect(ctx.loading.value).toBe(true)

    pending.resolve({ id: 7 })
    expect(await submitted).toEqual({ id: 7 })
    expect(ctx.loading.value).toBe(false)
  })

  it('does not send when sync validation fails: resolves undefined, shows the errors, never turns loading on', async () => {
    const { ctx } = mountForm('')
    const send = vi.fn(async () => 'sent')

    const submitted = ctx.submit(send)
    expect(ctx.loading.value).toBe(false)
    expect(await submitted).toBeUndefined()
    expect(send).not.toHaveBeenCalled()
    expect(ctx.getField('name')!.errors.map((e) => e.key)).toEqual(['required'])
  })

  it('awaits async validators with loading on and does not send when they fail', async () => {
    const check = deferred<{ message: string } | undefined>()
    const { ctx } = mountForm('Ada', [() => check.promise])
    const send = vi.fn(async () => 'sent')

    const submitted = ctx.submit(send)
    expect(ctx.loading.value).toBe(true)
    check.resolve({ message: 'already registered' })

    expect(await submitted).toBeUndefined()
    expect(send).not.toHaveBeenCalled()
    expect(ctx.loading.value).toBe(false)
    expect(ctx.getField('name')!.errors).toEqual([{ message: 'already registered' }])
  })

  it('skips a second call while the first is sending: one request, errors untouched', async () => {
    const { ctx } = mountForm('Ada')
    const pending = deferred<string>()
    const send = vi.fn(() => pending.promise)

    const first = ctx.submit(send)
    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1))
    ctx.setFormErrors([{ message: 'shown meanwhile' }])
    expect(await ctx.submit(send)).toBeUndefined()
    expect(ctx.formErrors.value).toEqual([{ message: 'shown meanwhile' }])

    pending.resolve('done')
    expect(await first).toBe('done')
    expect(send).toHaveBeenCalledTimes(1)
  })

  it('skips a double click that lands while async validation is still running', async () => {
    const check = deferred<undefined>()
    const { ctx } = mountForm('Ada', [() => check.promise])
    const send = vi.fn(async () => 'sent')

    const first = ctx.submit(send)
    const second = ctx.submit(send)
    check.resolve(undefined)

    expect(await second).toBeUndefined()
    expect(await first).toBe('sent')
    expect(send).toHaveBeenCalledTimes(1)
  })

  it('skips while the consumer has set loading itself', async () => {
    const { ctx } = mountForm('Ada')
    ctx.loading.value = true
    const send = vi.fn(async () => 'sent')
    expect(await ctx.submit(send)).toBeUndefined()
    expect(send).not.toHaveBeenCalled()
    expect(ctx.loading.value).toBe(true)
  })

  it('hands a rejection to onError, resolves undefined and turns loading off after the handler', async () => {
    const { ctx } = mountForm('Ada')
    const failure = { response: { status: 422 } }
    const loadingInHandler: boolean[] = []
    const onError = vi.fn((reason: unknown) => {
      loadingInHandler.push(ctx.loading.value)
      ctx.setFormErrors([{ message: `failed: ${JSON.stringify(reason)}` }])
    })

    expect(await ctx.submit(() => Promise.reject(failure), { onError })).toBeUndefined()
    expect(onError).toHaveBeenCalledWith(failure)
    expect(loadingInHandler).toEqual([true])
    expect(ctx.loading.value).toBe(false)
    expect(ctx.formErrors.value[0].message).toContain('422')
  })

  it('awaits an async onError before turning loading off', async () => {
    const { ctx } = mountForm('Ada')
    const handled = deferred<void>()
    const submitted = ctx.submit(() => Promise.reject(new Error('down')), { onError: () => handled.promise })
    await vi.waitFor(() => expect(ctx.loading.value).toBe(true))
    await Promise.resolve()
    expect(ctx.loading.value).toBe(true)
    handled.resolve()
    expect(await submitted).toBeUndefined()
    expect(ctx.loading.value).toBe(false)
  })

  it('without onError the rejection is not swallowed: submit rejects and loading is off', async () => {
    const { ctx } = mountForm('Ada')
    const failure = new Error('network down')
    await expect(ctx.submit(() => Promise.reject(failure))).rejects.toBe(failure)
    expect(ctx.loading.value).toBe(false)
  })

  it('an onError that throws makes submit reject with that error and loading is off', async () => {
    const { ctx } = mountForm('Ada')
    const rethrown = new Error('not an API error')
    await expect(
      ctx.submit(() => Promise.reject(new Error('original')), {
        onError: () => {
          throw rethrown
        },
      }),
    ).rejects.toBe(rethrown)
    expect(ctx.loading.value).toBe(false)
  })

  it('treats a send that throws synchronously like a rejection', async () => {
    const { ctx } = mountForm('Ada')
    const onError = vi.fn()
    const thrown = new Error('bad payload')
    const send = (): Promise<string> => {
      throw thrown
    }
    expect(await ctx.submit(send, { onError })).toBeUndefined()
    expect(onError).toHaveBeenCalledWith(thrown)
  })

  it('a rejecting async validator goes the same way as a failed send', async () => {
    const lookupDown = new Error('lookup down')
    const { ctx } = mountForm('Ada', [() => Promise.reject(lookupDown)])
    const send = vi.fn(async () => 'sent')
    const onError = vi.fn()

    expect(await ctx.submit(send, { onError })).toBeUndefined()
    expect(onError).toHaveBeenCalledWith(lookupDown)
    expect(send).not.toHaveBeenCalled()
    expect(ctx.loading.value).toBe(false)
  })

  it('can be called again after it finished', async () => {
    const { ctx, model } = mountForm('')
    const send = vi.fn(async () => 'sent')
    expect(await ctx.submit(send)).toBeUndefined()
    model.value = 'Ada'
    expect(await ctx.submit(send)).toBe('sent')
    expect(await ctx.submit(send)).toBe('sent')
    expect(send).toHaveBeenCalledTimes(2)
  })
})

describe('FormContext.applyErrors', () => {
  it('shows the matched errors on their fields and returns the unmatched ones for the form', async () => {
    const model = ref('Ada')
    let ctx!: FormContext
    let name!: ReturnType<typeof useField>
    const Inner = defineComponent({
      setup() {
        name = useField({ attribute: 'name', modelValue: model })
        return () => null
      },
    })
    const Host = defineComponent({
      setup() {
        ctx = useProvideForm()
        return () => [h(Inner)]
      },
    })
    mount(Host)

    const envelope = [
      { attribute: 'Name', message: 'Name is taken' },
      { attribute: 'plan', message: 'Plan is not available' },
    ]
    const saved = await ctx.submit(() => Promise.reject({ status: 422, result: envelope }), {
      onError: (reason) => {
        const { result } = reason as { result: typeof envelope }
        ctx.setFormErrors(ctx.applyErrors(result, { normalize: (attribute) => attribute.toLowerCase() }))
      },
    })

    expect(saved).toBeUndefined()
    expect(name.errors.value).toEqual([{ message: 'Name is taken' }])
    expect(ctx.formErrors.value).toEqual([{ attribute: 'plan', message: 'Plan is not available' }])
  })
})

