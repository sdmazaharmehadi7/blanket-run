import { useSyncExternalStore } from 'react'

let activeLoadingCount = 0
const listeners = new Set()

function emit() {
  for (const listener of listeners) {
    listener()
  }
}

export function registerGlobalLoading() {
  activeLoadingCount += 1
  emit()
  let released = false
  return () => {
    if (released) return
    released = true
    activeLoadingCount = Math.max(0, activeLoadingCount - 1)
    emit()
  }
}

export function useActiveLoadingCount() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => activeLoadingCount,
    () => 0,
  )
}
