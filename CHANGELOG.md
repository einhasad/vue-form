# Changelog

## [0.5.0] - 2026-11-29

### Added

- `FormContext.submit(send, { onError? })`: an opt-in submit sequence. It returns at once while `loading` is `true`, clears errors, runs `validateAll()` then `validateAllAsync()`, keeps `loading` `true` from the async validation until `send()` settles, resolves with the result of `send()` (or `undefined` when nothing was sent), and hands a rejection to `onError` (without `onError` it rejects). Type `SubmitOptions`. Nothing changes for code that does not call it; the README and demo no longer say "no magic submit flow" but describe the helper as opt-in.
- `FormContext.applyErrors(list, { normalize? })` and `Form.applyErrors` (headless): puts a list of `{ attribute, message }` on every registered field with that attribute (two widgets can share one) and returns the entries no field matched, ready for `setFormErrors`. `normalize` is applied to both the entry's and the field's attribute before comparing. A field registered without an attribute (`''`) never matches. Decoding the server response stays with the caller. Types `AttributeError` and `ApplyErrorsOptions`.
- `FormContext.submitIntent` (`Ref<boolean>`) and `FormContext.submitIntentListeners` (type `SubmitIntentListeners`): bind the listeners with `v-bind` on your form element and `submitIntent` is `true` while a submit control is being pressed. `useField().onBlur()` (and `FormField`'s `field.onBlur`) skips validation meanwhile, so an error that appears on blur no longer moves the Save button away from the click. Without the listeners the flag stays `false` and nothing changes; `submit()` resets it. The flag is released by the next `click` or `focusin` in the form. `pointerup` anywhere in the document releases it only for `pointerType: 'mouse'` (a mouse press released outside the button), and `pointercancel` releases a cancelled press of any pointer type. Every other pointer type waits for the `click` or `focusin` that follows, because a touch tap blurs the field only after `pointerup` (on the compatibility `mousedown`); pen and unknown pointer types are handled like touch. In tests, a plain `Event('pointerup')` without `pointerType` does not release the flag.
- `useField({ validateOn })`: `'blur'` (default, today's behaviour), `'input'` (also validates on every model change) or `'submit'` (`onBlur()` does not validate). Accepts a ref or getter. Type `ValidateOn`. `FormField` has the same `validateOn` prop.
- New entry `@einhasad-vue/vue-form/testing` with `withForm(child)`: returns `{ host, form }`, a host component that provides a form around `child` (props, listeners and slots pass through) and the `FormContext` it provides. It imports only `vue`, so no test runner reaches your bundle. Type `FormHost`.
- `rules.minDate(min, attr?, override?, options?)` and `rules.maxDate(max, attr?, override?, options?)`, with strings `minDate` / `maxDate`. No date library: the built-in parser reads `Date`, epoch milliseconds, ISO 8601 text and dayjs / moment / luxon objects. Date-only text (`2026-03-10`) is local time, not UTC midnight as `new Date('2026-03-10')` would be: as a value it is local midnight of that day (what a date picker gives), as a bound it is the whole local day, so `maxDate('2026-03-10')` accepts March 10, 23:59:59.999 and rejects March 11, 00:00. A bound that carries a time (a `Date`, ISO text with a time, a getter returning one) is an exact instant; `options.parse` injects your own parser and `options.format` words the bound in the message. The bound may be a getter, read at each validation (end not before start). Values and bounds that are not dates pass. Types `DateParser` and `DateRuleOptions`.
- `useFormLoading()`: the `loading` ref of the nearest form, or a ref that is `false` when there is no form. Never throws or warns, so a shared Save button works inside and outside forms.
- `useField({ attribute })` accepts a ref, a computed or a getter (`MaybeRefOrGetter<string>`). When the attribute changes the field re-registers: `getField` / `setFieldErrors` find it under the new attribute at once, its position in `fields` and its errors are kept, and pattern validators are re-matched. This fixes nested rows with a stable `:key` and an index-based attribute: after a row delete, a server error for a shifted row (`parts.0.sku`) matched no field. A plain string is read once, as before.
- `useFieldArray(list, { key? })`: rows for `v-for` as `{ key, index, row }` with a `key` that stays with the row object through deletes, inserts and reordering, so index-based attributes can be combined with stable keys without adding an id to your data. Types `FieldArrayRow` and `UseFieldArrayOptions`.
- `useField({ validators })` accepts a ref, a computed or a getter (`MaybeRefOrGetter<Validator[] | undefined>`), read at each validation, so rules can follow `:required` / `:min` props without closures. A plain array is copied once, as before. `setFieldValidators` still replaces everything: after it the ref or getter is no longer read. `removeValidator(validator)` on the field handle keeps working for a validator that comes from the ref or getter: that function is skipped from then on.
- The headless `Field` constructor accepts a getter `() => Validator[]` as its validators, read at each validation. `Field.removeValidator` also removes a function the getter returns; a value that is not a function (`undefined`, `null`) is ignored, as before.
- `useField().validate(value?)`, `validateAsync(value?)` and `onBlur(value?)` take the value to validate. A widget that emits `update:modelValue` and validates in the same tick still has its old prop, so `validate()` checked the previous value; `validate(emitted)` checks the emitted one. Pass the value in the model's own type: a DOM string for a number or date model counts as an edit and drops a server error, so call `onBlur()` without a value there. `validate(undefined)` validates `undefined`; a call without an argument reads the model as before. `FormField`'s exposed `validate` / `validateAsync` accept the same argument.

### Changed

- `Strings` gained the required keys `minDate` and `maxDate`. **What to do:** code that builds a complete `Strings` object (not `Partial<Strings>`) must add them; `setStrings(partial)` callers need no change.
- `FormContext` has new required members `submit`, `applyErrors`, `submitIntent` and `submitIntentListeners`. Calling code needs no change. **What to do:** hand-written `FormContext` objects (test doubles, mocks) must add them.
- `Form.register(handle)` / `FormContext.register(handle)` on a handle that is already registered keeps one entry: the handle stays at its position in `fields` and the pattern validators are re-matched for its current `attribute`. Before, a second call added a second entry, so the field was validated twice and needed two `unregister` calls. **What to do:** nothing if you register through `useField`; code that calls `register` twice for one handle and then `unregister` twice keeps working, the second `unregister` is a no-op.
- `Form.unregister(handle)` / `FormContext.unregister(handle)` removes the validators that patterns added to the handle, so a handle registered again gets each pattern validator once; before, every re-registration added another copy and duplicated the errors. **What to do:** if a field must keep a pattern's rules after `unregister`, add them to the field itself with `addValidator`.
- `FormField` (`./ant-design`) follows its `attribute` prop: when it changes, the field re-registers under the new attribute (it was read once at mount). `field.id` does not change. **What to do:** nothing; rows keyed by a stable id now keep matching server errors after a row delete.
- `FormField` (`./ant-design`) reads its `validators` prop at each validation instead of once at mount, so replacing the array takes effect. Validators set with `setFieldValidators` still replace the prop, and `getField(attribute).removeValidator(validator)` still removes a validator passed in the prop. **What to do:** nothing, unless you relied on later values of `:validators` being ignored; then pass a constant array.
- `validate`, `validateAsync` and `onBlur` no longer ignore their first argument: it is the value to validate. This applies to any caller that passes one, not only templates: `watch(source, f.validate)` now validates the watched value (a watcher calls it with the new value, the old value and `onCleanup`), `list.forEach(f.validate)` validates each item, and `promise.then(f.validateAsync)` validates the resolved value. A DOM event is still ignored, so `@blur="f.onBlur"` works unchanged. **What to do:** where one of them is passed as a callback and the argument it receives is neither a DOM event nor the field's new value, wrap it: `watch(source, () => f.validate())`, `@blur="() => f.onBlur()"`.

## [0.4.0] - 2026-11-27

### Added

- `addFieldValidatorsByPattern(pattern, validators)` (on `FormContext` and the headless `Form`) returns a disposer `() => void` that removes the pattern and the validators it added to registered fields. Call it before re-applying a reloaded schema; calling `addFieldValidatorsByPattern` twice without disposing still duplicates the errors.
- `Field.removeValidator(validator)` and an optional `removeValidator?(validator)` member on `FieldHandle`. A custom `FieldHandle` without it keeps pattern validators after their disposer runs.
- `setFieldErrors(attribute, errors)` returns `true` when a field with that attribute is registered and `false` otherwise. Errors for unknown attributes are still dropped — send them to `setFormErrors` when it returns `false`.
- `FormField` (`./ant-design`) links its label to the control: it passes `html-for` to `<a-form-item>` and exposes a stable `field.id` in the slot. Bind `:id="field.id"` on your control to get a clickable, announced label.
- `FormField` slot `field.errorId`: the id of the rendered error message while the field is invalid, `undefined` otherwise. Bind `:aria-invalid="field.invalid" :aria-describedby="field.errorId"` on inputs and checkboxes so screen readers read the error.
- Types `FormFieldBinding` and `FormFieldSlotProps` (from `@einhasad-vue/vue-form/ant-design`); `FormField`'s default slot is now typed.
- `UseFieldReturn` type for the return value of `useField`.
- `SyncValidator` type — the return type of every built-in rule (exported from `@einhasad-vue/vue-form` and `/headless`).
- `@einhasad-vue/vue-form/package.json` is importable (listed in `exports`).
- `Strings.fieldFallback` (`"This field"`), used as `{attr}` when a rule gets no attribute name: `rules.required()('')` now says "This field cannot be blank" instead of " cannot be blank". Override it with `setStrings({ fieldFallback })`.

### Changed

- Errors set with `setFieldErrors` / `setErrors` / `addError` now survive validation (blur, `validateAll`, `validateAllAsync`) while the field value is unchanged; they are listed before validator errors. Editing the value, `clearErrors()` or setting new errors removes them. Previously the next validation (e.g. blur) wiped them. **What to do:** call `formCtx.clearErrors()` at the start of your submit handler (otherwise last submit's server errors on unchanged fields make `validateAll()` return `false`), and call `clearErrors()` yourself wherever you relied on blur to remove server errors.
- `validateAsync()` / `validateAllAsync()` resolve with the errors for the field's current value: when the value changes while async validators run, the stale result is discarded and validation runs again; overlapping calls resolve with the latest run's result. No action needed.
- `rules.required` and `rules.requiredIf` treat whitespace-only strings as blank. If `'   '` must be accepted, use a custom validator.
- `rules.uniqueIn` skips empty values (`''`, `null`, `undefined`, `[]`) as 0.2.0 promised for every rule; two blank rows no longer collide. Add `rules.required` if blanks must be rejected.
- `rules.numeric` rejects whitespace-only strings and hex / binary / octal literals (`'0x1f'`, `'0b1'`, `'0o7'`). `minNum`, `maxNum`, `between` and `integer` treat them as non-numeric and skip them instead of reading `' '` as `0` or `'0x10'` as `16`. Add `rules.numeric()` to reject them.
- `rules.uuid` accepts the nil (`00000000-0000-0000-0000-000000000000`) and max (`ffffffff-ffff-ffff-ffff-ffffffffffff`) UUIDs (RFC 9562).
- `Strings` is a standalone exported interface (was `typeof` the bundled `en.json`) and gained the required key `fieldFallback`. Code that builds a complete `Strings` object (not `Partial<Strings>`) must add `fieldFallback`; `setStrings(partial)` callers need no change.
- `FormField` renders the error through `<a-form-item>`'s `help` slot as `<span id="…-error">` instead of the `help` prop string. Visible text and antd's `role="alert"` container are unchanged; only CSS or tests that match the exact markup inside `.ant-form-item-explain` see the extra `<span>`.
- Type declarations are now one self-contained file per entry (`dist/index.d.ts`, `dist/headless.d.ts`, `dist/ant-design.d.ts`) plus `.d.cts` twins for `require`, and no declaration maps are shipped. **What to do:** import types only from the package entry points; deep imports of `@einhasad-vue/vue-form/dist/...` declaration paths (never part of `exports`) no longer resolve.
- The `/ant-design` type declarations now resolve (in 0.3.0 they pointed at an unshipped `./FormField.vue` and did not resolve at all), but they require Vue 3.5+: on Vue 3.3 / 3.4 they fail with TS2707 / TS2694. Runtime still supports Vue 3.3+ and the main / `/headless` types work on 3.3+. **What to do:** on Vue 3.3 / 3.4 with the adapter, enable `skipLibCheck` or upgrade to Vue 3.5. `FormField`'s declared emit handlers now return `any` instead of `void` (build moved to `vite-plugin-dts` 4); no source change needed.
- `engines.node` is now `>=20` (Node 18 is end-of-life); CI tests Node 20 and 22. The library code uses no Node API; this only affects installs with `engine-strict`.
- `FormContext.setFieldErrors` now returns `boolean` (was `void`) and `addFieldValidatorsByPattern` on `FormContext` and `Form` returns `() => void` (was `void`). Calling code needs no change. **What to do:** hand-written `FormContext` objects (test doubles, mocks) must return a boolean from `setFieldErrors` and a disposer from `addFieldValidatorsByPattern`; subclasses of `Form` that override `addFieldValidatorsByPattern` must return a disposer.
- Rules called without an attribute name now say "This field cannot be blank" (from `Strings.fieldFallback`) instead of " cannot be blank". **What to do:** update tests or snapshots that match the old text, or pass an `attr` to the rule.
- The `errFormMissing` message now reads "[vue-form] useForm() must be called in a component below useProvideForm() (use useFormOptional() for standalone widgets)" (it named a `<Form>` component that does not exist). Update code or tests that match the old text.

### Fixed

- A rejecting async validator no longer causes an unhandled promise rejection during the sync pass (blur, `validate()`, `validateAll()`).
- `validate()`, `validateAll()` and `validateAllAsync()` called in the same tick as a model change validated the old value; they now read the current model value.
- `useFormOptional()` called outside `setup()` returned `undefined` only after a Vue "inject() can only be used inside setup()" warning; it now returns `undefined` silently, and `useForm()` there throws its own error without the Vue warning.
- `rules.pattern` with a `/g` or `/y` regex no longer alternates between pass and fail; the regex you pass is no longer mutated.
- The `Strings` type is self-contained in the published `.d.ts` (it referenced `en.json`, which is not shipped).
- TypeScript errors when consuming the package with `moduleResolution: node16` / `nodenext` (TS1479, TS2834, missing `./FormField.vue`) or `bundler` (missing `./en.json`); `exports` now lists `types` first with separate declarations for `import` and `require`.

### Deprecated

- `Strings` keys `uniqueServer`, `selectPlaceholder`, `searchPlaceholder`, `currencySymbol`, `nestedAddButton`, `nestedDeleteButton`, `nestedCloneButton`: the library never uses them. They will be removed in 1.0; stop overriding them.

### Docs

- README: the Ant Design section now documents the real single `FormField` wrapper (the 14 widget components and the `disabled` prop it described never existed); every validator factory is listed with its exact semantics; documented that `attribute` / `validators` are read once at mount, that strings are global module state, how long server errors live, and that async validators run but are ignored in the sync pass.
- Development: ESLint (`npm run lint`), demo typecheck (`npm run typecheck:examples`) and `npm run test:coverage` with 100% thresholds; CI runs every gate on Node 20 and 22; a `publish.yml` workflow publishes with npm Trusted Publishing and provenance. The package `homepage` is now the live demo.
- Demo site: shows the real version and release date, works under the `/vue-form/` base, has a "Sections" menu on narrow screens, a skip link and reduced-motion scrolling; example widgets have linked labels and announced errors; the i18n example no longer overwrites the app's strings; the API reference lists every export and every rule; new "Field without a form" example.

## [0.3.0] - 2026-10-22

### Added

- `useFormOptional()` — returns the nearest `FormContext` or `undefined`; never throws and never emits a Vue injection warning. `useForm()` keeps throwing when no form is provided.

### Changed

- `useField` no longer requires a form. Without a `useProvideForm` ancestor it skips registration; `validate`, `validateAsync`, `onBlur`, `errors`, `isInvalid` and `firstError` work locally with the same return shape. Previously it threw `errFormMissing`.
- `ant-design-vue` optional peer range widened to `^3.2.0 || ^4.0.0`.

## [0.2.0] - 2026-04-28

### Added

- Nine new validator factories: `url`, `integer`, `numeric`, `between`, `lengthBetween`, `oneOf`, `sameAs`, `requiredIf`, `uuid`. Same `(args, attr, override)` signature, same skip-on-empty convention, same `key` field on the returned `FieldError`.
- New error strings (`url`, `integer`, `numeric`, `between`, `lengthBetween`, `oneOf`, `sameAs`, `uuid`) — overridable via `setStrings(partial)`. `requiredIf` reuses the existing `required` string.
- `@faker-js/faker`-driven fuzz test suite (`tests/headless/rules.fuzz.test.ts`) — generates 50+ valid/invalid samples per rule using a fixed seed (`0xc0ffee`) for reproducibility.

### Notes

- `sameAs` accepts a plain value or a Vue-ref-like `{ value: unknown }` (same duck-typed pattern as `uniqueIn`) — no Vue import required.
- `requiredIf` takes a getter `() => unknown` so callers can read other fields without coupling the rule to Vue.
- `url` accepts only `http:` and `https:` schemes — `ftp:`, `mailto:`, `javascript:` etc. are rejected.

## [0.1.0] - 2026-04-28

Initial release.

### Architecture

- Headless `Form` and `Field` classes (pure TypeScript, no Vue/DOM/transport coupling).
- Vue layer: `useProvideForm`, `useForm`, `useField`. Module-private injection key — outside callers cannot bypass these helpers.
- Validator factory pack: `required`, `minLen`, `maxLen`, `minNum`, `maxNum`, `pattern`, `email`, `uniqueIn`.
- All user-facing strings live in `headless/strings/en.json` and are overridable via `setStrings(partial)`.
- Optional Ant Design Vue adapter at the `./ant-design` subpath — a single `FormField` scoped-slot wrapper around `<a-form-item>` + `useField`. The main entry stays headless; the adapter is only pulled in if you import from `@einhasad-vue/vue-form/ant-design`.

### Contract

- Validators are plain functions returning `FieldError | undefined | Promise<FieldError | undefined>`. No `ValidateRule` object, no `code` numbers.
- A field exposes `errors: FieldError[]`. Validation collects every failing rule, not stop-at-first.
- The library does not interpret submit-rejection shapes. Consumers translate failures via `formCtx.setFieldErrors` and/or `formCtx.setFormErrors`.
- External / runtime validator injection: `formCtx.setFieldValidators` and `formCtx.addFieldValidator`. Promise-returning validators are awaited on submit.

### Build

- Vite library mode, three entries: main (`@einhasad-vue/vue-form`), headless (`@einhasad-vue/vue-form/headless`), Ant Design adapter (`@einhasad-vue/vue-form/ant-design`).
- ESM + CJS bundles; per-source-file `.d.ts` emitted via `vite-plugin-dts`.
- `vue` is externalized everywhere; `ant-design-vue` and `dayjs` are externalized and listed as optional peer-deps (only required by the `./ant-design` subpath).
