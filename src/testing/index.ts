// Test helpers for code built on this library. Imported via the `./testing`
// subpath (`@einhasad-vue/vue-form/testing`). Depends on `vue` only: mount the
// host with any test library, or with createApp.
import { defineComponent, h, type Component } from 'vue'
import { createFormContext, provideFormContext, type FormContext } from '../vue/useForm'

export interface FormHost {
  host: Component
  form: FormContext
}

// A form around `child`, for testing a widget that calls useField / useForm.
// Props, listeners and slots given to `host` go to `child` unchanged.
export function withForm(child: Component): FormHost {
  const form = createFormContext()
  const host = defineComponent({
    name: 'VueFormTestHost',
    inheritAttrs: false,
    setup(_, { attrs, slots }) {
      provideFormContext(form)
      return () => h(child, attrs, slots)
    },
  })
  return { host, form }
}
