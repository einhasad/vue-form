# @einhasad-vue/vue-form

[![npm version](https://img.shields.io/npm/v/@einhasad-vue/vue-form.svg?style=flat-square)](https://www.npmjs.com/package/@einhasad-vue/vue-form)
[![CI](https://img.shields.io/github/actions/workflow/status/einhasad/vue-form/ci.yml?branch=main&style=flat-square&label=CI)](https://github.com/einhasad/vue-form/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg?style=flat-square)](LICENSE)
[![Vue 3](https://img.shields.io/badge/vue-3.3+-42b883.svg?style=flat-square)](https://vuejs.org/)
[![TypeScript](https://img.shields.io/badge/typescript-strict-3178c6.svg?style=flat-square)](https://www.typescriptlang.org/)

A fully headless Vue 3 form library: form state, field state, validation, and a wildcard-pattern API for array-field rules. The main entry ships **no components, no widgets, no styling.** An optional adapter at `@einhasad-vue/vue-form/ant-design` provides one `FormField` wrapper if you use Ant Design Vue.

🚀 **[Live demo →](https://einhasad.github.io/vue-form/)** — runs entirely in the browser with mocked APIs (MSW).

- **Headless core.** `Form` and `Field` are pure TypeScript classes. A thin Vue layer (`useProvideForm`, `useForm`, `useField`) binds them to reactivity. No DOM, no styles, no components.
- **UI-library independent.** Bring your own UI kit. The optional `./ant-design` subpath is a thin opt-in adapter; everything else stays vanilla.
- **Transport-agnostic.** The library never inspects rejection shapes. You translate failures into per-field or form-level errors.
- **Multiple errors per field.** Validation collects every failing rule, not stop-at-first.
- **Validators are plain functions.** Sync or async, return `FieldError | undefined`. No rule-object indirection.
- **Server-driven schemas.** Install rules at runtime, including wildcard patterns for array fields with `addFieldValidatorsByPattern('parts.*.sku', …)`.
- **All strings overridable.** One call to `setStrings(partial)` retargets every built-in error message.

## Install

```sh
npm install @einhasad-vue/vue-form
```

Peer dependency: `vue ^3.3`. Runtime and the type declarations of the main entry and `/headless` work on Vue 3.3+; the TypeScript declarations of the `/ant-design` adapter require Vue 3.5+ (see [Ant Design Vue adapter](#ant-design-vue-adapter)).

## Mental model

The library has **no `<Form>` component**. You create the form context yourself with `useProvideForm()`, then build the rest of the form however you want — `<a-form>`, plain `<form>`, multi-step wizard, anything.

`useProvideForm()` provides the context to **descendant** components, so the fields live in child components (your widgets), not in the component that calls `useProvideForm()`.

```vue
<script setup lang="ts">
import { ref } from 'vue'
import { useProvideForm, rules } from '@einhasad-vue/vue-form'
import TextInput from './widgets/TextInput.vue' // your widget, see below

const formCtx = useProvideForm()
const { formErrors, loading } = formCtx

const data = ref({ name: '', email: '' })

interface ApiFailure {
  response?: { status?: number; data?: { result?: { field: string; message: string }[] } }
}

async function send(payload: typeof data.value): Promise<unknown> {
  const r = await fetch('/api/users', { method: 'POST', body: JSON.stringify(payload) })
  if (!r.ok) throw { response: { status: r.status, data: await r.json() } } satisfies ApiFailure
  return r.json()
}

// Decoding a failure is yours: the library never looks inside it. applyErrors
// puts each error on its field and returns the ones no field matched.
function onError(raw: unknown) {
  const r = raw as ApiFailure
  const result = r.response?.data?.result
  if (r.response?.status === 422 && Array.isArray(result)) {
    const errors = result.map((e) => ({ attribute: e.field, message: e.message }))
    formCtx.setFormErrors(formCtx.applyErrors(errors))
  } else {
    formCtx.setFormErrors([{ message: 'Submit failed' }])
  }
}

// submit() is opt-in: it clears the last errors, validates, toggles `loading`
// and calls send. Write the sequence yourself if you need another order.
const saved = ref<unknown>()
async function onSubmit() {
  saved.value = await formCtx.submit(() => send(data.value), { onError })
}
</script>

<template>
  <form novalidate @submit.prevent="onSubmit">
    <TextInput
      v-model="data.name"
      attribute="name"
      label="Name"
      :validators="[rules.required('Name'), rules.minLen(3, 'Name')]"
    />
    <TextInput
      v-model="data.email"
      attribute="email"
      label="Email"
      :validators="[rules.required('Email'), rules.email('Email')]"
    />

    <ul v-if="formErrors.length" role="alert">
      <li v-for="(e, i) in formErrors" :key="i">{{ e.message }}</li>
    </ul>

    <button type="submit" :disabled="loading">Save</button>
    <p v-if="saved" role="status">Saved.</p>
  </form>
</template>
```

A widget is anything that calls `useField`:

```vue
<!-- widgets/TextInput.vue (your code, not shipped) -->
<script setup lang="ts">
import { computed } from 'vue'
import { useField, type Validator } from '@einhasad-vue/vue-form'

const props = defineProps<{
  modelValue: string
  attribute: string
  label: string
  validators?: Validator[]
}>()
const emit = defineEmits<{ 'update:modelValue': [string] }>()

const value = computed<string>({
  get: () => props.modelValue ?? '',
  set: (v) => emit('update:modelValue', v),
})
// Getters keep the field in step with its props: a changed `attribute` re-registers
// the field, and `validators` is read at each validation.
const f = useField({
  attribute: () => props.attribute,
  modelValue: value,
  validators: () => props.validators,
})

// Ids must be unique on the page; on Vue >= 3.5 you can use useId() instead.
const id = `field-${props.attribute.replace(/[^\w-]/g, '_')}`
const errorId = `${id}-error`
</script>

<template>
  <label :for="id">{{ label }}</label>
  <input
    :id="id"
    v-model="value"
    :aria-invalid="f.isInvalid.value"
    :aria-describedby="f.isInvalid.value ? errorId : undefined"
    @blur="f.onBlur"
  />
  <span v-if="f.firstError.value" :id="errorId" role="alert">{{ f.firstError.value.message }}</span>
</template>
```

## API

Everything below is imported from `@einhasad-vue/vue-form` unless a subpath is named.

### Composables

| Composable | Returns |
| --- | --- |
| `useProvideForm()` | A new `FormContext`, provided to descendant components. Call once at the form root. |
| `useForm()` | The `FormContext` from the nearest `useProvideForm` ancestor. Throws `errFormMissing` when there is none. |
| `useFormOptional()` | The nearest `FormContext`, or `undefined` when there is no `useProvideForm` ancestor or when called outside `setup()`. Never throws or warns — for widgets that also work outside a form. |
| `useFormLoading()` | `Ref<boolean>`: the `loading` ref of the nearest form, or a ref that is `false` when there is no form (or outside `setup()`). Never throws or warns — for a Save button or spinner that is also rendered outside forms. |
| `useField({ attribute, modelValue, validators?, validateOn? })` | `UseFieldReturn`: `{ errors, isInvalid, firstError, validate, validateAsync, onBlur }`. Registers with the nearest form on mount, unregisters on unmount. |
| `useFieldArray(list, { key? })` | `ComputedRef<FieldArrayRow<T>[]>`: `{ key, index, row }` per row, with a `key` that stays with the row. See [Array fields](#array-fields). |

`useField` options (`UseFieldOptions`):

- `attribute: MaybeRefOrGetter<string>` — the field's name in the form, dotted paths allowed (`parts.0.sku`). A plain string is **read once**. With a ref, computed or getter the field **re-registers when the attribute changes**: the form finds it under the new attribute at once, its position among the fields and its errors are kept, and pattern validators are re-matched. See [Array fields](#array-fields).
- `modelValue: Ref<unknown>` — the field's value; usually a writable `computed` over your `v-model` prop. Read on every validation.
- `validators?: MaybeRefOrGetter<Validator[] | undefined>` — a plain array is **copied once** when `useField` runs; a ref, computed or getter is **read at each validation**. See [Changing rules at runtime](#changing-rules-at-runtime).
- `validateOn?: MaybeRefOrGetter<'blur' | 'input' | 'submit' | undefined>` (type `ValidateOn`) — when the field validates by itself. Default `'blur'`:
  - `'blur'` — `onBlur()` validates.
  - `'input'` — `onBlur()` validates, and so does every model change.
  - `'submit'` — `onBlur()` does nothing; the field is validated by `validateAll()` / `submit()` or your own `validate()` call.

  In every mode a field that already shows errors re-validates on each model change, and `validate()` / `validateAll()` always run.

`UseFieldReturn`:

| Member | Type | Meaning |
| --- | --- | --- |
| `errors` | `Ref<FieldError[]>` | Current errors, server errors first. |
| `isInvalid` | `ComputedRef<boolean>` | `errors.length > 0`. |
| `firstError` | `ComputedRef<FieldError \| undefined>` | `errors[0]`. |
| `validate(value?)` | `(value?: unknown) => FieldError[]` | Sync pass (see [Async validators](#async-validators)). Without an argument it validates the current model value; with one it validates that value. |
| `validateAsync(value?)` | `(value?: unknown) => Promise<FieldError[]>` | Awaits every validator; same optional `value`. |
| `onBlur(value?)` | `(value?: unknown) => FieldError[]` | Same as `validate(value?)`; bind it to the control's `blur`. Do not pass a DOM string for a non-string model (see below). It skips validation and returns the current errors with `validateOn: 'submit'` and while the form's [`submitIntent`](#submit-intent) is on. |

Once a field shows errors, it re-validates (sync) on every model change, so errors update as the user types.

**Validating right after an emit.** A widget that emits `update:modelValue` and validates in the same tick still sees its old prop: the parent has not re-rendered yet. Pass the emitted value:

```ts
function onInput(event: Event) {
  const typed = (event.target as HTMLInputElement).value
  emit('update:modelValue', typed)
  f.validate(typed) // not f.validate(): the prop is still the old value here
}
```

- `validate(undefined)` validates `undefined` (a cleared select); only a call without an argument reads the model.
- A DOM event argument is ignored, so `@blur="f.onBlur"` and `@change="f.validate"` keep validating the model value.
- Any other first argument is the value, also when the function is passed as a callback: `watch(source, f.validate)` validates the watched value and `list.forEach(f.validate)` each item. To validate the model there, wrap it: `watch(source, () => f.validate())`.
- The passed value is treated like an edit: when it differs from the value the field had, server errors are dropped. The next validation without an argument reads the model again.
- So pass the value in the model's own type. `onBlur(event.target.value)` hands over the DOM string; for a model that is a number, a date or an object, `'5'` is not `5`: the blur counts as an edit, a server error on the field is dropped and the rules run against the string. For a non-string model call `onBlur()` without a value (or pass the parsed value).

`useField` does not require a form. Without a `useProvideForm` ancestor it registers nowhere, but `validate`, `validateAsync`, `onBlur`, `errors`, `isInvalid` and `firstError` behave exactly as inside a form — so the same widget works standalone (filters, toolbars, unit tests).

### `FormContext`

| Member | Purpose |
| --- | --- |
| `validateAll()` | Sync pass over every registered field. Returns `true` when no field has errors. |
| `validateAllAsync()` | Awaits every validator of every field. Resolves `true` when no field has errors. |
| `hasErrors()` | `true` when any registered field currently has errors (form-level errors are not counted). |
| `clearErrors()` | Clears every field's errors (including server errors) and the form-level errors. |
| `setFieldErrors(attribute, errors)` | Replaces the errors of the field registered under `attribute` (dotted paths like `parts.0.sku` work). Returns `true` if such a field is registered, `false` if not (the errors are dropped — send them to `setFormErrors`). |
| `setFormErrors(errors)` | Replaces the form-level errors. Render them however you want. |
| `applyErrors(list, { normalize? })` | Puts a list of `{ attribute, message }` on the fields and returns the entries no field matched. See [Applying server errors](#applying-server-errors). |
| `setFieldValidators(attribute, validators)` | Replaces all validators of a registered field (inline ones, a ref or getter passed to `useField`, and any added by a pattern). No-op for an attribute that is not registered. |
| `addFieldValidator(attribute, validator)` | Appends one validator to a registered field. No-op for an attribute that is not registered. |
| `addFieldValidatorsByPattern(pattern, validators)` | Adds validators to every field whose attribute matches a dotted wildcard (`parts.*.sku`), now **and** for fields registered later. Returns a disposer `() => void` that removes the pattern and the validators it added. |
| `getField(attribute)` | The registered `FieldHandle`, or `undefined`. |
| `fields` | `Ref<FieldHandle[]>` — reactive list of registered fields. |
| `formErrors` | `Ref<FieldError[]>` — form-level errors. |
| `loading` | `Ref<boolean>` — a flag for your submit flow. Only `submit()` sets it; if you do not call `submit()`, the library never touches it. |
| `submit(send, { onError? })` | Opt-in submit sequence; resolves with what `send()` resolved, or `undefined`. See [Submit helper](#submit-helper-opt-in). |
| `submitIntent` | `Ref<boolean>` — `true` while the submit control is being pressed; `onBlur()` of every field skips validation meanwhile. See [Submit intent](#submit-intent). |
| `submitIntentListeners` | `{ onPointerdownCapture, onClickCapture, onFocusin }` (type `SubmitIntentListeners`) — bind with `v-bind` on your form element to drive `submitIntent`. |
| `register(handle)` / `unregister(handle)` | Called by `useField`. Use them only to register a custom `FieldHandle` implementation. `register` on a handle that is already registered keeps its position and re-matches the pattern validators (call it after changing `handle.attribute`); `unregister` takes the pattern validators back. |

Removing or replacing validators does not re-validate; current errors stay until the next validation.

**Server errors.** Errors set with `setFieldErrors` (or a handle's `setErrors` / `addError`) are kept through blur, `validateAll()` and `validateAllAsync()` while the field's value is unchanged, listed before validator errors. They disappear when the value changes, on `clearErrors()`, or when new errors are set; changing the value back does not restore them.

#### Applying server errors

`applyErrors(list: readonly AttributeError[], options?: ApplyErrorsOptions): FieldError[]` does the loop every 422 handler repeats. Decoding the response into `{ attribute, message }[]` stays yours:

```ts
const unmatched = formCtx.applyErrors(
  body.result.map((e) => ({ attribute: e.field, message: e.message })),
)
formCtx.setFormErrors(unmatched)
```

- The error goes to **every** registered field with that attribute, so two widgets that share an attribute both show it. (`setFieldErrors` reaches only the first one.)
- Several entries for one attribute become several errors on the field, in list order. Extra properties (`key`, your own) are kept on the error; `attribute` is dropped.
- Matched fields get their errors replaced; the other fields are not touched. The errors live like any server error (see above).
- A field registered with an empty attribute (`''`) never matches; an entry with an empty attribute comes back unmatched.
- It returns the entries no field matched, unchanged and in list order. They are valid `FieldError`s, so `setFormErrors(unmatched)` shows them; nothing is set on the form by `applyErrors` itself.
- `normalize(attribute)` is applied to both sides before comparing: to each entry's attribute and to each field's attribute. Use it when the server names fields differently, for example `Parts[0].sku` for a field registered as `parts-0-sku`:

```ts
formCtx.applyErrors(errors, {
  normalize: (attribute) => attribute.toLowerCase().replace(/\[(\d+)\]/g, '-$1').replace(/\./g, '-'),
})
```

**Disabled and hidden fields.** Every mounted field is validated, whether its control is disabled or hidden with CSS. Unmount it with `v-if`, or clear its rules with `setFieldValidators(attribute, [])`.

### Submit helper (opt-in)

The library has no hidden submit flow: nothing validates or sends unless your code says so. `formCtx.submit(send, options?)` is the usual sequence in one call, for when you do not need another order:

```ts
const saved = await formCtx.submit(() => api.createUser(data.value), {
  onError(reason) {
    // translate the failure into setFieldErrors / setFormErrors
  },
})
if (saved) router.push(`/users/${saved.id}`)
```

`submit<R>(send: () => Promise<R>, options?: SubmitOptions): Promise<R | undefined>` does, in order:

1. While `loading` is `true` it returns `undefined` at once and changes nothing (double-click guard).
2. `clearErrors()`.
3. `validateAll()`. On errors it resolves `undefined`; `loading` stays `false`.
4. Sets `loading` to `true` and awaits `validateAllAsync()`. On errors it resolves `undefined`.
5. Calls `send()` and resolves with its result.
6. A rejection of `send()` (or of an async validator) goes to `options.onError(reason)`, and `submit` resolves `undefined`. Without `onError` the rejection is not swallowed: `submit` rejects with it. `onError` may be async; if it throws, `submit` rejects with what it threw.
7. `loading` is `false` again when `submit` settles, also after an error.

- `send` runs after the async validation, so not in the same tick as the `submit()` call.
- `undefined` means "nothing was sent" or "`onError` handled it". If your `send()` resolves with `undefined` itself you cannot tell them apart: resolve with a value, or do the success work inside `send`.
- `SubmitOptions` is `{ onError?(reason: unknown): void | Promise<void> }`.
- A child component reads the flag with `useFormLoading()`: `const loading = useFormLoading()` then `<button type="submit" :disabled="loading">`.
- Writing the sequence yourself stays fully supported: `clearErrors()`, `validateAll()`, `validateAllAsync()`, your request, `setFieldErrors` / `setFormErrors`, with `loading` as your own flag.

### Submit intent

A user fills the last field and clicks Save. The press blurs the field first; if blur validation now shows an error, the layout shifts, the button moves and the click misses it: nothing is submitted. `submitIntent` prevents that: while it is `true`, `onBlur()` of every field in the form skips validation (the submit validates everything anyway).

Opt in by binding the listeners on the element that contains the fields and the submit control:

```vue
<form v-bind="formCtx.submitIntentListeners" novalidate @submit.prevent="onSubmit">
  <!-- fields -->
  <button type="submit">Save</button>
</form>
```

- `submitIntent` turns `true` on `pointerdown` on an enabled submit control: `<button>` without `type` or with `type="submit"`, `<input type="submit">`, `<input type="image">`, or anything inside one. A press anywhere else turns it `false`.
- It turns `false` again on the next `click` or `focusin` inside the element, and when `submit()` is called.
- Only a mouse is released on `pointerup`: when the event's `pointerType` is `'mouse'`, a press that ends without a click (the button is released outside the submit control) turns the flag `false` on `pointerup` anywhere in the document. Every other pointer type (`'touch'`, `'pen'`, an empty or missing `pointerType`) keeps the flag on until the `click` or `focusin` that follows.
- Why not on every `pointerup`: a touch tap blurs the focused field only after `pointerup`, on the compatibility `mousedown` the browser sends afterwards, so a release on `pointerup` would let that blur validate. Pen and unknown pointer types are handled like touch, whatever order their events come in.
- A press the browser cancels (`pointercancel`, for example when a touch turns into a scroll) is released for every pointer type.
- A touch or pen press that ends with `pointerup` and no click keeps the flag on until the next press, click or focus change inside the element, or the next `submit()`.
- In a test, a plain `new Event('pointerup')` has no `pointerType` and does not release the flag. Dispatch `Object.assign(new Event('pointerup', { bubbles: true }), { pointerType: 'mouse' })`, or release the flag with a `click`.
- Only `onBlur()` is affected. `validate()`, `validateAll()` and re-validation of fields that already show errors work as always.
- Without the listeners nothing changes: the flag stays `false`.
- For a submit control the listeners cannot see (a clickable element that is not a button, a button outside the form), set `formCtx.submitIntent.value = true` in its `pointerdown` handler yourself. A flag you set yourself is released by `click` or `focusin` inside the element and by `submit()`, not by `pointerup`; when the press may end elsewhere, set it back to `false` yourself.

### Async validators

A validator may return a `Promise`.

- The **sync pass** — `onBlur`, `validate()`, `validateAll()` — calls every validator, async ones included (so a network check starts on blur), but ignores their Promise results and swallows their rejections. Async errors never appear from the sync pass.
- **`validateAsync()` / `validateAllAsync()`** await every validator and apply the async errors. Call `validateAllAsync()` in your submit flow (`submit()` does). If the value changes while they run, the stale result is discarded and validation runs again for the current value.
- A validator that rejects makes `validateAsync()` / `validateAllAsync()` reject. Catch network failures inside the validator and return an error or `undefined`.

### Validator factories (`rules`)

```ts
import { rules } from '@einhasad-vue/vue-form'
```

Every factory returns a `SyncValidator`, `(value: unknown) => FieldError | undefined`. The error has `message` (from [Strings](#strings--i18n)) and `key` (the rule name; `'unique'` for `uniqueIn`). `attr` is the field name put into the message as `{attr}`; without it the message uses `fieldFallback` ("This field"). `override` replaces the message template for that one rule.

**Empty values** are `''`, `null`, `undefined` and `[]`. Every rule except `required` and `requiredIf` passes on empty values — combine with `required` to make a field mandatory. A whitespace-only string is not empty for the other rules.

| Factory | Fails when |
| --- | --- |
| `required(attr?, override?)` | The value is empty or a whitespace-only string. `0` and `false` pass (for a "must be checked" checkbox write a custom validator). |
| `requiredIf(predicate, attr?, override?)` | `predicate()` is truthy and the value is empty or whitespace-only. The predicate runs on every validation; read other fields in it. Uses the `required` message, key `'requiredIf'`. |
| `minLen(n, attr?, override?)` | A string is shorter than `n`. Non-strings pass. |
| `maxLen(n, attr?, override?)` | A string is longer than `n`. Non-strings pass. |
| `lengthBetween(min, max, attr?, override?)` | A string's length is outside `min..max` (inclusive). Non-strings pass. |
| `minNum(n, attr?, override?)` | A number or numeric string is less than `n`. |
| `maxNum(n, attr?, override?)` | A number or numeric string is greater than `n`. |
| `between(min, max, attr?, override?)` | A number or numeric string is outside `min..max` (inclusive). |
| `minDate(min, attr?, override?, options?)` | A date is earlier than `min`. `min` itself passes. See [Date rules](#date-rules). |
| `maxDate(max, attr?, override?, options?)` | A date is later than `max`. `max` itself passes. |
| `integer(attr?, override?)` | A number or numeric string is not an integer. |
| `numeric(attr?, override?)` | The value is neither a finite number nor a decimal numeric string: `'abc'`, whitespace-only strings, hex / binary / octal literals (`'0x1f'`, `'0b1'`, `'0o7'`), `'Infinity'`, booleans and objects fail. |
| `pattern(re, attr?, override?)` | A string does not match `re`. Non-strings pass. `/g` and `/y` regexes are safe; your regex object is not mutated. |
| `email(attr?, override?)` | A string is not shaped like `local@domain.tld` (no whitespace). Non-strings pass. |
| `url(attr?, override?)` | A string is not an absolute `http:` or `https:` URL. Non-strings pass. |
| `uuid(attr?, override?)` | A string is not an RFC 9562 UUID (versions 1–8, case-insensitive) or the nil / max UUID. Non-strings pass. |
| `oneOf(allowed, attr?, override?)` | `allowed.includes(value)` is false. |
| `sameAs(other, attr?, override?)` | The value is not `===` to `other`. `other` may be a plain value or a ref-like `{ value }`, read at validation time. |
| `uniqueIn(siblings, currentIndex, key, override?)` | Another row of `siblings` (index ≠ `currentIndex`) has `row[key] === value`. `siblings` is an array or a ref-like `{ value: array }`. Message uses `{value}`, not `{attr}`. |

The numeric rules `minNum`, `maxNum`, `between` and `integer` pass on non-numeric input (letters, whitespace-only strings, hex / binary / octal literals) — add `numeric()` to reject it.

#### Date rules

`minDate` / `maxDate` need no date library. The built-in parser reads:

- a `Date`, and epoch milliseconds as a `number`;
- ISO 8601 text: `2026-03-10`, `2026-03-10T14:30`, `2026-03-10T14:30:00.000Z`, `2026-03-10T14:30:00+02:00`. Text without `Z` or an offset is local time, and a date without a time is **local midnight** of that day, the value a date picker gives for it; as a bound it stands for the whole day (see below). (`new Date('2026-03-10')` is UTC midnight instead; the rules do not follow it, or a picked day would miss its own bound by the timezone offset.);
- any object whose `valueOf()` returns epoch milliseconds: dayjs, moment and luxon objects.

A **date-only bound is the whole local calendar day**:

- `maxDate('2026-03-10')` accepts every value on March 10 local time (00:00, 09:00, 23:59:59.999) and rejects March 11, 00:00 and later;
- `minDate('2026-03-10')` accepts March 10, 00:00 and later and rejects anything on March 9.

A bound that carries a time is one instant, compared to the millisecond: a `Date`, epoch milliseconds, a dayjs-like object, ISO text with a time, or a getter that returns one of these. So `maxDate(new Date(2026, 2, 10))` rejects March 10, 09:00, while `maxDate('2026-03-10')` accepts it. A date-only *value* is local midnight of its day, so two date-only texts compare by calendar day. With `options.parse` your parser decides what a bound means; the whole-day reading applies to the built-in parser only.

Everything else is not a date and **passes** (other text formats, numeric strings, a day that does not exist such as `2026-02-30`), the same way the numeric rules pass on non-numeric input. A bound that is empty or not a date also passes, so an unset "start" does not block "end".

```ts
rules.minDate('2026-01-01', 'Start') // fixed bound
rules.minDate(() => data.value.start, 'End') // a getter is read at each validation: end >= start
```

`options` (`DateRuleOptions`):

- `parse?: (value: unknown) => Date | number | null | undefined` (`DateParser`) — replaces the built-in parser for the value and the bound. Return `null`, `undefined` or an invalid `Date` for "not a date". This is where your date library or display format goes:

```ts
import dayjs from 'dayjs'
import customParseFormat from 'dayjs/plugin/customParseFormat'
import { rules, type DateParser } from '@einhasad-vue/vue-form'

dayjs.extend(customParseFormat)
const parseDmy: DateParser = (value) => {
  const parsed = dayjs(String(value), 'DD.MM.YYYY', true)
  return parsed.isValid() ? parsed.toDate() : undefined
}
const notBeforeMarch = rules.minDate('01.03.2026', 'Start', undefined, { parse: parseDmy })
```

- `format?: (bound: unknown) => string` — how the bound reads in the message (`{min}` / `{max}`). Without it a string bound is shown as given, a `Date` as its ISO text, anything else through `String()`.

Roll your own:

```ts
import { useForm, type Validator } from '@einhasad-vue/vue-form'

const formCtx = useForm()

const vinUnique: Validator = async (v) => {
  if (!v) return undefined
  try {
    const taken: boolean = await fetch(`/api/vins/${String(v)}`).then((r) => r.json())
    return taken ? { message: 'VIN already registered', key: 'vinUnique' } : undefined
  } catch {
    return { message: 'Could not check the VIN', key: 'vinUnique' }
  }
}
formCtx.addFieldValidator('vin', vinUnique)
```

Types: `Validator` (sync or async), `SyncValidator`, `FieldError` (`{ message: string; key?: string; [extra: string]: unknown }`), `FieldHandle`, `AttributeError` (`{ attribute: string; message: string }`), `ApplyErrorsOptions` (`{ normalize?(attribute: string): string }`), `FieldArrayRow<T>`, `UseFieldArrayOptions<T>`, `SubmitOptions`, `SubmitIntentListeners`, `ValidateOn`, `DateParser`, `DateRuleOptions`.

### Changing rules at runtime

`validators` can follow your state:

- A **plain array** is copied once when `useField` runs. Replacing or mutating it later has no effect.
- A **ref, computed or getter** is read at each validation, so the rules follow props and other state:

```ts
import { computed } from 'vue'
import { useField, rules, type Validator } from '@einhasad-vue/vue-form'

const props = defineProps<{
  modelValue: string
  attribute: string
  label: string
  required?: boolean
  min?: number
  validators?: Validator[]
}>()
const emit = defineEmits<{ 'update:modelValue': [string] }>()
const value = computed({ get: () => props.modelValue, set: (v) => emit('update:modelValue', v) })

const f = useField({
  attribute: () => props.attribute,
  modelValue: value,
  validators: () => [
    ...(props.required ? [rules.required(props.label)] : []),
    ...(props.min ? [rules.minLen(props.min, props.label)] : []),
    ...(props.validators ?? []),
  ],
})
```

A getter that returns `undefined` means no validators, so `validators: () => props.validators` forwards an optional prop.

- Changing the rules does not validate by itself: errors already shown stay until the next validation (blur, model change, submit).
- Validators added through the form (`addFieldValidator`, `addFieldValidatorsByPattern`) run after the ones from the ref or getter.
- `formCtx.setFieldValidators(attribute, validators)` replaces everything. After it, a ref or getter passed to `useField` is no longer read.
- `formCtx.getField(attribute)?.removeValidator?.(validator)` also works for a validator that comes from the ref or getter: that function is skipped from then on. It is matched by identity, so keep the validator in a variable; an array literal in a template creates new functions on every render.

`uniqueIn` reads `siblings.value` on every validation, so give it a getter object when the rows array can be replaced. Vue unwraps refs in templates, so passing a `ref` or `computed` directly from the template hands `uniqueIn` a snapshot of the array:

```ts
import { ref } from 'vue'

type Part = { sku: string; qty: string }
const rows = ref<Part[]>([{ sku: '', qty: '1' }])

// Use `liveRows` in the template: :validators="[rules.uniqueIn(liveRows, i, 'sku')]"
const liveRows = {
  get value() {
    return rows.value
  },
}
```

### Strings / i18n

```ts
import { setStrings } from '@einhasad-vue/vue-form'

setStrings({
  required: '{attr} is required',
  minLen: '{attr} must be at least {min} characters',
  fieldFallback: 'This value',
})
```

| Function | Purpose |
| --- | --- |
| `setStrings(partial)` | Merges `partial` into the current strings. |
| `getStrings()` | The current strings (read-only). |
| `resetStrings()` | Back to the English defaults. |
| `interpolate(template, params)` | Replaces `{name}` placeholders; missing params become `''`. |

`Strings` is an exported interface; `setStrings` takes `Partial<Strings>`, so overrides are type-checked. Keys: one per rule (`required`, `minLen`, `maxLen`, `minNum`, `maxNum`, `minDate`, `maxDate`, `pattern`, `email`, `url`, `integer`, `numeric`, `between`, `lengthBetween`, `oneOf`, `sameAs`, `uuid`, `unique`), `fieldFallback` (the `{attr}` used when a rule gets no attribute name) and `errFormMissing` (thrown by `useForm()`). Placeholders: `{attr}`, `{min}`, `{max}`, `{values}` (`oneOf`), `{value}` (`unique`).

**Deprecated keys**, unused by the library and removed in 1.0: `uniqueServer`, `selectPlaceholder`, `searchPlaceholder`, `currencySymbol`, `nestedAddButton`, `nestedDeleteButton`, `nestedCloneButton`.

**Strings are global module state.** `setStrings` changes the messages for every app instance in the page and, on a server, for every SSR request in the same process. Call it once at startup; switching locale per request on an SSR server is not supported. Rules read the strings when they produce an error, so a change affects the next validation, not errors already shown.

### Headless subpath

For pure-TS use (testing, server-side, non-Vue contexts):

```ts
import { Form, Field, rules } from '@einhasad-vue/vue-form/headless'

const form = new Form()
const email = new Field('email', [rules.required('Email'), rules.email('Email')], '')
form.register(email)

email.value = 'not-an-email'
form.validateAll() // false
email.errors // [{ message: 'Email must be a valid email', key: 'email' }]
```

No Vue import at runtime. Same `Form` / `Field` classes the Vue layer composes. The subpath also exports `rules`, the strings functions and the types.

`new Field(attribute, validators = [], initialValue = undefined)` implements `FieldHandle`. `validators` is an array (copied once) or a getter `() => Validator[]` that is read at each validation:

| Member | Signature | Meaning |
| --- | --- | --- |
| `attribute` | `readonly string` | Field name. |
| `value` | `unknown` (get / set) | The value validators see. Assigning a different value (`Object.is`) drops errors set from outside. |
| `errors` | `FieldError[]` | Current errors, errors set from outside first. |
| `validate()` | `(): FieldError[]` | Sync pass; Promise results are ignored (see [Async validators](#async-validators)). |
| `validateAsync()` | `(): Promise<FieldError[]>` | Awaits every validator; re-runs if `value` changed meanwhile. |
| `setValidators(validators)` | `(Validator[]): void` | Replaces all validators; a getter passed to the constructor is no longer read. |
| `addValidator(validator)` | `(Validator): void` | Appends one; it runs after the validators a getter returns. |
| `removeValidator(validator)` | `(Validator): void` | Removes every occurrence of that function. When a getter returns it, it is skipped from then on, for as long as the getter returns that same function. A value that is not a function (`undefined`, `null`) is ignored. |
| `setErrors(errors)` | `(FieldError[]): void` | Replaces the errors; they stay through validation until `value` changes. |
| `addError(error)` | `(FieldError): void` | Appends one error with the same lifetime. |
| `clearErrors()` | `(): void` | Removes all errors. |

`FieldHandle` is the interface the form works with: the members above except `value` and the constructor, with `removeValidator?` optional. Implement it to register a custom field.

`new Form()` has no form-level errors and no values:

| Method | Signature |
| --- | --- |
| `register(handle)` / `unregister(handle)` | `(FieldHandle): void` — `register` also applies matching pattern validators; `unregister` removes them from the handle again. Registering a handle that is already registered keeps its position and re-matches the patterns for its current `attribute`. |
| `getField(attribute)` | `(string): FieldHandle \| undefined` |
| `getFields()` | `(): FieldHandle[]` — a copy of the registered list. |
| `validateAll()` / `validateAllAsync()` | `(): boolean` / `(): Promise<boolean>` — `true` when no field has errors. |
| `hasErrors()` | `(): boolean` |
| `clearErrors()` | `(): void` |
| `applyErrors(list, options?)` | `(readonly AttributeError[], ApplyErrorsOptions?): FieldError[]` — same as on `FormContext`, see [Applying server errors](#applying-server-errors). |
| `setFieldValidators(attribute, validators)` | `(string, Validator[]): void` |
| `addFieldValidator(attribute, validator)` | `(string, Validator): void` |
| `addFieldValidatorsByPattern(pattern, validators)` | `(string, Validator[]): () => void` — returns the disposer. |

Set field errors with `form.getField(attribute)?.setErrors(errors)` or `form.applyErrors(list)`.

### Testing subpath

`@einhasad-vue/vue-form/testing` exports `withForm(child)`: a form around the component under test, for widgets that call `useField` or `useForm`. It depends on `vue` only — no test runner and no test library is imported — so mount the host with whatever you use.

```ts
import { nextTick } from 'vue'
import { expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { withForm } from '@einhasad-vue/vue-form/testing'
import TextInput from './widgets/TextInput.vue'

it('shows a server error on the field', async () => {
  const { host, form } = withForm(TextInput)
  const wrapper = mount(host, { props: { modelValue: '', attribute: 'email', label: 'Email' } })

  form.applyErrors([{ attribute: 'email', message: 'Email is taken' }])
  await nextTick()

  expect(wrapper.text()).toContain('Email is taken')
})
```

`withForm(child: Component): FormHost` returns `{ host, form }`:

- `host` — a component that provides the form and renders `child`. Props, listeners and slots given to `host` go to `child` unchanged, so `mount(host, { props })` and `wrapper.setProps()` address the widget.
- `form` — the `FormContext` the child finds with `useForm()`. It exists before the host is mounted, so you can add pattern validators or set `loading` first.
- Every `withForm` call creates its own form; call it once per mount.

### Ant Design Vue adapter

`@einhasad-vue/vue-form/ant-design` exports **one component, `FormField`**: a scoped-slot wrapper that calls `useField` and renders an `<a-form-item>` with label and error. You put any antd control in the slot. Nothing from antd is pulled in unless you import this subpath.

```sh
npm install ant-design-vue dayjs
```

`ant-design-vue` (`^3.2.0 || ^4.0.0`) and `dayjs` are optional peer dependencies, externalized from the build. **Types require Vue 3.5+:** the adapter runs on Vue 3.3+, but its `.d.ts` is generated against Vue 3.5 and fails to type-check on Vue 3.3 / 3.4 (TS2707, TS2694); on those versions use `skipLibCheck` or upgrade Vue. Register antd so the `a-*` tags resolve:

```ts
// main.ts
import { createApp } from 'vue'
import Antd from 'ant-design-vue'
import 'ant-design-vue/dist/reset.css'
import App from './App.vue'

createApp(App).use(Antd).mount('#app')
```

```vue
<script setup lang="ts">
import { ref } from 'vue'
import { useProvideForm, rules } from '@einhasad-vue/vue-form'
import { FormField } from '@einhasad-vue/vue-form/ant-design'

const form = useProvideForm()
const data = ref({ email: '', category: null as string | null })
const categories = [
  { value: 'sedan', label: 'Sedan' },
  { value: 'suv', label: 'SUV' },
]
</script>

<template>
  <a-form layout="vertical" @submit.prevent="form.validateAll()">
    <FormField
      v-slot="{ field }"
      v-model="data.email"
      attribute="email"
      label="Email"
      required
      :validators="[rules.required('Email'), rules.email('Email')]"
    >
      <a-input
        :id="field.id"
        v-model:value="field.value"
        :status="field.status"
        :aria-invalid="field.invalid"
        :aria-describedby="field.errorId"
        @blur="field.onBlur"
      />
    </FormField>

    <FormField
      v-slot="{ field }"
      v-model="data.category"
      attribute="category"
      label="Category"
      :validators="[rules.required('Category')]"
    >
      <a-select
        :id="field.id"
        v-model:value="field.value"
        :options="categories"
        :status="field.status"
        @blur="field.onBlur"
      />
    </FormField>

    <a-button type="primary" html-type="submit">Save</a-button>
  </a-form>
</template>
```

`FormField` props:

| Prop | Type | Meaning |
| --- | --- | --- |
| `modelValue` (`v-model`) | `unknown` | The field's value. |
| `attribute` | `string` | Field name in the form. When it changes, the field re-registers under the new attribute; `field.id` stays the same. |
| `label` | `string \| false` | Label text. Omit it or pass `false` for no label — then give the control an `aria-label`. |
| `required` | `boolean` | Shows antd's required mark only. It adds no validator — pass `rules.required()` too. |
| `validators` | `Validator[]` | Read at each validation, so a changed array takes effect; see [Changing rules at runtime](#changing-rules-at-runtime). |
| `validateOn` | `'blur' \| 'input' \| 'submit'` | When the field validates by itself; default `'blur'`. Same as the `useField` option. |

Events: `update:modelValue`, `blur` (with the current value). Exposed via template ref: `validate(value?)`, `validateAsync(value?)` (the `useField` methods). There is no `disabled` prop: a disabled control inside `FormField` is still validated — unmount the field with `v-if` or clear its rules with `setFieldValidators(attribute, [])`.

The default slot receives `{ field }` (type `FormFieldSlotProps`; `field` is a `FormFieldBinding`):

| `field.` | Type | Bind it to |
| --- | --- | --- |
| `value` | `unknown` (writable) | `v-model:value` / `v-model:checked` |
| `onBlur` | `() => void` | `@blur` — emits `blur`, then validates unless `validateOn` is `'submit'` or the form's `submitIntent` is on |
| `status` | `'' \| 'error'` | `:status` |
| `invalid` | `boolean` | `:aria-invalid` |
| `id` | `string` | `:id` — links the label to the control |
| `errorId` | `string \| undefined` | `:aria-describedby` — id of the shown error, `undefined` while valid |
| `firstError` | `FieldError \| undefined` | — |
| `errors` | `FieldError[]` | — |

Accessibility notes:

- Bind `:id`, `:aria-invalid` and `:aria-describedby` on `a-input`, `a-textarea`, `a-input-number`, `a-checkbox` and `a-switch`.
- `a-select` and the date / time pickers accept only `:id`: ant-design-vue puts `aria-*` attributes on a wrapper element or drops them.
- The error is announced by antd's `role="alert"` help container; `FormField` adds no live region of its own.
- Ids come from Vue's `useId()` on Vue >= 3.5 (SSR-safe). On Vue 3.3 / 3.4 a module-level counter is used, shared by every app and SSR request in the process, so server and client ids can differ — use Vue >= 3.5 with SSR.

## Server-driven validation schemas

A common pattern: the backend is the source of truth for validation rules. Fetch a schema on mount and install validators — including ones for array rows that don't exist yet.

```ts
import { onMounted, onUnmounted } from 'vue'
import { useProvideForm, rules, type Validator } from '@einhasad-vue/vue-form'

type Rule = { kind: 'required' } | { kind: 'minLen' | 'maxLen' | 'minNum'; n: number }
type Schema = Record<string, Rule[]>

// {
//   "name":        [{ "kind": "required" }, { "kind": "minLen", "n": 3 }],
//   "parts.*.sku": [{ "kind": "required" }, { "kind": "maxLen", "n": 40 }],
//   "parts.*.qty": [{ "kind": "required" }, { "kind": "minNum", "n": 1 }]
// }

const labels: Record<string, string> = { name: 'Name', 'parts.*.sku': 'SKU', 'parts.*.qty': 'Quantity' }

function buildValidator(rule: Rule, label: string): Validator {
  switch (rule.kind) {
    case 'required':
      return rules.required(label)
    case 'minLen':
      return rules.minLen(rule.n, label)
    case 'maxLen':
      return rules.maxLen(rule.n, label)
    case 'minNum':
      return rules.minNum(rule.n, label)
  }
}

const formCtx = useProvideForm()
let disposers: (() => void)[] = []

function applySchema(schema: Schema) {
  for (const dispose of disposers) dispose()
  disposers = []
  for (const [key, ruleList] of Object.entries(schema)) {
    const validators = ruleList.map((r) => buildValidator(r, labels[key] ?? key))
    if (key.includes('*')) disposers.push(formCtx.addFieldValidatorsByPattern(key, validators))
    else formCtx.setFieldValidators(key, validators)
  }
}

onMounted(async () => {
  applySchema(await fetch('/api/validation/schema/vehicle').then((r) => r.json()))
})
onUnmounted(() => {
  for (const dispose of disposers) dispose()
})
```

`addFieldValidatorsByPattern` is **additive** (layers on top of inline `:validators`) and **forward-applying** — when the user adds a row and a field registers with attribute `parts.7.sku`, the matching pattern's validators are applied automatically. Calling it twice with the same pattern adds the validators twice, so keep the disposer and call it before re-applying a reloaded schema. `setFieldValidators` replaces everything on that field, including validators a pattern added — call it before adding patterns that match the same field.

`*` matches one dotted segment: `parts.*.sku` matches `parts.0.sku` but not `parts.0.attrs.sku`.

## Array fields

There is no `<NestedForm>`. Render `v-for` with a dotted attribute path and you have it (`TextInput` is the widget from [Mental model](#mental-model), `liveRows` the getter object from [Changing rules at runtime](#changing-rules-at-runtime)):

```vue
<script setup lang="ts">
import { ref } from 'vue'
import { rules, useFieldArray, useProvideForm } from '@einhasad-vue/vue-form'
import TextInput from './widgets/TextInput.vue'

type Part = { sku: string; qty: string }

useProvideForm()
const rows = ref<Part[]>([{ sku: '', qty: '1' }])
const partRows = useFieldArray(rows)
const liveRows = {
  get value() {
    return rows.value
  },
}
</script>

<template>
  <button type="button" @click="rows.push({ sku: '', qty: '1' })">Add row</button>
  <table>
    <thead><tr><th>SKU</th><th>Qty</th><th>Actions</th></tr></thead>
    <tbody>
      <tr v-for="{ key, index, row } in partRows" :key="key">
        <td>
          <TextInput
            v-model="row.sku"
            :attribute="`parts.${index}.sku`"
            :label="`SKU, row ${index + 1}`"
            :validators="[rules.uniqueIn(liveRows, index, 'sku')]"
          />
        </td>
        <td>
          <TextInput v-model="row.qty" :attribute="`parts.${index}.qty`" :label="`Qty, row ${index + 1}`" />
        </td>
        <td><button type="button" @click="rows.splice(index, 1)">Delete row {{ index + 1 }}</button></td>
      </tr>
    </tbody>
  </table>
</template>
```

**Key the rows by something stable and pass the attribute as a getter.** The widget above calls `useField({ attribute: () => props.attribute, validators: () => props.validators, … })`. When a row is deleted, the rows below keep their components, with their errors, and re-register under the new index: `parts.2.sku` becomes `parts.1.sku`. Pattern validators and server 422 paths keep matching the row the user sees.

**`useFieldArray(list, { key? })`** supplies that stable key. It returns a computed list of `{ key, index, row }` (`FieldArrayRow<T>`):

- `list` is a ref, a computed or a getter of the rows array; `null` / `undefined` counts as empty.
- `row` is the reactive row itself, so `v-model="row.sku"` writes to your data; `index` is its current position.
- `key` follows the row object: it survives deletes, inserts and reordering. A row you replace with another object is a new row.
- `key: 'id'` (a property name) or `key: (row) => row.id` uses your own id; rows where it is `null` or `undefined` (not saved yet) get a generated key.
- Rows that are not objects (strings, numbers) are keyed by index.
- Nothing is added to your rows, so the payload you send stays as it is. If your rows already carry a stable id you can skip the helper and write `:key="row.id"`.

A widget that passes `attribute` as a plain string reads it once. With stable keys its rows then keep the index they were mounted with: after deleting row 0, a server error for `parts.0.sku` finds no field. For such a widget key the rows by index (`:key="i"`), so the component at index `i` stays the field `parts.${i}.*`.

Pair with `addFieldValidatorsByPattern('parts.*.sku', …)` and the schema-driven rules apply to every row, present and future. Server 422 errors with dotted field paths (`parts.0.sku`) attach to the right row via `applyErrors` or `setFieldErrors`.

## Examples

The **[live demo](https://einhasad.github.io/vue-form/)** is a single page built from `examples/`, using only the public API as you would import it. Each section shows the running example next to its source:

- **Getting started** — basic form, full API reference.
- **Validation** — every validator factory, async validators, dynamic rules, i18n / strings.
- **Form orchestration** — `FormContext` API, the opt-in submit helper, server errors (422), array fields, server-driven schemas.
- **Adapters & patterns** — custom widget, field without a form, headless subpath, Ant Design adapter. The API reference also covers the `/testing` subpath.
- **Real-world** — an "add vehicle" form twice: with in-process mock services, and with real `fetch()` calls intercepted by [MSW v2](https://mswjs.io/) (schema from `GET /api/validation/schema/vehicle`, 422 envelopes mapped to per-field errors, including nested `parts.0.sku`). Both render an event log of the lifecycle (`request` / `response` / `field-error` / `validator` / …).

Run it locally:

```sh
npm install
npm run dev --workspace=examples   # http://localhost:5173
```

## Development

```sh
npm install
npm run dev --workspace=examples   # demo at http://localhost:5173
npm run lint                       # ESLint: src, tests, examples/src
npm run typecheck                  # vue-tsc: library and tests
npm run typecheck:examples         # vue-tsc: demo
npm test                           # vitest: headless classes, rules (incl. fuzz), Vue bridge, antd adapter, testing entry
npm run test:coverage              # tests with 100% coverage thresholds
npm run build                      # ESM + CJS bundles and type declarations in dist/
```

CI runs `lint`, both typechecks, `test:coverage`, `build`, the demo build and `npm pack --dry-run` on Node 20 and 22.

## License

MIT.
