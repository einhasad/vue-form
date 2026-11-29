import { hasInjectionContext, provide, inject, ref, type InjectionKey, type Ref } from 'vue'
import { Form } from '../headless/Form'
import { getStrings } from '../headless/strings'
import { createSubmitIntent, type SubmitIntentListeners } from './submitIntent'
import type {
  ApplyErrorsOptions,
  AttributeError,
  FieldError,
  FieldHandle,
  Validator,
} from '../headless/types'

// Module-private — never exported. Outside callers cannot bypass useForm/useFormOptional/useProvideForm.
const FORM_KEY: InjectionKey<FormContext> = Symbol('vue-form')

export interface SubmitOptions {
  onError?(reason: unknown): void | Promise<void>
}

export interface FormContext {
  register(h: FieldHandle): void
  unregister(h: FieldHandle): void
  getField(attribute: string): FieldHandle | undefined
  fields: Ref<FieldHandle[]>

  validateAll(): boolean
  validateAllAsync(): Promise<boolean>
  hasErrors(): boolean
  clearErrors(): void

  setFieldErrors(attribute: string, errors: FieldError[]): boolean
  setFieldValidators(attribute: string, validators: Validator[]): void
  addFieldValidator(attribute: string, validator: Validator): void
  addFieldValidatorsByPattern(pattern: string, validators: Validator[]): () => void

  setFormErrors(errors: FieldError[]): void
  applyErrors(list: readonly AttributeError[], options?: ApplyErrorsOptions): FieldError[]

  formErrors: Ref<FieldError[]>
  loading: Ref<boolean>

  submit<R>(send: () => Promise<R>, options?: SubmitOptions): Promise<R | undefined>

  submitIntent: Ref<boolean>
  submitIntentListeners: SubmitIntentListeners
}

// createFormContext / provideFormContext are not re-exported from the package
// entry: applications go through useProvideForm. The ./testing host uses them
// to hand out the context before anything is mounted.
export function createFormContext(): FormContext {
  const form = new Form()
  const fields = ref<FieldHandle[]>([])
  const formErrors = ref<FieldError[]>([])
  const loading = ref(false)
  const { submitIntent, submitIntentListeners } = createSubmitIntent()

  const ctx: FormContext = {
    register(h) {
      form.register(h)
      fields.value = form.getFields()
    },
    unregister(h) {
      form.unregister(h)
      fields.value = form.getFields()
    },
    getField: (attribute) => form.getField(attribute),
    fields,

    validateAll: () => form.validateAll(),
    validateAllAsync: () => form.validateAllAsync(),
    hasErrors: () => form.hasErrors(),
    clearErrors() {
      form.clearErrors()
      formErrors.value = []
    },

    setFieldErrors(attribute, errors) {
      const field = form.getField(attribute)
      field?.setErrors(errors)
      return field !== undefined
    },
    setFieldValidators(attribute, validators) {
      form.setFieldValidators(attribute, validators)
    },
    addFieldValidator(attribute, validator) {
      form.addFieldValidator(attribute, validator)
    },
    addFieldValidatorsByPattern(pattern, validators) {
      return form.addFieldValidatorsByPattern(pattern, validators)
    },

    setFormErrors(errors) {
      formErrors.value = errors
    },
    applyErrors: (list, options) => form.applyErrors(list, options),

    formErrors,
    loading,

    // Opt-in: the sequence every consumer wrote by hand. `loading` is on from
    // the async validation, not only around `send`, so a second click that
    // lands while validators are still running cannot start a second request.
    async submit(send, options = {}) {
      submitIntent.value = false
      if (loading.value) return undefined
      ctx.clearErrors()
      if (!form.validateAll()) return undefined
      loading.value = true
      try {
        if (!(await form.validateAllAsync())) return undefined
        return await send()
      } catch (reason) {
        if (!options.onError) throw reason
        await options.onError(reason)
      } finally {
        loading.value = false
      }
      return undefined
    },

    submitIntent,
    submitIntentListeners,
  }

  return ctx
}

export function provideFormContext(ctx: FormContext): void {
  provide(FORM_KEY, ctx)
}

export function useProvideForm(): FormContext {
  const ctx = createFormContext()
  provideFormContext(ctx)
  return ctx
}

export function useForm(): FormContext {
  const ctx = useFormOptional()
  if (!ctx) throw new Error(getStrings().errFormMissing)
  return ctx
}

// For widgets that also work standalone: undefined (no warning, no throw)
// when there is no useProvideForm ancestor or no setup/injection context.
export function useFormOptional(): FormContext | undefined {
  return hasInjectionContext() ? inject(FORM_KEY, undefined) : undefined
}

// For controls that follow the form's loading state but are also rendered
// outside a form (a shared Save button): false there, never throws or warns.
export function useFormLoading(): Ref<boolean> {
  return useFormOptional()?.loading ?? ref(false)
}
