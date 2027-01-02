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
