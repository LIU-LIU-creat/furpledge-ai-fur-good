import { useSyncExternalStore } from 'react'

/**
 * Photo model mode.
 *  - 'onnx'  : MobileNetV3-Small ONNX (timm Apache-2.0 weights, upstream ImageNet pretraining), higher accuracy.
 *  - 'clean' : Commercial-clean handcrafted-feature model trained only on the competition starter data.
 * The choice is remembered in localStorage and shared by every page.
 */
export type PhotoMode = 'onnx' | 'clean'

const KEY = 'furpledge.photoMode'
const listeners = new Set<() => void>()

function read(): PhotoMode {
  try {
    return localStorage.getItem(KEY) === 'clean' ? 'clean' : 'onnx'
  } catch {
    return 'onnx'
  }
}

let current: PhotoMode = typeof localStorage === 'undefined' ? 'onnx' : read()

export function getPhotoMode(): PhotoMode {
  return current
}

export function setPhotoMode(mode: PhotoMode) {
  current = mode
  try {
    localStorage.setItem(KEY, mode)
  } catch {
    /* ignore */
  }
  listeners.forEach((l) => l())
}

function subscribe(l: () => void) {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

export function usePhotoMode(): PhotoMode {
  return useSyncExternalStore(subscribe, getPhotoMode, () => 'onnx' as PhotoMode)
}
