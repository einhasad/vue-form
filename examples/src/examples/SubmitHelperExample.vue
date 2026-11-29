<script setup lang="ts">
import { ref } from 'vue'
import { useProvideForm, rules } from '@einhasad-vue/vue-form'
import TextField from './widgets/TextField.vue'
import SubmitButton from './widgets/SubmitButton.vue'

interface ApiFailure {
  response?: { status?: number; data?: { result?: { field: string; message: string }[] } }
}

const form = useProvideForm()
const { formErrors } = form
const data = ref({ username: '', email: '' })
const result = ref('')

// Mock API: 422 for the username "taken", 500 for "down".
async function send(payload: typeof data.value) {
  await new Promise((r) => setTimeout(r, 600))
  if (payload.username.toLowerCase() === 'taken') {
    throw {
      response: {
        status: 422,
        data: {
          result: [
            { field: 'username', message: 'Username already in use' },
            { field: 'plan', message: 'Plan: the free plan is full' },
          ],
        },
      },
    } satisfies ApiFailure
  }
  if (payload.username.toLowerCase() === 'down') throw { response: { status: 500 } } satisfies ApiFailure
  return { id: Math.floor(Math.random() * 1e6), ...payload }
}

// Decoding the failure stays yours: the library never looks inside it.
// applyErrors puts each error on its field and returns the unmatched ones.
function onError(reason: unknown) {
  const failure = reason as ApiFailure
  const errors = failure.response?.data?.result
  if (failure.response?.status === 422 && Array.isArray(errors)) {
    const unmatched = form.applyErrors(errors.map((e) => ({ attribute: e.field, message: e.message })))
    form.setFormErrors(unmatched)
  } else {
    form.setFormErrors([{ message: 'Submit failed. Try again.' }])
  }
}

// The <form> binds form.submitIntentListeners: pressing Submit does not run
// the blur validation of the focused field first.
//
// submit(): skip while loading, clear errors, validate (sync, then async),
// toggle `loading`, call send, hand a rejection to onError.
async function onSubmit() {
  result.value = ''
  const created = await form.submit(() => send(data.value), { onError })
  if (created) result.value = `Created user #${created.id}`
}
</script>

<template>
  <form
    v-bind="form.submitIntentListeners"
    class="demo-form"
    novalidate
    @submit.prevent="onSubmit"
  >
    <TextField
      v-model="data.username"
      attribute="username"
      label="Username — “taken” gives a 422, “down” a 500"
      :validators="[rules.required('Username')]"
    />
    <TextField
      v-model="data.email"
      attribute="email"
      label="Email"
      :validators="[rules.required('Email'), rules.email('Email')]"
    />

    <div
      v-if="formErrors.length"
      class="demo-form__alert"
      role="alert"
    >
      {{ formErrors.map((e) => e.message).join(' · ') }}
    </div>

    <div class="demo-form__actions">
      <!-- SubmitButton reads the form's loading state with useFormLoading() -->
      <SubmitButton
        label="Submit"
        busy-label="Submitting…"
      />
    </div>

    <div
      v-if="result"
      class="demo-form__alert demo-form__alert--success"
      role="status"
    >
      {{ result }}
    </div>
  </form>
</template>
