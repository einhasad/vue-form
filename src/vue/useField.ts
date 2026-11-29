import {
  computed,
  isRef,
  onMounted,
  onUnmounted,
  ref,
  toValue,
  watch,
  type ComputedRef,
  type MaybeRefOrGetter,
  type Ref,
} from 'vue'
import { Field } from '../headless/Field'
import type { FieldError, FieldHandle, Validator } from '../headless/types'
import { useFormOptional } from './useForm'

export type ValidateOn = 'blur' | 'input' | 'submit'

export interface UseFieldOptions {
  attribute: MaybeRefOrGetter<string>
  modelValue: Ref<unknown>
  validators?: MaybeRefOrGetter<Validator[] | undefined>
  validateOn?: MaybeRefOrGetter<ValidateOn | undefined>
}

export interface UseFieldReturn {
  errors: Ref<FieldError[]>
  isInvalid: ComputedRef<boolean>
  firstError: ComputedRef<FieldError | undefined>
  validate: (value?: unknown) => FieldError[]
  validateAsync: (value?: unknown) => Promise<FieldError[]>
  onBlur: (value?: unknown) => FieldError[]
}

// `@blur="f.onBlur"` hands the handler a DOM event; that is not a value to validate.
const isDomEvent = (candidate: unknown): boolean =>
  typeof candidate === 'object' &&
  candidate !== null &&
  'target' in candidate &&
  typeof (candidate as { preventDefault?: unknown }).preventDefault === 'function'

export function useField(opts: UseFieldOptions): UseFieldReturn {
  const formCtx = useFormOptional()
  const errors = ref<FieldError[]>([])

  // A plain array is copied once; a ref or getter is read at each validation.
  const validators = opts.validators
  const field = new Field(
    toValue(opts.attribute),
    isRef(validators) || typeof validators === 'function'
      ? () => toValue(validators) ?? []
      : validators ?? [],
    opts.modelValue.value,
  )

  const sync = () => {
    errors.value = [...field.errors]
  }

  // The watcher below runs after the current tick, so code that changes the
  // model and validates in the same tick would see the old value without this.
  const pullModel = () => {
    field.value = opts.modelValue.value
  }

  // A widget that validates right after emitting still sees its old prop, so it
  // passes the emitted value; without one (or with a DOM event) the model is read.
  const pullValue = (pending: unknown[]) => {
    if (pending.length && !isDomEvent(pending[0])) field.value = pending[0]
    else pullModel()
  }

  const validateOn = (): ValidateOn => toValue(opts.validateOn) ?? 'blur'

  // Mirror the Vue model into the headless field. If errors are already shown,
  // re-validate inline so the user sees them clear/update as they type.
  watch(opts.modelValue, (v) => {
    field.value = v
    if (errors.value.length || validateOn() === 'input') {
      field.validate()
      sync()
    }
  })

  const validate = (...pending: [value?: unknown]): FieldError[] => {
    pullValue(pending)
    field.validate()
    sync()
    return errors.value
  }

  const validateAsync = async (...pending: [value?: unknown]): Promise<FieldError[]> => {
    pullValue(pending)
    await field.validateAsync()
    sync()
    return errors.value
  }

  // While the submit control is being pressed the blur belongs to that press:
  // the submit validates every field anyway.
  const onBlur = (...pending: [value?: unknown]): FieldError[] => {
    if (validateOn() === 'submit' || formCtx?.submitIntent.value) return errors.value
    return validate(...pending)
  }

  // Adapter handle — the form holds this and uses it for validateAll, etc.
  // Wrapping mutations through sync() keeps the local Vue ref reactive.
  const handle: FieldHandle = {
    attribute: field.attribute,
    get errors() {
      return field.errors
    },
    validate: () => {
      validate()
      return field.errors
    },
    validateAsync: async () => {
      await validateAsync()
      return field.errors
    },
    setValidators: (vs) => field.setValidators(vs),
    addValidator: (v) => field.addValidator(v),
    removeValidator: (v) => field.removeValidator(v),
    setErrors: (es) => {
      pullModel()
      field.setErrors(es)
      sync()
    },
    addError: (e) => {
      pullModel()
      field.addError(e)
      sync()
    },
    clearErrors: () => {
      field.clearErrors()
      sync()
    },
  }

  // Without a form the field still validates locally; it just isn't registered.
  if (formCtx) {
    let registered = false
    onMounted(() => {
      formCtx.register(handle)
      registered = true
    })
    onUnmounted(() => {
      registered = false
      formCtx.unregister(handle)
    })

    // Rows that build their attribute from an index get a new one when a row
    // above is removed. Registering again keeps the field's position and lets
    // the form re-match pattern validators. Sync, so a lookup by the new
    // attribute works as soon as the source changes.
    const attribute = opts.attribute
    if (isRef(attribute) || typeof attribute === 'function') {
      watch(
        () => toValue(attribute),
        (renamed) => {
          handle.attribute = renamed
          if (registered) formCtx.register(handle)
        },
        { flush: 'sync' },
      )
    }
  }

  return {
    errors,
    isInvalid: computed(() => errors.value.length > 0),
    firstError: computed<FieldError | undefined>(() => errors.value[0]),
    validate,
    validateAsync,
    onBlur,
  }
}
