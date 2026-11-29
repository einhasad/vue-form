import type { ApplyErrorsOptions, AttributeError, FieldError, FieldHandle, Validator } from './types'

interface PatternEntry {
  pattern: string
  regex: RegExp
  validators: Validator[]
}

// "parts.*.sku" → /^parts\.[^.]+\.sku$/
// "*" matches one dotted segment (no embedded dots).
function patternToRegex(pattern: string): RegExp {
  const escaped = pattern
    .split('.')
    .map((seg) =>
      seg === '*' ? '[^.]+' : seg.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
    )
    .join('\\.')
  return new RegExp(`^${escaped}$`)
}

const ownedCopy =
  (v: Validator): Validator =>
  (value) =>
    v(value)

export class Form {
  private fields: FieldHandle[] = []
  private patternValidators: PatternEntry[] = []
  // What each registered handle received from patterns, so it can be taken
  // back even after the handle's attribute changed.
  private patternValidatorsOf = new Map<FieldHandle, Validator[]>()

  /**
   * A new field inherits validators from every pattern that matches its
   * attribute. Registering a handle that is already registered keeps its
   * position and re-matches the patterns — call it after changing the
   * handle's attribute.
   */
  register(h: FieldHandle): void {
    if (this.fields.includes(h)) this.detachPatternValidators(h)
    else this.fields.push(h)
    const inherited = this.patternValidators
      .filter((pv) => pv.regex.test(h.attribute))
      .flatMap((pv) => pv.validators)
    for (const v of inherited) h.addValidator(v)
    this.patternValidatorsOf.set(h, inherited)
  }

  unregister(h: FieldHandle): void {
    const i = this.fields.indexOf(h)
    if (i < 0) return
    this.fields.splice(i, 1)
    this.detachPatternValidators(h)
  }

  private detachPatternValidators(h: FieldHandle): void {
    for (const v of this.patternValidatorsOf.get(h)!) h.removeValidator?.(v)
    this.patternValidatorsOf.delete(h)
  }

  getField(attribute: string): FieldHandle | undefined {
    return this.fields.find((f) => f.attribute === attribute)
  }

  getFields(): FieldHandle[] {
    return this.fields.slice()
  }

  /** Sync validation pass — Promise-returning validators are skipped. */
  validateAll(): boolean {
    let ok = true
    for (const f of this.fields) {
      const errs = f.validate()
      if (errs.length) ok = false
    }
    return ok
  }

  /** Async validation pass — awaits every validator across every field. */
  async validateAllAsync(): Promise<boolean> {
    let ok = true
    await Promise.all(
      this.fields.map(async (f) => {
        const errs = await f.validateAsync()
        if (errs.length) ok = false
      }),
    )
    return ok
  }

  hasErrors(): boolean {
    return this.fields.some((f) => f.errors.length > 0)
  }

  clearErrors(): void {
    for (const f of this.fields) f.clearErrors()
  }

  /**
   * Puts server errors on every field registered under their attribute (two
   * widgets may share one) and returns the entries no field matched.
   * `normalize` is applied to both sides of the comparison. A field
   * registered without an attribute has no name to match and is skipped.
   */
  applyErrors(list: readonly AttributeError[], options: ApplyErrorsOptions = {}): FieldError[] {
    const normalize = options.normalize ?? ((attribute: string) => attribute)
    const errorsByAttribute = new Map<string, FieldError[]>()
    for (const { attribute, ...error } of list) {
      const key = normalize(attribute)
      errorsByAttribute.set(key, [...(errorsByAttribute.get(key) ?? []), error])
    }
    const matched = new Set<string>()
    for (const f of this.fields) {
      if (!f.attribute) continue
      const key = normalize(f.attribute)
      const errors = errorsByAttribute.get(key)
      if (!errors) continue
      f.setErrors([...errors])
      matched.add(key)
    }
    return list.filter((entry) => !matched.has(normalize(entry.attribute)))
  }

  setFieldValidators(attribute: string, validators: Validator[]): void {
    this.getField(attribute)?.setValidators(validators)
  }

  addFieldValidator(attribute: string, validator: Validator): void {
    this.getField(attribute)?.addValidator(validator)
  }

  /**
   * Adds validators to every field whose attribute matches a dotted wildcard
   * pattern (e.g. "parts.*.sku" matches "parts.0.sku", "parts.1.sku", …).
   * Applies to fields registered now AND any registered later — useful for
   * server-driven schemas that describe rules for array items, where the
   * concrete row indexes don't exist yet. Returns a disposer that removes the
   * pattern and its validators again.
   */
  addFieldValidatorsByPattern(
    pattern: string,
    validators: Validator[],
  ): () => void {
    const entry: PatternEntry = {
      pattern,
      regex: patternToRegex(pattern),
      validators: validators.map(ownedCopy),
    }
    this.patternValidators.push(entry)
    for (const f of this.fields) {
      if (entry.regex.test(f.attribute)) {
        for (const v of entry.validators) f.addValidator(v)
        this.patternValidatorsOf.get(f)!.push(...entry.validators)
      }
    }
    return () => this.removePattern(entry)
  }

  private removePattern(entry: PatternEntry): void {
    const i = this.patternValidators.indexOf(entry)
    if (i < 0) return
    this.patternValidators.splice(i, 1)
    for (const [f, inherited] of this.patternValidatorsOf) {
      const fromEntry = inherited.filter((v) => entry.validators.includes(v))
      for (const v of fromEntry) f.removeValidator?.(v)
      this.patternValidatorsOf.set(f, inherited.filter((v) => !fromEntry.includes(v)))
    }
  }
}
