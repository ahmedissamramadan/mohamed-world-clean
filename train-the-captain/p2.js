;(function () {
  'use strict'

  if (
    window.__pillowfortWebEditor &&
    typeof window.__pillowfortWebEditor.registerAdapter === 'function' &&
    !window.__pillowfortWebEditor.registerAdapter('phaser')
  ) {
    return
  }

  function interceptPhaser(Phaser) {
    if (Phaser._playgroundIntercepted) return
    Phaser._playgroundIntercepted = true

    // Intercept Phaser.Game to capture the game instance
    const OriginalGame = Phaser.Game
    Phaser.Game = new Proxy(OriginalGame, {
      construct(target, args, newTarget) {
        if (window.__pillowfortWebEditor) {
          window.__pillowfortWebEditor.claimAdapter('phaser')
        }
        const game = Reflect.construct(target, args, newTarget)
        window._playgroundGameInstance = game
        return game
      },
    })

    // Intercept Phaser.Scene to detect when scenes are running and defer
    // edit-mode pausing while an async create() is still awaiting.
    const ASYNC_CREATE_FALLBACK_MS = 5000

    function wrapSceneCreate(scene) {
      if (
        !scene ||
        typeof scene.create !== 'function' ||
        scene.create === scene._playgroundWrappedCreate
      ) {
        return
      }
      const originalCreate = scene.create
      const wrappedCreate = function (...createArgs) {
        const result = originalCreate.apply(this, createArgs)
        if (result && typeof result.then === 'function') {
          const token = (scene._playgroundCreateToken || 0) + 1
          scene._playgroundCreateToken = token
          scene._playgroundCreatePending = true
          let timeoutId = null
          const onSettled = () => {
            if (scene._playgroundCreateToken !== token) return
            scene._playgroundCreatePending = false
            if (timeoutId !== null) {
              clearTimeout(timeoutId)
              timeoutId = null
            }
          }
          timeoutId = setTimeout(onSettled, ASYNC_CREATE_FALLBACK_MS)
          result.then(onSettled, onSettled)
        }
        return result
      }
      scene._playgroundWrappedCreate = wrappedCreate
      scene.create = wrappedCreate
    }

    const OriginalScene = Phaser.Scene
    Phaser.Scene = new Proxy(OriginalScene, {
      construct(target, args, newTarget) {
        const scene = Reflect.construct(target, args, newTarget)

        wrapSceneCreate(scene)

        const originalInit = scene.init
        scene.init = function (...initArgs) {
          wrapSceneCreate(scene)

          if (
            scene.sys &&
            scene.sys.events &&
            typeof scene.sys.events.on === 'function'
          ) {
            if (scene._playgroundCheckIfActive) {
              scene.sys.events.off('update', scene._playgroundCheckIfActive)
            }
            const checkIfActive = () => {
              if (
                scene.sys &&
                scene.sys.settings &&
                scene.sys.settings.status === 5 && // Phaser.Scenes.RUNNING
                !scene._playgroundCreatePending
              ) {
                scene.sys.events.off('update', checkIfActive)
                scene._playgroundCheckIfActive = null
                if (!window._playgroundFirstRenderFired) {
                  window._playgroundFirstRenderFired = true
                  window.dispatchEvent(
                    new CustomEvent('playground-first-render')
                  )
                } else {
                  window.dispatchEvent(
                    new CustomEvent('playground-scene-running', {
                      detail: {scene},
                    })
                  )
                }
              }
            }
            scene._playgroundCheckIfActive = checkIfActive
            scene.sys.events.on('update', checkIfActive)

            if (!scene._playgroundLifecycleBound) {
              scene._playgroundLifecycleBound = true
              const onStop = () => {
                scene._playgroundCreateToken =
                  (scene._playgroundCreateToken || 0) + 1
                scene._playgroundCreatePending = false
                if (
                  scene._playgroundCheckIfActive &&
                  scene.sys &&
                  scene.sys.events
                ) {
                  scene.sys.events.off('update', scene._playgroundCheckIfActive)
                  scene._playgroundCheckIfActive = null
                }
              }
              scene.sys.events.on('shutdown', onStop)
              scene.sys.events.on('destroy', onStop)
            }
          }

          if (originalInit) {
            return originalInit.apply(this, initArgs)
          }
        }

        return scene
      },
    })
  }

  if (window.Phaser) {
    interceptPhaser(window.Phaser)
  } else {
    let _phaser = window.Phaser
    Object.defineProperty(window, 'Phaser', {
      get() {
        return _phaser
      },
      set(newPhaser) {
        _phaser = newPhaser
        if (_phaser) {
          interceptPhaser(_phaser)
        }
      },
      configurable: true,
      enumerable: true,
    })
  }
})()

/* ═══════════════════════════════════════════════════════════════════════
 * Pillowfort Editor Bridge
 *
 * Enables edit mode. The parent React app
 * sends { type: 'playground-set-mode', isPlaying: boolean }.
 * ═══════════════════════════════════════════════════════════════════════ */
;(function () {
  'use strict'

  if (
    window.__pillowfortWebEditor &&
    typeof window.__pillowfortWebEditor.registerAdapter === 'function' &&
    !window.__pillowfortWebEditor.registerAdapter('phaser-editor')
  ) {
    return
  }

  // Default to start as 'false' i.e. in editor mode.
  let _isPlaying = false
  let _isMuted =
    window.__pillowfortWebEditor &&
    typeof window.__pillowfortWebEditor.getIsMuted === 'function'
      ? window.__pillowfortWebEditor.getIsMuted()
      : false

  const _standaloneAudioController =
    !window.__pillowfortWebEditor &&
    typeof window.__createPlaygroundAudioSilenceController === 'function'
      ? window.__createPlaygroundAudioSilenceController()
      : null

  function setPhaserEditorAudioSuspended(suspended) {
    if (
      window.__pillowfortWebEditor &&
      typeof window.__pillowfortWebEditor.setEditorAudioSuspended === 'function'
    ) {
      window.__pillowfortWebEditor.setEditorAudioSuspended(suspended)
      return
    }
    if (_standaloneAudioController) {
      _standaloneAudioController.setEditorAudioSuspended(suspended)
    }
  }

  // Camera pan/zoom state, used in editing mode
  const MIN_PHASER_ZOOM = 0.25
  const MAX_PHASER_ZOOM = 3.0
  let _cameraStateOnEditorMode = null // {scrollX, scrollY, zoom, useBounds, follow}

  function clampPhaserZoom(zoom) {
    const num = Number(zoom)
    return Number.isNaN(num)
      ? 1
      : Math.max(MIN_PHASER_ZOOM, Math.min(MAX_PHASER_ZOOM, num))
  }

  const getActiveCamera = () => findActiveScene()?.cameras?.main

  function notifyPhaserCameraChanged() {
    window.__pillowfortWebEditor?.notifyCameraChanged?.()
  }

  function applyPhaserZoom(camera, zoom) {
    camera.setZoom(zoom)
    clampCamera(camera)
    notifyZoomChanged(zoom)
    notifyPhaserCameraChanged()
  }

  function resetPhaserCamera() {
    const scene = findActiveScene()
    const camera = scene?.cameras?.main
    if (!camera) return
    const saved = _cameraStateOnEditorMode
    const hasSaved = saved && (!saved.scene || saved.scene === scene)
    camera.scrollX = hasSaved ? saved.scrollX : 0
    camera.scrollY = hasSaved ? saved.scrollY : 0
    applyPhaserZoom(camera, 1)
  }

  function stepPhaserZoom(zoomIn) {
    const camera = getActiveCamera()
    if (!camera) return
    const stepped = Math.round((camera.zoom + (zoomIn ? 0.1 : -0.1)) * 10) / 10
    applyPhaserZoom(camera, clampPhaserZoom(stepped))
  }

  /** Canvas screen rect and its CSS-to-backing-buffer pixel ratios. */
  function getCanvasBufferScale() {
    const canvas = getGameInstance()?.canvas
    if (!canvas) return null
    const rect = canvas.getBoundingClientRect()
    if (!rect.width || !rect.height || !canvas.width || !canvas.height) {
      return null
    }
    return {
      rect,
      scaleX: canvas.width / rect.width,
      scaleY: canvas.height / rect.height,
    }
  }

  function panPhaserCamera(dx, dy) {
    const camera = getActiveCamera()
    if (!camera) return
    const {scaleX = 1, scaleY = 1} = getCanvasBufferScale() ?? {}
    camera.scrollX -= (dx * scaleX) / camera.zoom
    camera.scrollY -= (dy * scaleY) / camera.zoom
    clampCamera(camera)
    notifyPhaserCameraChanged()
  }

  function zoomPhaserAt(factor, clientX, clientY) {
    const camera = getActiveCamera()
    if (!camera) return
    const oldZoom = camera.zoom || 1
    const newZoom = clampPhaserZoom(oldZoom * factor)
    if (newZoom === oldZoom) return
    const buffer = getCanvasBufferScale()
    if (buffer) {
      // Shift scroll so the world point under the cursor stays put.
      const {rect, scaleX, scaleY} = buffer
      const shift = 1 / oldZoom - 1 / newZoom
      camera.scrollX +=
        ((clientX - rect.left) * scaleX - camera.width / 2) * shift
      camera.scrollY +=
        ((clientY - rect.top) * scaleY - camera.height / 2) * shift
    }
    applyPhaserZoom(camera, newZoom)
  }

  const getEntityPicker = () =>
    window.__pillowfortWebEditor?.getEntityPicker?.()

  const _cameraInput = window.__createPlaygroundCameraInputController?.({
    getMode: () => '2d',
    isEnabled: () => isPhaserAdapterActive() && !_isPlaying,
    isSelectionEnabled: () => Boolean(getEntityPicker()?.isActive()),
    onClick: info => getEntityPicker()?.handleClick(info),
    onHover: (x, y) => getEntityPicker()?.handleHover(x, y),
    onHoverEnd: () => getEntityPicker()?.handleHoverEnd(),
    onTryStartEntityDrag: (x, y) =>
      Boolean(getEntityPicker()?.tryStartDrag(x, y)),
    onEntityDragStart: () => getEntityPicker()?.startDrag(),
    onEntityDragMove: (x, y) => getEntityPicker()?.moveDrag(x, y),
    onEntityDragEnd: cancelled => getEntityPicker()?.endDrag(cancelled),
    onPan: panPhaserCamera,
    onZoomAt: zoomPhaserAt,
    onStepZoom: stepPhaserZoom,
    onResetCamera: resetPhaserCamera,
    onCursorChange: setCanvasCursor,
  })

  /**
   * Sets the CSS cursor style on the Phaser canvas element and interaction blocker.
   * Pass an empty string to restore the default cursor.
   * @param {string} cursor - CSS cursor value (e.g. 'grab', 'grabbing', '').
   */
  function setCanvasCursor(cursor) {
    const gameInstance = getGameInstance()
    if (gameInstance && gameInstance.canvas) {
      gameInstance.canvas.style.cursor = cursor
    }
    if (_interactionBlocker) {
      _interactionBlocker.setCursor(cursor)
    }
  }

  /**
   * Returns the Phaser.Game instance found via proxy/reflection.
   * @return {Phaser.Game|null}
   */
  function getGameInstance() {
    return window._playgroundGameInstance || null
  }

  /**
   * Returns whether a scene is currently paused by the editor (and has not
   * since been stopped, put to sleep, or destroyed). Clears stale flags.
   * @param {Phaser.Scene} scene
   * @return {boolean}
   */
  function isScenePausedByEditor(scene) {
    if (!scene || !scene._pausedByEditor || !scene.sys) return false
    if (
      scene.sys.settings &&
      typeof scene.sys.settings.status === 'number' &&
      scene.sys.settings.status !== 5 && // RUNNING (deferred pause pending)
      scene.sys.settings.status !== 6 // PAUSED
    ) {
      scene._pausedByEditor = false
      return false
    }
    if (
      typeof scene.sys.isPaused === 'function' &&
      !scene.sys.isPaused() &&
      !scene.sys.isActive()
    ) {
      scene._pausedByEditor = false
      return false
    }
    return true
  }

  /**
   * Returns the active scene, i.e. the first scene that is either running or
   * paused by the editor.
   * @return {Phaser.Scene|null}
   */
  function findActiveScene() {
    const gameInstance = getGameInstance()
    if (!gameInstance) return null
    // getScenes(true) returns only active scenes.
    // We need to include scenes paused by the editor as well, while skipping
    // stopped/destroyed scenes that still have a stale _pausedByEditor flag.
    const scenes = gameInstance.scene.getScenes(/*isActive=*/ false)
    for (const scene of scenes) {
      if (scene.sys.isActive() || isScenePausedByEditor(scene)) return scene
    }
    return null
  }

  /** Whether DOM pointer listeners are bound to the canvas. */
  let _canvasListenerBound = false

  /**
   * Posts the current camera zoom level to the parent React app so the
   * ZoomControls UI stays in sync with iframe-side zoom changes (e.g.
   * mouse-wheel zoom).
   * @param {number} zoom - The new zoom level.
   */
  function notifyZoomChanged(zoom) {
    window.parent.postMessage(
      {type: 'playground-zoom-changed', zoom: zoom},
      '*'
    )
  }

  /**
   * Returns the game canvas's on-screen rectangle, in CSS pixels relative to
   * the iframe viewport, or null before the canvas is laid out.
   *
   * This is the canvas element itself, not the camera's view of the scene:
   * editor pan/zoom moves the scene inside the canvas, but the canvas only
   * moves when Phaser re-fits it to a resized iframe.
   * @return {{x: number, y: number, width: number, height: number}|null}
   */
  function getCanvasScreenRect() {
    const gameInstance = getGameInstance()
    if (!gameInstance || !gameInstance.canvas) return null
    const rect = gameInstance.canvas.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return null
    return {
      x: Math.round(rect.left),
      y: Math.round(rect.top),
      width: Math.round(rect.width),
      height: Math.round(rect.height),
    }
  }

  /** Whether resize listeners that re-report the canvas rect are bound. */
  let _isCanvasRectResizeBound = false
  let _isCanvasRectNotifyScheduled = false
  let _lastCanvasRectKey = null

  /**
   * Posts the canvas's on-screen rectangle to the parent React app so editor
   * overlays (e.g. the annotation hover preview) can line up with the canvas
   * rather than the whole iframe. Runs on the next animation frame, after
   * Phaser's own resize handling has re-fitted the canvas, and skips
   * unchanged rectangles.
   */
  function scheduleCanvasRectNotify() {
    if (_isCanvasRectNotifyScheduled) return
    _isCanvasRectNotifyScheduled = true
    window.requestAnimationFrame(function () {
      _isCanvasRectNotifyScheduled = false
      if (_isPlaying) return
      const rect = getCanvasScreenRect()
      if (!rect) return
      const key = [rect.x, rect.y, rect.width, rect.height].join(',')
      if (key === _lastCanvasRectKey) return
      _lastCanvasRectKey = key
      window.parent.postMessage(
        {type: 'playground-canvas-rect-changed', rect: rect},
        '*'
      )
      notifyPhaserCameraChanged()
    })
  }

  /**
   * Soft-clamps the camera scroll so the user can't pan into empty space.
   *
   * We disable Phaser's built-in camera bounds (`camera.useBounds = false`)
   * when entering editing mode so that panning isn't hard-locked to the
   * scene rectangle (which causes zoom to be anchored to the top-left,
   * rather than center, of the viewport). However, without any constraint,
   * the user can scroll arbitrarily in any direction. This function
   * reimplements a gentler version:
   *
   *  - If the viewport is wider/taller than the bounds (zoomed out far),
   *    it centers the camera on the bounds instead of clamping.
   *  - Otherwise it clamps scrollX/scrollY to keep the bounds edges
   *    visible.
   *
   * Called after every pan move and zoom change.
   * @param {Phaser.Cameras.Scene2D.Camera} cam
   */
  function clampCamera(cam) {
    const scrollPadding = 200 // Allow this much overscrolling.
    const dw = cam.width / cam.zoom // world units visible across
    const dh = cam.height / cam.zoom
    const b = cam.getBounds()

    // If no bounds, or bounds have zero width or height (in the case of
    // scenes without a defined size), then we cannot clamp.
    if (b === undefined || b.width <= 0 || b.height <= 0) return

    if (dw >= b.width + scrollPadding) {
      cam.scrollX = b.x + b.width / 2 - cam.width / 2 // center on bounds
    } else {
      const min = b.x + (dw - cam.width) / 2 - scrollPadding
      const max = b.x + b.width - (dw + cam.width) / 2 + scrollPadding
      cam.scrollX = Math.min(Math.max(cam.scrollX, min), max)
    }

    if (dh >= b.height + scrollPadding) {
      cam.scrollY = b.y + b.height / 2 - cam.height / 2 // center on bounds
    } else {
      const min = b.y + (dh - cam.height) / 2 - scrollPadding
      const max = b.y + b.height - (dh + cam.height) / 2 + scrollPadding
      cam.scrollY = Math.min(Math.max(cam.scrollY, min), max)
    }
  }

  const _interactionBlocker =
    typeof window.__createPlaygroundInteractionBlocker === 'function'
      ? window.__createPlaygroundInteractionBlocker(
          function () {
            const game = getGameInstance()
            return game && game.canvas
          },
          function () {
            return _isPlaying
          },
          function (blocker) {
            blocker.style.cursor = _cameraInput?.getCursor() ?? ''
          }
        )
      : null

  /** Clears editor bookkeeping when a paused scene shuts down or is destroyed. */
  function attachSceneShutdownCleanup(scene) {
    if (
      !scene ||
      scene._playgroundShutdownBound ||
      !scene.sys ||
      !scene.sys.events ||
      typeof scene.sys.events.on !== 'function'
    ) {
      return
    }
    scene._playgroundShutdownBound = true
    const onSceneStop = function () {
      scene._pausedByEditor = false
      if (
        _cameraStateOnEditorMode &&
        _cameraStateOnEditorMode.scene === scene
      ) {
        _cameraStateOnEditorMode = null
      }
    }
    scene.sys.events.on('shutdown', onSceneStop)
    scene.sys.events.on('destroy', onSceneStop)
  }

  /** Pauses a running scene for editor mode unless its async create() is pending. */
  function pauseSceneForEditor(scene) {
    if (!scene || !scene.sys || !scene.scene) return false
    if (scene._playgroundCreatePending) return false
    if (!scene.sys.isActive()) return false

    scene._pausedByEditor = true
    attachSceneShutdownCleanup(scene)
    // Deferred: applied on the next SceneManager update, not immediately.
    scene.scene.pause()
    return true
  }

  /** Captures and unlocks the active scene's main camera for editor pan/zoom. */
  function prepareActiveSceneCamera() {
    const activeScene = findActiveScene()
    if (!activeScene || !activeScene.cameras || !activeScene.cameras.main) {
      return
    }
    if (
      _cameraStateOnEditorMode &&
      _cameraStateOnEditorMode.scene === activeScene
    ) {
      return
    }
    const camera = activeScene.cameras.main
    _cameraStateOnEditorMode = {
      scene: activeScene,
      scrollX: camera.scrollX,
      scrollY: camera.scrollY,
      zoom: camera.zoom,
      useBounds: camera.useBounds,
      follow: camera._follow,
    }
    camera.useBounds = false
    camera.stopFollow()
  }

  /** Binds native DOM mouse events and pauses game logic. */
  function enableEditorMode() {
    // Always mount the interaction blocker and suspend standalone audio in
    // edit mode, even before the Phaser game instance has been instantiated
    // or rendered a frame.
    if (_interactionBlocker) {
      _interactionBlocker.ensure()
    }
    setPhaserEditorAudioSuspended(true)

    const gameInstance = getGameInstance()
    if (!gameInstance) return

    // 1. Pause all running scenes. A paused scene stops its update step
    // (scene.update, tweens, timers, physics, input, sprite animations) but
    // continues to render, so camera pan/zoom in the editor still displays.
    const scenes = gameInstance.scene.getScenes(false)
    for (const scene of scenes) {
      // Only pause RUNNING scenes whose async create() has finished;
      // sys.pause() warns on any other status. Tag the scene so
      // disableEditorMode() resumes only what we paused and not scenes the
      // game paused on its own.
      pauseSceneForEditor(scene)
    }
    // Scene pause does not stop the global sound manager, so pause it once.
    if (gameInstance.sound) {
      gameInstance.sound.pauseAll()
    }

    // 2. Bind shared camera input controller on canvas.
    if (!_canvasListenerBound) {
      const canvas = gameInstance.canvas
      // Make canvas focusable so the iframe receives keyboard events.
      if (!canvas.hasAttribute('tabindex')) {
        canvas.setAttribute('tabindex', '0')
        canvas.style.outline = 'none'
      }
      _cameraInput?.bind(canvas)
      _canvasListenerBound = true
    }
    // Focus the canvas so keyboard events (spacebar for pan) arrive.
    gameInstance.canvas.focus()

    // 4. Update scene camera behavior for editing mode (zoom/pan).
    prepareActiveSceneCamera()

    // 5. Report where the canvas sits on screen, and keep it current when
    // the iframe resizes and Phaser re-fits the canvas. Editor pan/zoom do
    // not move the canvas, so they don't need to re-report.
    if (!_isCanvasRectResizeBound) {
      window.addEventListener('resize', scheduleCanvasRectNotify)
      if (gameInstance.scale) {
        gameInstance.scale.on('resize', scheduleCanvasRectNotify)
      }
      _isCanvasRectResizeBound = true
    }
    scheduleCanvasRectNotify()
  }

  /** Restores scene update logic and unbinds native DOM listeners. */
  function disableEditorMode() {
    // Always remove the interaction-blocking overlay and release edit-mode
    // audio suspension when leaving editor mode.
    if (_interactionBlocker) {
      _interactionBlocker.remove()
    }
    setPhaserEditorAudioSuspended(false)

    const gameInstance = getGameInstance()
    if (!gameInstance) return

    // 1. Reset camera controls to original state. This must run BEFORE the
    // scenes are resumed below: scene.scene.resume() is deferred to the next
    // SceneManager update, so sys.isActive() stays false synchronously and
    // findActiveScene() relies on the _pausedByEditor flag, which the resume
    // loop clears.
    const activeScene = findActiveScene()
    if (activeScene) {
      const camera = activeScene.cameras && activeScene.cameras.main
      if (
        camera &&
        _cameraStateOnEditorMode &&
        (!_cameraStateOnEditorMode.scene ||
          _cameraStateOnEditorMode.scene === activeScene)
      ) {
        camera.useBounds = _cameraStateOnEditorMode.useBounds
        if (_cameraStateOnEditorMode.follow) {
          camera.startFollow(_cameraStateOnEditorMode.follow)
        }
        camera.zoom = _cameraStateOnEditorMode.zoom
        camera.scrollX = _cameraStateOnEditorMode.scrollX
        camera.scrollY = _cameraStateOnEditorMode.scrollY
      }
    }
    _cameraStateOnEditorMode = null

    // 2. Resume only the scenes that the editor paused. Paused scenes are
    // excluded from getScenes(true), so iterate all scenes and filter by the
    // bookkeeping flag. Scenes the game paused itself are left untouched.
    const scenes = gameInstance.scene.getScenes(false)
    for (const scene of scenes) {
      if (isScenePausedByEditor(scene)) {
        scene._pausedByEditor = false
        scene.scene.resume()
      }
    }
    // The sound manager is global (not per-scene), so resume it once while
    // preserving the user's mute state.
    if (gameInstance.sound) {
      gameInstance.sound.resumeAll()
      if (_isMuted) {
        gameInstance.sound.mute = true
      }
    }

    // 3. Unbind shared camera input listeners.
    if (_canvasListenerBound) {
      _cameraInput?.unbind()
      _canvasListenerBound = false
    }
    setCanvasCursor('')
  }

  function isPhaserAdapterActive() {
    return (
      !window.__pillowfortWebEditor ||
      window.__pillowfortWebEditor.isAdapterActive('phaser')
    )
  }

  // ── Listen for messages from the parent app ────────────────────
  window.addEventListener('message', function (e) {
    if (!e.data) return

    // Mode changes (isPlaying: true/false).
    // Always track _isPlaying even before Phaser claims the adapter so initial
    // play/edit mode sent on iframe load is preserved when Phaser boots.
    if (e.data.type === 'playground-set-mode') {
      const isPlaying = !!e.data.isPlaying
      if (!isPhaserAdapterActive()) {
        _isPlaying = isPlaying
        return
      }
      if (isPlaying === _isPlaying) return
      _isPlaying = isPlaying

      if (!_isPlaying) {
        enableEditorMode()
      } else {
        disableEditorMode()
      }
      return
    }

    // Audio mute/unmute — always track _isMuted even before Phaser claims the
    // adapter so initial mute state is preserved once Phaser boots.
    if (e.data.type === 'playground-set-mute') {
      _isMuted = !!e.data.isMuted
      if (_standaloneAudioController) {
        _standaloneAudioController.setMuted(_isMuted)
      }
      if (!isPhaserAdapterActive()) return
      var game = getGameInstance()
      if (game && game.sound) {
        game.sound.mute = _isMuted
      }
      return
    }

    if (!isPhaserAdapterActive()) return

    // Screenshot capture — parent requests a screenshot of the current frame.
    if (e.data.type === 'playground-take-screenshot') {
      var requestId = e.data.requestId || null
      var includeCaptureRect = Boolean(e.data.includeCaptureRect)
      var game = getGameInstance()
      if (!game || !game.renderer) {
        window.parent.postMessage(
          {
            type: 'playground-screenshot-result',
            requestId: requestId,
            error: 'No game renderer available',
          },
          '*'
        )
        return
      }

      game.renderer.snapshot(function (image) {
        try {
          if (!image || image.width === 0 || image.height === 0) {
            window.parent.postMessage(
              {
                type: 'playground-screenshot-result',
                requestId: requestId,
                error: 'Screenshot canvas has zero dimensions',
              },
              '*'
            )
            return
          }
          // image is an HTMLImageElement — draw to a temporary canvas
          // to extract a data URL.
          var canvas = document.createElement('canvas')
          canvas.width = image.width
          canvas.height = image.height
          var ctx = canvas.getContext('2d')
          ctx.drawImage(image, 0, 0)
          var dataUrl = canvas.toDataURL('image/png')
          if (!dataUrl || dataUrl === 'data:,') {
            window.parent.postMessage(
              {
                type: 'playground-screenshot-result',
                requestId: requestId,
                error: 'Screenshot canvas is empty',
              },
              '*'
            )
            return
          }
          var screenshotReply = {
            type: 'playground-screenshot-result',
            requestId: requestId,
            dataUrl: dataUrl,
          }
          if (includeCaptureRect && game.canvas) {
            var cr = game.canvas.getBoundingClientRect()
            if (cr && cr.width > 0 && cr.height > 0) {
              screenshotReply.captureRect = {
                x: cr.left,
                y: cr.top,
                width: cr.width,
                height: cr.height,
              }
            }
          }
          window.parent.postMessage(screenshotReply, '*')
        } catch (err) {
          window.parent.postMessage(
            {
              type: 'playground-screenshot-result',
              requestId: requestId,
              error: err.message || 'Snapshot conversion failed',
            },
            '*'
          )
        }
      })
      return
    }

    // Gameplay canvas video recording (segmented 10s WebM chunks)
    if (e.data.type === 'playground-start-recording') {
      startGameplayRecording()
      return
    }
    if (e.data.type === 'playground-pause-recording') {
      pauseGameplayRecording()
      return
    }
    if (e.data.type === 'playground-resume-recording') {
      resumeGameplayRecording()
      return
    }
    if (e.data.type === 'playground-stop-recording') {
      stopGameplayRecording()
      return
    }

    // Editor viewport zoom command — sets camera zoom from the parent
    // ZoomControls UI and notifies back with the clamped value.
    if (e.data.type === 'playground-set-zoom') {
      const camera = getActiveCamera()
      if (camera) applyPhaserZoom(camera, clampPhaserZoom(e.data.zoom))
      return
    }

    if (e.data.type === 'playground-step-zoom') {
      stepPhaserZoom(Boolean(e.data.zoomIn))
      return
    }

    // Editor camera reset — restores zoom to 100% and camera position to
    // the scroll coordinates captured when editor mode was first entered.
    if (e.data.type === 'playground-reset-camera') {
      resetPhaserCamera()
      return
    }
  })

  // ── First-render callback ──────────────────────────────────────
  // Phaser scene fires a 'playground-first-render' custom event via
  // the scene's oninit event after the very first scene frame renders.
  // Since _isPlaying defaults to false, this immediately pauses the
  // game into editing mode after the first frame is drawn.
  // The parent React app sends 'playground-set-mode: isPlaying=true' when
  // the user explicitly clicks "Play".
  // ── Gameplay canvas video recording (Approach 3A) ──────────────
  var _gameplayRecorder =
    typeof window.__createPlaygroundGameplayRecorder === 'function'
      ? window.__createPlaygroundGameplayRecorder(function () {
          var game = getGameInstance()
          return game && game.canvas
        }, 'phaser-editor')
      : null

  var _pendingRecordingResume = false

  function startGameplayRecording() {
    _pendingRecordingResume = false
    if (_gameplayRecorder) _gameplayRecorder.start()
  }

  function pauseGameplayRecording() {
    _pendingRecordingResume = false
    if (_gameplayRecorder) _gameplayRecorder.pause()
  }

  function resumeGameplayRecording() {
    _pendingRecordingResume = false
    if (_gameplayRecorder) _gameplayRecorder.resume()
  }

  function stopGameplayRecording() {
    _pendingRecordingResume = false
    if (_gameplayRecorder) _gameplayRecorder.stop()
  }

  // Mount the interaction blocker immediately on script load when starting in
  // edit mode (inside the editor iframe), so HTML/CSS/JS overlays are blocked
  // even before the Phaser game is created or renders its first frame.
  if (!window.__pillowfortWebEditor && !_isPlaying && _interactionBlocker) {
    _interactionBlocker.ensure()
  }

  window.addEventListener(
    'playground-web-editor-adapter-claimed',
    function (e) {
      if (e && e.detail && e.detail.adapter === 'phaser') {
        if (!_isPlaying && _interactionBlocker) {
          _interactionBlocker.ensure()
        }
        if (e.detail.wasRecording) {
          var game = getGameInstance()
          if (game && game.canvas) {
            startGameplayRecording()
          } else {
            _pendingRecordingResume = true
          }
        }
      }
    }
  )

  window.addEventListener('playground-first-render', function () {
    if (!isPhaserAdapterActive()) return
    if (
      _isMuted ||
      (window.__pillowfortWebEditor &&
        window.__pillowfortWebEditor.getIsMuted())
    ) {
      _isMuted = true
      var game = getGameInstance()
      if (game && game.sound) {
        game.sound.mute = true
      }
    }
    if (_pendingRecordingResume) {
      startGameplayRecording()
    }
    if (!_isPlaying) {
      enableEditorMode()
    }
  })

  // ── Read-only entity selection adapter (Phaser) ────────────────
  const _phaserEntityIds = typeof WeakMap !== 'undefined' ? new WeakMap() : null
  let _nextPhaserEntitySeq = 1
  const SKIPPED_PHASER_TYPES = new Set([
    'Zone',
    'TilemapLayer',
    'StaticTilemapLayer',
    'DynamicTilemapLayer',
    'ParticleEmitter',
    'ParticleEmitterManager',
    'Light',
    'Shader',
  ])

  function getPhaserEntityId(sceneKey, obj) {
    if (!_phaserEntityIds)
      return 'phaser:' + sceneKey + ':' + _nextPhaserEntitySeq++
    let id = _phaserEntityIds.get(obj)
    if (!id) {
      id = 'phaser:' + sceneKey + ':' + _nextPhaserEntitySeq++
      _phaserEntityIds.set(obj, id)
    }
    return id
  }

  function getPhaserProjectionContext(scene) {
    const game = getGameInstance()
    const canvas = game?.canvas
    const camera = scene?.cameras?.main
    if (!canvas || !camera) return null
    const rect = canvas.getBoundingClientRect()
    if (!rect || rect.width <= 0 || rect.height <= 0) return null
    const gameW =
      (game.scale && game.scale.width) || camera.width || canvas.width
    const gameH =
      (game.scale && game.scale.height) || camera.height || canvas.height
    if (!gameW || !gameH) return null
    return {camera, rect, gameW, gameH}
  }

  function projectPhaserPoint(wx, wy, sfx, sfy, ctx) {
    const {camera, rect, gameW, gameH} = ctx
    const ox = typeof camera.originX === 'number' ? camera.originX : 0.5
    const oy = typeof camera.originY === 'number' ? camera.originY : 0.5
    const cx = camera.width * ox
    const cy = camera.height * oy
    let dx = wx - (camera.scrollX || 0) * sfx - cx
    let dy = wy - (camera.scrollY || 0) * sfy - cy
    const rot = camera.rotation || 0
    if (rot !== 0) {
      const cos = Math.cos(rot)
      const sin = Math.sin(rot)
      const rx = dx * cos - dy * sin
      const ry = dx * sin + dy * cos
      dx = rx
      dy = ry
    }
    const zoom = camera.zoom || 1
    const sx = (camera.x || 0) + cx + dx * zoom
    const sy = (camera.y || 0) + cy + dy * zoom
    return {
      x: rect.left + sx * (rect.width / gameW),
      y: rect.top + sy * (rect.height / gameH),
    }
  }

  function unprojectPhaserPoint(clientX, clientY, ctx) {
    const {camera, rect, gameW, gameH} = ctx
    const ox = typeof camera.originX === 'number' ? camera.originX : 0.5
    const oy = typeof camera.originY === 'number' ? camera.originY : 0.5
    const cx = camera.width * ox
    const cy = camera.height * oy
    const zoom = camera.zoom || 1
    const sx = (clientX - rect.left) * (gameW / rect.width)
    const sy = (clientY - rect.top) * (gameH / rect.height)
    let dx = (sx - (camera.x || 0) - cx) / zoom
    let dy = (sy - (camera.y || 0) - cy) / zoom
    const rot = camera.rotation || 0
    if (rot !== 0) {
      const cos = Math.cos(-rot)
      const sin = Math.sin(-rot)
      const rx = dx * cos - dy * sin
      const ry = dx * sin + dy * cos
      dx = rx
      dy = ry
    }
    return {
      x: dx + cx + (camera.scrollX || 0),
      y: dy + cy + (camera.scrollY || 0),
    }
  }

  function getPhaserWorldBounds(obj) {
    if (typeof obj.getBounds === 'function') {
      try {
        const b = obj.getBounds()
        if (
          b &&
          Number.isFinite(b.x) &&
          Number.isFinite(b.y) &&
          Number.isFinite(b.width) &&
          Number.isFinite(b.height) &&
          b.width > 0 &&
          b.height > 0
        ) {
          return b
        }
      } catch (_err) {
        // Fall back to transform dimensions below.
      }
    }
    if (typeof obj.x === 'number' && typeof obj.y === 'number') {
      const w =
        typeof obj.displayWidth === 'number'
          ? Math.abs(obj.displayWidth)
          : typeof obj.width === 'number'
          ? Math.abs(obj.width * (obj.scaleX ?? 1))
          : 0
      const h =
        typeof obj.displayHeight === 'number'
          ? Math.abs(obj.displayHeight)
          : typeof obj.height === 'number'
          ? Math.abs(obj.height * (obj.scaleY ?? 1))
          : 0
      if (w > 0 && h > 0) {
        const ox = typeof obj.originX === 'number' ? obj.originX : 0.5
        const oy = typeof obj.originY === 'number' ? obj.originY : 0.5
        return {x: obj.x - w * ox, y: obj.y - h * oy, width: w, height: h}
      }
    }
    return null
  }

  function projectPhaserObjectBounds(obj, ctx) {
    const wb = getPhaserWorldBounds(obj)
    if (!wb) return null
    const sfx = typeof obj.scrollFactorX === 'number' ? obj.scrollFactorX : 1
    const sfy = typeof obj.scrollFactorY === 'number' ? obj.scrollFactorY : 1
    const corners = [
      projectPhaserPoint(wb.x, wb.y, sfx, sfy, ctx),
      projectPhaserPoint(wb.x + wb.width, wb.y, sfx, sfy, ctx),
      projectPhaserPoint(wb.x, wb.y + wb.height, sfx, sfy, ctx),
      projectPhaserPoint(wb.x + wb.width, wb.y + wb.height, sfx, sfy, ctx),
    ]
    let minX = Infinity
    let minY = Infinity
    let maxX = -Infinity
    let maxY = -Infinity
    for (const c of corners) {
      if (!Number.isFinite(c.x) || !Number.isFinite(c.y)) return null
      if (c.x < minX) minX = c.x
      if (c.y < minY) minY = c.y
      if (c.x > maxX) maxX = c.x
      if (c.y > maxY) maxY = c.y
    }
    if (maxX <= minX || maxY <= minY) return null
    return {x: minX, y: minY, width: maxX - minX, height: maxY - minY}
  }

  function getPhaserAssetKey(obj) {
    const key = obj?.texture?.key
    if (typeof key === 'string' && key && !key.startsWith('__')) {
      return key
    }
    return undefined
  }

  function getPhaserHierarchyPath(sceneKey, obj) {
    const parts = []
    let cur = obj
    let depth = 0
    while (cur && depth < 5) {
      const part =
        (typeof cur.name === 'string' && cur.name.trim()) ||
        getPhaserAssetKey(cur) ||
        cur.type ||
        'GameObject'
      parts.unshift(part.slice(0, 40))
      cur = cur.parentContainer || null
      depth += 1
    }
    parts.unshift(sceneKey)
    return parts.join('/')
  }

  function getPhaserSceneKey(scene) {
    return scene?.sys?.settings?.key || 'Scene'
  }

  function getPhaserObjectTransform(obj) {
    let x = typeof obj.x === 'number' ? obj.x : 0
    let y = typeof obj.y === 'number' ? obj.y : 0
    if (typeof obj.getWorldTransformMatrix === 'function') {
      try {
        const m = obj.getWorldTransformMatrix()
        if (m && Number.isFinite(m.tx) && Number.isFinite(m.ty)) {
          x = m.tx
          y = m.ty
        }
      } catch (_err) {
        // Keep local x/y.
      }
    }
    const rotation =
      typeof obj.rotation === 'number' && Number.isFinite(obj.rotation)
        ? {x: 0, y: 0, z: obj.rotation}
        : undefined
    const scale =
      typeof obj.scaleX === 'number' &&
      typeof obj.scaleY === 'number' &&
      Number.isFinite(obj.scaleX) &&
      Number.isFinite(obj.scaleY)
        ? {x: obj.scaleX, y: obj.scaleY, z: 1}
        : undefined
    return {
      position: Number.isFinite(x) && Number.isFinite(y) ? {x, y} : undefined,
      rotation,
      scale,
    }
  }

  function derivePhaserName(obj, helpers) {
    const candidates = [
      obj.name,
      typeof obj.getData === 'function' ? obj.getData('label') : undefined,
      typeof obj.getData === 'function' ? obj.getData('name') : undefined,
      typeof obj.getData === 'function' ? obj.getData('kind') : undefined,
      getPhaserAssetKey(obj),
    ]
    for (const c of candidates) {
      if (typeof c === 'string' && helpers.isMeaningfulName(c)) {
        return helpers.humanizeName(c)
      }
    }
    if (
      (obj.type === 'Text' || obj.type === 'BitmapText') &&
      typeof obj.text === 'string'
    ) {
      const snippet = obj.text.replace(/\s+/g, ' ').trim().slice(0, 24)
      if (helpers.isMeaningfulName(snippet)) {
        return {label: helpers.humanizeName(snippet).label, kind: undefined}
      }
      return {label: 'Text', kind: undefined}
    }
    return {label: 'Object', kind: undefined}
  }

  if (window.__pillowfortWebEditor?.setSelectionAdapter) {
    window.__pillowfortWebEditor.setSelectionAdapter('phaser', {
      defaultDragPlane: 'xy',
      getCanvas: () => getGameInstance()?.canvas || null,
      getCameraPose: () => {
        const cam = getActiveCamera()
        if (!cam) return null
        return {
          kind: '2d',
          zoom: Math.round((cam.zoom || 1) * 1000) / 1000,
          scrollX: Math.round((cam.scrollX || 0) * 100) / 100,
          scrollY: Math.round((cam.scrollY || 0) * 100) / 100,
        }
      },
      resolveTarget: target => {
        if (!target || typeof target !== 'object' || target.nodeType === 1) {
          return null
        }
        if (
          target.visible === false ||
          (typeof target.alpha === 'number' && target.alpha <= 0.01) ||
          target.renderFlags === 0 ||
          ('scene' in target && !target.scene)
        ) {
          return null
        }
        let parent = target.parentContainer || null
        let parentDepth = 0
        while (parent && parentDepth < 16) {
          if (
            parent.visible === false ||
            (typeof parent.alpha === 'number' && parent.alpha <= 0.01) ||
            parent.renderFlags === 0 ||
            ('scene' in parent && !parent.scene)
          ) {
            return null
          }
          parent = parent.parentContainer || null
          parentDepth += 1
        }
        const scene = target.scene || findActiveScene()
        if (!scene) return null
        if (scene.sys) {
          if (
            typeof scene.sys.isActive === 'function' &&
            !scene.sys.isActive() &&
            !isScenePausedByEditor(scene)
          ) {
            return null
          }
          if (
            typeof scene.sys.isVisible === 'function' &&
            !scene.sys.isVisible()
          ) {
            return null
          }
        }
        const ctx = getPhaserProjectionContext(scene)
        if (!ctx) return null
        const bounds = projectPhaserObjectBounds(target, ctx)
        if (!bounds) return null
        const sceneKey = getPhaserSceneKey(scene)
        const xform = getPhaserObjectTransform(target)
        return {
          bounds,
          position: xform.position,
          rotation: xform.rotation,
          scale: xform.scale,
          scene: sceneKey,
          hierarchyPath: getPhaserHierarchyPath(sceneKey, target),
          engineType: target.type
            ? 'Phaser.' + target.type
            : 'Phaser.GameObject',
          assetPath: getPhaserAssetKey(target),
          depth: typeof target.depth === 'number' ? target.depth : 0,
        }
      },
      collectEntities: excludedTargets => {
        const game = getGameInstance()
        const helpers = getEntityPicker()?.helpers
        if (!game?.scene || !helpers) return []
        const scenes = game.scene.getScenes(false)
        const results = []
        let drawSeq = 0

        const visit = (obj, sceneKey, ctx, sceneIdx) => {
          if (!obj || excludedTargets.has(obj)) return
          if (obj.visible === false) return
          if (typeof obj.alpha === 'number' && obj.alpha <= 0.01) return
          if (obj.renderFlags === 0) return
          const type = obj.type || ''
          if (SKIPPED_PHASER_TYPES.has(type)) return

          const rawName = obj.name || getPhaserAssetKey(obj) || ''
          if (helpers.isTriggerName(rawName) && (obj.alpha ?? 1) < 0.25) return

          if (type === 'Layer' && Array.isArray(obj.list)) {
            for (const child of obj.list) visit(child, sceneKey, ctx, sceneIdx)
            return
          }

          if (type === 'Container' && Array.isArray(obj.list)) {
            const isNamedEntity =
              helpers.isMeaningfulName(obj.name) &&
              !helpers.isBucketName(obj.name)
            if (!isNamedEntity) {
              for (const child of obj.list) {
                visit(child, sceneKey, ctx, sceneIdx)
              }
              return
            }
          }

          const bounds = projectPhaserObjectBounds(obj, ctx)
          if (!bounds) return

          const zoom = ctx.camera.zoom || 1
          const canvasArea = ctx.rect.width * ctx.rect.height
          const normW = bounds.width / Math.max(1, zoom)
          const normH = bounds.height / Math.max(1, zoom)
          const normArea = normW * normH
          const isFullBackdrop =
            (normW >= ctx.rect.width * 0.88 &&
              normH >= ctx.rect.height * 0.88) ||
            normArea >= canvasArea * 0.78 ||
            ((helpers.isBackdropName(rawName) || type === 'TileSprite') &&
              normArea >= canvasArea * 0.45)

          if (isFullBackdrop) {
            if (type === 'Container' && Array.isArray(obj.list)) {
              for (const child of obj.list) {
                visit(child, sceneKey, ctx, sceneIdx)
              }
            }
            return
          }

          // Skip tiny particles/noise (keep off-screen entities if reasonably sized).
          if (
            (bounds.width < 8 && bounds.height < 8) ||
            bounds.width < 4 ||
            bounds.height < 4
          ) {
            return
          }

          const named = derivePhaserName(obj, helpers)
          const explicitKind =
            typeof obj.getData === 'function' ? obj.getData('kind') : undefined
          const xform = getPhaserObjectTransform(obj)
          drawSeq += 1
          results.push({
            id: getPhaserEntityId(sceneKey, obj),
            label: named.label,
            kind: typeof explicitKind === 'string' ? explicitKind : named.kind,
            bounds,
            scene: sceneKey,
            hierarchyPath: getPhaserHierarchyPath(sceneKey, obj),
            engineType: type ? 'Phaser.' + type : 'Phaser.GameObject',
            position: xform.position,
            rotation: xform.rotation,
            scale: xform.scale,
            assetPath: getPhaserAssetKey(obj),
            _target: obj,
            _depth: sceneIdx * 100000 + drawSeq,
          })
        }

        for (let s = 0; s < scenes.length; s++) {
          const scene = scenes[s]
          if (!scene?.sys) continue
          if (!scene.sys.isActive() && !isScenePausedByEditor(scene)) continue
          if (
            typeof scene.sys.isVisible === 'function' &&
            !scene.sys.isVisible()
          ) {
            continue
          }
          const ctx = getPhaserProjectionContext(scene)
          if (!ctx) continue
          const sceneKey = getPhaserSceneKey(scene)
          const list = scene.children?.list
          if (!Array.isArray(list)) continue
          for (const obj of list) {
            visit(obj, sceneKey, ctx, s)
          }
        }
        return results
      },
      screenToWorld: (clientX, clientY) => {
        const ctx = getPhaserProjectionContext(findActiveScene())
        if (!ctx) return null
        return unprojectPhaserPoint(clientX, clientY, ctx)
      },
      worldToScreen: pos => {
        const ctx = getPhaserProjectionContext(findActiveScene())
        if (!ctx || !pos) return null
        return projectPhaserPoint(pos.x, pos.y, 1, 1, ctx)
      },
      focusTarget: (target, resolved) => {
        const scene = findActiveScene()
        const ctx = getPhaserProjectionContext(scene)
        if (!ctx) return false
        const pos = resolved?.position || target?.worldPosition
        if (pos && Number.isFinite(pos.x) && Number.isFinite(pos.y)) {
          ctx.camera.scrollX = pos.x - ctx.camera.width / 2
          ctx.camera.scrollY = pos.y - ctx.camera.height / 2
          clampCamera(ctx.camera)
          notifyPhaserCameraChanged()
          return true
        }
        const b = resolved?.bounds || target?.bounds
        if (b) {
          const world = unprojectPhaserPoint(
            b.x + b.width / 2,
            b.y + b.height / 2,
            ctx
          )
          ctx.camera.scrollX = world.x - ctx.camera.width / 2
          ctx.camera.scrollY = world.y - ctx.camera.height / 2
          clampCamera(ctx.camera)
          notifyPhaserCameraChanged()
          return true
        }
        return false
      },
    })
  }

  // Pause and prepare any scene that starts later while already in edit mode
  // (e.g. a BootScene that asynchronously calls this.scene.start('MainScene')).
  window.addEventListener('playground-scene-running', function (e) {
    if (!isPhaserAdapterActive() || _isPlaying) return
    var gameInstance = getGameInstance()
    if (!gameInstance) return
    var scene = e && e.detail && e.detail.scene
    if (scene) {
      pauseSceneForEditor(scene)
    }
    if (gameInstance.sound) {
      gameInstance.sound.pauseAll()
    }
    if (!_canvasListenerBound) {
      enableEditorMode()
    } else {
      prepareActiveSceneCamera()
      scheduleCanvasRectNotify()
    }
  })
})()

/**
 * Pillowfort Editor hooks — Three.js Edition
 *
 * Hooks that enables the Pillowfort visual editor to interact with a
 * Three.js game.
 *
 * This file must be included in every Three.js Pillowfort project via a
 * <\u0073cript> tag in index.html BEFORE any game scripts that reference these
 * hooks.
 *
 * Mirrors the functionality of phaser-editor.js but adapted for Three.js:
 * 1. Intercepts the Three.js renderer/scene/camera to track the game instance.
 * 2. Detects the first render and dispatches 'playground-first-render'.
 * 3. Provides edit mode with camera orbit/pan/zoom and game-loop pausing.
 * 4. Communicates zoom changes back to the parent React app.
 */

/* ═══════════════════════════════════════════════════════════════════════
 * Three.js Renderer Tracking
 *
 * Uses Three.js's devtools hook: when window.__THREE_DEVTOOLS__ exists before
 * Three.js runs, every WebGLRenderer dispatches an 'observe' event with
 * itself as the detail. This works for the classic global build and for
 * ES module builds alike. For each renderer:
 * 1. Store references to the renderer, scene, and camera in
 *    window._playgroundGameInstance, window._playgroundScene,
 *    window._playgroundCamera.
 * 2. Detect the first render call and dispatch 'playground-first-render'.
 * ═══════════════════════════════════════════════════════════════════════ */

;(function () {
  'use strict'

  if (
    window.__pillowfortWebEditor &&
    typeof window.__pillowfortWebEditor.registerAdapter === 'function' &&
    !window.__pillowfortWebEditor.registerAdapter('threejs')
  ) {
    return
  }

  function trackRenderer(renderer) {
    window._playgroundGameInstance = renderer
    if (window.__pillowfortWebEditor) {
      window.__pillowfortWebEditor.claimAdapter('threejs')
    }

    // Wrap renderer.render() on the instance to capture scene/camera and
    // detect the first frame (Three.js defines render on the instance, not prototype).
    var origRender = renderer.render
    renderer.render = function (scene, camera) {
      if (isEnvironmentMapRender(this)) {
        return origRender.apply(this, arguments)
      }
      if (scene && !window._playgroundScene) {
        window._playgroundScene = scene
      }
      if (camera && !window._playgroundCamera) {
        console.log(
          '[threejs-editor] camera:',
          camera.position,
          camera.quaternion,
          camera.zoom
        )
        window._playgroundCamera = camera
      }

      if (!window._playgroundFirstRenderFired) {
        window._playgroundFirstRenderFired = true
        window.dispatchEvent(new CustomEvent('playground-first-render'))
      }

      return origRender.apply(this, arguments)
    }
  }

  // PMREMGenerator (e.g. RoomEnvironment) and CubeCamera render helper scenes
  // into cube targets, often before the game's first frame. Those aren't the
  // game's scene or camera.
  var CUBE_UV_REFLECTION_MAPPING = 306 // THREE.CubeUVReflectionMapping
  function isEnvironmentMapRender(renderer) {
    var target = renderer.getRenderTarget()
    return (
      !!target &&
      (target.isWebGLCubeRenderTarget ||
        (!!target.texture &&
          target.texture.mapping === CUBE_UV_REFLECTION_MAPPING))
    )
  }

  // The Three.js DevTools extension may have defined the hook already.
  var devtools = window.__THREE_DEVTOOLS__
  if (!devtools) {
    devtools = window.__THREE_DEVTOOLS__ = new EventTarget()
  }
  devtools.addEventListener('observe', function (e) {
    if (e.detail && e.detail.isWebGLRenderer) {
      trackRenderer(e.detail)
    }
  })
})()

/* ═══════════════════════════════════════════════════════════════════════
 * Pillowfort Editor Bridge (Three.js)
 *
 * Enables edit mode. The parent React app sends
 *   { type: 'playground-set-mode', isPlaying: boolean }.
 *
 * Edit mode:
 *   - Pauses the game's requestAnimationFrame loop
 *   - Camera navigation via shared `editor-camera-input.js`:
 *     orbit (LMB / 1-finger touch), pan (MMB / Space+LMB / trackpad 2-finger
 *     swipe / 2-finger touch drag; Alt = ground XZ), dolly (wheel / pinch /
 *     Shift +/-), reset (Shift+0), and flythrough (RMB hold or Shift+F +
 *     WASDQE + Shift fast + wheel flight speed)
 *   - Syncs zoom level back to the parent
 *
 * Play mode:
 *   - Resumes the game loop
 *   - Disables editor camera controls
 * ═══════════════════════════════════════════════════════════════════════ */
