/**
 * Shared audio silence & gesture-resume controller for sandboxed game iframes.
 *
 * Installs the global `AudioContext`, `HTMLMediaElement.prototype.play`, and
 * capture-phase document `play`/`volumechange` hooks once (before any game
 * scripts run), and exposes `window.__createPlaygroundAudioSilenceController()`
 * so `web-editor.js`, standalone `threejs-editor.js`, and standalone
 * `phaser-editor.js` share a single implementation for Edit-mode audio
 * suspension, mute enforcement across user taps, pre-muted media preservation,
 * and Safari gesture-unlock fallback.
 */
;(function () {
  'use strict'

  window._playgroundTrackedAudioContexts =
    window._playgroundTrackedAudioContexts || []

  if (
    !window._playgroundAudioContextHooked &&
    typeof AudioContext !== 'undefined'
  ) {
    window._playgroundAudioContextHooked = true
    var OriginalAudioContext = AudioContext
    var guardAudioContextLifecycle = function (ctx) {
      if (!ctx || ctx._playgroundLifecycleGuarded) return
      ctx._playgroundLifecycleGuarded = true
      if (typeof ctx.close === 'function') {
        var origClose = ctx.close
        ctx.close = function () {
          if (ctx.state === 'closed' || ctx._playgroundClosing) {
            return ctx._playgroundClosePromise || Promise.resolve()
          }
          ctx._playgroundClosing = true
          try {
            var promise = origClose.apply(this, arguments)
            if (promise && typeof promise.then === 'function') {
              ctx._playgroundClosePromise = promise.then(
                undefined,
                function (err) {
                  if (err && err.name === 'InvalidStateError') {
                    return undefined
                  }
                  ctx._playgroundClosing = false
                  ctx._playgroundClosePromise = null
                  throw err
                }
              )
              return ctx._playgroundClosePromise
            }
            return promise
          } catch (err) {
            if (err && err.name === 'InvalidStateError') {
              return Promise.resolve()
            }
            ctx._playgroundClosing = false
            ctx._playgroundClosePromise = null
            throw err
          }
        }
      }
      if (typeof ctx.resume === 'function') {
        var origLifecycleResume = ctx.resume
        ctx.resume = function () {
          if (ctx.state === 'closed' || ctx._playgroundClosing) {
            return Promise.resolve()
          }
          try {
            var resumePromise = origLifecycleResume.apply(this, arguments)
            if (resumePromise && typeof resumePromise.then === 'function') {
              return resumePromise.then(undefined, function (err) {
                if (
                  err &&
                  err.name === 'InvalidStateError' &&
                  (ctx.state === 'closed' || ctx._playgroundClosing)
                ) {
                  return undefined
                }
                throw err
              })
            }
            return resumePromise
          } catch (err) {
            if (
              err &&
              err.name === 'InvalidStateError' &&
              (ctx.state === 'closed' || ctx._playgroundClosing)
            ) {
              return Promise.resolve()
            }
            throw err
          }
        }
      }
    }
    var wrapAudioContextCtor = function (Ctor) {
      return new Proxy(Ctor, {
        construct: function (target, args, newTarget) {
          var ctx = Reflect.construct(target, args, newTarget)
          guardAudioContextLifecycle(ctx)
          window._playgroundTrackedAudioContexts.push(ctx)
          var ctrl = window._playgroundAudioController
          if (ctrl && typeof ctrl.onAudioContextConstruct === 'function') {
            ctrl.onAudioContextConstruct(ctx)
          }
          return ctx
        },
      })
    }
    window.AudioContext = wrapAudioContextCtor(OriginalAudioContext)
    if (typeof window.webkitAudioContext === 'function') {
      window.webkitAudioContext =
        window.webkitAudioContext === OriginalAudioContext
          ? window.AudioContext
          : wrapAudioContextCtor(window.webkitAudioContext)
    }
  }

  if (
    !window._playgroundMediaPlayHooked &&
    typeof HTMLMediaElement !== 'undefined' &&
    HTMLMediaElement.prototype &&
    typeof HTMLMediaElement.prototype.play === 'function'
  ) {
    window._playgroundMediaPlayHooked = true
    var _origMediaPlay = HTMLMediaElement.prototype.play
    HTMLMediaElement.prototype.play = function () {
      var ctrl = window._playgroundAudioController
      if (ctrl && typeof ctrl.onMediaPlay === 'function') {
        ctrl.onMediaPlay(this)
      }
      return _origMediaPlay.apply(this, arguments)
    }
  }

  if (!window._playgroundMediaEventsHooked) {
    window._playgroundMediaEventsHooked = true
    var dispatchDocumentMediaEvent = function (e) {
      var ctrl = window._playgroundAudioController
      if (ctrl && typeof ctrl.onDocumentMediaEvent === 'function') {
        ctrl.onDocumentMediaEvent(e)
      }
    }
    document.addEventListener('play', dispatchDocumentMediaEvent, true)
    document.addEventListener('volumechange', dispatchDocumentMediaEvent, true)
  }

  window.__createPlaygroundAudioSilenceController = function () {
    var _isMuted = false
    var _isEditorAudioSuspended = false
    var _tornDown = false
    var _suspendedAudioContexts = new Set()
    var _pendingGestureResumeContexts = new Set()
    var _gestureResumeAttached = false
    var _trackedMediaElements = new Set()
    var _mutedMediaElements = new Set()

    function isSilenced() {
      return _isMuted || _isEditorAudioSuspended
    }

    function detachGestureResumeFallback() {
      if (!_gestureResumeAttached) return
      _gestureResumeAttached = false
      window.removeEventListener('pointerdown', onGestureResumeFallback, true)
      window.removeEventListener('touchend', onGestureResumeFallback, true)
    }

    function onGestureResumeFallback() {
      if (_tornDown || isSilenced()) {
        _pendingGestureResumeContexts.clear()
        detachGestureResumeFallback()
        return
      }
      var pending = Array.from(_pendingGestureResumeContexts)
      for (var i = 0; i < pending.length; i++) {
        var ctx = pending[i]
        if (!ctx || ctx.state !== 'suspended') {
          _pendingGestureResumeContexts.delete(ctx)
        } else {
          resumeAudioContext(ctx)
        }
      }
      if (_pendingGestureResumeContexts.size === 0) {
        detachGestureResumeFallback()
      }
    }

    function attachGestureResumeFallback() {
      if (_gestureResumeAttached) return
      _gestureResumeAttached = true
      window.addEventListener('pointerdown', onGestureResumeFallback, true)
      window.addEventListener('touchend', onGestureResumeFallback, true)
    }

    function scheduleGestureResume(ctx) {
      if (!ctx || ctx.state !== 'suspended' || _tornDown || isSilenced()) {
        return
      }
      _pendingGestureResumeContexts.add(ctx)
      attachGestureResumeFallback()
    }

    function suspendAudioContext(ctx) {
      if (
        !ctx ||
        ctx.state !== 'running' ||
        typeof ctx.suspend !== 'function'
      ) {
        return
      }
      _suspendedAudioContexts.add(ctx)
      try {
        var suspendPromise = ctx.suspend()
        if (suspendPromise && typeof suspendPromise.then === 'function') {
          suspendPromise.then(
            function () {
              if (
                !_tornDown &&
                !isSilenced() &&
                ctx.state === 'suspended' &&
                !_pendingGestureResumeContexts.has(ctx)
              ) {
                resumeAudioContext(ctx)
              }
            },
            function () {
              // Ignore async AudioContext suspend rejections.
            }
          )
        }
      } catch (_err) {
        // Ignore contexts that cannot be suspended yet.
      }
    }

    function resumeAudioContext(ctx) {
      if (!ctx || ctx.state !== 'suspended') return
      var resumeFn =
        typeof ctx._playgroundOrigResume === 'function'
          ? ctx._playgroundOrigResume
          : ctx.resume
      if (typeof resumeFn !== 'function') return
      var finalizeResumeAttempt = function () {
        if (!_tornDown && !isSilenced() && ctx.state === 'suspended') {
          scheduleGestureResume(ctx)
        } else {
          _pendingGestureResumeContexts.delete(ctx)
          if (_pendingGestureResumeContexts.size === 0) {
            detachGestureResumeFallback()
          }
        }
      }
      try {
        var resumePromise = resumeFn.call(ctx)
        finalizeResumeAttempt()
        if (resumePromise && typeof resumePromise.then === 'function') {
          resumePromise.then(finalizeResumeAttempt, finalizeResumeAttempt)
        }
      } catch (_err) {
        finalizeResumeAttempt()
      }
    }

    function attachAudioContextGuards(ctx) {
      if (!ctx || ctx._playgroundAudioGuarded) return
      ctx._playgroundAudioGuarded = true
      if (typeof ctx.resume === 'function') {
        var origResume = ctx.resume
        ctx._playgroundOrigResume = origResume
        ctx.resume = function () {
          if (!_tornDown && isSilenced()) {
            if (ctx.state !== 'closed') {
              _suspendedAudioContexts.add(ctx)
            }
            if (ctx.state === 'running') {
              suspendAudioContext(ctx)
            }
            return Promise.resolve()
          }
          return origResume.apply(this, arguments)
        }
      }
      if (typeof ctx.addEventListener === 'function') {
        ctx.addEventListener('statechange', function () {
          if (!_tornDown && isSilenced() && ctx.state === 'running') {
            suspendAudioContext(ctx)
          }
        })
      }
    }

    function enforceMediaMuted(el) {
      if (!el || el.muted) return
      _mutedMediaElements.add(el)
      el.muted = true
    }

    function trackMediaElement(el) {
      if (!el) return
      _trackedMediaElements.add(el)
      if (
        !el._playgroundMediaTracked &&
        typeof el.addEventListener === 'function'
      ) {
        el._playgroundMediaTracked = true
        el.addEventListener('ended', function () {
          if (!el.loop) {
            _trackedMediaElements.delete(el)
          }
        })
        el.addEventListener('volumechange', function () {
          if (!_tornDown && isSilenced() && !el.muted) {
            enforceMediaMuted(el)
          }
        })
      }
    }

    function sync() {
      if (_tornDown) return
      if (isSilenced()) {
        _pendingGestureResumeContexts.forEach(function (ctx) {
          if (ctx && ctx.state !== 'closed') {
            _suspendedAudioContexts.add(ctx)
          }
        })
        _pendingGestureResumeContexts.clear()
        detachGestureResumeFallback()

        var ctxList = window._playgroundTrackedAudioContexts || []
        for (var i = 0; i < ctxList.length; i++) {
          attachAudioContextGuards(ctxList[i])
          suspendAudioContext(ctxList[i])
        }
        var media = document.querySelectorAll('audio, video')
        for (var m = 0; m < media.length; m++) {
          trackMediaElement(media[m])
          enforceMediaMuted(media[m])
        }
        _trackedMediaElements.forEach(function (el) {
          enforceMediaMuted(el)
        })
        return
      }

      _suspendedAudioContexts.forEach(function (ctx) {
        resumeAudioContext(ctx)
      })
      _suspendedAudioContexts.clear()

      _mutedMediaElements.forEach(function (el) {
        el.muted = false
      })
      _mutedMediaElements.clear()
    }

    function onDocumentMediaEvent(e) {
      if (_tornDown) return
      var target = e && e.target
      if (
        !target ||
        (target.tagName !== 'AUDIO' && target.tagName !== 'VIDEO')
      ) {
        return
      }
      trackMediaElement(target)
      if (isSilenced() && !target.muted) {
        enforceMediaMuted(target)
      }
    }

    var _audioHooks = {
      onAudioContextConstruct: function (ctx) {
        if (_tornDown) return
        attachAudioContextGuards(ctx)
        if (isSilenced()) {
          suspendAudioContext(ctx)
        }
      },
      onMediaPlay: function (el) {
        if (_tornDown) return
        trackMediaElement(el)
        if (isSilenced()) {
          enforceMediaMuted(el)
        }
      },
      onDocumentMediaEvent: onDocumentMediaEvent,
    }
    window._playgroundAudioController = _audioHooks

    return {
      isMuted: function () {
        return _isMuted
      },
      isSilenced: isSilenced,
      setMuted: function (muted) {
        _isMuted = !!muted
        sync()
      },
      setEditorAudioSuspended: function (suspended) {
        var next = !!suspended
        if (next === _isEditorAudioSuspended) return
        _isEditorAudioSuspended = next
        sync()
      },
      sync: sync,
      teardown: function () {
        if (_tornDown) return
        _tornDown = true
        if (window._playgroundAudioController === _audioHooks) {
          window._playgroundAudioController = null
        }
        _suspendedAudioContexts.clear()
        _pendingGestureResumeContexts.clear()
        detachGestureResumeFallback()
        _trackedMediaElements.clear()
        _mutedMediaElements.clear()
      },
    }
  }
})()

/**
 * Shared interaction blocker overlay for sandboxed game iframes.
 *
 * Exposes `window.__createPlaygroundInteractionBlocker(getCanvasFn, isPlayingFn, onBlockerCreatedFn)`
 * so both `phaser-editor.js` and `threejs-editor.js` can share the full-viewport
 * transparent overlay that blocks pointer/mouse/click interaction with game
 * HTML/CSS elements while forwarding pointer/wheel/contextmenu events to the
 * canvas for editor camera navigation.
 */
;(function () {
  'use strict'

  // Keep key presses away from the game while the blocker is mounted (edit
  // mode), the keyboard counterpart of the pointer blocking below. Without
  // this, an editor shortcut such as Space (hold to pan) also reaches the
  // game's own key listeners and, for example, starts it from its title screen.
  //
  // Installed once, when this script first runs (before any game code), on
  // window in the capture phase. It only stops propagation, so the listeners
  // the editor adapters and bridge scripts add on window still run.
  // Ctrl/Cmd combos and Escape pass through: the iframe bridge relays those
  // to the parent app from a document listener. keyup also passes through,
  // so a key held while switching from play to edit mode isn't left stuck.
  if (!window._playgroundEditorKeyBlockerInstalled) {
    window._playgroundEditorKeyBlockerInstalled = true
    var blockGameKeyEvent = function (e) {
      if (!document.getElementById('_playground-interaction-blocker')) return
      if (e.ctrlKey || e.metaKey || e.key === 'Escape') return
      e.stopPropagation()
    }
    window.addEventListener('keydown', blockGameKeyEvent, true)
    window.addEventListener('keypress', blockGameKeyEvent, true)
  }

  // Hide the SDK touch gamepad (#touch-gamepad, from touch-gamepad/v1.js) while
  // the blocker is mounted, as it can't be pressed through the blocker anyway.
  // The Godot player likewise clears the gamepad's controls in edit mode.
  if (!document.getElementById('_playground-editor-style')) {
    var editorStyle = document.createElement('style')
    editorStyle.id = '_playground-editor-style'
    editorStyle.textContent =
      'body:has(> #_playground-interaction-blocker) #touch-gamepad' +
      '{display:none!important}'
    ;(document.head || document.documentElement).appendChild(editorStyle)
  }

  window.__createPlaygroundInteractionBlocker = function (
    getCanvasFn,
    isPlayingFn,
    onBlockerCreatedFn
  ) {
    var _blockerObserver = null

    /**
     * Creates (if not already present) the full-viewport transparent overlay
     * that blocks pointer/mouse/click interaction with game HTML/CSS elements
     * while forwarding pointer/wheel/contextmenu events to the canvas.
     */
    function ensure() {
      if (!document.body) {
        window.addEventListener('DOMContentLoaded', function onDomReady() {
          window.removeEventListener('DOMContentLoaded', onDomReady)
          var isPlaying =
            typeof isPlayingFn === 'function' ? isPlayingFn() : false
          if (!isPlaying) {
            ensure()
          }
        })
        return
      }

      var blocker = document.getElementById('_playground-interaction-blocker')
      if (!blocker) {
        blocker = document.createElement('div')
        blocker.id = '_playground-interaction-blocker'
        // Cover the entire iframe viewport (position:fixed; inset:0) at the
        // maximum 32-bit signed int z-index (2147483647) so it stacks above all
        // game HTML/CSS overlays, force pointer-events:auto in case game CSS
        // disables pointer-events on body children, and keep it invisible.
        blocker.style.cssText =
          'position:fixed;inset:0;z-index:2147483647;pointer-events:auto;background:transparent;touch-action:none;'
        document.body.appendChild(blocker)

        // Forward pointer, wheel, and contextmenu events to the canvas
        // (with bubbles: false so they don't bubble back up to document/window)
        // so camera orbit/pan/zoom work while blocking underlying DOM.
        ;[
          'pointerdown',
          'pointermove',
          'pointerup',
          'pointercancel',
          'wheel',
          'contextmenu',
        ].forEach(function (evtType) {
          blocker.addEventListener(
            evtType,
            function (e) {
              var canvas =
                typeof getCanvasFn === 'function' ? getCanvasFn() : null
              if (evtType === 'pointerdown') {
                window.focus()
                if (canvas && typeof canvas.focus === 'function') {
                  canvas.focus()
                }
              }
              if (canvas) {
                var init = {
                  bubbles: false,
                  cancelable: true,
                  clientX: e.clientX,
                  clientY: e.clientY,
                  screenX: e.screenX,
                  screenY: e.screenY,
                  button: e.button,
                  buttons: e.buttons,
                  ctrlKey: e.ctrlKey,
                  shiftKey: e.shiftKey,
                  altKey: e.altKey,
                  metaKey: e.metaKey,
                }
                if (
                  typeof PointerEvent !== 'undefined' &&
                  e instanceof PointerEvent
                ) {
                  init.pointerId = e.pointerId
                  init.pointerType = e.pointerType
                  init.isPrimary = e.isPrimary
                }
                const isWheel =
                  typeof WheelEvent !== 'undefined' && e instanceof WheelEvent
                if (isWheel) {
                  init.deltaX = e.deltaX
                  init.deltaY = e.deltaY
                  init.deltaZ = e.deltaZ
                  init.deltaMode = e.deltaMode
                }
                const forwarded = new e.constructor(e.type, init)
                // Keep the non-standard wheelDeltaY, which tells mouse wheel
                // notches from trackpad deltas (editor-camera-input.js).
                if (isWheel && typeof e.wheelDeltaY === 'number') {
                  try {
                    Object.defineProperty(forwarded, 'wheelDeltaY', {
                      value: e.wheelDeltaY,
                    })
                  } catch {
                    // Non-configurable in some engines; detection degrades.
                  }
                }
                canvas.dispatchEvent(forwarded)
              }
              e.preventDefault()
              e.stopPropagation()
              e.stopImmediatePropagation()
            },
            {capture: true, passive: false}
          )
        })

        // Forward Safari desktop pinch gesture events (gesturestart/change/end)
        // and prevent native browser page zoom while in edit mode.
        ;['gesturestart', 'gesturechange', 'gestureend'].forEach(evtType => {
          blocker.addEventListener(
            evtType,
            e => {
              const canvas = getCanvasFn?.()
              if (canvas) {
                canvas.dispatchEvent(
                  Object.assign(new Event(evtType, {cancelable: true}), {
                    scale: e.scale,
                    clientX: e.clientX,
                    clientY: e.clientY,
                  })
                )
              }
              e.preventDefault()
              e.stopPropagation()
              e.stopImmediatePropagation()
            },
            {capture: true, passive: false}
          )
        })

        // Swallow mouse, click, and touch events completely so they never
        // bubble to document/window/body listeners (e.g. "Click to start" UI)
        // while in editor mode.
        ;[
          'click',
          'dblclick',
          'auxclick',
          'mousedown',
          'mouseup',
          'touchstart',
          'touchmove',
          'touchend',
          'touchcancel',
        ].forEach(function (evtType) {
          blocker.addEventListener(
            evtType,
            function (e) {
              e.preventDefault()
              e.stopPropagation()
              e.stopImmediatePropagation()
            },
            {capture: true, passive: false}
          )
        })

        // Ensure hovering the blocker focuses the iframe window so
        // keyboard controls work immediately without needing an extra click.
        blocker.addEventListener('pointerenter', function () {
          window.focus()
        })
      } else if (
        blocker.parentNode === document.body &&
        document.body.lastElementChild !== blocker
      ) {
        // Ensure blocker stays as the last child of body so dynamically appended
        // overlays with max z-index do not stack above it.
        document.body.appendChild(blocker)
      }

      // Keep the blocker as the last element in document.body if the game
      // dynamically appends UI overlay elements while in edit mode.
      if (!_blockerObserver && typeof MutationObserver !== 'undefined') {
        _blockerObserver = new MutationObserver(function () {
          var isPlaying =
            typeof isPlayingFn === 'function' ? isPlayingFn() : false
          if (isPlaying) return
          var currentBlocker = document.getElementById(
            '_playground-interaction-blocker'
          )
          if (
            currentBlocker &&
            document.body &&
            document.body.lastElementChild !== currentBlocker
          ) {
            document.body.appendChild(currentBlocker)
          }
        })
        _blockerObserver.observe(document.body, {childList: true})
      }

      if (typeof onBlockerCreatedFn === 'function') {
        onBlockerCreatedFn(blocker)
      }
    }

    /**
     * Removes the interaction-blocking overlay so game HTML is clickable in play mode.
     */
    function remove() {
      if (_blockerObserver) {
        _blockerObserver.disconnect()
        _blockerObserver = null
      }
      var blocker = document.getElementById('_playground-interaction-blocker')
      if (blocker) blocker.remove()
    }

    /**
     * Sets the CSS cursor style on the interaction blocker.
     * @param {string} cursor
     */
    function setCursor(cursor) {
      var blocker = document.getElementById('_playground-interaction-blocker')
      if (blocker) {
        blocker.style.cursor = cursor
      }
    }

    return {
      ensure: ensure,
      remove: remove,
      setCursor: setCursor,
    }
  }
})()

/**
 * Shared edit-mode camera input controller (`editor-camera-input.js`).
 *
 * Normalizes mouse, trackpad, Safari gesture, multi-touch pointer, and
 * keyboard viewport navigation across Web (Generic, Phaser, Three.js) and
 * Godot edit-mode cameras.
 *
 * Exposes `window.__createPlaygroundCameraInputController(options)` so it can
 * be concatenated into classic injected iframe scripts (`?raw`) and also
 * side-effect imported by the bundled Godot player.
 */
;(() => {
  'use strict'

  if (window.__createPlaygroundCameraInputController) return

  // Pixels per WheelEvent.deltaMode unit: pixel, line, page.
  const DELTA_MODE_PX = [1, 40, 800]
  const WHEEL_ZOOM_SENSITIVITY = 0.0015
  const PINCH_WHEEL_SENSITIVITY = 0.01
  const DOLLY_LOG_BASE = Math.log(1.15)
  const MIN_STEP_FACTOR = 0.5
  const MAX_STEP_FACTOR = 2.0
  const TRACKPAD_LATCH_MS = 250
  const MIN_PINCH_DISTANCE_PX = 1
  const CLICK_DRAG_THRESHOLD_PX = 5
  const DOUBLE_CLICK_MS = 350
  const DOUBLE_CLICK_DIST_PX = 8
  // MouseEvent.buttons bit for each MouseEvent.button (left, middle, right).
  const BUTTON_MASKS = [1, 4, 2]

  const RESET_KEYS = new Set([')', '0', 'Digit0', 'Numpad0'])
  const ZOOM_IN_KEYS = new Set(['+', '=', 'Equal', 'NumpadAdd'])
  const ZOOM_OUT_KEYS = new Set(['_', '-', 'Minus', 'NumpadSubtract'])

  const clamp = (val, min, max) => Math.max(min, Math.min(max, val))
  const matchesKey = (keys, e) => keys.has(e.key) || keys.has(e.code)

  function normalizeWheelDelta(e) {
    const scale = DELTA_MODE_PX[e.deltaMode] ?? 1
    return {dx: e.deltaX * scale, dy: e.deltaY * scale}
  }

  // Mouse wheels report whole notches (multiples of 100/120px, or line/page
  // modes); trackpads report small pixel deltas, often with an X component.
  function isDiscreteMouseWheel(e) {
    if (e.deltaMode !== 0) return true
    if (e.deltaX !== 0) return false
    if (e.wheelDeltaY && e.wheelDeltaY % 120 === 0) return true
    const absY = Math.abs(e.deltaY)
    return absY >= 100 && (absY % 100 === 0 || absY % 120 === 0)
  }

  window.__createPlaygroundCameraInputController = (opts = {}) => {
    let boundTarget = null
    let abort = null
    let isSpaceDown = false
    let isAltDown = false
    let mouseDrag = null // {mode, ground, button, x, y, startX?, startY?, pendingClick?, ...}
    let lastFlyHover = null // {x, y}
    const touches = new Map() // pointerId -> {x, y}
    let touchMode = null // 'pan' | 'orbit' | 'pinch' | null
    let pendingTouchTap = null // {pointerId, startX, startY, x, y, ...}
    let pinch = null // {dist, mid: {x, y}}
    let safariGestureScale = null
    let trackpadLatchUntil = 0
    let lastClick = null // {x, y, time}
    let lastCursor = ''

    const getMode = () => opts.getMode?.() ?? '2d'
    const isEnabled = () => opts.isEnabled?.() ?? true
    const isFlying = () => opts.isFlying?.() ?? false
    const isSelectionEnabled = () =>
      Boolean(opts.onClick && opts.isSelectionEnabled?.())

    const computeCursor = () =>
      mouseDrag?.mode === 'entity-drag' && !mouseDrag.pendingClick
        ? 'grabbing'
        : (mouseDrag?.mode === 'pan' && !mouseDrag.pendingClick) ||
          (touchMode === 'pan' && !pendingTouchTap)
        ? 'grabbing'
        : isSpaceDown
        ? 'grab'
        : ''

    function emitClick(info) {
      const now = Date.now()
      const isDoubleClick = Boolean(
        lastClick &&
          now - lastClick.time <= DOUBLE_CLICK_MS &&
          Math.hypot(info.clientX - lastClick.x, info.clientY - lastClick.y) <
            DOUBLE_CLICK_DIST_PX
      )
      lastClick = isDoubleClick
        ? null
        : {x: info.clientX, y: info.clientY, time: now}
      opts.onClick?.({
        clientX: info.clientX,
        clientY: info.clientY,
        shiftKey: Boolean(info.shiftKey),
        ctrlKey: Boolean(info.ctrlKey),
        metaKey: Boolean(info.metaKey),
        altKey: Boolean(info.altKey),
        pointerType: info.pointerType || 'mouse',
        isDoubleClick,
      })
    }

    function emitCursor() {
      const cursor = computeCursor()
      if (cursor !== lastCursor) {
        lastCursor = cursor
        opts.onCursorChange?.(cursor)
      }
    }

    function emitZoom(factor, clientX, clientY) {
      const clamped = clamp(factor, MIN_STEP_FACTOR, MAX_STEP_FACTOR)
      if (!Number.isFinite(clamped) || clamped === 1) return
      if (getMode() === '3d') {
        opts.onDolly?.(Math.log(clamped) / DOLLY_LOG_BASE)
      } else {
        opts.onZoomAt?.(clamped, clientX, clientY)
      }
    }

    function computePinchMetrics() {
      const [a, b] = touches.values()
      if (!a || !b) return null
      return {
        dist: Math.hypot(b.x - a.x, b.y - a.y),
        mid: {x: (a.x + b.x) * 0.5, y: (a.y + b.y) * 0.5},
      }
    }

    function startMouseDrag(mode, e, ground = false, pendingClick = false) {
      mouseDrag = {
        mode,
        ground,
        button: e.button,
        x: e.clientX,
        y: e.clientY,
        startX: e.clientX,
        startY: e.clientY,
        pendingClick,
        shiftKey: Boolean(e.shiftKey),
        ctrlKey: Boolean(e.ctrlKey),
        metaKey: Boolean(e.metaKey),
        altKey: Boolean(e.altKey),
        pointerType: e.pointerType || 'mouse',
      }
      e.preventDefault()
    }

    function endMouseDrag(cancelled = false) {
      const ended = mouseDrag
      const endedMode = ended?.mode
      const wasPending = Boolean(ended?.pendingClick)
      mouseDrag = null
      lastFlyHover = null
      if (endedMode === 'fly-hold') opts.onFlyHoldEnd?.()
      else if (endedMode === 'orbit' && !wasPending) opts.onOrbitEnd?.()
      else if (endedMode === 'entity-drag') opts.onEntityDragEnd?.(cancelled)
      emitCursor()
    }

    function onWheel(e) {
      if (!isEnabled()) return
      e.preventDefault()
      e.stopPropagation()
      e.stopImmediatePropagation()

      const {dx, dy} = normalizeWheelDelta(e)
      if (dx === 0 && dy === 0) return

      if (getMode() === '3d' && isFlying()) {
        if (dy !== 0) opts.onFlySpeedWheel?.(clamp(-dy / 100, -3, 3))
        return
      }

      if (e.ctrlKey) {
        if (safariGestureScale !== null || dy === 0) return
        const sens =
          e.deltaMode === 0 && Math.abs(e.deltaY) < 50
            ? PINCH_WHEEL_SENSITIVITY
            : WHEEL_ZOOM_SENSITIVITY
        emitZoom(Math.exp(-dy * sens), e.clientX, e.clientY)
        return
      }

      const now = Date.now()
      const inLatch = e.deltaMode === 0 && now < trackpadLatchUntil
      const discrete = !inLatch && isDiscreteMouseWheel(e)
      const trackpadNow =
        !discrete &&
        e.deltaMode === 0 &&
        (dx !== 0 || (Math.abs(e.deltaY) > 0 && Math.abs(e.deltaY) < 50))

      if (trackpadNow || inLatch) {
        trackpadLatchUntil = now + TRACKPAD_LATCH_MS
        opts.onPan?.(-dx, -dy, Boolean(e.altKey || isAltDown))
        return
      }
      if (discrete) trackpadLatchUntil = 0

      if (dy !== 0) {
        emitZoom(Math.exp(-dy * WHEEL_ZOOM_SENSITIVITY), e.clientX, e.clientY)
      }
    }

    // iOS Safari fires these for touch pinches too, which the pointer handlers
    // already zoom, so only trackpad gestures (no touches down) zoom here.
    // Always cancel them to keep the browser from zooming the page.
    function onGestureStart(e) {
      if (!isEnabled()) return
      e.preventDefault()
      e.stopPropagation()
      safariGestureScale = touches.size > 0 ? null : Number(e.scale) || 1
    }

    function onGestureChange(e) {
      if (!isEnabled()) return
      e.preventDefault()
      e.stopPropagation()
      if (safariGestureScale === null || touches.size > 0) return
      const next = Number(e.scale) || 1
      if (safariGestureScale > 0 && next > 0) {
        const ratio = next / safariGestureScale
        safariGestureScale = next
        emitZoom(ratio, Number(e.clientX) || 0, Number(e.clientY) || 0)
      }
    }

    function onGestureEnd(e) {
      if (!isEnabled()) return
      e.preventDefault()
      safariGestureScale = null
    }

    function onPointerDown(e) {
      if (!isEnabled()) return
      e.stopPropagation()
      e.stopImmediatePropagation()
      e.target?.focus?.()

      const mode = getMode()

      if (e.pointerType === 'touch') {
        e.preventDefault()
        touches.set(e.pointerId, {x: e.clientX, y: e.clientY})
        if (touches.size === 1) {
          touchMode = mode === '3d' ? 'orbit' : 'pan'
          if (isSelectionEnabled() && !(mode === '3d' && isFlying())) {
            pendingTouchTap = {
              pointerId: e.pointerId,
              startX: e.clientX,
              startY: e.clientY,
              x: e.clientX,
              y: e.clientY,
              shiftKey: Boolean(e.shiftKey),
              ctrlKey: Boolean(e.ctrlKey),
              metaKey: Boolean(e.metaKey),
              altKey: Boolean(e.altKey),
            }
          } else {
            pendingTouchTap = null
            if (touchMode === 'orbit') opts.onOrbitStart?.()
          }
        } else if (touches.size === 2) {
          const wasPending = Boolean(pendingTouchTap)
          pendingTouchTap = null
          if (touchMode === 'orbit' && !wasPending) opts.onOrbitEnd?.()
          touchMode = 'pinch'
          pinch = computePinchMetrics()
        }
        return
      }

      // One drag at a time; extra buttons don't change what it does.
      if (mouseDrag) {
        e.preventDefault()
        return
      }
      if (mode === '3d' && e.button === 2) {
        startMouseDrag('fly-hold', e)
        opts.onFlyHoldStart?.()
      } else if (
        mode === '3d' &&
        isFlying() &&
        e.button === 0 &&
        !isSpaceDown
      ) {
        startMouseDrag('fly-look', e)
      } else if (
        e.button === 1 ||
        (isSpaceDown && e.button === 0) ||
        (mode === '2d' && e.button === 0)
      ) {
        const canClick = e.button === 0 && !isSpaceDown && isSelectionEnabled()
        const canDragEntity =
          canClick && !e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey
        if (
          canDragEntity &&
          opts.onTryStartEntityDrag?.(e.clientX, e.clientY)
        ) {
          startMouseDrag('entity-drag', e, false, true)
        } else {
          startMouseDrag('pan', e, Boolean(e.altKey || isAltDown), canClick)
          if (!canClick) emitCursor()
        }
      } else if (mode === '3d' && e.button === 0) {
        const canClick = isSelectionEnabled()
        const canDragEntity =
          canClick && !e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey
        if (
          canDragEntity &&
          opts.onTryStartEntityDrag?.(e.clientX, e.clientY)
        ) {
          startMouseDrag('entity-drag', e, false, true)
        } else {
          startMouseDrag('orbit', e, false, canClick)
          if (!canClick) opts.onOrbitStart?.()
        }
      }
    }

    function onPointerMove(e) {
      if (!isEnabled()) return
      e.stopPropagation()
      e.stopImmediatePropagation()

      if (e.pointerType === 'touch') {
        const prev = touches.get(e.pointerId)
        if (!prev) return
        touches.set(e.pointerId, {x: e.clientX, y: e.clientY})

        if (touches.size >= 2 && touchMode === 'pinch') {
          const next = computePinchMetrics()
          if (!next) return
          if (pinch) {
            const mdx = next.mid.x - pinch.mid.x
            const mdy = next.mid.y - pinch.mid.y
            if (mdx !== 0 || mdy !== 0) opts.onPan?.(mdx, mdy, false)
            if (
              pinch.dist > MIN_PINCH_DISTANCE_PX &&
              next.dist > MIN_PINCH_DISTANCE_PX
            ) {
              emitZoom(next.dist / pinch.dist, next.mid.x, next.mid.y)
            }
          }
          pinch = next
          return
        }

        if (touches.size === 1) {
          if (pendingTouchTap && pendingTouchTap.pointerId === e.pointerId) {
            pendingTouchTap.x = e.clientX
            pendingTouchTap.y = e.clientY
            if (
              Math.hypot(
                e.clientX - pendingTouchTap.startX,
                e.clientY - pendingTouchTap.startY
              ) < CLICK_DRAG_THRESHOLD_PX
            ) {
              return
            }
            pendingTouchTap = null
            if (touchMode === 'orbit') opts.onOrbitStart?.()
          }
          const dx = e.clientX - prev.x
          const dy = e.clientY - prev.y
          if (dx === 0 && dy === 0) return
          if (touchMode === 'pan') opts.onPan?.(dx, dy, false)
          else if (touchMode === 'orbit') opts.onOrbitMove?.(dx, dy)
        }
        return
      }

      if (!mouseDrag) {
        if (opts.flyLookOnHover && getMode() === '3d' && isFlying()) {
          if (lastFlyHover) {
            const hdx = e.clientX - lastFlyHover.x
            const hdy = e.clientY - lastFlyHover.y
            if (hdx !== 0 || hdy !== 0) opts.onFlyLookMove?.(hdx, hdy)
          }
          lastFlyHover = {x: e.clientX, y: e.clientY}
        } else {
          lastFlyHover = null
          if (
            isSelectionEnabled() &&
            !isSpaceDown &&
            !(getMode() === '3d' && isFlying())
          ) {
            opts.onHover?.(e.clientX, e.clientY)
          }
        }
        return
      }
      lastFlyHover = null

      // Browsers report releasing one of several held buttons as a
      // pointermove, not a pointerup, so end the drag when its button lifts.
      if (!(e.buttons & BUTTON_MASKS[mouseDrag.button])) {
        endMouseDrag()
        return
      }

      const dx = e.clientX - mouseDrag.x
      const dy = e.clientY - mouseDrag.y
      mouseDrag.x = e.clientX
      mouseDrag.y = e.clientY

      if (mouseDrag.pendingClick) {
        if (
          Math.hypot(
            e.clientX - mouseDrag.startX,
            e.clientY - mouseDrag.startY
          ) < CLICK_DRAG_THRESHOLD_PX
        ) {
          return
        }
        mouseDrag.pendingClick = false
        opts.onHoverEnd?.()
        if (mouseDrag.mode === 'orbit') opts.onOrbitStart?.()
        else if (mouseDrag.mode === 'entity-drag') opts.onEntityDragStart?.()
        emitCursor()
      }

      if (mouseDrag.mode === 'entity-drag') {
        if (!isSelectionEnabled()) {
          endMouseDrag(true)
          return
        }
        opts.onEntityDragMove?.(e.clientX, e.clientY)
        return
      }
      if (dx === 0 && dy === 0) return

      if (mouseDrag.mode === 'fly-hold' || mouseDrag.mode === 'fly-look') {
        opts.onFlyLookMove?.(dx, dy)
      } else if (mouseDrag.mode === 'pan') {
        opts.onPan?.(dx, dy, mouseDrag.ground || Boolean(e.altKey || isAltDown))
      } else if (mouseDrag.mode === 'orbit') {
        opts.onOrbitMove?.(dx, dy)
      }
    }

    function onPointerUpOrCancel(e) {
      const enabled = isEnabled()
      if (!enabled && !mouseDrag && touches.size === 0) return
      // The window listener only cleans up drags released off the canvas.
      if (enabled && e.currentTarget !== window) {
        e.stopPropagation()
        e.stopImmediatePropagation()
      }

      if (e.pointerType === 'touch') {
        if (!touches.delete(e.pointerId)) return
        const tap =
          pendingTouchTap && pendingTouchTap.pointerId === e.pointerId
            ? pendingTouchTap
            : null
        pendingTouchTap = null
        if (touches.size >= 2) {
          pinch = computePinchMetrics()
        } else if (touches.size === 1) {
          // Re-anchor remaining finger without a camera jump.
          pinch = null
          touchMode = getMode() === '3d' ? 'orbit' : 'pan'
          if (touchMode === 'orbit') opts.onOrbitStart?.()
        } else {
          if (touchMode === 'orbit' && !tap) opts.onOrbitEnd?.()
          touchMode = null
          pinch = null
          if (
            tap &&
            e.type === 'pointerup' &&
            enabled &&
            isSelectionEnabled()
          ) {
            const moved = Math.hypot(
              e.clientX - tap.startX,
              e.clientY - tap.startY
            )
            if (moved < CLICK_DRAG_THRESHOLD_PX) {
              emitClick({
                clientX: e.clientX,
                clientY: e.clientY,
                shiftKey: tap.shiftKey,
                ctrlKey: tap.ctrlKey,
                metaKey: tap.metaKey,
                altKey: tap.altKey,
                pointerType: 'touch',
              })
            }
          }
        }
        return
      }

      // pointerup only fires once every button is up; pointercancel has
      // button -1. Either way the drag is over.
      const pending =
        mouseDrag?.pendingClick && e.type === 'pointerup' ? mouseDrag : null
      const entityDragInvalidated =
        mouseDrag?.mode === 'entity-drag' && (!enabled || !isSelectionEnabled())
      endMouseDrag(e.type === 'pointercancel' || entityDragInvalidated)
      if (pending && enabled && isSelectionEnabled()) {
        const moved = Math.hypot(
          e.clientX - pending.startX,
          e.clientY - pending.startY
        )
        if (moved < CLICK_DRAG_THRESHOLD_PX) {
          emitClick({
            clientX: e.clientX,
            clientY: e.clientY,
            shiftKey: e.shiftKey || pending.shiftKey,
            ctrlKey: e.ctrlKey || pending.ctrlKey,
            metaKey: e.metaKey || pending.metaKey,
            altKey: e.altKey || pending.altKey,
            pointerType: pending.pointerType,
          })
        }
      }
    }

    function onKeyDown(e) {
      if (!isEnabled()) return
      if (mouseDrag?.mode === 'entity-drag' && e.key === 'Escape') {
        endMouseDrag(true)
        e.preventDefault()
        e.stopPropagation()
        e.stopImmediatePropagation()
        return
      }
      if (e.code === 'Space' && !e.repeat) {
        isSpaceDown = true
        emitCursor()
        e.preventDefault()
        return
      }
      if (e.key === 'Alt') {
        isAltDown = true
        return
      }
      if (!e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return

      if (opts.onResetCamera && matchesKey(RESET_KEYS, e)) {
        e.preventDefault()
        opts.onResetCamera()
      } else if (opts.onStepZoom && !isFlying()) {
        const zoomIn = matchesKey(ZOOM_IN_KEYS, e)
        if (zoomIn || matchesKey(ZOOM_OUT_KEYS, e)) {
          e.preventDefault()
          opts.onStepZoom(zoomIn)
        }
      }
    }

    function onKeyUp(e) {
      if (e.code === 'Space') {
        isSpaceDown = false
        emitCursor()
      }
      if (e.key === 'Alt') isAltDown = false
    }

    function resetTransientState() {
      const prevMode = mouseDrag?.mode ?? null
      const prevMousePending = Boolean(mouseDrag?.pendingClick)
      const prevTouchMode = touchMode
      const prevTouchPending = Boolean(pendingTouchTap)
      isSpaceDown = false
      isAltDown = false
      mouseDrag = null
      lastFlyHover = null
      touches.clear()
      touchMode = null
      pendingTouchTap = null
      pinch = null
      safariGestureScale = null
      trackpadLatchUntil = 0
      if (
        (prevMode === 'orbit' && !prevMousePending) ||
        (prevTouchMode === 'orbit' && !prevTouchPending)
      ) {
        opts.onOrbitEnd?.()
      }
      if (prevMode === 'fly-hold') opts.onFlyHoldEnd?.()
      if (prevMode === 'entity-drag') opts.onEntityDragEnd?.(true)
      if (isSelectionEnabled()) opts.onHoverEnd?.()
      emitCursor()
    }

    function bind(target) {
      if (boundTarget === target) return
      if (boundTarget) unbind()
      if (!target) return
      boundTarget = target
      abort = new AbortController()
      const cap = {capture: true, signal: abort.signal}
      const active = {capture: true, passive: false, signal: abort.signal}

      target.addEventListener('wheel', onWheel, active)
      target.addEventListener('pointerdown', onPointerDown, cap)
      target.addEventListener('pointermove', onPointerMove, cap)
      target.addEventListener('pointerup', onPointerUpOrCancel, cap)
      target.addEventListener('pointercancel', onPointerUpOrCancel, cap)
      target.addEventListener(
        'pointerleave',
        e => {
          if (e.target === target && isSelectionEnabled()) opts.onHoverEnd?.()
        },
        cap
      )
      target.addEventListener('gesturestart', onGestureStart, active)
      target.addEventListener('gesturechange', onGestureChange, active)
      target.addEventListener('gestureend', onGestureEnd, active)
      window.addEventListener('pointerup', onPointerUpOrCancel, cap)
      window.addEventListener('pointercancel', onPointerUpOrCancel, cap)
      window.addEventListener('keydown', onKeyDown, cap)
      window.addEventListener('keyup', onKeyUp, cap)
      window.addEventListener('blur', resetTransientState, {
        signal: abort.signal,
      })
    }

    function unbind() {
      if (!boundTarget) return
      abort.abort()
      boundTarget = abort = null
      resetTransientState()
    }

    return {bind, unbind, reset: resetTransientState, getCursor: computeCursor}
  }
})()

/**
 * Pillowfort Read-Only 3-Tier Entity Picker (`editor-entity-picker.js`).
 *
 * Bundled into `web-editor.js` and instantiated once by the unified Web editor
 * core via `window.__createPlaygroundEntityPicker(options)`.
 *
 * Completely dormant until the host sends
 * `{type: 'playground-set-selection-enabled', enabled: true}`: while disabled,
 * zero scene traversals, zero DOM queries, zero rAF syncs, and zero messages
 * are emitted.
 *
 * Picking ladder:
 *  - Tier 1 (Semantic): host-injected editor chassis `registerEntity` and
 *    `registerEntityProvider` (via `window.__pillowfortEntityRegistry`).
 *    Deduplicates against Tier 2 when a registered entity passes `target`.
 *  - Tier 2 (Auto-discovered): active engine adapter (`phaser` / `threejs`)
 *    plus visible DOM HUD elements via `document.elementsFromPoint`, skipping
 *    `#_playground-interaction-blocker`, canvases, and full-viewport wrappers.
 *  - Tier 3 (Spatial pin): reports empty `hits` with `point`, optional
 *    unprojected `worldPosition`, and `hasPickableEntities` so the host can
 *    drop `@Spot-N` pins and track them across pan/zoom/orbit.
 */
;(function () {
  'use strict'

  if (window.__createPlaygroundEntityPicker) return

  var MAX_HITS = 24
  var MAX_SIBLING_ITEMS = 64
  var MAX_SAMPLE_IDS = 12
  var MAX_HUD_HITS = 2
  var MIN_HUD_SIZE_PX = 10
  var HOVER_THROTTLE_MS = 32

  var GENERIC_NAME_RE =
    /^(?:mesh|object|obj|group|node|sprite|image|img|rect|rectangle|circle|graphics|container|cube|box|sphere|cylinder|cone|plane|torus|capsule|icosahedron|poly|primitive|instance|geom|geometry|shape|entity|actor|item|scene|root|default|untitled|missing|white|material|mat|phong|standard|basic|lambert|texture|tex|div|span|wrapper|overlay|layer)$/i

  var BACKDROP_NAME_RE =
    /\b(?:sky|skybox|skydome|backdrop|background|bg|starfield|stars)\b/i

  var TRIGGER_NAME_RE =
    /\b(?:trigger|collider|hitbox|hurtbox|navmesh|sensor|collision)\b/i

  var BUCKET_NAME_RE =
    /^(?:world|level|root|scene|stage|map|environment|env|entities|objects|props|enemies|items|npcs|obstacles|platforms|group|container|layer|all|assets|actors|pickups|collectibles|scenery|decor|decoration|decorations|foliage|trees|rocks|buildings|lights|cameras|fx|vfx|particles|ui|hud)$/i

  var SUBPART_NAME_RE =
    /^(?:body|torso|head|neck|arm|leg|hand|foot|feet|eye|eyes|ear|ears|horn|horns|tail|wing|wings|limb|part|wheel|tire|lid|cap|base|top|bottom|left|right|front|back|inner|outer|stem|trunk|canopy|leaves|leaf|blade|hilt|handle|frame|panel|shadow|outline|glow|pupil|mouth|nose|hair|hat|helmet|shield|sword|stick|weapon|joint|bone|pivot|visual|model|gfx|mesh|submesh)$/i

  var GENERIC_HUD_CLASS_RE =
    /^(?:flex|grid|row|col|column|container|wrapper|inner|outer|box|panel|active|open|hidden|visible|relative|absolute|fixed|center|left|right|top|bottom|text|btn|hud|ui|overlay|root|app|sc-[a-z0-9]+)$/i

  function isFiniteNum(v) {
    return typeof v === 'number' && Number.isFinite(v)
  }

  function roundCoord(v) {
    return Math.round(v * 100) / 100
  }

  function roundBounds(b) {
    return {
      x: roundCoord(b.x),
      y: roundCoord(b.y),
      width: Math.max(0.5, roundCoord(b.width)),
      height: Math.max(0.5, roundCoord(b.height)),
    }
  }

  function isValidBounds(b) {
    return (
      Boolean(b) &&
      typeof b === 'object' &&
      isFiniteNum(b.x) &&
      isFiniteNum(b.y) &&
      isFiniteNum(b.width) &&
      isFiniteNum(b.height) &&
      b.width > 0 &&
      b.height > 0
    )
  }

  function pointInBounds(x, y, b) {
    return x >= b.x && x <= b.x + b.width && y >= b.y && y <= b.y + b.height
  }

  function sanitizePosition(p) {
    if (!p || typeof p !== 'object') return undefined
    if (!isFiniteNum(p.x) || !isFiniteNum(p.y)) return undefined
    var out = {x: roundCoord(p.x), y: roundCoord(p.y)}
    if (isFiniteNum(p.z)) out.z = roundCoord(p.z)
    return out
  }

  function stripAssetPath(raw) {
    if (typeof raw !== 'string') return ''
    var trimmed = raw.trim()
    if (
      !trimmed ||
      trimmed.startsWith('blob:') ||
      trimmed.startsWith('data:')
    ) {
      return ''
    }
    var noQuery = trimmed.split(/[?#]/)[0]
    var parts = noQuery.split(/[\\/]/)
    var base = parts[parts.length - 1] || ''
    return base.replace(
      /\.(?:png|jpe?g|webp|gif|svg|glb|gltf|obj|fbx|json|ktx2|basis)$/i,
      ''
    )
  }

  function splitNameTokens(raw) {
    if (typeof raw !== 'string') return []
    var base = stripAssetPath(raw) || raw.trim()
    if (!base || base.startsWith('__')) return []
    var spaced = base
      .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
      .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
      .replace(/([A-Za-z])(\d)/g, '$1 $2')
      .replace(/(\d)([A-Za-z])/g, '$1 $2')
      .replace(/[^A-Za-z0-9]+/g, ' ')
      .trim()
    return spaced ? spaced.split(/\s+/) : []
  }

  function isMeaningfulName(raw) {
    if (typeof raw !== 'string') return false
    var trimmed = raw.trim()
    if (
      !trimmed ||
      trimmed.startsWith('__') ||
      trimmed.startsWith('blob:') ||
      trimmed.startsWith('data:')
    ) {
      return false
    }
    var tokens = splitNameTokens(trimmed)
    if (tokens.length === 0) return false
    var words = tokens.filter(function (t) {
      return !/^\d+$/.test(t)
    })
    if (words.length === 0) return false
    if (words.length === 1 && GENERIC_NAME_RE.test(words[0])) return false
    // Skip UUID-like or hex-hash names.
    if (/^[0-9a-f]{8,}$/i.test(trimmed.replace(/[-_]/g, ''))) return false
    return true
  }

  function isBucketName(raw) {
    if (typeof raw !== 'string') return false
    var tokens = splitNameTokens(raw).filter(function (t) {
      return !/^\d+$/.test(t)
    })
    if (tokens.length === 0) return true
    var joined = tokens.join('_').toLowerCase()
    return BUCKET_NAME_RE.test(joined)
  }

  function isSubpartName(raw) {
    if (!isMeaningfulName(raw)) return true
    var tokens = splitNameTokens(raw).filter(function (t) {
      return !/^\d+$/.test(t)
    })
    if (tokens.length === 0) return true
    return tokens.every(function (t) {
      return SUBPART_NAME_RE.test(t) || GENERIC_NAME_RE.test(t)
    })
  }

  function isBackdropName(raw) {
    if (typeof raw !== 'string' || !raw) return false
    return BACKDROP_NAME_RE.test(raw.replace(/[_-]+/g, ' '))
  }

  function isTriggerName(raw) {
    if (typeof raw !== 'string' || !raw) return false
    return TRIGGER_NAME_RE.test(raw.replace(/[_-]+/g, ' '))
  }

  /**
   * Formats a clean human-readable label and optional normalized `kind` key
   * from a meaningful raw name (never emits `Mesh_42` — callers pass `null`
   * to fall back to `{label: 'Object', kind: undefined}`).
   */
  function humanizeName(raw) {
    if (!isMeaningfulName(raw)) {
      return {label: 'Object', kind: undefined}
    }
    var tokens = splitNameTokens(raw)
    // Remove trailing copy/index numbers from `kind` so Goblin_1..Goblin_6 group.
    var stemTokens = tokens.slice()
    while (
      stemTokens.length > 1 &&
      /^\d+$/.test(stemTokens[stemTokens.length - 1])
    ) {
      stemTokens.pop()
    }
    var label = stemTokens
      .map(function (t) {
        if (/^[A-Z]{2,4}$/.test(t)) return t
        return t.charAt(0).toUpperCase() + t.slice(1).toLowerCase()
      })
      .join(' ')
      .slice(0, 80)
    var kind = stemTokens
      .map(function (t) {
        return t.toLowerCase()
      })
      .join('_')
      .slice(0, 60)
    return {
      label: label || 'Object',
      kind: kind && !GENERIC_NAME_RE.test(kind) ? kind : undefined,
    }
  }

  function normalizeKind(raw) {
    if (typeof raw !== 'string') return undefined
    var trimmed = raw
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
    trimmed = trimmed.replace(/^_+|_+$/g, '')
    return trimmed ? trimmed.slice(0, 60) : undefined
  }

  function safePostMessage(payload) {
    try {
      window.parent.postMessage(payload, '*')
    } catch (_err) {
      // Ignore detached iframe errors.
    }
  }

  function toWireEntity(entity) {
    var out = {
      id: entity.id,
      tier: entity.tier,
      label: entity.label,
      bounds: roundBounds(entity.bounds),
      siblingCount: entity.siblingCount || 1,
    }
    if (entity.behindCamera) out.behindCamera = true
    if (entity.siblingIndex) out.siblingIndex = entity.siblingIndex
    if (entity.kind) out.kind = entity.kind
    if (entity.tags && entity.tags.length > 0) out.tags = entity.tags
    if (entity.scene) out.scene = entity.scene
    if (entity.hierarchyPath) out.hierarchyPath = entity.hierarchyPath
    if (entity.engineType) out.engineType = entity.engineType
    if (entity.position) out.position = sanitizePosition(entity.position)
    if (entity.rotation) {
      out.rotation = {
        x: roundCoord(entity.rotation.x),
        y: roundCoord(entity.rotation.y),
        z: roundCoord(entity.rotation.z),
      }
    }
    if (entity.scale) {
      out.scale = {
        x: roundCoord(entity.scale.x),
        y: roundCoord(entity.scale.y),
        z: roundCoord(entity.scale.z),
      }
    }
    if (entity.assetPath) out.assetPath = entity.assetPath
    if (entity.dataRef) out.dataRef = entity.dataRef
    if (entity.source) out.source = entity.source
    if (entity.meta) out.meta = entity.meta
    if (entity.draggable) out.draggable = true
    if (entity.dragPlane) out.dragPlane = entity.dragPlane
    return out
  }

  window.__createPlaygroundEntityPicker = function (opts) {
    var origRaf = opts.origRaf || null
    var origCaf = opts.origCaf || null
    var getActiveAdapterName = opts.getActiveAdapterName
    var getIsPlaying = opts.getIsPlaying
    var getFallbackCanvas = opts.getFallbackCanvas

    var adapters = {}
    var selectionEnabled = false
    var drawingOverlayActive = false
    var tornDown = false

    var trackedEntityIds = []
    var trackedKinds = []
    var trackedSpots = []

    var hudIds = typeof WeakMap !== 'undefined' ? new WeakMap() : null
    var hudElementsById = new Map()
    var nextHudSeq = 1

    var lastHoverKey = null
    var lastHoverAt = 0
    var pendingHoverTimer = null
    var pendingHoverPoint = null

    var syncRafId = null
    var syncForcePending = false
    var lastSyncKey = null
    var lastEntityMap = new Map()
    var activeDrag = null

    function isActive() {
      return (
        !tornDown &&
        selectionEnabled &&
        !drawingOverlayActive &&
        !(typeof getIsPlaying === 'function' && getIsPlaying())
      )
    }

    function getActiveAdapter() {
      var name =
        typeof getActiveAdapterName === 'function'
          ? getActiveAdapterName()
          : null
      if (name && adapters[name]) return adapters[name]
      return adapters.generic || null
    }

    function getViewportInfo(adapter) {
      var vw = window.innerWidth || document.documentElement.clientWidth || 0
      var vh = window.innerHeight || document.documentElement.clientHeight || 0
      var canvas =
        (adapter && typeof adapter.getCanvas === 'function'
          ? adapter.getCanvas()
          : null) ||
        (typeof getFallbackCanvas === 'function' ? getFallbackCanvas() : null)
      var canvasRect = null
      if (canvas && typeof canvas.getBoundingClientRect === 'function') {
        var r = canvas.getBoundingClientRect()
        if (r && r.width > 0 && r.height > 0) {
          canvasRect = roundBounds({
            x: r.left,
            y: r.top,
            width: r.width,
            height: r.height,
          })
        }
      }
      return {width: vw, height: vh, canvasRect: canvasRect}
    }

    function getCameraPose(adapter) {
      if (!adapter || typeof adapter.getCameraPose !== 'function') {
        return undefined
      }
      try {
        return adapter.getCameraPose() || undefined
      } catch (_err) {
        return undefined
      }
    }

    function isDomElement(value) {
      return (
        Boolean(value) &&
        typeof value === 'object' &&
        value.nodeType === 1 &&
        typeof value.getBoundingClientRect === 'function'
      )
    }

    function isSafeKey(key) {
      return (
        typeof key === 'string' &&
        key.length > 0 &&
        key !== '__proto__' &&
        key !== 'constructor' &&
        key !== 'prototype'
      )
    }

    function getHudId(el) {
      if (!hudIds) return 'hud:' + nextHudSeq++
      var existing = hudIds.get(el)
      if (existing) return existing
      var id = 'hud:' + nextHudSeq++
      hudIds.set(el, id)
      hudElementsById.set(
        id,
        typeof WeakRef === 'function' ? new WeakRef(el) : el
      )
      return id
    }

    function getHudElementById(id) {
      var ref = hudElementsById.get(id)
      if (!ref) return null
      var el = typeof ref.deref === 'function' ? ref.deref() : ref
      if (!el || el.isConnected === false) {
        hudElementsById.delete(id)
        return null
      }
      return el
    }

    function pruneDisconnectedHudElements() {
      if (hudElementsById.size === 0) return
      hudElementsById.forEach(function (ref, id) {
        var el = typeof ref.deref === 'function' ? ref.deref() : ref
        if (!el || el.isConnected === false) {
          hudElementsById.delete(id)
        }
      })
    }

    function buildDomPath(el) {
      var parts = []
      var cur = el
      var depth = 0
      while (cur && cur !== document.body && cur.nodeType === 1 && depth < 4) {
        var tag = (cur.tagName || 'div').toLowerCase()
        if (cur.id && typeof cur.id === 'string') {
          parts.unshift('#' + cur.id.slice(0, 40))
          break
        }
        var cls = ''
        if (typeof cur.className === 'string' && cur.className.trim()) {
          var firstCls = cur.className.trim().split(/\s+/)[0]
          if (firstCls) cls = '.' + firstCls.slice(0, 32)
        }
        parts.unshift(tag + cls)
        cur = cur.parentElement
        depth += 1
      }
      return parts.join(' > ').slice(0, 240) || undefined
    }

    function hasDirectVisibleText(el) {
      var nodes = el.childNodes
      if (!nodes) return false
      for (var i = 0; i < nodes.length; i++) {
        var n = nodes[i]
        if (n.nodeType === 3 && n.textContent && n.textContent.trim()) {
          return true
        }
      }
      return false
    }

    function isTransparentColor(color) {
      if (!color || color === 'transparent') return true
      return /^rgba?\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*,\s*0(?:\.0+)?\s*\)$/i.test(
        color
      )
    }

    function hasVisibleBoxStyle(style) {
      if (!style) return false
      if (!isTransparentColor(style.backgroundColor)) return true
      if (style.backgroundImage && style.backgroundImage !== 'none') return true
      var bw =
        (parseFloat(style.borderTopWidth) || 0) +
        (parseFloat(style.borderRightWidth) || 0) +
        (parseFloat(style.borderBottomWidth) || 0) +
        (parseFloat(style.borderLeftWidth) || 0)
      if (bw > 0 && !isTransparentColor(style.borderTopColor)) return true
      return false
    }

    function deriveHudLabel(el) {
      var aria = el.getAttribute && el.getAttribute('aria-label')
      if (aria && isMeaningfulName(aria)) return humanizeName(aria).label
      var dataLabel =
        el.getAttribute &&
        (el.getAttribute('data-label') ||
          el.getAttribute('data-hud') ||
          el.getAttribute('data-testid'))
      if (dataLabel && isMeaningfulName(dataLabel)) {
        return humanizeName(dataLabel).label
      }
      if (el.id && isMeaningfulName(el.id)) {
        return humanizeName(el.id).label
      }
      if (typeof el.className === 'string' && el.className.trim()) {
        var classes = el.className.trim().split(/\s+/)
        for (var i = 0; i < classes.length; i++) {
          var cls = classes[i]
          if (!GENERIC_HUD_CLASS_RE.test(cls) && isMeaningfulName(cls)) {
            return humanizeName(cls).label
          }
        }
      }
      var text = (el.textContent || '').replace(/\s+/g, ' ').trim()
      if (text && text.length <= 28 && /[A-Za-z]/.test(text)) {
        var words = text.split(' ').slice(0, 3).join(' ')
        if (isMeaningfulName(words)) return humanizeName(words).label
      }
      var tag = (el.tagName || 'element').toLowerCase()
      if (tag === 'button') return 'Button'
      if (tag === 'progress' || tag === 'meter') return 'Meter'
      if (tag === 'img' || tag === 'svg') return 'Icon'
      return 'HUD'
    }

    function isExcludedDomElement(el, excludedTargets) {
      var cur = el
      while (cur && cur.nodeType === 1) {
        if (excludedTargets.has(cur)) return true
        if (
          cur.id === '_playground-interaction-blocker' ||
          cur.id === 'touch-gamepad'
        ) {
          return true
        }
        cur = cur.parentElement
      }
      return false
    }

    function buildHudEntity(el, rect) {
      var tag = (el.tagName || 'div').toLowerCase()
      return {
        id: getHudId(el),
        tier: 'hud',
        label: deriveHudLabel(el),
        bounds: {
          x: rect.left,
          y: rect.top,
          width: rect.width,
          height: rect.height,
        },
        siblingCount: 1,
        engineType: 'DOM.' + tag,
        hierarchyPath: buildDomPath(el),
        _target: el,
      }
    }

    function pickHudAt(clientX, clientY, viewport, excludedTargets) {
      if (typeof document.elementsFromPoint !== 'function') return []
      var elements
      try {
        elements = document.elementsFromPoint(clientX, clientY)
      } catch (_err) {
        return []
      }
      if (!Array.isArray(elements) || elements.length === 0) return []

      var vw = viewport.width || 1
      var vh = viewport.height || 1
      var hits = []
      var seen = new Set()

      for (var i = 0; i < elements.length && hits.length < MAX_HUD_HITS; i++) {
        var el = elements[i]
        if (!isDomElement(el)) continue
        var tag = (el.tagName || '').toLowerCase()
        if (
          tag === 'html' ||
          tag === 'body' ||
          tag === 'canvas' ||
          tag === 'script' ||
          tag === 'style' ||
          tag === 'head'
        ) {
          continue
        }
        if (isExcludedDomElement(el, excludedTargets)) continue

        // Promote SVG child primitives to their enclosing <svg> or <button>.
        if (
          el.ownerSVGElement &&
          typeof el.ownerSVGElement.getBoundingClientRect === 'function'
        ) {
          el = el.ownerSVGElement
          tag = 'svg'
        }
        var interactiveAncestor =
          typeof el.closest === 'function'
            ? el.closest('button, a[href], [role="button"], [data-hud]')
            : null
        if (
          interactiveAncestor &&
          !isExcludedDomElement(interactiveAncestor, excludedTargets)
        ) {
          el = interactiveAncestor
          tag = (el.tagName || '').toLowerCase()
        }
        if (seen.has(el)) continue
        seen.add(el)

        // Skip wrappers that contain the game canvas itself.
        if (
          typeof el.querySelector === 'function' &&
          el.querySelector('canvas')
        ) {
          continue
        }

        var rect = el.getBoundingClientRect()
        if (
          !rect ||
          rect.width < MIN_HUD_SIZE_PX ||
          rect.height < MIN_HUD_SIZE_PX
        ) {
          continue
        }
        // Skip full-viewport HUD layout wrappers.
        if (rect.width >= vw * 0.8 && rect.height >= vh * 0.8) continue
        if (rect.width * rect.height >= vw * vh * 0.6) continue

        var style = null
        try {
          style = window.getComputedStyle(el)
        } catch (_err) {
          style = null
        }
        if (style) {
          if (style.display === 'none' || style.visibility === 'hidden') {
            continue
          }
          var opacity = parseFloat(style.opacity)
          if (Number.isFinite(opacity) && opacity <= 0.05) continue
        }

        var isSemantic =
          tag === 'button' ||
          tag === 'a' ||
          tag === 'input' ||
          tag === 'select' ||
          tag === 'progress' ||
          tag === 'meter' ||
          tag === 'img' ||
          tag === 'svg' ||
          (el.hasAttribute &&
            (el.hasAttribute('role') || el.hasAttribute('data-hud')))

        if (
          !isSemantic &&
          !hasDirectVisibleText(el) &&
          !hasVisibleBoxStyle(style)
        ) {
          continue
        }

        hits.push(buildHudEntity(el, rect))
      }
      return hits
    }

    function resolveDomTarget(target) {
      if (!isDomElement(target) || target.isConnected === false) return null
      var rect = target.getBoundingClientRect()
      if (!rect || rect.width <= 0 || rect.height <= 0) return null
      return {
        bounds: {
          x: rect.left,
          y: rect.top,
          width: rect.width,
          height: rect.height,
        },
        engineType: 'DOM.' + (target.tagName || 'div').toLowerCase(),
        hierarchyPath: buildDomPath(target),
      }
    }

    /**
     * Collects all live Tier 1 (registered) and Tier 2 (engine) entities,
     * deduplicating Tier 2 against registered `target` references and computing
     * deterministic `siblingCount` and `siblingIndex` values.
     */
    function collectAllEntities(adapter, viewport) {
      var registry = window.__pillowfortEntityRegistry
      var excludedTargets = new Set()
      var tier1 = []
      var seenIds = new Set()

      if (registry && typeof registry.getEntries === 'function') {
        var entries = []
        try {
          entries = registry.getEntries() || []
        } catch (_err) {
          entries = []
        }
        for (var i = 0; i < entries.length; i++) {
          var entry = entries[i]
          if (!entry || !entry.id || !entry.label) continue
          if (entry.target && typeof entry.target === 'object') {
            excludedTargets.add(entry.target)
          }
          var resolved = null
          if (entry.target) {
            if (adapter && typeof adapter.resolveTarget === 'function') {
              try {
                resolved = adapter.resolveTarget(entry.target, viewport)
              } catch (_err) {
                resolved = null
              }
            }
            if (!resolved) {
              resolved = resolveDomTarget(entry.target)
            }
          }

          var bounds = null
          var behindCamera = false
          if (typeof entry.getBounds === 'function') {
            try {
              var customBounds = entry.getBounds()
              if (isValidBounds(customBounds)) {
                bounds = customBounds
              }
            } catch (_err) {
              bounds = null
            }
          }
          if (!bounds && resolved && isValidBounds(resolved.bounds)) {
            bounds = resolved.bounds
            behindCamera = Boolean(resolved.behindCamera)
          }
          if (!bounds) continue

          var position
          if (typeof entry.getPosition === 'function') {
            try {
              position = sanitizePosition(entry.getPosition())
            } catch (_err) {
              position = undefined
            }
          }
          if (!position && resolved && resolved.position) {
            position = sanitizePosition(resolved.position)
          }

          seenIds.add(entry.id)
          tier1.push({
            id: entry.id,
            tier: 'registered',
            label: entry.label,
            kind: normalizeKind(entry.kind),
            tags: entry.tags,
            bounds: bounds,
            behindCamera: behindCamera,
            scene: resolved && resolved.scene,
            hierarchyPath: resolved && resolved.hierarchyPath,
            engineType: resolved && resolved.engineType,
            position: position,
            rotation: resolved && resolved.rotation,
            scale: resolved && resolved.scale,
            assetPath: resolved && resolved.assetPath,
            dataRef: entry.dataRef,
            source: entry.source,
            meta: entry.meta,
            draggable: Boolean(
              entry.draggable &&
                typeof entry.onTransform === 'function' &&
                position &&
                adapter &&
                typeof adapter.screenToWorld === 'function'
            ),
            dragPlane: entry.dragPlane,
            _target: entry.target,
            _depth:
              resolved && isFiniteNum(resolved.depth) ? resolved.depth : 0,
          })
        }
      }

      if (registry && typeof registry.getProviderSnapshots === 'function') {
        var snapshots = []
        try {
          snapshots = registry.getProviderSnapshots() || []
        } catch (_err) {
          snapshots = []
        }
        for (var s = 0; s < snapshots.length; s++) {
          var snap = snapshots[s]
          if (!snap || seenIds.has(snap.id) || !isValidBounds(snap.bounds)) {
            continue
          }
          seenIds.add(snap.id)
          tier1.push({
            id: snap.id,
            tier: 'registered',
            label: snap.label,
            kind: normalizeKind(snap.kind),
            tags: snap.tags,
            bounds: snap.bounds,
            position: sanitizePosition(snap.position),
            dataRef: snap.dataRef,
            source: snap.source,
            meta: snap.meta,
            _depth: 0,
          })
        }
      }

      var tier2 = []
      if (adapter && typeof adapter.collectEntities === 'function') {
        var discovered = []
        try {
          discovered = adapter.collectEntities(excludedTargets, viewport) || []
        } catch (_err) {
          discovered = []
        }
        for (var d = 0; d < discovered.length; d++) {
          var item = discovered[d]
          if (!item || !item.id || seenIds.has(item.id)) continue
          if (!isValidBounds(item.bounds)) continue
          if (item._target && excludedTargets.has(item._target)) continue
          seenIds.add(item.id)
          tier2.push(
            Object.assign({}, item, {
              tier: 'engine',
              kind: normalizeKind(item.kind),
            })
          )
        }
      }

      var all = tier1.concat(tier2)

      // Compute deterministic siblingCount & siblingIndex per normalized kind,
      // and per duplicate label (for kind-less entities) so handles stay unique.
      var byKind = new Map()
      var byLabelNoKind = new Map()
      for (var k = 0; k < all.length; k++) {
        var ent = all[k]
        if (ent.kind) {
          var list = byKind.get(ent.kind)
          if (!list) {
            list = []
            byKind.set(ent.kind, list)
          }
          list.push(ent)
        } else {
          var lk = ent.label.toLowerCase()
          var llist = byLabelNoKind.get(lk)
          if (!llist) {
            llist = []
            byLabelNoKind.set(lk, llist)
          }
          llist.push(ent)
        }
      }

      byKind.forEach(function (group) {
        group.sort(function (a, b) {
          return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
        })
        for (var idx = 0; idx < group.length; idx++) {
          group[idx].siblingCount = group.length
          if (group.length > 1) {
            group[idx].siblingIndex = idx + 1
          }
        }
      })

      byLabelNoKind.forEach(function (group) {
        group.sort(function (a, b) {
          return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
        })
        for (var idx = 0; idx < group.length; idx++) {
          group[idx].siblingCount = 1
          if (group.length > 1) {
            group[idx].siblingIndex = idx + 1
          }
        }
      })

      var map = new Map()
      for (var m = 0; m < all.length; m++) {
        map.set(all[m].id, all[m])
      }
      lastEntityMap = map

      return {
        tier1: tier1,
        tier2: tier2,
        all: all,
        byKind: byKind,
        excludedTargets: excludedTargets,
      }
    }

    function sortByAreaThenDepth(hits) {
      return hits.slice().sort(function (a, b) {
        var areaA = a.bounds.width * a.bounds.height
        var areaB = b.bounds.width * b.bounds.height
        var da = isFiniteNum(a._depth) ? a._depth : 0
        var db = isFiniteNum(b._depth) ? b._depth : 0
        if (da !== db) return db - da
        return areaA - areaB
      })
    }

    function hitTestAt(clientX, clientY) {
      var adapter = getActiveAdapter()
      var viewport = getViewportInfo(adapter)
      var collected = collectAllEntities(adapter, viewport)

      var hudHits = pickHudAt(
        clientX,
        clientY,
        viewport,
        collected.excludedTargets
      )

      var tier1Hits = []
      for (var i = 0; i < collected.tier1.length; i++) {
        var e1 = collected.tier1[i]
        if (e1.behindCamera) continue
        if (pointInBounds(clientX, clientY, e1.bounds)) {
          tier1Hits.push(e1)
        }
      }
      // Prefer tighter (smaller) / closer semantic boxes first.
      tier1Hits.sort(function (a, b) {
        var da = isFiniteNum(a._depth) ? a._depth : 0
        var db = isFiniteNum(b._depth) ? b._depth : 0
        var areaA = a.bounds.width * a.bounds.height
        var areaB = b.bounds.width * b.bounds.height
        if (Math.abs(areaA - areaB) > Math.min(areaA, areaB) * 0.25) {
          return areaA - areaB
        }
        if (da !== db) return db - da
        return areaA - areaB
      })

      var tier2Hits = []
      if (adapter && typeof adapter.pickAt === 'function') {
        try {
          tier2Hits =
            adapter.pickAt(clientX, clientY, collected.tier2, viewport) || []
        } catch (_err) {
          tier2Hits = []
        }
      } else {
        var rawHits = []
        for (var j = 0; j < collected.tier2.length; j++) {
          var e2 = collected.tier2[j]
          if (e2.behindCamera) continue
          if (pointInBounds(clientX, clientY, e2.bounds)) {
            rawHits.push(e2)
          }
        }
        tier2Hits = sortByAreaThenDepth(rawHits)
      }

      // If a Tier 1 entity references a DOM element, keep it ahead of HUD;
      // otherwise visible DOM HUD overlays sit visually above canvas entities.
      var tier1Dom = []
      var tier1Scene = []
      for (var t = 0; t < tier1Hits.length; t++) {
        if (isDomElement(tier1Hits[t]._target)) tier1Dom.push(tier1Hits[t])
        else tier1Scene.push(tier1Hits[t])
      }

      var combined = tier1Dom
        .concat(hudHits)
        .concat(tier1Scene)
        .concat(tier2Hits)
        .slice(0, MAX_HITS)

      return {
        adapter: adapter,
        viewport: viewport,
        hits: combined,
        hasPickableEntities: collected.all.length > 0 || hudHits.length > 0,
      }
    }

    function emitHover(entity, viewport) {
      var key = entity
        ? [
            entity.id,
            Math.round(entity.bounds.x),
            Math.round(entity.bounds.y),
            Math.round(entity.bounds.width),
            Math.round(entity.bounds.height),
            entity.siblingCount || 1,
          ].join(':')
        : 'none'
      if (key === lastHoverKey) return
      lastHoverKey = key
      safePostMessage({
        type: 'playground-entity-hover',
        entity: entity ? toWireEntity(entity) : null,
        viewport: viewport,
      })
    }

    function runHover(clientX, clientY) {
      if (!isActive()) return
      lastHoverAt = Date.now()
      var result = hitTestAt(clientX, clientY)
      emitHover(result.hits[0] || null, result.viewport)
    }

    function handleHover(clientX, clientY) {
      if (!isActive()) return
      var now = Date.now()
      var elapsed = now - lastHoverAt
      if (elapsed >= HOVER_THROTTLE_MS) {
        if (pendingHoverTimer !== null) {
          clearTimeout(pendingHoverTimer)
          pendingHoverTimer = null
        }
        pendingHoverPoint = null
        runHover(clientX, clientY)
        return
      }
      pendingHoverPoint = {x: clientX, y: clientY}
      if (pendingHoverTimer === null) {
        pendingHoverTimer = setTimeout(function () {
          pendingHoverTimer = null
          var pt = pendingHoverPoint
          pendingHoverPoint = null
          if (pt && isActive()) {
            runHover(pt.x, pt.y)
          }
        }, HOVER_THROTTLE_MS - elapsed)
      }
    }

    function handleHoverEnd() {
      if (pendingHoverTimer !== null) {
        clearTimeout(pendingHoverTimer)
        pendingHoverTimer = null
      }
      pendingHoverPoint = null
      if (lastHoverKey === null || lastHoverKey === 'none') return
      emitHover(null, getViewportInfo(getActiveAdapter()))
    }

    function handleClick(info) {
      if (!isActive() || !info) return
      var x = info.clientX
      var y = info.clientY
      if (!isFiniteNum(x) || !isFiniteNum(y)) return

      var result = hitTestAt(x, y)
      var worldPosition
      if (
        result.hits.length === 0 &&
        result.adapter &&
        typeof result.adapter.screenToWorld === 'function'
      ) {
        try {
          worldPosition = sanitizePosition(
            result.adapter.screenToWorld(x, y, result.viewport)
          )
        } catch (_err) {
          worldPosition = undefined
        }
      }

      var payload = {
        type: 'playground-entity-pick',
        hits: result.hits.map(toWireEntity),
        point: {x: roundCoord(x), y: roundCoord(y)},
        additive: Boolean(info.shiftKey || info.metaKey || info.ctrlKey),
        shiftKey: Boolean(info.shiftKey),
        altKey: Boolean(info.altKey),
        isDoubleClick: Boolean(info.isDoubleClick),
        pointerType:
          info.pointerType === 'touch' || info.pointerType === 'pen'
            ? info.pointerType
            : 'mouse',
        hasPickableEntities: result.hasPickableEntities,
        viewport: result.viewport,
      }
      if (worldPosition) payload.worldPosition = worldPosition
      var camera = getCameraPose(result.adapter)
      if (camera) payload.camera = camera
      safePostMessage(payload)
    }

    function performBoundsSync(force) {
      if (!isActive()) return
      if (
        !force &&
        trackedEntityIds.length === 0 &&
        trackedKinds.length === 0 &&
        trackedSpots.length === 0
      ) {
        return
      }

      var adapter = getActiveAdapter()
      var viewport = getViewportInfo(adapter)
      var collected =
        trackedEntityIds.length > 0 || trackedKinds.length > 0
          ? collectAllEntities(adapter, viewport)
          : null

      pruneDisconnectedHudElements()

      var entities = Object.create(null)
      if (collected) {
        for (var i = 0; i < trackedEntityIds.length; i++) {
          var id = trackedEntityIds[i]
          if (!isSafeKey(id)) continue
          var ent = lastEntityMap.get(id)
          if (ent) {
            var entry = {
              bounds: roundBounds(ent.bounds),
              siblingCount: ent.siblingCount || 1,
            }
            if (ent.position) entry.position = sanitizePosition(ent.position)
            if (ent.behindCamera) entry.behindCamera = true
            entities[id] = entry
          } else if (hudElementsById.has(id)) {
            var el = getHudElementById(id)
            if (el) {
              var r = el.getBoundingClientRect()
              if (r && r.width > 0 && r.height > 0) {
                entities[id] = {
                  bounds: roundBounds({
                    x: r.left,
                    y: r.top,
                    width: r.width,
                    height: r.height,
                  }),
                  siblingCount: 1,
                }
              }
            }
          }
        }
      }

      var kindSiblings = Object.create(null)
      if (collected) {
        for (var k = 0; k < trackedKinds.length; k++) {
          var kind = normalizeKind(trackedKinds[k])
          if (!kind || !isSafeKey(kind)) continue
          var group = collected.byKind.get(kind) || []
          var items = []
          var sampleIds = []
          for (var g = 0; g < group.length; g++) {
            var member = group[g]
            if (items.length < MAX_SIBLING_ITEMS) {
              var sib = {id: member.id, bounds: roundBounds(member.bounds)}
              if (member.behindCamera) sib.behindCamera = true
              items.push(sib)
            }
            if (sampleIds.length < MAX_SAMPLE_IDS) {
              sampleIds.push(member.id)
            }
          }
          kindSiblings[kind] = {
            count: group.length,
            items: items,
            sampleIds: sampleIds,
          }
        }
      }

      var spots = Object.create(null)
      for (var s = 0; s < trackedSpots.length; s++) {
        var spot = trackedSpots[s]
        if (!spot || !isSafeKey(spot.id)) continue
        var projected = null
        if (
          spot.worldPosition &&
          adapter &&
          typeof adapter.worldToScreen === 'function'
        ) {
          try {
            projected = adapter.worldToScreen(spot.worldPosition, viewport)
          } catch (_err) {
            projected = null
          }
        }
        if (
          !projected &&
          spot.canvasNorm &&
          viewport.canvasRect &&
          isFiniteNum(spot.canvasNorm.x) &&
          isFiniteNum(spot.canvasNorm.y)
        ) {
          projected = {
            x:
              viewport.canvasRect.x +
              spot.canvasNorm.x * viewport.canvasRect.width,
            y:
              viewport.canvasRect.y +
              spot.canvasNorm.y * viewport.canvasRect.height,
          }
        }
        if (projected && isFiniteNum(projected.x) && isFiniteNum(projected.y)) {
          var sp = {x: roundCoord(projected.x), y: roundCoord(projected.y)}
          if (projected.behindCamera) sp.behindCamera = true
          spots[spot.id] = sp
        }
      }

      var camera = getCameraPose(adapter)
      var payload = {
        type: 'playground-entity-bounds-sync',
        entities: entities,
        kindSiblings: kindSiblings,
        spots: spots,
        viewport: viewport,
      }
      if (camera) payload.camera = camera

      var key = JSON.stringify(payload)
      if (!force && key === lastSyncKey) return
      lastSyncKey = key
      safePostMessage(payload)
    }

    function scheduleBoundsSync(force) {
      if (!isActive()) return
      if (force) syncForcePending = true
      if (
        !syncForcePending &&
        trackedEntityIds.length === 0 &&
        trackedKinds.length === 0 &&
        trackedSpots.length === 0
      ) {
        return
      }
      if (syncRafId !== null) return
      var flush = function () {
        syncRafId = null
        var shouldForce = syncForcePending
        syncForcePending = false
        performBoundsSync(shouldForce)
      }
      if (origRaf) {
        syncRafId = origRaf(flush)
      } else {
        syncRafId = setTimeout(flush, 16)
      }
    }

    function cancelPendingSync() {
      if (syncRafId !== null) {
        if (origCaf && origRaf) origCaf(syncRafId)
        else clearTimeout(syncRafId)
        syncRafId = null
      }
      syncForcePending = false
    }

    function postTransformEvent(
      entityId,
      phase,
      previousPosition,
      position,
      result,
      isUndo
    ) {
      var payload = {
        type: 'playground-entity-transform',
        entityId: entityId,
        phase: phase,
        previousPosition: sanitizePosition(previousPosition),
        position: sanitizePosition(position),
      }
      if (!payload.previousPosition || !payload.position) return
      if (result && result.dataFile) payload.dataFile = result.dataFile
      if (result && result.patch) payload.patch = result.patch
      if (isUndo) payload.isUndo = true
      safePostMessage(payload)
    }

    function tryStartDrag(clientX, clientY) {
      if (!isActive() || !isFiniteNum(clientX) || !isFiniteNum(clientY)) {
        return false
      }
      var registry = window.__pillowfortEntityRegistry
      if (!registry || typeof registry.invokeTransform !== 'function') {
        return false
      }
      var result = hitTestAt(clientX, clientY)
      var top = result.hits[0]
      if (
        !top ||
        top.tier !== 'registered' ||
        !top.draggable ||
        !top.position
      ) {
        return false
      }
      if (
        !result.adapter ||
        typeof result.adapter.screenToWorld !== 'function'
      ) {
        return false
      }
      var dragPlane =
        top.dragPlane ||
        (result.adapter.defaultDragPlane === 'xz' ||
        result.adapter.defaultDragPlane === 'xy'
          ? result.adapter.defaultDragPlane
          : isFiniteNum(top.position.z)
          ? 'xz'
          : 'xy')
      var anchorWorld
      try {
        anchorWorld = sanitizePosition(
          result.adapter.screenToWorld(clientX, clientY, result.viewport, {
            plane: dragPlane,
            planeOrigin: top.position,
          })
        )
      } catch (_err) {
        anchorWorld = undefined
      }
      if (!anchorWorld) return false
      var startWorld = sanitizePosition(top.position)
      activeDrag = {
        id: top.id,
        adapter: result.adapter,
        dragPlane: dragPlane,
        startWorld: startWorld,
        currentWorld: startWorld,
        grabOffset: {
          x: startWorld.x - anchorWorld.x,
          y: startWorld.y - anchorWorld.y,
          z: isFiniteNum(startWorld.z)
            ? startWorld.z - (isFiniteNum(anchorWorld.z) ? anchorWorld.z : 0)
            : undefined,
        },
        lastResult: null,
        started: false,
      }
      return true
    }

    function startDrag() {
      if (!activeDrag || activeDrag.started) return
      activeDrag.started = true
      handleHoverEnd()
    }

    function moveDrag(clientX, clientY) {
      if (!activeDrag || !isActive()) return
      var registry = window.__pillowfortEntityRegistry
      if (!registry || typeof registry.invokeTransform !== 'function') return
      var adapter = activeDrag.adapter
      var viewport = getViewportInfo(adapter)
      var rawWorld
      try {
        rawWorld = sanitizePosition(
          adapter.screenToWorld(clientX, clientY, viewport, {
            plane: activeDrag.dragPlane,
            planeOrigin: activeDrag.startWorld,
          })
        )
      } catch (_err) {
        return
      }
      if (!rawWorld) return
      var nextPos
      if (activeDrag.dragPlane === 'xz') {
        var nextZ = isFiniteNum(rawWorld.z)
          ? rawWorld.z + (activeDrag.grabOffset.z || 0)
          : activeDrag.startWorld.z
        nextPos = {
          x: roundCoord(rawWorld.x + activeDrag.grabOffset.x),
          y: roundCoord(activeDrag.startWorld.y),
        }
        if (isFiniteNum(nextZ)) nextPos.z = roundCoord(nextZ)
      } else {
        nextPos = {
          x: roundCoord(rawWorld.x + activeDrag.grabOffset.x),
          y: roundCoord(rawWorld.y + activeDrag.grabOffset.y),
        }
        if (isFiniteNum(activeDrag.startWorld.z)) {
          nextPos.z = roundCoord(activeDrag.startWorld.z)
        }
      }
      var res = registry.invokeTransform(activeDrag.id, nextPos)
      if (!res || !res.ok) return
      if (!activeDrag.started) {
        activeDrag.started = true
        handleHoverEnd()
      }
      activeDrag.currentWorld = nextPos
      activeDrag.lastResult = res
      if (typeof adapter.requestRender === 'function') {
        try {
          adapter.requestRender()
        } catch (_err) {
          // Ignore render callback errors.
        }
      }
      scheduleBoundsSync(false)
    }

    function endDrag(cancelled) {
      if (tornDown || !activeDrag) return
      var drag = activeDrag
      activeDrag = null
      if (!drag.started) return
      var registry = window.__pillowfortEntityRegistry
      var adapter = drag.adapter
      if (cancelled) {
        if (registry && typeof registry.invokeTransform === 'function') {
          registry.invokeTransform(drag.id, drag.startWorld)
        }
        if (adapter && typeof adapter.requestRender === 'function') {
          try {
            adapter.requestRender()
          } catch (_err) {
            // Ignore render callback errors.
          }
        }
        lastSyncKey = null
        scheduleBoundsSync(true)
        return
      }
      var finalPos = drag.currentWorld
      if (adapter) {
        try {
          collectAllEntities(adapter, getViewportInfo(adapter))
          var livePos = sanitizePosition(lastEntityMap.get(drag.id)?.position)
          if (livePos) finalPos = livePos
        } catch (_err) {
          // Fall back to last requested drag world position.
        }
      }
      lastSyncKey = null
      scheduleBoundsSync(true)
      postTransformEvent(
        drag.id,
        'end',
        drag.startWorld,
        finalPos,
        drag.lastResult,
        false
      )
    }

    function applyEntityTransform(entityId, position) {
      if (
        tornDown ||
        !isActive() ||
        typeof entityId !== 'string' ||
        !entityId
      ) {
        return
      }
      var registry = window.__pillowfortEntityRegistry
      if (!registry || typeof registry.invokeTransform !== 'function') return
      var adapter = getActiveAdapter()
      var viewport = getViewportInfo(adapter)
      collectAllEntities(adapter, viewport)
      var prev = lastEntityMap.get(entityId)?.position || position
      var cleanPos = sanitizePosition(position)
      if (!cleanPos) return
      var res = registry.invokeTransform(entityId, cleanPos)
      if (!res || !res.ok) return
      if (adapter && typeof adapter.requestRender === 'function') {
        try {
          adapter.requestRender()
        } catch (_err) {
          // Ignore render callback errors.
        }
      }
      lastSyncKey = null
      scheduleBoundsSync(true)
      postTransformEvent(entityId, 'end', prev, cleanPos, res, true)
    }

    function focusEntity(target) {
      if (!isActive() || !target || typeof target !== 'object') return
      var adapter = getActiveAdapter()
      if (!adapter || typeof adapter.focusTarget !== 'function') return
      var viewport = getViewportInfo(adapter)
      var resolved = null
      if (typeof target.entityId === 'string') {
        collectAllEntities(adapter, viewport)
        resolved = lastEntityMap.get(target.entityId) || null
      }
      try {
        adapter.focusTarget(target, resolved, viewport)
      } catch (_err) {
        // Ignore adapter focus failures.
      }
      scheduleBoundsSync(true)
    }

    function onWindowResize() {
      if (!isActive()) return
      scheduleBoundsSync(false)
    }

    function onDocumentPointerLeave() {
      if (!selectionEnabled) return
      handleHoverEnd()
    }

    var isMacPlatform = (function () {
      var platform =
        (typeof navigator !== 'undefined' &&
          (navigator.platform || navigator.userAgent)) ||
        ''
      return /Mac/i.test(platform) && !/iPhone|iPad|iPod/i.test(platform)
    })()

    function onWindowKeyDown(e) {
      if (tornDown || !e) return
      if (activeDrag) {
        if (e.key === 'Escape') {
          endDrag(true)
          e.preventDefault()
          e.stopPropagation()
          return
        }
        var isUndoWhileDragging =
          !e.shiftKey &&
          !e.altKey &&
          (isMacPlatform ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey) &&
          typeof e.key === 'string' &&
          e.key.toLowerCase() === 'z'
        if (isUndoWhileDragging) {
          e.preventDefault()
          e.stopPropagation()
          return
        }
      }
      if (!isActive() || e.repeat || e.shiftKey || e.altKey) return
      var isMod = isMacPlatform
        ? e.metaKey && !e.ctrlKey
        : e.ctrlKey && !e.metaKey
      if (!isMod) return
      if (typeof e.key !== 'string' || e.key.toLowerCase() !== 'z') return
      var target = e.target
      var tag =
        target && typeof target.tagName === 'string'
          ? target.tagName.toLowerCase()
          : ''
      if (
        tag === 'input' ||
        tag === 'textarea' ||
        tag === 'select' ||
        (target && target.isContentEditable)
      ) {
        return
      }
      // Prevent native iframe undo; iframe-bridge-script forwards playground-keydown
      // once to the parent window where host undo runs.
      e.preventDefault()
    }

    function onMessage(e) {
      if (
        tornDown ||
        e.source !== window.parent ||
        !e.data ||
        typeof e.data !== 'object'
      ) {
        return
      }
      var type = e.data.type
      if (type === 'playground-set-selection-enabled') {
        var next = Boolean(e.data.enabled)
        if (next === selectionEnabled) return
        selectionEnabled = next
        lastSyncKey = null
        if (!selectionEnabled) {
          endDrag(true)
          handleHoverEnd()
          cancelPendingSync()
        } else if (
          trackedEntityIds.length > 0 ||
          trackedKinds.length > 0 ||
          trackedSpots.length > 0
        ) {
          scheduleBoundsSync(true)
        }
        return
      }
      if (type === 'playground-set-drawing-overlay') {
        drawingOverlayActive = Boolean(e.data.isActive)
        if (drawingOverlayActive) {
          endDrag(true)
          handleHoverEnd()
        } else if (isActive()) {
          scheduleBoundsSync(true)
        }
        return
      }
      if (type === 'playground-set-mode') {
        if (e.data.isPlaying) {
          endDrag(true)
          handleHoverEnd()
          cancelPendingSync()
        } else if (selectionEnabled) {
          lastSyncKey = null
          scheduleBoundsSync(true)
        }
        return
      }
      if (type === 'playground-set-tracked-entities') {
        trackedEntityIds = Array.isArray(e.data.entityIds)
          ? e.data.entityIds
              .filter(function (v) {
                return typeof v === 'string' && v.length > 0
              })
              .slice(0, 64)
          : []
        trackedKinds = Array.isArray(e.data.kinds)
          ? e.data.kinds
              .filter(function (v) {
                return typeof v === 'string' && v.length > 0
              })
              .slice(0, 64)
          : []
        trackedSpots = Array.isArray(e.data.spots)
          ? e.data.spots
              .filter(function (v) {
                return v && typeof v === 'object' && typeof v.id === 'string'
              })
              .slice(0, 16)
          : []
        lastSyncKey = null
        if (
          trackedEntityIds.length === 0 &&
          trackedKinds.length === 0 &&
          trackedSpots.length === 0
        ) {
          cancelPendingSync()
        } else if (isActive()) {
          scheduleBoundsSync(true)
        }
        return
      }
      if (type === 'playground-focus-entity') {
        focusEntity(e.data.target)
        return
      }
      if (type === 'playground-apply-entity-transform') {
        applyEntityTransform(e.data.entityId, e.data.position)
        return
      }
      if (type === 'playground-request-bounds-sync') {
        scheduleBoundsSync(true)
      }
    }

    window.addEventListener('message', onMessage)
    window.addEventListener('resize', onWindowResize)
    window.addEventListener('keydown', onWindowKeyDown, true)
    if (document && document.documentElement) {
      document.documentElement.addEventListener(
        'mouseleave',
        onDocumentPointerLeave
      )
    }

    return {
      isActive: isActive,
      setAdapter: function (name, adapter) {
        adapters[name] = adapter
      },
      handleHover: handleHover,
      handleHoverEnd: handleHoverEnd,
      handleClick: handleClick,
      tryStartDrag: tryStartDrag,
      startDrag: startDrag,
      moveDrag: moveDrag,
      endDrag: endDrag,
      applyEntityTransform: applyEntityTransform,
      notifyCameraChanged: function () {
        if (!isActive()) return
        handleHoverEnd()
        scheduleBoundsSync(false)
      },
      teardown: function () {
        tornDown = true
        activeDrag = null
        selectionEnabled = false
        cancelPendingSync()
        if (pendingHoverTimer !== null) {
          clearTimeout(pendingHoverTimer)
          pendingHoverTimer = null
        }
        window.removeEventListener('message', onMessage)
        window.removeEventListener('resize', onWindowResize)
        window.removeEventListener('keydown', onWindowKeyDown, true)
        if (document && document.documentElement) {
          document.documentElement.removeEventListener(
            'mouseleave',
            onDocumentPointerLeave
          )
        }
        hudElementsById.clear()
        lastEntityMap.clear()
      },
      helpers: {
        isMeaningfulName: isMeaningfulName,
        isBucketName: isBucketName,
        isSubpartName: isSubpartName,
        isBackdropName: isBackdropName,
        isTriggerName: isTriggerName,
        humanizeName: humanizeName,
        stripAssetPath: stripAssetPath,
        isValidBounds: isValidBounds,
      },
    }
  }
})
