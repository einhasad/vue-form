import { ref, type Ref } from 'vue'

// Bind with v-bind on the element that contains the fields and the submit control.
export interface SubmitIntentListeners {
  onPointerdownCapture(event: Event): void
  onClickCapture(): void
  onFocusin(): void
}

export interface SubmitIntent {
  submitIntent: Ref<boolean>
  submitIntentListeners: SubmitIntentListeners
}

const pressesSubmitControl = (event: Event): boolean => {
  const target = event.target
  if (!(target instanceof Element)) return false
  const control = target.closest('button, input')
  return (
    (control instanceof HTMLButtonElement || control instanceof HTMLInputElement) &&
    !control.disabled &&
    (control.type === 'submit' || control.type === 'image')
  )
}

// Pressing Save blurs the focused field first. An error message that appears
// on that blur moves the button, and the click that follows misses it. While
// the press lasts, fields skip blur validation; the submit validates anyway.
export function createSubmitIntent(): SubmitIntent {
  const submitIntent = ref(false)
  const release = () => {
    submitIntent.value = false
  }
  return {
    submitIntent,
    submitIntentListeners: {
      onPointerdownCapture(event) {
        submitIntent.value = pressesSubmitControl(event)
      },
      onClickCapture: release,
      onFocusin: release,
    },
  }
}
