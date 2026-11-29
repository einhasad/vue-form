<script setup lang="ts">
import { computed, ref } from 'vue'
import { useProvideForm, rules } from '@einhasad-vue/vue-form'
import TextField from './widgets/TextField.vue'

const form = useProvideForm()
const data = ref({ company: false, vat: '', note: '' })
const noteMin = ref(10)

// TextField hands `validators` to useField as a getter, so these arrays are
// read again at each validation.
const vatRules = computed(() => (data.value.company ? [rules.required('VAT number')] : []))
const noteRules = computed(() => [rules.minLen(noteMin.value, 'Note')])

function check() {
  form.clearErrors()
  form.validateAll()
}
</script>

<template>
  <form
    class="demo-form"
    novalidate
    @submit.prevent="check"
  >
    <label style="display: flex; align-items: center; gap: 8px">
      <input
        v-model="data.company"
        type="checkbox"
      >
      Company account (makes the VAT number required)
    </label>
    <TextField
      v-model="data.vat"
      attribute="vat"
      label="VAT number"
      :required="data.company"
      :validators="vatRules"
    />

    <div class="demo-field">
      <label
        class="demo-label"
        for="dynamic-rules-note-min"
      >Minimum note length</label>
      <input
        id="dynamic-rules-note-min"
        v-model.number="noteMin"
        class="demo-input"
        type="number"
        min="1"
        max="40"
      >
    </div>
    <TextField
      v-model="data.note"
      attribute="note"
      :label="`Note (at least ${noteMin} characters when filled)`"
      :validators="noteRules"
    />

    <div class="demo-form__actions">
      <button
        type="submit"
        class="ds-btn ds-btn--primary ds-btn--sm"
      >
        Validate
      </button>
    </div>
  </form>
</template>
