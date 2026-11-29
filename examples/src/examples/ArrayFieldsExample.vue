<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useProvideForm, useFieldArray, rules } from '@einhasad-vue/vue-form'
import TextField from './widgets/TextField.vue'

interface Part { sku: string; qty: string }

const form = useProvideForm()
const newPart = (): Part => ({ sku: '', qty: '1' })
const parts = ref<Part[]>([newPart(), newPart()])
// { key, index, row } per row: the key stays with the row, the index is current.
const partRows = useFieldArray(parts)

// Server-driven rules for *every* row, present and future.
onMounted(() => {
  form.addFieldValidatorsByPattern('parts.*.sku', [
    rules.required('SKU'),
    rules.maxLen(40, 'SKU'),
  ])
  form.addFieldValidatorsByPattern('parts.*.qty', [
    rules.required('Qty'),
    rules.minNum(1, 'Qty'),
  ])
})

function addRow() { parts.value.push(newPart()) }
function removeRow(i: number) { parts.value.splice(i, 1) }

// What a 422 handler does with { field: 'parts.<last>.sku', message }.
function rejectLastRow() {
  const last = parts.value.length - 1
  const sku = parts.value[last].sku || '(empty)'
  form.setFieldErrors(`parts.${last}.sku`, [{ message: `Server: SKU ${sku} is discontinued` }])
}

function check() {
  form.clearErrors()
  form.validateAll()
}
</script>

<template>
  <form
    class="demo-form"
    @submit.prevent="check"
  >
    <table class="demo-table">
      <thead>
        <tr>
          <th style="width: 50%">
            SKU
          </th>
          <th style="width: 30%">
            Qty
          </th>
          <th />
        </tr>
      </thead>
      <tbody>
        <tr
          v-for="{ key, index: i, row } in partRows"
          :key="key"
        >
          <td>
            <TextField
              v-model="row.sku"
              :attribute="`parts.${i}.sku`"
              :aria-label="`SKU, row ${i + 1}`"
              :validators="[rules.uniqueIn(parts, i, 'sku')]"
            />
          </td>
          <td>
            <TextField
              v-model="row.qty"
              :attribute="`parts.${i}.qty`"
              :aria-label="`Qty, row ${i + 1}`"
              type="number"
            />
          </td>
          <td>
            <button
              type="button"
              class="ds-btn ds-btn--ghost ds-btn--sm"
              :aria-label="`Remove row ${i + 1}`"
              @click="removeRow(i)"
            >
              Remove
            </button>
          </td>
        </tr>
      </tbody>
    </table>

    <div class="demo-form__actions">
      <button
        type="button"
        class="ds-btn ds-btn--outline ds-btn--sm"
        @click="addRow"
      >
        + Add row
      </button>
      <button
        type="button"
        class="ds-btn ds-btn--outline ds-btn--sm"
        :disabled="!parts.length"
        @click="rejectLastRow"
      >
        Server error on last row
      </button>
      <button
        type="submit"
        class="ds-btn ds-btn--primary ds-btn--sm"
      >
        Validate
      </button>
    </div>
  </form>
</template>
