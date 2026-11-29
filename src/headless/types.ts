export interface FieldError {
  message: string
  // Open shape — extensible via TS interface merging by consumers.
  // The library's built-in validators may set: key?: string
  key?: string
  [extra: string]: unknown
}

// What a server reports per field. A type alias, not an interface, so
// objects typed by your own API interfaces are assignable.
export type AttributeError = { attribute: string; message: string }

export interface ApplyErrorsOptions {
  normalize?(attribute: string): string
}

export type Validator =
  (value: unknown) => FieldError | undefined | Promise<FieldError | undefined>

export type SyncValidator = (value: unknown) => FieldError | undefined

export interface FieldHandle {
  attribute: string
  errors: FieldError[]
  validate(): FieldError[]
  validateAsync(): Promise<FieldError[]>
  setValidators(validators: Validator[]): void
  addValidator(validator: Validator): void
  removeValidator?(validator: Validator): void
  setErrors(errors: FieldError[]): void
  addError(error: FieldError): void
  clearErrors(): void
}
