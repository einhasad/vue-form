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

const pressedSubmitControl = (event: Event): Element | undefined => {
  const target = event.target
  if (!(target instanceof Element)) return undefined
  const control = target.closest('button, input')
  const submits =
    (control instanceof HTMLButtonElement || control instanceof HTMLInputElement) &&
    !control.disabled &&
    (control.type === 'submit' || control.type === 'image')
  return submits ? control : undefined
}

const PRESS_END_EVENTS = ['pointerup', 'pointercancel']

// A mouse blurs the focused field on pointerdown, so its pointerup may end the
// intent. Touch blurs it later: the compat mousedown that moves focus comes
// after pointerup, in another task, so a touch pointerup is too early. Pen and
// unknown pointer types are handled like touch, whatever order their events
// come in. For all of them the click or focusin that follows ends the intent.
const fieldBlurStillFollows = (pressEnd: Event): boolean =>
  pressEnd.type === 'pointerup' && (pressEnd as PointerEvent).pointerType !== 'mouse'

// A press released outside the button fires no click and may end outside the
// form, so the end of the press is watched on the document. The click, when
// there is one, comes after pointerup: the callback runs after the current task.
const afterPressEnds = (page: Document, callback: () => void): (() => void) => {
  let deferred: ReturnType<typeof setTimeout> | undefined
  const stopListening = () => {
    for (const type of PRESS_END_EVENTS) page.removeEventListener(type, onPressEnd, true)
  }
  const onPressEnd = (pressEnd: Event) => {
    stopListening()
    if (fieldBlurStillFollows(pressEnd)) return
    deferred = setTimeout(callback)
  }
  for (const type of PRESS_END_EVENTS) page.addEventListener(type, onPressEnd, true)
  return () => {
    stopListening()
    clearTimeout(deferred)
  }
}

// Pressing Save blurs the focused field first. An error message that appears
// on that blur moves the button, and the click that follows misses it. While
// the press lasts, fields skip blur validation; the submit validates anyway.
export function createSubmitIntent(): SubmitIntent {
  const submitIntent = ref(false)
  let stopWatchingPress: (() => void) | undefined
  const release = () => {
    stopWatchingPress?.()
    stopWatchingPress = undefined
    submitIntent.value = false
  }
  return {
    submitIntent,
    submitIntentListeners: {
      onPointerdownCapture(event) {
        release()
        const control = pressedSubmitControl(event)
        if (!control) return
        submitIntent.value = true
        stopWatchingPress = afterPressEnds(control.ownerDocument, release)
      },
      onClickCapture: release,
      onFocusin: release,
    },
  }
}
