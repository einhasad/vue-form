<script setup lang="ts">
import { useFormLoading } from '@einhasad-vue/vue-form'

defineProps<{ label: string; busyLabel: string }>()

// The loading ref of the surrounding form; a plain `false` ref outside a form,
// so the same button also works in a toolbar.
const loading = useFormLoading()
</script>

<template>
  <button
    type="submit"
    class="ds-btn ds-btn--primary ds-btn--sm"
    :disabled="loading"
  >
    {{ loading ? busyLabel : label }}
  </button>
</template>
