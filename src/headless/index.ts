import * as rules from './rules'

export { Form } from './Form'
export { Field } from './Field'
export { rules }
export type { DateParser, DateRuleOptions } from './rules'
export type {
  Validator,
  SyncValidator,
  FieldHandle,
  FieldError,
  AttributeError,
  ApplyErrorsOptions,
} from './types'
export {
  setStrings,
  getStrings,
  resetStrings,
  interpolate,
} from './strings'
export type { Strings } from './strings'
