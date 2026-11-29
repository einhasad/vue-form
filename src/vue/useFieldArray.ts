import { computed, toRaw, toValue, type ComputedRef, type MaybeRefOrGetter } from 'vue'

export interface FieldArrayRow<T> {
  key: PropertyKey
  index: number
  row: T
}

export interface UseFieldArrayOptions<T> {
  key?: keyof T | ((row: T) => PropertyKey | null | undefined)
}

// Rows for `v-for` with a `:key` that follows the row object, not its index:
// a row keeps its component (errors, focus) when rows above it come and go,
// while `index` gives the current position for attributes like `parts.${index}.sku`.
export function useFieldArray<T>(
  list: MaybeRefOrGetter<readonly T[] | null | undefined>,
  options: UseFieldArrayOptions<T> = {},
): ComputedRef<FieldArrayRow<T>[]> {
  const generatedKeys = new WeakMap<object, string>()
  let generatedCount = 0

  const ownKey = (row: T): PropertyKey | null | undefined => {
    const { key } = options
    if (typeof key === 'function') return key(row)
    return key === undefined ? undefined : (row[key] as PropertyKey | null | undefined)
  }

  const identityKey = (row: T, index: number): PropertyKey => {
    if (typeof row !== 'object' || row === null) return index
    const identity = toRaw(row)
    const known = generatedKeys.get(identity)
    if (known) return known
    const generated = `vf-row-${++generatedCount}`
    generatedKeys.set(identity, generated)
    return generated
  }

  return computed(() =>
    (toValue(list) ?? []).map((row, index) => ({
      key: ownKey(row) ?? identityKey(row, index),
      index,
      row,
    })),
  )
}
