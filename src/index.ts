// Public main barrel — fully headless.
// No Vue components ship in this package; consumers wire their own UI layer
// (Ant Design, Naive, PrimeVue, native HTML, …) on top of the composables
// and headless classes below.

// Composables
export { useForm, useFormLoading, useFormOptional, useProvideForm } from './vue/useForm'
export type { FormContext, SubmitOptions } from './vue/useForm'
export type { SubmitIntentListeners } from './vue/submitIntent'
export { useField } from './vue/useField'
export type { UseFieldOptions, UseFieldReturn, ValidateOn } from './vue/useField'
export { useFieldArray } from './vue/useFieldArray'
export type { FieldArrayRow, UseFieldArrayOptions } from './vue/useFieldArray'

// Strings
export {
  setStrings,
  getStrings,
  resetStrings,
  interpolate,
} from './headless/strings'
export type { Strings } from './headless/strings'

// Types
export type {
  Validator,
  SyncValidator,
  FieldHandle,
  FieldError,
  AttributeError,
  ApplyErrorsOptions,
} from './headless/types'

// Validator factories
import * as rules from './headless/rules'
export { rules }
export type { DateParser, DateRuleOptions } from './headless/rules'
