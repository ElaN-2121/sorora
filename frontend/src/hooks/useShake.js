import { useCallback, useEffect, useRef, useState } from 'react'

const SHAKE_THRESHOLD = 22
const SHAKE_COOLDOWN_MS = 1800

export function useShake(onShake) {
  const callbackRef = useRef(onShake)
  const previousRef = useRef(null)
  const lastTriggerRef = useRef(0)
  const [enabled, setEnabled] = useState(false)
  const [permission, setPermission] = useState('prompt')
  const supported = typeof window !== 'undefined' && typeof window.DeviceMotionEvent !== 'undefined'

  useEffect(() => {
    callbackRef.current = onShake
  }, [onShake])

  const enable = useCallback(async () => {
    if (typeof window === 'undefined' || !('DeviceMotionEvent' in window)) {
      setPermission('unsupported')
      return false
    }

    const MotionEvent = window.DeviceMotionEvent
    if (!MotionEvent) {
      setPermission('unsupported')
      return false
    }
    if (typeof MotionEvent.requestPermission === 'function') {
      try {
        const result = await MotionEvent.requestPermission()
        if (result !== 'granted') {
          setPermission('denied')
          setEnabled(false)
          return false
        }
      } catch {
        setPermission('denied')
        setEnabled(false)
        return false
      }
    }

    setPermission('granted')
    setEnabled(true)
    return true
  }, [])

  const disable = useCallback(() => {
    setEnabled(false)
    setPermission('prompt')
    previousRef.current = null
  }, [])

  useEffect(() => {
    if (!enabled) return undefined

    function onMotion(event) {
      const acceleration = event.accelerationIncludingGravity
      if (!acceleration) return
      const current = { x: acceleration.x || 0, y: acceleration.y || 0, z: acceleration.z || 0 }
      const previous = previousRef.current
      previousRef.current = current
      if (!previous) return

      const delta = Math.hypot(current.x - previous.x, current.y - previous.y, current.z - previous.z)
      const now = Date.now()
      if (delta >= SHAKE_THRESHOLD && now - lastTriggerRef.current >= SHAKE_COOLDOWN_MS) {
        lastTriggerRef.current = now
        callbackRef.current?.()
      }
    }

    window.addEventListener('devicemotion', onMotion)
    return () => window.removeEventListener('devicemotion', onMotion)
  }, [enabled])

  return { enable, disable, enabled, permission, supported }
}
