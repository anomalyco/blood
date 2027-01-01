// Tracks `window.visualViewport` soft-keyboard occlusion and keeps a focused
// editable overlay control inside `#surface` visible without hijacking page
// scrolling or pinch-zoom panning.
const KEYBOARD_INSET_VAR = '--blood-ui-keyboard-inset'

export function bindVisualViewport(surface, { listen, cleanups, isActive, inSurface, isEditable, onResize }) {
  const vv = typeof window !== 'undefined' && window.visualViewport
    && typeof window.visualViewport.addEventListener === 'function'
    ? window.visualViewport
    : null
  if (!vv) return

  let lastInset = 0
  let wroteInset = false
  let revealing = false
  let lastRevealEl = null
  let lastRevealKey = ''

  const isPinchZoomed = () => typeof vv.scale === 'number' && (!Number.isFinite(vv.scale) || vv.scale > 1)
  const layoutHeight = () => (typeof window !== 'undefined' ? window.innerHeight : 0)
  const offsetTop = () => (Number.isFinite(vv.offsetTop) ? vv.offsetTop : 0)

  const updateKeyboardInset = () => {
    const layoutH = layoutHeight()
    const vvH = vv.height
    let next = 0
    if (Number.isFinite(layoutH) && layoutH > 0 && Number.isFinite(vvH) && vvH > 0 && !isPinchZoomed()) {
      const raw = layoutH - (vvH + offsetTop())
      if (raw > 0) next = Math.round(raw)
    }
    if (next === lastInset) return false
    lastInset = next
    wroteInset = true
    surface.style?.setProperty?.(KEYBOARD_INSET_VAR, `${next}px`)
    return true
  }

  const revealFocusedInput = () => {
    if (!isActive() || revealing || isPinchZoomed()) return
    const vvH = vv.height
    if (!Number.isFinite(vvH) || vvH <= 0) return
    const active = typeof document !== 'undefined' ? document.activeElement : null
    if (!isEditable(active) || active.disabled || active.readOnly
        || active.dataset?.offscreen === '1' || !inSurface(active)) {
      lastRevealEl = null
      lastRevealKey = ''
      return
    }
    if (typeof active.getBoundingClientRect !== 'function' || typeof active.scrollIntoView !== 'function') return
    const rect = active.getBoundingClientRect()
    if (!rect || !Number.isFinite(rect.top) || !Number.isFinite(rect.bottom) || rect.bottom <= rect.top) return
    const vvTop = offsetTop()
    const vvBottom = vvTop + vvH
    const occluded = (rect.bottom > vvBottom || rect.top < vvTop)
      && !(rect.top <= vvTop && rect.bottom >= vvBottom)
    if (!occluded) {
      lastRevealEl = null
      lastRevealKey = ''
      return
    }
    const key = `${Math.round(vvTop)}:${Math.round(vvBottom)}:${Math.round(rect.top)}:${Math.round(rect.bottom)}`
    if (lastRevealEl === active && lastRevealKey === key) return
    lastRevealEl = active
    lastRevealKey = key
    revealing = true
    try {
      active.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    } finally {
      revealing = false
    }
  }

  cleanups.push(() => {
    lastRevealEl = null
    lastRevealKey = ''
    if (wroteInset) surface.style?.removeProperty?.(KEYBOARD_INSET_VAR)
  })

  listen(vv, 'resize', () => {
    if (!isActive()) return
    updateKeyboardInset()
    onResize()
    revealFocusedInput()
  })

  // Keep the keyboard inset current on visual-viewport scroll without calling
  // scrollIntoView, so manual panning while a keyboard is open never snaps back.
  listen(vv, 'scroll', () => {
    if (!isActive() || !updateKeyboardInset()) return
    onResize()
  })

  listen(surface, 'focusin', () => {
    if (!isActive() || isPinchZoomed()) return
    const layoutH = layoutHeight()
    const vvH = vv.height
    updateKeyboardInset()
    // Preserve preventScroll focus behavior unless the visual viewport is
    // already shrunk or shifted (e.g. soft keyboard already open).
    if (Number.isFinite(layoutH) && layoutH > 0 && Number.isFinite(vvH) && vvH > 0
        && (vvH < layoutH || offsetTop() > 0)) {
      lastRevealEl = null
      lastRevealKey = ''
      revealFocusedInput()
    }
  })

  updateKeyboardInset()
}
