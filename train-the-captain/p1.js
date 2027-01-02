()

/**
 * Shared gameplay canvas video recorder for sandboxed game iframes.
 *
 * Exposes `window.__createPlaygroundGameplayRecorder(getCanvasFn, logPrefix)`
 * so both `phaser-editor.js` and `threejs-editor.js` can share the 10-second
 * segment rotation, pause/resume timer handling, and base64 postMessage
 * reporting without duplicating MediaRecorder state machines.
 *
 * Pausing and stopping both finalize the in-progress segment so the partial
 * clip is posted to the parent right away instead of being held in a paused
 * MediaRecorder (and lost if the session ends before the recorder resumes).
 * Resuming starts a fresh segment with the next chunk index.
 */
;(function () {
  // Segments smaller than this cannot contain any video frames (a WebM header
  // alone is ~100 bytes; a 1s 64x64 VP8 clip is ~4.6KB), e.g. when a recorder
  // is stopped right after it starts. They are not posted to the parent. The
  // backend still validates every clip; this only avoids useless uploads.
  var MIN_SEGMENT_BYTES = 1024

  window.__createPlaygroundGameplayRecorder = function (
    getCanvasFn,
    logPrefix
  ) {
    var _isRecordingGameplay = false
    var _activeMediaRecorder = null
    var _recordingSegmentTimer = null
    var _recordingChunkIndex = 0
    var _recordingStream = null

    function releaseStream() {
      var stream = _recordingStream
      _recordingStream = null
      if (stream && typeof stream.getTracks === 'function') {
        var tracks = stream.getTracks()
        for (var i = 0; i < tracks.length; i++) {
          try {
            tracks[i].stop()
          } catch (_err) {
            // Ignore track stop errors during teardown.
          }
        }
      }
    }

    function startSegmentRecorder() {
      if (!_isRecordingGameplay || !_recordingStream) return
      var stream = _recordingStream
      var currentIdx = _recordingChunkIndex++
      var options = {videoBitsPerSecond: 400000}
      if (
        typeof MediaRecorder !== 'undefined' &&
        MediaRecorder.isTypeSupported &&
        MediaRecorder.isTypeSupported('video/webm;codecs=vp8')
      ) {
        options.mimeType = 'video/webm;codecs=vp8'
      }
      var chunks = []
      try {
        var recorder = new MediaRecorder(stream, options)
        _activeMediaRecorder = recorder
        recorder.ondataavailable = function (ev) {
          if (ev.data && ev.data.size > 0) {
            chunks.push(ev.data)
          }
        }
        recorder.onstop = function () {
          var blob =
            chunks.length > 0 ? new Blob(chunks, {type: 'video/webm'}) : null
          if (blob && blob.size < MIN_SEGMENT_BYTES) {
            console.debug(
              '[' +
                logPrefix +
                '] Skipping gameplay segment ' +
                currentIdx +
                ' with no frames (' +
                blob.size +
                ' bytes)'
            )
          } else if (blob) {
            var reader = new FileReader()
            reader.onloadend = function () {
              var base64data = reader.result
              if (typeof base64data === 'string') {
                var base64 = base64data.split(',')[1] || base64data
                window.parent.postMessage(
                  {
                    type: 'playground-video-chunk',
                    chunkIndex: currentIdx,
                    videoDataBase64: base64,
                    mimeType: 'video/webm',
                  },
                  '*'
                )
              }
            }
            reader.readAsDataURL(blob)
          }
          // Only roll over to a new segment when this recorder ended due to the
          // 10s segment timer. pause()/stop() detach the active recorder before
          // stopping it, so a finalized segment never spawns a new one.
          if (_isRecordingGameplay && _activeMediaRecorder === recorder) {
            _activeMediaRecorder = null
            startSegmentRecorder()
          } else if (!_activeMediaRecorder && _recordingStream === stream) {
            // Release the captureStream GPU surface once the finalized segment
            // has flushed (both on pause and on stop) so idle/restarting frames
            // don't hold live MediaStreamTracks against a WebGL canvas.
            releaseStream()
          }
        }
        recorder.start()
        _recordingSegmentTimer = setTimeout(function () {
          if (recorder.state === 'recording') {
            recorder.stop()
          }
        }, 10000)
      } catch (err) {
        console.warn('[' + logPrefix + '] Segment MediaRecorder failed:', err)
        _isRecordingGameplay = false
        releaseStream()
      }
    }

    function start() {
      if (_isRecordingGameplay && _recordingStream) return
      var canvas =
        (typeof getCanvasFn === 'function' && getCanvasFn()) ||
        document.querySelector('canvas')
      if (!canvas || typeof canvas.captureStream !== 'function') {
        return
      }
      releaseStream()
      try {
        _recordingStream = canvas.captureStream(12)
        _isRecordingGameplay = true
        // Chunk indices keep increasing across stop/start so a session never
        // gets two segments with the same index (the backend overwrites them).
        startSegmentRecorder()
      } catch (err) {
        console.warn(
          '[' + logPrefix + '] Failed to start gameplay recording:',
          err
        )
        releaseStream()
      }
    }

    // Detaches and stops the active segment recorder (whether recording or
    // paused) so its onstop handler posts the partial segment to the parent.
    function finalizeActiveSegment() {
      if (_recordingSegmentTimer) {
        clearTimeout(_recordingSegmentTimer)
        _recordingSegmentTimer = null
      }
      var recorder = _activeMediaRecorder
      _activeMediaRecorder = null
      if (recorder && recorder.state !== 'inactive') {
        try {
          recorder.stop()
          return true
        } catch (err) {
          // Ignore stop errors
        }
      }
      return false
    }

    function pause() {
      if (!_isRecordingGameplay) return
      if (!finalizeActiveSegment()) {
        releaseStream()
      }
    }

    function resume() {
      if (!_isRecordingGameplay || !_recordingStream) {
        _isRecordingGameplay = false
        start()
        return
      }
      if (!_activeMediaRecorder) {
        startSegmentRecorder()
      }
    }

    function stop() {
      _isRecordingGameplay = false
      if (!finalizeActiveSegment()) {
        releaseStream()
      }
    }

    // Immediate synchronous teardown used before iframe navigation/unload so
    // MediaStreamTracks are always stopped before the WebGL context is torn down.
    function teardown() {
      _isRecordingGameplay = false
      finalizeActiveSegment()
      releaseStream()
    }

    window.addEventListener('pagehide', teardown)
    window.addEventListener('beforeunload', teardown)

    var api = {
      start: start,
      pause: pause,
      resume: resume,
      stop: stop,
      teardown: teardown,
    }
    window._playgroundGameplayRecorders =
      window._playgroundGameplayRecorders || []
    window._playgroundGameplayRecorders.push(api)
    return api
  }
})()

/**
 * Pillowfort Unified Web Editor Core (`web-editor.js`)
 *
 * Single universal editor bridge injected into every Web game regardless of
 * engine or library (Phaser, Three.js, PixiJS 8, Kaplay, or raw Canvas2D/WebGL).
 *
 * Responsibilities:
 *  1. Coordinates engine-specific adapters (`phaser`, `threejs`) via
 *     `window.__pillowfortWebEditor` so only the active adapter handles
 *     messages, screenshots, recording, and first-render events.
 *  2. Reports the live editor camera kind (`'2d'` or `'3d'`) back to the
 *     parent via `playground-camera-kind-changed` when an adapter claims or
 *     generic canvas renders.
 *  3. Provides a built-in Generic Canvas fallback for PixiJS 8, Kaplay, and
 *     raw Canvas2D/WebGL games (rAF pause/resume/cancel, first-render
 *     detection, audio muting, screenshots, and gameplay recording).
 */
;(function () {
  'use strict'

  if (window.__pillowfortWebEditor) return

  var _activeAdapter = null // 'phaser' | 'threejs' | null (generic)
  var _registeredAdapters = {}
  var _isPlaying = false
  var _isMuted = false
  var _isRecording = false
  var _genericEditorEnabled = false
  var _genericFirstRenderFired = false
  var _genericFrameCount = 0
  var _heldRafCallbacks = new Map()
  var _nextHeldRafId = 2000000
  var _tornDown = false
  var _entityPicker = null
  var _audioSilenceController =
    typeof window.__createPlaygroundAudioSilenceController === 'function'
      ? window.__createPlaygroundAudioSilenceController()
      : null

  function isAudioSilenced() {
    return _audioSilenceController
      ? _audioSilenceController.isSilenced()
      : false
  }

  function setEditorAudioSuspended(suspended) {
    if (_audioSilenceController) {
      _audioSilenceController.setEditorAudioSuspended(suspended)
    }
  }

  // Generic 2D viewport pan/zoom state (CSS transform on primary canvas).
  var MIN_GENERIC_ZOOM = 0.25
  var MAX_GENERIC_ZOOM = 3.0
  var _genericZoom = 1
  var _genericPanX = 0
  var _genericPanY = 0
  var _genericTransformedCanvas = null
  var _genericOrigTransform = ''
  var _genericOrigTransformOrigin = ''
  var _genericViewportListenersBound = false
  var _lastGenericCanvasRectKey = null

  // Track every WebGL/WebGL2 context created in this iframe so we can release
  // GPU resources cleanly on teardown/restart before the browser unloads the
  // document. Also preserve the drawing buffer for generic WebGL games
  // (PixiJS 8, Kaplay, raw WebGL) so async editor screenshots capture the last
  // rendered frame instead of a cleared transparent buffer.
  window._playgroundTrackedWebglContexts =
    window._playgroundTrackedWebglContexts || []
  if (
    !window._playgroundWebglPreserveHooked &&
    typeof HTMLCanvasElement !== 'undefined' &&
    HTMLCanvasElement.prototype &&
    typeof HTMLCanvasElement.prototype.getContext === 'function'
  ) {
    window._playgroundWebglPreserveHooked = true
    var _origGetContext = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (type, attrs) {
      var isWebgl =
        type === 'webgl' || type === 'webgl2' || type === 'experimental-webgl'
      var isThreeJs =
        typeof window.__THREE__ !== 'undefined' ||
        typeof window.THREE !== 'undefined'
      var forcedPreserve = isWebgl && _activeAdapter === null && !isThreeJs
      var ctx
      if (forcedPreserve) {
        var nextAttrs = Object.assign({}, attrs || {}, {
          preserveDrawingBuffer: true,
        })
        ctx = _origGetContext.call(this, type, nextAttrs)
      } else {
        ctx = _origGetContext.apply(this, arguments)
      }
      if (isWebgl && !ctx) {
        if (forcedPreserve) {
          ctx = _origGetContext.apply(this, arguments)
        }
        if (!ctx) {
          var needsRelaxed =
            !attrs ||
            attrs.antialias !== false ||
            Boolean(attrs.preserveDrawingBuffer) ||
            Boolean(attrs.failIfMajorPerformanceCaveat)
          if (needsRelaxed) {
            var relaxedAttrs = Object.assign({}, attrs || {}, {
              antialias: false,
              preserveDrawingBuffer: false,
              failIfMajorPerformanceCaveat: false,
            })
            ctx = _origGetContext.call(this, type, relaxedAttrs)
          }
        }
      }
      if (
        isWebgl &&
        ctx &&
        window._playgroundTrackedWebglContexts.indexOf(ctx) === -1
      ) {
        window._playgroundTrackedWebglContexts.push(ctx)
      }
      return ctx
    }
  }

  function postCameraKind(kind) {
    try {
      window.parent.postMessage(
        {type: 'playground-camera-kind-changed', kind: kind},
        '*'
      )
    } catch (_err) {
      // Ignore cross-origin or detached iframe errors.
    }
  }

  // Wrap rAF/cAF once so Generic Canvas / PixiJS / Kaplay games can pause,
  // resume, cancel, and detect first render cleanly. Once an engine-specific
  // adapter claims control, this becomes a pure pass-through.
  var _origRaf = window.requestAnimationFrame
    ? window.requestAnimationFrame.bind(window)
    : null
  var _origCaf = window.cancelAnimationFrame
    ? window.cancelAnimationFrame.bind(window)
    : null

  function flushHeldRafCallbacks() {
    if (!_origRaf || _heldRafCallbacks.size === 0) return
    var batch = Array.from(_heldRafCallbacks.values())
    _heldRafCallbacks.clear()
    for (var i = 0; i < batch.length; i++) {
      _origRaf(batch[i])
    }
  }

  if (_origRaf) {
    window.requestAnimationFrame = function (cb) {
      if (_tornDown) return 0
      if (_activeAdapter !== null) {
        return _origRaf(cb)
      }
      if (!_isPlaying && _genericEditorEnabled) {
        var fakeId = ++_nextHeldRafId
        _heldRafCallbacks.set(fakeId, cb)
        return fakeId
      }
      return _origRaf(function (ts) {
        if (_tornDown) return
        try {
          cb(ts)
        } finally {
          if (
            _activeAdapter === null &&
            !_genericFirstRenderFired &&
            !window._playgroundFirstRenderFired
          ) {
            var canvas = findPrimaryCanvas()
            if (canvas && canvas.width > 0 && canvas.height > 0) {
              _genericFrameCount += 1
              if (_genericFrameCount >= 2) {
                _genericFirstRenderFired = true
                window.dispatchEvent(new CustomEvent('playground-first-render'))
              }
            }
          }
        }
      })
    }
  }

  if (_origCaf) {
    window.cancelAnimationFrame = function (id) {
      if (_heldRafCallbacks.has(id)) {
        _heldRafCallbacks.delete(id)
        return
      }
      return _origCaf(id)
    }
  }

  function findPrimaryCanvas() {
    var canvases = document.querySelectorAll('canvas')
    var best = null
    var bestArea = 0
    for (var i = 0; i < canvases.length; i++) {
      var c = canvases[i]
      var r = c.getBoundingClientRect()
      var area = r.width * r.height
      if (area > bestArea) {
        bestArea = area
        best = c
      }
    }
    return best
  }

  var _interactionBlocker =
    typeof window.__createPlaygroundInteractionBlocker === 'function'
      ? window.__createPlaygroundInteractionBlocker(
          findPrimaryCanvas,
          function () {
            return _isPlaying || _activeAdapter !== null
          }
        )
      : null

  var _gameplayRecorder =
    typeof window.__createPlaygroundGameplayRecorder === 'function'
      ? window.__createPlaygroundGameplayRecorder(
          findPrimaryCanvas,
          'web-editor'
        )
      : null

  function clampGenericZoom(z) {
    const num = Number(z)
    return Number.isNaN(num)
      ? 1
      : Math.max(MIN_GENERIC_ZOOM, Math.min(MAX_GENERIC_ZOOM, num))
  }

  function setGenericCursor(cursor) {
    const canvas = findPrimaryCanvas()
    if (canvas) canvas.style.cursor = cursor
    _interactionBlocker?.setCursor(cursor)
  }

  // Zoom stays unrounded internally so pinch and wheel steps accumulate
  // smoothly; the editor UI only needs two decimals.
  function notifyGenericZoomChanged(zoom) {
    try {
      window.parent.postMessage(
        {type: 'playground-zoom-changed', zoom: Math.round(zoom * 100) / 100},
        '*'
      )
    } catch (_err) {
      // Ignore detached iframe errors.
    }
  }

  function notifyGenericCanvasRect(force) {
    if (_activeAdapter !== null || _isPlaying) return
    var canvas = findPrimaryCanvas()
    if (!canvas) return
    var r = canvas.getBoundingClientRect()
    if (r.width <= 0 || r.height <= 0) return
    var rect = {
      x: Math.round(r.left),
      y: Math.round(r.top),
      width: Math.round(r.width),
      height: Math.round(r.height),
    }
    var key = [rect.x, rect.y, rect.width, rect.height].join(',')
    if (!force && key === _lastGenericCanvasRectKey) return
    _lastGenericCanvasRectKey = key
    try {
      window.parent.postMessage(
        {type: 'playground-canvas-rect-changed', rect: rect},
        '*'
      )
    } catch (_err) {
      // Ignore detached iframe errors.
    }
  }

  function restoreGenericCanvasTransform() {
    if (_genericTransformedCanvas) {
      _genericTransformedCanvas.style.transform = _genericOrigTransform
      _genericTransformedCanvas.style.transformOrigin =
        _genericOrigTransformOrigin
      _genericTransformedCanvas = null
      _genericOrigTransform = ''
      _genericOrigTransformOrigin = ''
    }
  }

  function applyGenericViewportTransform() {
    if (_activeAdapter !== null) return
    var canvas = findPrimaryCanvas()
    if (!canvas) return
    if (_genericTransformedCanvas && _genericTransformedCanvas !== canvas) {
      restoreGenericCanvasTransform()
    }
    if (!_genericTransformedCanvas) {
      _genericTransformedCanvas = canvas
      _genericOrigTransform = canvas.style.transform || ''
      _genericOrigTransformOrigin = canvas.style.transformOrigin || ''
    }
    if (_genericZoom === 1 && _genericPanX === 0 && _genericPanY === 0) {
      canvas.style.transform = _genericOrigTransform
      canvas.style.transformOrigin = _genericOrigTransformOrigin
    } else {
      canvas.style.transformOrigin = 'center center'
      canvas.style.transform =
        'translate(' +
        _genericPanX +
        'px, ' +
        _genericPanY +
        'px) scale(' +
        _genericZoom +
        ')'
    }
    notifyGenericCanvasRect(false)
    if (_entityPicker) _entityPicker.notifyCameraChanged()
  }

  function panGeneric(dx, dy) {
    _genericPanX += dx
    _genericPanY += dy
    applyGenericViewportTransform()
  }

  function zoomGenericAt(factor, clientX, clientY) {
    const oldZoom = _genericZoom
    const newZoom = clampGenericZoom(oldZoom * factor)
    if (newZoom === oldZoom) return
    const rect = findPrimaryCanvas()?.getBoundingClientRect()
    if (rect?.width && rect.height) {
      // rect includes the current translate+scale, so this is the cursor's
      // offset from the transformed center in screen pixels.
      const keep = 1 - newZoom / oldZoom
      _genericPanX += (clientX - (rect.left + rect.width / 2)) * keep
      _genericPanY += (clientY - (rect.top + rect.height / 2)) * keep
    }
    _genericZoom = newZoom
    applyGenericViewportTransform()
    notifyGenericZoomChanged(_genericZoom)
  }

  function stepGenericZoom(zoomIn) {
    _genericZoom = clampGenericZoom(
      Math.round((_genericZoom + (zoomIn ? 0.1 : -0.1)) * 10) / 10
    )
    if (_genericEditorEnabled) applyGenericViewportTransform()
    notifyGenericZoomChanged(_genericZoom)
  }

  function resetGenericCamera() {
    _genericZoom = 1
    _genericPanX = 0
    _genericPanY = 0
    if (_genericEditorEnabled) applyGenericViewportTransform()
    notifyGenericZoomChanged(1)
  }

  var _genericCameraInput = window.__createPlaygroundCameraInputController?.({
    getMode: () => '2d',
    isEnabled: () => _activeAdapter === null && _genericEditorEnabled,
    isSelectionEnabled: () => Boolean(_entityPicker?.isActive()),
    onClick: info => _entityPicker?.handleClick(info),
    onHover: (x, y) => _entityPicker?.handleHover(x, y),
    onHoverEnd: () => _entityPicker?.handleHoverEnd(),
    onPan: panGeneric,
    onZoomAt: zoomGenericAt,
    onStepZoom: stepGenericZoom,
    onResetCamera: resetGenericCamera,
    onCursorChange: setGenericCursor,
  })

  function onGenericResize() {
    notifyGenericCanvasRect(false)
    if (_entityPicker) _entityPicker.notifyCameraChanged()
  }

  function bindGenericViewportListeners() {
    if (_genericViewportListenersBound) return
    _genericViewportListenersBound = true
    const canvas = findPrimaryCanvas()
    if (canvas && !canvas.hasAttribute('tabindex')) {
      canvas.setAttribute('tabindex', '0')
      canvas.style.outline = 'none'
    }
    _genericCameraInput?.bind(canvas ?? window)
    window.addEventListener('resize', onGenericResize)
  }

  function unbindGenericViewportListeners() {
    if (!_genericViewportListenersBound) return
    _genericViewportListenersBound = false
    _genericCameraInput?.unbind()
    window.removeEventListener('resize', onGenericResize)
    setGenericCursor('')
  }

  function enableGenericEditorMode() {
    if (_activeAdapter !== null) return
    _genericEditorEnabled = true
    setEditorAudioSuspended(true)
    if (_interactionBlocker) _interactionBlocker.ensure()
    bindGenericViewportListeners()
    applyGenericViewportTransform()
    notifyGenericCanvasRect(true)
  }

  function disableGenericEditorMode() {
    _genericEditorEnabled = false
    setEditorAudioSuspended(false)
    unbindGenericViewportListeners()
    _genericZoom = 1
    _genericPanX = 0
    _genericPanY = 0
    restoreGenericCanvasTransform()
    if (_interactionBlocker) _interactionBlocker.remove()
    flushHeldRafCallbacks()
  }

  function teardownFrame() {
    if (_tornDown) return
    _tornDown = true
    _isRecording = false
    _heldRafCallbacks.clear()

    // 0. Stop runtime error & freeze capture before dismantling WebGL/Audio so
    //    intentional loseContext() and AudioContext.close() don't report false
    //    errors to Studio telemetry.
    if (typeof window.__pillowfortStopRuntimeErrorCapture === 'function') {
      try {
        window.__pillowfortStopRuntimeErrorCapture()
      } catch (_err) {
        // Ignore error-capture uninstall failures during teardown.
      }
    }

    if (_audioSilenceController) _audioSilenceController.teardown()
    if (_entityPicker) _entityPicker.teardown()

    // 1. Stop all gameplay MediaRecorders and release captureStream tracks
    //    before tearing down the WebGL context they are capturing from.
    var recorders = window._playgroundGameplayRecorders || []
    for (var r = 0; r < recorders.length; r++) {
      try {
        if (recorders[r] && typeof recorders[r].teardown === 'function') {
          recorders[r].teardown()
        } else if (recorders[r] && typeof recorders[r].stop === 'function') {
          recorders[r].stop()
        }
      } catch (_err) {
        // Ignore recorder teardown errors.
      }
    }

    // 2. Stop/dispose Phaser or Three.js game instance if present (stops rAF
    //    loop, audio, renderer). Record any AudioContext owned by Phaser's
    //    sound manager so Step 4 doesn't double-close it while destroy() is
    //    already closing it asynchronously.
    var game = window._playgroundGameInstance
    var destroyedAudioCtx = null
    if (game) {
      if (typeof game.destroy === 'function') {
        try {
          if (game.sound && game.sound.context) {
            destroyedAudioCtx = game.sound.context
          }
          game.destroy(true)
        } catch (_err) {
          // Ignore Phaser destroy errors during unload.
        }
      } else {
        if (typeof game.setAnimationLoop === 'function') {
          try {
            game.setAnimationLoop(null)
          } catch (_err) {
            // Ignore Three.js animation loop stop errors during unload.
          }
        }
        if (typeof game.dispose === 'function') {
          try {
            game.dispose()
          } catch (_err) {
            // Ignore Three.js renderer dispose errors during unload.
          }
        }
      }
      window._playgroundGameInstance = null
    }

    // 3. Explicitly lose all tracked WebGL contexts to release GPU memory and
    //    command buffers before the iframe navigates or reloads.
    var glContexts = window._playgroundTrackedWebglContexts || []
    for (var g = 0; g < glContexts.length; g++) {
      try {
        var gl = glContexts[g]
        if (
          gl &&
          typeof gl.getExtension === 'function' &&
          (typeof gl.isContextLost !== 'function' || !gl.isContextLost())
        ) {
          var loseExt = gl.getExtension('WEBGL_lose_context')
          if (loseExt && typeof loseExt.loseContext === 'function') {
            loseExt.loseContext()
          }
        }
      } catch (_err) {
        // Ignore WebGL context loss errors during teardown.
      }
    }
    window._playgroundTrackedWebglContexts = []

    // 4. Close tracked WebAudio contexts so audio hardware threads release cleanly.
    var audioContexts = window._playgroundTrackedAudioContexts || []
    var closedContexts = []
    for (var a = 0; a < audioContexts.length; a++) {
      var audioCtx = audioContexts[a]
      if (
        !audioCtx ||
        audioCtx === destroyedAudioCtx ||
        closedContexts.indexOf(audioCtx) !== -1
      ) {
        continue
      }
      closedContexts.push(audioCtx)
      try {
        if (
          audioCtx.state !== 'closed' &&
          typeof audioCtx.close === 'function'
        ) {
          var closePromise = audioCtx.close()
          if (closePromise && typeof closePromise.catch === 'function') {
            closePromise.catch(function () {
              // Ignore async AudioContext close rejections during teardown.
            })
          }
        }
      } catch (_err) {
        // Ignore AudioContext close errors.
      }
    }
    window._playgroundTrackedAudioContexts = []
  }

  window.addEventListener('pagehide', teardownFrame)

  window.addEventListener('message', function (e) {
    if (!e.data) return

    if (e.data.type === 'playground-teardown') {
      teardownFrame()
      try {
        window.parent.postMessage(
          {
            type: 'playground-teardown-complete',
            requestId: e.data.requestId || null,
          },
          '*'
        )
      } catch (_err) {
        // Ignore detached iframe errors.
      }
      return
    }

    if (_tornDown) return

    if (e.data.type === 'playground-set-mode') {
      var nextPlaying = !!e.data.isPlaying
      var changed = nextPlaying !== _isPlaying
      _isPlaying = nextPlaying
      if (_activeAdapter !== null) return
      if (!changed) {
        if (!_isPlaying && _interactionBlocker) _interactionBlocker.ensure()
        return
      }
      if (!_isPlaying) {
        enableGenericEditorMode()
      } else {
        disableGenericEditorMode()
      }
      return
    }

    if (e.data.type === 'playground-set-mute') {
      _isMuted = !!e.data.isMuted
      if (_audioSilenceController) _audioSilenceController.setMuted(_isMuted)
      return
    }

    if (_activeAdapter !== null) return

    if (e.data.type === 'playground-set-zoom') {
      _genericZoom = clampGenericZoom(e.data.zoom)
      if (_genericEditorEnabled) {
        applyGenericViewportTransform()
      }
      notifyGenericZoomChanged(_genericZoom)
      return
    }

    if (e.data.type === 'playground-step-zoom') {
      stepGenericZoom(Boolean(e.data.zoomIn))
      return
    }

    if (e.data.type === 'playground-reset-camera') {
      resetGenericCamera()
      return
    }

    if (e.data.type === 'playground-take-screenshot') {
      var requestId = e.data.requestId || null
      var canvas = findPrimaryCanvas()
      if (!canvas) {
        window.parent.postMessage(
          {
            type: 'playground-screenshot-result',
            requestId: requestId,
            error: 'No canvas found',
          },
          '*'
        )
        return
      }
      try {
        if (canvas.width === 0 || canvas.height === 0) {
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
        if (e.data.includeCaptureRect) {
          var cr = canvas.getBoundingClientRect()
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
            error: err && err.message ? err.message : 'Screenshot failed',
          },
          '*'
        )
      }
      return
    }

    if (e.data.type === 'playground-start-recording') {
      _isRecording = true
      if (_gameplayRecorder) _gameplayRecorder.start()
      return
    }
    if (e.data.type === 'playground-pause-recording') {
      _isRecording = false
      if (_gameplayRecorder) _gameplayRecorder.pause()
      return
    }
    if (e.data.type === 'playground-resume-recording') {
      _isRecording = true
      if (_gameplayRecorder) _gameplayRecorder.resume()
      return
    }
    if (e.data.type === 'playground-stop-recording') {
      _isRecording = false
      if (_gameplayRecorder) _gameplayRecorder.stop()
      return
    }
  })

  window.addEventListener('playground-first-render', function () {
    if (_activeAdapter !== null) return
    postCameraKind('2d')
    if (!_isPlaying) {
      enableGenericEditorMode()
    }
  })

  if (!_isPlaying && _interactionBlocker) {
    _interactionBlocker.ensure()
  }

  // Instantiate after web-editor's own message listener so `_isPlaying` is
  // updated before the picker reacts to `playground-set-mode`.
  _entityPicker =
    typeof window.__createPlaygroundEntityPicker === 'function'
      ? window.__createPlaygroundEntityPicker({
          origRaf: _origRaf,
          origCaf: _origCaf,
          getActiveAdapterName: function () {
            return _activeAdapter
          },
          getIsPlaying: function () {
            return _isPlaying
          },
          getFallbackCanvas: findPrimaryCanvas,
        })
      : null

  if (_entityPicker) {
    _entityPicker.setAdapter('generic', {
      getCanvas: findPrimaryCanvas,
      getCameraPose: function () {
        return {
          kind: '2d',
          zoom: Math.round(_genericZoom * 1000) / 1000,
          panX: Math.round(_genericPanX * 100) / 100,
          panY: Math.round(_genericPanY * 100) / 100,
        }
      },
      focusTarget: function (target, resolved, viewport) {
        var b = (resolved && resolved.bounds) || (target && target.bounds)
        if (!b || !viewport || !viewport.width || !viewport.height) return false
        var cx = b.x + b.width / 2
        var cy = b.y + b.height / 2
        _genericPanX += viewport.width / 2 - cx
        _genericPanY += viewport.height / 2 - cy
        applyGenericViewportTransform()
        return true
      },
    })
  }

  window.__pillowfortWebEditor = {
    registerAdapter: function (name) {
      if (_registeredAdapters[name]) return false
      _registeredAdapters[name] = true
      return true
    },
    claimAdapter: function (name) {
      if (_activeAdapter === name) return
      var wasRecording = _isRecording
      _isRecording = false
      _activeAdapter = name
      // Hand off cleanly: stop any generic recording, remove generic blocker,
      // flush held rAFs, and let the claiming adapter mount its own blocker.
      if (_gameplayRecorder) _gameplayRecorder.stop()
      disableGenericEditorMode()
      window.dispatchEvent(
        new CustomEvent('playground-web-editor-adapter-claimed', {
          detail: {adapter: name, wasRecording: wasRecording},
        })
      )
      postCameraKind(name === 'threejs' ? '3d' : '2d')
    },
    getActiveAdapter: function () {
      return _activeAdapter
    },
    isAdapterActive: function (name) {
      return _activeAdapter === name
    },
    getIsPlaying: function () {
      return _isPlaying
    },
    getIsMuted: function () {
      return _isMuted
    },
    isAudioSilenced: function () {
      return isAudioSilenced()
    },
    setEditorAudioSuspended: function (suspended) {
      setEditorAudioSuspended(suspended)
    },
    getIsRecording: function () {
      return _isRecording
    },
    getEntityPicker: function () {
      return _entityPicker
    },
    setSelectionAdapter: function (name, adapter) {
      if (_entityPicker) _entityPicker.setAdapter(name, adapter)
    },
    notifyCameraChanged: function () {
      if (_entityPicker) _entityPicker.notifyCameraChanged()
    },
  }
})()

/**
 * Pillowfort Object Model
 *
 * Wrapper classes that enable the Pillowfort visual editor and property
 * persistence system to interact with Phaser game objects.
 *
 * This file must be included in every Pillowfort project via a <\u0073cript> tag
 * in index.html BEFORE any game scripts that reference these classes.
 */

/* ═══════════════════════════════════════════════════════════════════════
 * Phaser Interception & Game Instance Tracking
 *
 * Intercepts Phaser.Game and Phaser.Scene to:
 * 1. Store a reference to the running Phaser.Game instance in window._playgroundGameInstance
 * 2. Detect when the first scene is running and dispatch the 'playground-first-render' event
 * ═══════════════════════════════════════════════════════════════════════ */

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
;(function () {
  'use strict'

  if (
    window.__pillowfortWebEditor &&
    typeof window.__pillowfortWebEditor.registerAdapter === 'function' &&
    !window.__pillowfortWebEditor.registerAdapter('threejs-editor')
  ) {
    return
  }

  // Constants
  const FLYTHROUGH_BASE_SPEED = 0.15 // world units per frame
  const FLYTHROUGH_SHIFT_MULTIPLIER = 3.0
  const FLYTHROUGH_MOVE_KEYS = new Set([
    'KeyW',
    'KeyA',
    'KeyS',
    'KeyD',
    'KeyQ',
    'KeyE',
  ])

  // Default to play mode when running standalone, edit mode inside editor iframe.
  var _isPlaying = window.self === window.top
  var _standaloneAudioController =
    !window.__pillowfortWebEditor &&
    typeof window.__createPlaygroundAudioSilenceController === 'function'
      ? window.__createPlaygroundAudioSilenceController()
      : null

  function setThreeEditorAudioSuspended(suspended) {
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

  // Camera state saved when entering editor mode.
  var _cameraStateOnEditorMode = null // {position, quaternion, zoom}
  var _axesHelper = null // THREE.AxesHelper shown at the orbit target
  var _isDrawingOverlayActive = false // Tracks whether the drawing overlay is open
  var _inputCursor = ''

  // ── Flythrough mode state ──────────────────────────────────────
  // Activated by holding RMB or toggling with Shift-F.  While active,
  // mouse movement rotates the camera (free look) and WASDQE keys
  // translate it.  SHIFT doubles the speed; wheel adjusts base speed.
  const FLYTHROUGH_SPEED_STEP = 1.25
  const MIN_FLY_SPEED_SCALE = 0.05
  const MAX_FLY_SPEED_SCALE = 20.0
  var _flythroughActive = false // currently in flythrough
  var _flythroughToggled = false // activated via Shift-F (persists until next Shift-F)
  var _flythroughYaw = 0 // accumulated yaw (radians)
  var _flythroughPitch = 0 // accumulated pitch (radians)
  var _flythroughSpeedScale = 1.0
  var _flythroughKeys = {
    w: false,
    a: false,
    s: false,
    d: false,
    q: false,
    e: false,
    shift: false,
  }
  var _flythroughRAFId = null // rAF ID for the movement loop

  /** Tracks flythrough toggle and WASDQE movement keys. */
  function onEditorKeyDown(e) {
    // ── Flythrough controls ──
    // Shift-F toggles flythrough mode.
    if (e.code === 'KeyF' && e.shiftKey && !e.repeat) {
      _flythroughToggled = !_flythroughToggled
      if (_flythroughToggled) {
        startFlythrough()
      } else {
        stopFlythrough()
      }
      e.preventDefault()
      return
    }

    // Movement keys (only consumed when flythrough is active).
    if (_flythroughActive) {
      var key = e.code
      if (key === 'KeyW') _flythroughKeys.w = true
      else if (key === 'KeyA') _flythroughKeys.a = true
      else if (key === 'KeyS') _flythroughKeys.s = true
      else if (key === 'KeyD') _flythroughKeys.d = true
      else if (key === 'KeyQ') _flythroughKeys.q = true
      else if (key === 'KeyE') _flythroughKeys.e = true
      else if (key === 'ShiftLeft' || key === 'ShiftRight') {
        _flythroughKeys.shift = true
      }

      if (FLYTHROUGH_MOVE_KEYS.has(key)) {
        e.preventDefault()
      }
    }
  }
  function onEditorKeyUp(e) {
    // ── Flythrough key releases ──
    var key = e.code
    if (key === 'KeyW') _flythroughKeys.w = false
    else if (key === 'KeyA') _flythroughKeys.a = false
    else if (key === 'KeyS') _flythroughKeys.s = false
    else if (key === 'KeyD') _flythroughKeys.d = false
    else if (key === 'KeyQ') _flythroughKeys.q = false
    else if (key === 'KeyE') _flythroughKeys.e = false
    else if (key === 'ShiftLeft' || key === 'ShiftRight') {
      _flythroughKeys.shift = false
    }
  }

  /** Clears held flythrough movement keys when the iframe loses focus. */
  function onCanvasBlur() {
    resetFlythroughKeys()
    updateCanvasCursor()
  }

  /**
   * Updates the canvas and interaction blocker cursor to reflect the current
   * interaction mode ('grabbing', 'grab', 'crosshair', or '').
   */
  function updateCanvasCursor() {
    var renderer = getRenderer()
    var canvas = renderer ? renderer.domElement : null

    var cursor = _inputCursor || (_flythroughActive ? 'crosshair' : '')

    if (canvas) {
      canvas.style.cursor = cursor
    }
    if (_interactionBlocker) {
      _interactionBlocker.setCursor(cursor)
    }
    if (document.body) {
      document.body.style.cursor = cursor
    }
  }

  /** Whether DOM pointer listeners are bound to the canvas. */
  var _canvasListenerBound = false

  /** Cached html2canvas load promise — resolves with the html2canvas function. */
  var _html2canvasPromise = null

  /**
   * Lazy-loads html2canvas from CDN on first call. Returns a promise that
   * resolves with the html2canvas function. Subsequent calls return the
   * cached promise.
   * @return {Promise<function>}
   */
  function _loadHtml2Canvas() {
    if (_html2canvasPromise) return _html2canvasPromise
    if (window.html2canvas) {
      _html2canvasPromise = Promise.resolve(window.html2canvas)
      return _html2canvasPromise
    }
    _html2canvasPromise = new Promise(function (resolve, reject) {
      var script = document.createElement('script')
      script.setAttribute('data-pillowfort-optional', 'true')
      script.src =
        'https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js'
      script.onload = function () {
        if (window.html2canvas) {
          resolve(window.html2canvas)
        } else {
          reject(new Error('html2canvas loaded but not found on window'))
        }
      }
      script.onerror = function () {
        _html2canvasPromise = null // Allow retry on next call
        reject(new Error('Failed to load html2canvas from CDN'))
      }
      document.head.appendChild(script)
    })
    return _html2canvasPromise
  }

  /**
   * Returns the Three.js WebGLRenderer instance.
   * @return {THREE.WebGLRenderer|null}
   */
  function getRenderer() {
    return window._playgroundGameInstance || null
  }

  /**
   * Returns the main scene.
   * @return {THREE.Scene|null}
   */
  function getScene() {
    return window._playgroundScene || null
  }

  /**
   * Returns the main camera.
   * @return {THREE.Camera|null}
   */
  function getCamera() {
    return window._playgroundCamera || null
  }

  /**
   * Computes a zoom-like scalar from the camera.
   * For PerspectiveCamera this is the camera-to-origin distance (inverted
   * for zoom semantics). For OrthographicCamera it's camera.zoom directly.
   * @return {number}
   */
  function getCameraZoom() {
    var camera = getCamera()
    if (!camera) return 1

    if (camera.isOrthographicCamera) {
      return camera.zoom
    }
    // For perspective cameras, use the distance to the look-at target
    // (approximated as origin or the stored orbit target).
    var target = window._playgroundOrbitTarget || {x: 0, y: 0, z: 0}
    var dx = camera.position.x - target.x
    var dy = camera.position.y - target.y
    var dz = camera.position.z - target.z
    var dist = Math.sqrt(dx * dx + dy * dy + dz * dz)
    // Invert: closer = higher zoom. Normalise so default distance ≈ zoom 1.
    var baseDistance = window._playgroundBaseDistance || dist || 10
    return Math.max(0.01, baseDistance / Math.max(dist, 0.01))
  }

  /**
   * Posts the current camera zoom level to the parent React app.
   * @param {number} zoom
   */
  function notifyZoomChanged(zoom) {
    window.parent.postMessage(
      {type: 'playground-zoom-changed', zoom: zoom},
      '*'
    )
  }

  // ── AxesHelper gizmo management ────────────────────────────────

  /**
   * Creates an AxesHelper at the orbit target position and adds it to the scene.
   * The helper is only shown when in editor mode and the drawing overlay is not
   * active.
   */
  var AXES_HELPER_SIZE = 2
  var _axesHelperRequest = 0 // Bumped on remove so a pending show is dropped
  function showAxesHelper() {
    removeAxesHelper()
    var request = _axesHelperRequest

    withThree(function (THREE) {
      var scene = getScene()
      if (!scene || request !== _axesHelperRequest) return

      var target = window._playgroundOrbitTarget || {x: 0, y: 0, z: 0}

      _axesHelper = new THREE.AxesHelper(AXES_HELPER_SIZE)
      _axesHelper.position.set(target.x, target.y, target.z)
      scene.add(_axesHelper)
      editorRenderFrame()
    })
  }

  /**
   * Calls callback with the game's Three.js namespace: the global THREE of
   * classic games, synchronously, or for ES module games the instance that
   * the page's import map resolves `three` to. Skipped if the import fails.
   */
  var _threeModule = null
  function withThree(callback) {
    if (window.THREE) {
      callback(window.THREE)
      return
    }
    if (!_threeModule) {
      _threeModule = import('three').catch(function (err) {
        console.warn('[threejs-editor] Could not import three:', err)
        return null
      })
    }
    _threeModule.then(function (THREE) {
      if (THREE) callback(THREE)
    })
  }

  /**
   * Updates the AxesHelper position to match the current orbit target.
   */
  function updateAxesHelper() {
    if (!_axesHelper) return
    var target = window._playgroundOrbitTarget || {x: 0, y: 0, z: 0}
    _axesHelper.position.set(target.x, target.y, target.z)
  }

  /**
   * Removes the AxesHelper from the scene and releases the reference.
   */
  function removeAxesHelper() {
    _axesHelperRequest++
    if (_axesHelper) {
      var scene = getScene()
      if (scene) {
        scene.remove(_axesHelper)
      }
      if (_axesHelper.dispose) {
        _axesHelper.dispose()
      }
      _axesHelper = null
    }
  }

  // ── requestAnimationFrame loop interception ────────────────────
  // We override rAF so we can pause the game loop in editing mode while
  // still allowing the editor to request its own frames.
  var _origRAF = window.requestAnimationFrame
  var _origCAF = window.cancelAnimationFrame
  var _gameLoopPaused = false
  // Map of game-requested rAF IDs → callback, so we can resume on unpause.
  var _pendingGameFrames = new Map()
  var _nextFakeId = 1000000 // Fake IDs for paused rAF requests

  window.requestAnimationFrame = function (callback) {
    if (_gameLoopPaused) {
      // Don't schedule a real rAF — just save the callback for resume.
      var fakeId = ++_nextFakeId
      _pendingGameFrames.set(fakeId, callback)
      return fakeId
    }
    return _origRAF.call(window, callback)
  }

  window.cancelAnimationFrame = function (id) {
    _pendingGameFrames.delete(id)
    return _origCAF.call(window, id)
  }

  function notifyThreeCameraChanged() {
    window.__pillowfortWebEditor?.notifyCameraChanged?.()
  }

  function getEntityPicker() {
    return window.__pillowfortWebEditor?.getEntityPicker?.()
  }

  /**
   * Force a single render frame in editor mode so camera changes are visible.
   */
  function editorRenderFrame() {
    var renderer = getRenderer()
    var scene = getScene()
    var camera = getCamera()
    if (renderer && scene && camera) {
      // Keep the AxesHelper gizmo tracking the orbit target.
      updateAxesHelper()

      camera.updateMatrixWorld(true)
      if (camera.isPerspectiveCamera || camera.isOrthographicCamera) {
        camera.updateProjectionMatrix()
      }
      renderer.render(scene, camera)
    }
  }

  // ── Flythrough mode ─────────────────────────────────────────────

  /** Clears all movement key flags. */
  function resetFlythroughKeys() {
    _flythroughKeys.w = false
    _flythroughKeys.a = false
    _flythroughKeys.s = false
    _flythroughKeys.d = false
    _flythroughKeys.q = false
    _flythroughKeys.e = false
    _flythroughKeys.shift = false
  }

  /**
   * Enters flythrough mode. Captures the camera's current orientation so
   * mouse deltas can be applied as yaw/pitch relative to the entry state.
   * Starts a continuous rAF loop for WASDQE movement.
   */
  function startFlythrough() {
    if (_flythroughActive) return
    var camera = getCamera()
    if (!camera) return

    _flythroughActive = true

    // Decompose current orientation into yaw/pitch for incremental updates.
    // Extract Euler angles in YXZ order (yaw around world Y, pitch around local X).
    var euler = new camera.rotation.constructor().setFromQuaternion(
      camera.quaternion,
      'YXZ'
    )
    _flythroughYaw = euler.y
    _flythroughPitch = euler.x

    // Hide the AxesHelper while in flythrough (no orbit target).
    removeAxesHelper()
    resetFlythroughKeys()
    updateCanvasCursor()

    // Start the continuous movement loop.
    if (!_flythroughRAFId) {
      _flythroughRAFId = _origRAF.call(window, flythroughLoop)
    }
  }

  /**
   * Exits flythrough mode and recomputes the orbit target from the
   * camera's new position/orientation so orbit/pan resume cleanly.
   */
  function stopFlythrough() {
    _flythroughActive = false
    _flythroughToggled = false
    resetFlythroughKeys()

    // Cancel the movement loop.
    if (_flythroughRAFId) {
      _origCAF.call(window, _flythroughRAFId)
      _flythroughRAFId = null
    }

    // Recompute orbit target from the camera's current pose so subsequent
    // orbit/pan controls work from the new position.
    var camera = getCamera()
    if (camera) {
      var forward = new camera.position.constructor(0, 0, -1).applyQuaternion(
        camera.quaternion
      )
      var dist = camera.position.length() || 10
      window._playgroundOrbitTarget = {
        x: camera.position.x + forward.x * dist,
        y: camera.position.y + forward.y * dist,
        z: camera.position.z + forward.z * dist,
      }
      window._playgroundBaseDistance = dist
    }

    // Re-show the AxesHelper.
    if (!_isDrawingOverlayActive && !_isPlaying) {
      showAxesHelper()
    }
    updateCanvasCursor()
    editorRenderFrame()
  }

  /**
   * Continuous rAF loop that translates the camera based on currently
   * held WASDQE keys while in flythrough mode.
   */
  function flythroughLoop() {
    if (!_flythroughActive) {
      _flythroughRAFId = null
      return
    }
    _flythroughRAFId = _origRAF.call(window, flythroughLoop)

    var camera = getCamera()
    if (!camera) return

    var speed = FLYTHROUGH_BASE_SPEED * _flythroughSpeedScale
    if (_flythroughKeys.shift) speed *= FLYTHROUGH_SHIFT_MULTIPLIER

    // Build a movement vector in camera-local space.
    var moveX = 0
    var moveY = 0
    var moveZ = 0
    if (_flythroughKeys.w) moveZ -= speed // forward
    if (_flythroughKeys.s) moveZ += speed // back
    if (_flythroughKeys.a) moveX -= speed // left
    if (_flythroughKeys.d) moveX += speed // right
    if (_flythroughKeys.e) moveY += speed // up
    if (_flythroughKeys.q) moveY -= speed // down

    if (moveX !== 0 || moveY !== 0 || moveZ !== 0) {
      // Transform local movement to world space using camera quaternion.
      var move = new camera.position.constructor(
        moveX,
        moveY,
        moveZ
      ).applyQuaternion(camera.quaternion)
      camera.position.add(move)
      editorRenderFrame()
      notifyThreeCameraChanged()
      return
    }

    editorRenderFrame()
  }

  // ── Canvas camera handlers (driven by shared editor-camera-input.js) ──

  /** Suppress context menu on the canvas so RMB can be used for flythrough. */
  function onCanvasContextMenu(e) {
    e.preventDefault()
    // Consume the event on the canvas so game contextmenu listeners don't fire.
    e.stopPropagation()
    e.stopImmediatePropagation()
  }

  const clamp = (val, min, max) => Math.max(min, Math.min(max, val))

  /** Moves the camera and its orbit target together by `dir * amount`. */
  function translateWithTarget(camera, dir, amount) {
    for (const point of [camera.position, window._playgroundOrbitTarget]) {
      if (!point) continue
      point.x += dir.x * amount
      point.y += dir.y * amount
      point.z += dir.z * amount
    }
  }

  function flyLookCamera(dxPx, dyPx) {
    const camera = getCamera()
    if (!camera || !_flythroughActive) return
    const LOOK_SENSITIVITY = 0.003
    const MAX_PITCH = Math.PI / 2 - 0.01
    _flythroughYaw -= dxPx * LOOK_SENSITIVITY
    _flythroughPitch = clamp(
      _flythroughPitch - dyPx * LOOK_SENSITIVITY,
      -MAX_PITCH,
      MAX_PITCH
    )
    camera.quaternion.setFromEuler(
      new camera.rotation.constructor(
        _flythroughPitch,
        _flythroughYaw,
        0,
        'YXZ'
      )
    )
    editorRenderFrame()
    notifyThreeCameraChanged()
  }

  function panCamera(dxPx, dyPx, isGround) {
    const camera = getCamera()
    if (!camera) return
    const Vec3 = camera.position.constructor
    const target = window._playgroundOrbitTarget ?? {x: 0, y: 0, z: 0}
    const dist = camera.position.distanceTo(
      new Vec3(target.x, target.y, target.z)
    )
    const canvasHeight =
      getRenderer()?.domElement.clientHeight || window.innerHeight || 1
    // World units per screen pixel at the orbit target's distance.
    const unitsPerPx =
      (2 * dist * Math.tan(((camera.fov || 50) * Math.PI) / 360)) / canvasHeight
    const right = new Vec3(1, 0, 0).applyQuaternion(camera.quaternion)
    let vertical = new Vec3(0, 1, 0).applyQuaternion(camera.quaternion)
    if (isGround) {
      // Screen up moves along the ground (XZ), away from the camera.
      const forward = new Vec3(0, 0, -1).applyQuaternion(camera.quaternion)
      const len = Math.hypot(forward.x, forward.z)
      vertical =
        len > 0.001
          ? new Vec3(forward.x / len, 0, forward.z / len)
          : new Vec3(0, 0, -1)
    }
    translateWithTarget(camera, right, -dxPx * unitsPerPx)
    translateWithTarget(camera, vertical, dyPx * unitsPerPx)
    editorRenderFrame()
    notifyThreeCameraChanged()
  }

  function orbitCamera(dxPx, dyPx) {
    const camera = getCamera()
    if (!camera) return
    const target = window._playgroundOrbitTarget ?? {x: 0, y: 0, z: 0}
    const center = new camera.position.constructor(target.x, target.y, target.z)
    const offset = camera.position.clone().sub(center)
    const radius = offset.length()
    const theta = Math.atan2(offset.x, offset.z) - dxPx * 0.005
    const phi = clamp(
      Math.acos(clamp(offset.y / Math.max(radius, 0.001), -1, 1)) -
        dyPx * 0.005,
      0.01,
      Math.PI - 0.01
    )
    offset.set(
      radius * Math.sin(phi) * Math.sin(theta),
      radius * Math.cos(phi),
      radius * Math.sin(phi) * Math.cos(theta)
    )
    camera.position.copy(center).add(offset)
    camera.lookAt(target.x, target.y, target.z)
    editorRenderFrame()
    notifyThreeCameraChanged()
  }

  /**
   * Dollies the 3D camera in (positive notches) or out (negative notches) along
   * the look-at vector, or adjusts orthographic zoom.
   * @param {number} notches
   */
  function dollyCamera(notches) {
    const camera = getCamera()
    if (!camera || !Number.isFinite(notches) || notches === 0) return

    if (camera.isOrthographicCamera) {
      camera.zoom = clamp(camera.zoom * Math.pow(1.15, notches), 0.1, 20)
      camera.updateProjectionMatrix()
    } else {
      const target = window._playgroundOrbitTarget ?? {x: 0, y: 0, z: 0}
      const {x, y, z} = camera.position
      const lookDir = new camera.position.constructor(
        target.x - x,
        target.y - y,
        target.z - z
      )
      let dist = lookDir.length()
      if (dist < 0.0001) {
        lookDir.set(0, 0, -1).applyQuaternion(camera.quaternion)
        dist = 1
      } else {
        lookDir.divideScalar(dist)
      }
      // Step with distance so dollying feels the same at any scale, and move
      // the target too so the camera can pass through it.
      translateWithTarget(camera, lookDir, Math.max(dist * 0.1, 0.05) * notches)
    }

    editorRenderFrame()
    notifyZoomChanged(getCameraZoom())
    notifyThreeCameraChanged()
  }

  function zoomCameraByDirection(zoomIn) {
    dollyCamera(zoomIn ? 1 : -1)
  }

  var _cameraInput = window.__createPlaygroundCameraInputController?.({
    getMode: () => '3d',
    isEnabled: () => isThreeAdapterActive() && !_isPlaying,
    isFlying: () => _flythroughActive,
    isSelectionEnabled: () => Boolean(getEntityPicker()?.isActive()),
    onClick: info => getEntityPicker()?.handleClick(info),
    onHover: (x, y) => getEntityPicker()?.handleHover(x, y),
    onHoverEnd: () => getEntityPicker()?.handleHoverEnd(),
    onTryStartEntityDrag: (x, y) =>
      Boolean(getEntityPicker()?.tryStartDrag(x, y)),
    onEntityDragStart: () => getEntityPicker()?.startDrag(),
    onEntityDragMove: (x, y) => getEntityPicker()?.moveDrag(x, y),
    onEntityDragEnd: cancelled => getEntityPicker()?.endDrag(cancelled),
    onPan: panCamera,
    onDolly: dollyCamera,
    onOrbitMove: orbitCamera,
    onFlyHoldStart: () => {
      if (!_flythroughActive) startFlythrough()
    },
    onFlyHoldEnd: () => {
      if (_flythroughActive && !_flythroughToggled) stopFlythrough()
    },
    onFlyLookMove: flyLookCamera,
    onFlySpeedWheel: notches => {
      _flythroughSpeedScale = clamp(
        _flythroughSpeedScale * Math.pow(FLYTHROUGH_SPEED_STEP, notches),
        MIN_FLY_SPEED_SCALE,
        MAX_FLY_SPEED_SCALE
      )
    },
    onStepZoom: zoomCameraByDirection,
    onResetCamera: resetCamera,
    onCursorChange: cursor => {
      _inputCursor = cursor
      updateCanvasCursor()
    },
  })

  /**
   * Restores the camera to the position/quaternion saved when editor mode
   * was first entered, updating flythrough orientation or orbit target.
   */
  function resetCamera() {
    var camera = getCamera()
    if (!camera || !_cameraStateOnEditorMode) return

    camera.position.copy(_cameraStateOnEditorMode.position)
    camera.quaternion.copy(_cameraStateOnEditorMode.quaternion)
    if (camera.isOrthographicCamera && _cameraStateOnEditorMode.zoom !== null) {
      camera.zoom = _cameraStateOnEditorMode.zoom
      camera.updateProjectionMatrix()
    }

    if (_flythroughActive) {
      var euler = new camera.rotation.constructor().setFromQuaternion(
        camera.quaternion,
        'YXZ'
      )
      _flythroughYaw = euler.y
      _flythroughPitch = euler.x
    }

    // Recompute the orbit target from the restored camera state so
    // subsequent orbits/pans are relative to the original look-at point.
    var forward = new camera.position.constructor(0, 0, -1).applyQuaternion(
      camera.quaternion
    )
    var dist = camera.position.length() || 10
    window._playgroundOrbitTarget = {
      x: camera.position.x + forward.x * dist,
      y: camera.position.y + forward.y * dist,
      z: camera.position.z + forward.z * dist,
    }
    window._playgroundBaseDistance = dist

    editorRenderFrame()
    notifyZoomChanged(getCameraZoom())
    notifyThreeCameraChanged()
  }

  var _interactionBlocker =
    typeof window.__createPlaygroundInteractionBlocker === 'function'
      ? window.__createPlaygroundInteractionBlocker(
          function () {
            var renderer = getRenderer()
            return renderer ? renderer.domElement : null
          },
          function () {
            return _isPlaying
          },
          function (blocker) {
            updateCanvasCursor()
          }
        )
      : null

  /** Binds shared camera input and pauses the game loop. */
  function enableEditorMode() {
    // Always mount the interaction blocker and suspend audio in edit mode,
    // even before the Three.js WebGLRenderer has been instantiated or rendered
    // a frame.
    if (_interactionBlocker) {
      _interactionBlocker.ensure()
    }
    setThreeEditorAudioSuspended(true)

    var renderer = getRenderer()
    console.log('[enableEditorMode]', renderer)
    if (!renderer) return

    var camera = getCamera()

    // 1. Pause the game's animation loop.
    _gameLoopPaused = true

    // 2. Save camera state for restoration on play.
    if (camera) {
      _cameraStateOnEditorMode = {
        position: camera.position.clone(),
        quaternion: camera.quaternion.clone(),
        zoom: camera.isOrthographicCamera ? camera.zoom : null,
      }

      // Compute and save orbit target (look-at point along camera's forward axis).
      var forward = new camera.position.constructor(0, 0, -1).applyQuaternion(
        camera.quaternion
      )
      var dist = camera.position.length() || 10
      window._playgroundOrbitTarget = {
        x: camera.position.x + forward.x * dist,
        y: camera.position.y + forward.y * dist,
        z: camera.position.z + forward.z * dist,
      }
      window._playgroundBaseDistance = dist
    }

    // 3. Bind shared camera input controller and context menu guard on canvas.
    if (!_canvasListenerBound) {
      var canvas = renderer.domElement
      // Make canvas focusable so the iframe receives keyboard events.
      if (!canvas.hasAttribute('tabindex')) {
        canvas.setAttribute('tabindex', '0')
        canvas.style.outline = 'none'
      }
      _cameraInput?.bind(canvas)
      canvas.addEventListener('contextmenu', onCanvasContextMenu, true)
      _canvasListenerBound = true
    }
    // Focus the window and canvas so keyboard events arrive immediately.
    window.focus()
    renderer.domElement.focus()
    // 4. Bind flythrough keyboard, blur, and resize listeners on window.
    window.addEventListener('keydown', onEditorKeyDown, true)
    window.addEventListener('keyup', onEditorKeyUp, true)
    window.addEventListener('blur', onCanvasBlur)
    window.addEventListener('resize', onEditorResize)

    // 6. Show the AxesHelper gizmo at the orbit target (unless the
    //    drawing overlay is currently active).
    if (!_isDrawingOverlayActive) {
      showAxesHelper()
    }

    // 7. Render one frame so the canvas shows the frozen scene.
    editorRenderFrame()
  }

  /** Re-renders the frozen scene when the browser is resized in editor mode. */
  function onEditorResize() {
    if (!_gameLoopPaused) return
    var renderer = getRenderer()
    var camera = getCamera()
    if (renderer && camera) {
      var canvas = renderer.domElement
      var width = canvas.clientWidth
      var height = canvas.clientHeight
      renderer.setSize(width, height, false)
      if (camera.isPerspectiveCamera) {
        camera.aspect = width / height
        camera.updateProjectionMatrix()
      }
    }
    editorRenderFrame()
    notifyThreeCameraChanged()
  }

  /** Restores the game loop and unbinds editor DOM listeners. */
  function disableEditorMode() {
    // Always remove the interaction-blocking overlay and release edit-mode
    // audio suspension when leaving editor mode, even if the Three.js renderer
    // hasn't been created yet (e.g. when a game initializes its renderer only
    // after clicking an HTML start menu).
    if (_interactionBlocker) {
      _interactionBlocker.remove()
    }
    setThreeEditorAudioSuspended(false)

    var renderer = getRenderer()
    if (!renderer) return

    // 0. Exit flythrough mode if active.
    if (_flythroughActive) {
      _flythroughActive = false
      _flythroughToggled = false
      resetFlythroughKeys()
      if (_flythroughRAFId) {
        _origCAF.call(window, _flythroughRAFId)
        _flythroughRAFId = null
      }
    }

    // 1. Remove the AxesHelper gizmo before restoring the game.
    removeAxesHelper()

    // 2. Restore camera state (before resuming the loop so the first
    //    game frame sees the original camera, not the editor's).
    var camera = getCamera()
    if (camera && _cameraStateOnEditorMode) {
      camera.position.copy(_cameraStateOnEditorMode.position)
      camera.quaternion.copy(_cameraStateOnEditorMode.quaternion)
      if (
        camera.isOrthographicCamera &&
        _cameraStateOnEditorMode.zoom !== null
      ) {
        camera.zoom = _cameraStateOnEditorMode.zoom
        camera.updateProjectionMatrix()
      }
      _cameraStateOnEditorMode = null
    }

    // 3. Render one frame with the restored camera so the canvas
    //    isn't black while the game loop spins up.
    editorRenderFrame()

    // 4. Resume the game's animation loop.
    _gameLoopPaused = false

    // Re-fire any pending rAF callbacks that were saved during editing.
    var callbacks = Array.from(_pendingGameFrames.values())
    _pendingGameFrames.clear()
    callbacks.forEach(function (callback) {
      _origRAF.call(window, callback)
    })

    // 5. Unbind shared camera input, flythrough, and resize listeners.
    window.removeEventListener('resize', onEditorResize)
    window.removeEventListener('keydown', onEditorKeyDown, true)
    window.removeEventListener('keyup', onEditorKeyUp, true)
    window.removeEventListener('blur', onCanvasBlur)
    _inputCursor = ''
    updateCanvasCursor()
    if (_canvasListenerBound) {
      var canvas = renderer.domElement
      _cameraInput?.unbind()
      canvas.removeEventListener('contextmenu', onCanvasContextMenu, true)
      _canvasListenerBound = false
    }

    // 6. Clean up orbit state.
    window._playgroundOrbitTarget = null
    window._playgroundOrbitTargetStart = null
    window._playgroundBaseDistance = null
  }

  function isThreeAdapterActive() {
    return (
      !window.__pillowfortWebEditor ||
      window.__pillowfortWebEditor.isAdapterActive('threejs')
    )
  }

  // ── Listen for messages from the parent app ────────────────────
  window.addEventListener('message', function (e) {
    if (!e.data) return

    // Mode changes (isPlaying: true/false).
    // Always track _isPlaying even before Three.js claims the adapter so initial
    // play/edit mode sent on iframe load is preserved when Three.js boots.
    if (e.data.type === 'playground-set-mode') {
      var isPlaying = !!e.data.isPlaying
      if (!isThreeAdapterActive()) {
        _isPlaying = isPlaying
        return
      }
      if (isPlaying === _isPlaying) {
        if (!_isPlaying && _interactionBlocker) {
          _interactionBlocker.ensure()
        }
        return
      }
      _isPlaying = isPlaying

      if (!_isPlaying) {
        enableEditorMode()
      } else {
        disableEditorMode()
      }
      return
    }

    // Drawing overlay state — hides/shows the AxesHelper gizmo so it
    // doesn't interfere with the drawing canvas.
    if (e.data.type === 'playground-set-drawing-overlay') {
      _isDrawingOverlayActive = !!e.data.isActive
      if (!isThreeAdapterActive()) return
      if (_isDrawingOverlayActive) {
        removeAxesHelper()
      } else if (!_isPlaying) {
        // Re-show the gizmo when the overlay closes (still in editor mode).
        showAxesHelper()
      }
      editorRenderFrame()
      return
    }

    if (!isThreeAdapterActive()) return

    // Screenshot capture — parent requests a screenshot of the current frame.
    // Uses html2canvas to capture the entire page including CSS-rendered overlays
    // (HUDs, buttons, text) layered on top of the WebGL canvas.
    if (e.data.type === 'playground-take-screenshot') {
      var requestId = e.data.requestId || null
      var includeCaptureRect = Boolean(e.data.includeCaptureRect)
      var renderer = getRenderer()
      if (!renderer) {
        window.parent.postMessage(
          {
            type: 'playground-screenshot-result',
            requestId: requestId,
            error: 'No Three.js renderer available',
          },
          '*'
        )
        return
      }

      // Force a render so the WebGL draw buffer is current (especially in
      // editor mode where the game loop is paused).
      editorRenderFrame()

      // Capture the WebGL canvas data URL synchronously while the draw buffer
      // is still valid. We must do this BEFORE any async operation (like loading
      // html2canvas from CDN) because the buffer will be cleared by then when
      // preserveDrawingBuffer is false (the Three.js default).
      var domCanvas = renderer.domElement
      var readElementRect = function (el) {
        if (!el || typeof el.getBoundingClientRect !== 'function') return null
        var r = el.getBoundingClientRect()
        if (!r || r.width <= 0 || r.height <= 0) return null
        return {x: r.left, y: r.top, width: r.width, height: r.height}
      }
      var canvasCaptureRect = includeCaptureRect
        ? readElementRect(domCanvas)
        : null
      var bodyCaptureRect = includeCaptureRect
        ? readElementRect(document.body) || {
            x: 0,
            y: 0,
            width: window.innerWidth || 0,
            height: window.innerHeight || 0,
          }
        : null
      var canvasDataUrl =
        domCanvas && domCanvas.width > 0 && domCanvas.height > 0
          ? domCanvas.toDataURL('image/png')
          : ''
      if (canvasDataUrl === 'data:,') {
        canvasDataUrl = ''
      }

      // Lazy-load html2canvas from CDN on first use, then cache it.
      _loadHtml2Canvas()
        .then(function (html2canvas) {
          return html2canvas(document.body, {
            useCORS: true,
            allowTaint: true,
            backgroundColor: null,
            // html2canvas clones the DOM — the cloned <canvas> elements lose
            // their WebGL context. Replace the cloned canvas with a static
            // image using the pre-captured data URL from above.
            onclone: function (clonedDoc) {
              var clonedCanvas = clonedDoc.querySelector('canvas')
              if (clonedCanvas) {
                try {
                  var img = clonedDoc.createElement('img')
                  img.src = canvasDataUrl
                  img.style.cssText = clonedCanvas.style.cssText
                  img.style.width = clonedCanvas.style.width || '100%'
                  img.style.height = clonedCanvas.style.height || '100%'
                  img.width = clonedCanvas.width
                  img.height = clonedCanvas.height
                  if (clonedCanvas.parentNode) {
                    clonedCanvas.parentNode.replaceChild(img, clonedCanvas)
                  }
                } catch (e) {
                  console.warn(
                    '[threejs-editor] Failed to replace cloned canvas:',
                    e
                  )
                }
              }
            },
          })
        })
        .then(function (canvas) {
          var dataUrl =
            canvas && canvas.width > 0 && canvas.height > 0
              ? canvas.toDataURL('image/png')
              : ''
          var usedHtml2Canvas = Boolean(dataUrl && dataUrl !== 'data:,')
          if (!usedHtml2Canvas) {
            dataUrl = canvasDataUrl
          }
          if (!dataUrl) {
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
          var reply = {
            type: 'playground-screenshot-result',
            requestId: requestId,
            dataUrl: dataUrl,
          }
          if (includeCaptureRect) {
            var chosenRect = usedHtml2Canvas
              ? bodyCaptureRect
              : canvasCaptureRect
            if (chosenRect && chosenRect.width > 0 && chosenRect.height > 0) {
              reply.captureRect = chosenRect
            }
          }
          window.parent.postMessage(reply, '*')
        })
        .catch(function (err) {
          console.warn(
            '[threejs-editor] html2canvas failed, falling back to canvas-only:',
            err
          )
          // Fallback: use the pre-captured canvas data URL (no CSS overlays).
          var fallbackReply = canvasDataUrl
            ? {
                type: 'playground-screenshot-result',
                requestId: requestId,
                dataUrl: canvasDataUrl,
              }
            : {
                type: 'playground-screenshot-result',
                requestId: requestId,
                error: err && err.message ? err.message : 'Screenshot failed',
              }
          if (canvasDataUrl && includeCaptureRect && canvasCaptureRect) {
            fallbackReply.captureRect = canvasCaptureRect
          }
          window.parent.postMessage(fallbackReply, '*')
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
      var camera = getCamera()
      if (!camera) return

      var rawZoom = Number(e.data.zoom)
      var newZoom = Math.max(0.1, Math.min(20, isNaN(rawZoom) ? 1 : rawZoom))

      if (camera.isOrthographicCamera) {
        camera.zoom = newZoom
        camera.updateProjectionMatrix()
      } else {
        // For perspective, adjust distance from orbit target.
        var target = window._playgroundOrbitTarget || {x: 0, y: 0, z: 0}
        var baseDistance = window._playgroundBaseDistance || 10
        var desiredDist = baseDistance / Math.max(newZoom, 0.01)

        var offset = camera.position
          .clone()
          .sub(new camera.position.constructor(target.x, target.y, target.z))
        offset.normalize().multiplyScalar(desiredDist)
        camera.position
          .copy(new camera.position.constructor(target.x, target.y, target.z))
          .add(offset)
      }

      editorRenderFrame()
      notifyZoomChanged(getCameraZoom())
      notifyThreeCameraChanged()
      return
    }

    // Step zoom in/out command from parent keyboard shortcuts (ignored in flythrough mode).
    if (e.data.type === 'playground-step-zoom') {
      if (_flythroughActive) return
      zoomCameraByDirection(Boolean(e.data.zoomIn))
      return
    }

    // Reset camera — restores the camera to the position/quaternion saved
    // when editor mode was first entered.
    if (e.data.type === 'playground-reset-camera') {
      resetCamera()
      return
    }

    // Audio mute/unmute — handled centrally by web-editor.js when bundled;
    // when running standalone, synchronize tracked AudioContexts and media.
    if (e.data.type === 'playground-set-mute') {
      if (_standaloneAudioController) {
        _standaloneAudioController.setMuted(!!e.data.isMuted)
      }
      return
    }
  })

  // ── First-render callback ──────────────────────────────────────
  // The intercepted renderer.render() dispatches 'playground-first-render'
  // on the very first frame. Since _isPlaying defaults to false inside the
  // editor iframe, this immediately pauses the game into editing mode.
  // ── Gameplay canvas video recording (Approach 3A) ──────────────
  var _gameplayRecorder =
    typeof window.__createPlaygroundGameplayRecorder === 'function'
      ? window.__createPlaygroundGameplayRecorder(function () {
          var renderer = getRenderer()
          return renderer && renderer.domElement
        }, 'threejs-editor')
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
  // even before the Three.js renderer is created or renders its first frame.
  if (!window.__pillowfortWebEditor && !_isPlaying && _interactionBlocker) {
    _interactionBlocker.ensure()
  }

  window.addEventListener(
    'playground-web-editor-adapter-claimed',
    function (e) {
      if (e && e.detail && e.detail.adapter === 'threejs') {
        if (!_isPlaying && _interactionBlocker) {
          _interactionBlocker.ensure()
        }
        if (e.detail.wasRecording) {
          var renderer = getRenderer()
          if (renderer && renderer.domElement) {
            startGameplayRecording()
          } else {
            _pendingRecordingResume = true
          }
        }
      }
    }
  )

  // ── Read-only entity selection adapter (Three.js, ESM-safe) ────
  // Uses pure-math column-major 4x4 matrix operations on the observed
  // scene/camera/Object3D instances so it never depends on `window.THREE`.
  var _threeEntityIds = typeof WeakMap !== 'undefined' ? new WeakMap() : null
  var _nextThreeEntitySeq = 1
  var THREE_BACK_SIDE = 1
  var AABB_EDGES = [
    [0, 1],
    [1, 3],
    [3, 2],
    [2, 0],
    [4, 5],
    [5, 7],
    [7, 6],
    [6, 4],
    [0, 4],
    [1, 5],
    [2, 6],
    [3, 7],
  ]
  var GROUND_NAME_RE =
    /^(?:ground|floor|terrain|plane|ocean|water|sea|bg|background)$/i

  function getThreeEntityId(obj) {
    if (typeof obj.uuid === 'string' && obj.uuid) return 'three:' + obj.uuid
    if (!_threeEntityIds) return 'three:' + _nextThreeEntitySeq++
    var id = _threeEntityIds.get(obj)
    if (!id) {
      id = 'three:' + _nextThreeEntitySeq++
      _threeEntityIds.set(obj, id)
    }
    return id
  }

  function isValidMat4(m) {
    return Boolean(m && m.length === 16 && Number.isFinite(m[0]))
  }

  function transformPoint3(m, x, y, z) {
    var w = m[3] * x + m[7] * y + m[11] * z + m[15]
    var invW = w && Math.abs(w) > 1e-12 ? 1 / w : 1
    return {
      x: (m[0] * x + m[4] * y + m[8] * z + m[12]) * invW,
      y: (m[1] * x + m[5] * y + m[9] * z + m[13]) * invW,
      z: (m[2] * x + m[6] * y + m[10] * z + m[14]) * invW,
    }
  }

  function transformDir3(m, x, y, z) {
    return {
      x: m[0] * x + m[4] * y + m[8] * z,
      y: m[1] * x + m[5] * y + m[9] * z,
      z: m[2] * x + m[6] * y + m[10] * z,
    }
  }

  function invertMat4(te) {
    if (!isValidMat4(te)) return null
    var n11 = te[0],
      n21 = te[1],
      n31 = te[2],
      n41 = te[3]
    var n12 = te[4],
      n22 = te[5],
      n32 = te[6],
      n42 = te[7]
    var n13 = te[8],
      n23 = te[9],
      n33 = te[10],
      n43 = te[11]
    var n14 = te[12],
      n24 = te[13],
      n34 = te[14],
      n44 = te[15]

    var t11 =
      n23 * n34 * n42 -
      n24 * n33 * n42 +
      n24 * n32 * n43 -
      n22 * n34 * n43 -
      n23 * n32 * n44 +
      n22 * n33 * n44
    var t12 =
      n14 * n33 * n42 -
      n13 * n34 * n42 -
      n14 * n32 * n43 +
      n12 * n34 * n43 +
      n13 * n32 * n44 -
      n12 * n33 * n44
    var t13 =
      n13 * n24 * n42 -
      n14 * n23 * n42 +
      n14 * n22 * n43 -
      n12 * n24 * n43 -
      n13 * n22 * n44 +
      n12 * n23 * n44
    var t14 =
      n14 * n23 * n32 -
      n13 * n24 * n32 -
      n14 * n22 * n33 +
      n12 * n24 * n33 +
      n13 * n22 * n34 -
      n12 * n23 * n34

    var det = n11 * t11 + n21 * t12 + n31 * t13 + n41 * t14
    if (!Number.isFinite(det) || Math.abs(det) < 1e-12) return null
    var detInv = 1 / det

    return [
      t11 * detInv,
      (n24 * n33 * n41 -
        n23 * n34 * n41 -
        n24 * n31 * n43 +
        n21 * n34 * n43 +
        n23 * n31 * n44 -
        n21 * n33 * n44) *
        detInv,
      (n22 * n34 * n41 -
        n24 * n32 * n41 +
        n24 * n31 * n42 -
        n21 * n34 * n42 -
        n22 * n31 * n44 +
        n21 * n32 * n44) *
        detInv,
      (n23 * n32 * n41 -
        n22 * n33 * n41 -
        n23 * n31 * n42 +
        n21 * n33 * n42 +
        n22 * n31 * n43 -
        n21 * n32 * n43) *
        detInv,
      t12 * detInv,
      (n13 * n34 * n41 -
        n14 * n33 * n41 +
        n14 * n31 * n43 -
        n11 * n34 * n43 -
        n13 * n31 * n44 +
        n11 * n33 * n44) *
        detInv,
      (n14 * n32 * n41 -
        n12 * n34 * n41 -
        n14 * n31 * n42 +
        n11 * n34 * n42 +
        n12 * n31 * n44 -
        n11 * n32 * n44) *
        detInv,
      (n12 * n33 * n41 -
        n13 * n32 * n41 +
        n13 * n31 * n42 -
        n11 * n33 * n42 -
        n12 * n31 * n43 +
        n11 * n32 * n43) *
        detInv,
      t13 * detInv,
      (n14 * n23 * n41 -
        n13 * n24 * n41 -
        n14 * n21 * n43 +
        n11 * n24 * n43 +
        n13 * n21 * n44 -
        n11 * n23 * n44) *
        detInv,
      (n12 * n24 * n41 -
        n14 * n22 * n41 +
        n14 * n21 * n42 -
        n11 * n24 * n42 -
        n12 * n21 * n44 +
        n11 * n22 * n44) *
        detInv,
      (n13 * n22 * n41 -
        n12 * n23 * n41 -
        n13 * n21 * n42 +
        n11 * n23 * n42 +
        n12 * n21 * n43 -
        n11 * n22 * n43) *
        detInv,
      t14 * detInv,
      (n13 * n24 * n31 -
        n14 * n23 * n31 +
        n14 * n21 * n33 -
        n11 * n24 * n33 -
        n13 * n21 * n34 +
        n11 * n23 * n34) *
        detInv,
      (n14 * n22 * n31 -
        n12 * n24 * n31 -
        n14 * n21 * n32 +
        n11 * n24 * n32 +
        n12 * n21 * n34 -
        n11 * n22 * n34) *
        detInv,
      (n12 * n23 * n31 -
        n13 * n22 * n31 +
        n13 * n21 * n32 -
        n11 * n23 * n32 -
        n12 * n21 * n33 +
        n11 * n22 * n33) *
        detInv,
    ]
  }

  function getThreeProjectionContext() {
    var renderer = getRenderer()
    var camera = getCamera()
    var scene = getScene()
    var canvas = renderer && renderer.domElement
    if (!canvas || !camera) return null
    var rect = canvas.getBoundingClientRect()
    if (!rect || rect.width <= 0 || rect.height <= 0) return null
    try {
      if (typeof camera.updateMatrixWorld === 'function') {
        camera.updateMatrixWorld(true)
      }
      if (scene && typeof scene.updateMatrixWorld === 'function') {
        scene.updateMatrixWorld(false)
      }
    } catch (_err) {
      // Proceed with existing matrices.
    }
    var view = camera.matrixWorldInverse && camera.matrixWorldInverse.elements
    var world = camera.matrixWorld && camera.matrixWorld.elements
    var proj = camera.projectionMatrix && camera.projectionMatrix.elements
    if (!isValidMat4(proj)) return null
    if (!isValidMat4(view) && isValidMat4(world)) view = invertMat4(world)
    if (!isValidMat4(world) && isValidMat4(view)) world = invertMat4(view)
    if (!isValidMat4(view) || !isValidMat4(world)) return null
    var near =
      typeof camera.near === 'number' && camera.near > 0 ? camera.near : 0.05
    return {
      renderer: renderer,
      scene: scene,
      camera: camera,
      rect: rect,
      view: view,
      world: world,
      proj: proj,
      near: Math.max(near, 0.01),
      isOrtho: Boolean(camera.isOrthographicCamera),
    }
  }

  function projectViewPoint(vx, vy, vz, ctx) {
    var p = ctx.proj
    var cx = p[0] * vx + p[4] * vy + p[8] * vz + p[12]
    var cy = p[1] * vx + p[5] * vy + p[9] * vz + p[13]
    var cw = p[3] * vx + p[7] * vy + p[11] * vz + p[15]
    if (!Number.isFinite(cw) || Math.abs(cw) < 1e-6) return null
    var ndcX = cx / cw
    var ndcY = cy / cw
    var sx = ctx.rect.left + (ndcX * 0.5 + 0.5) * ctx.rect.width
    var sy = ctx.rect.top + (-ndcY * 0.5 + 0.5) * ctx.rect.height
    if (!Number.isFinite(sx) || !Number.isFinite(sy)) return null
    return {
      x: clamp(sx, -100000, 100000),
      y: clamp(sy, -100000, 100000),
    }
  }

  function projectWorldBox(box, ctx) {
    var xs = [box.minX, box.maxX]
    var ys = [box.minY, box.maxY]
    var zs = [box.minZ, box.maxZ]
    var vCorners = []
    for (var ix = 0; ix < 2; ix++) {
      for (var iy = 0; iy < 2; iy++) {
        for (var iz = 0; iz < 2; iz++) {
          vCorners.push(transformPoint3(ctx.view, xs[ix], ys[iy], zs[iz]))
        }
      }
    }

    var clipZ = -ctx.near
    var pts = []
    if (ctx.isOrtho) {
      pts = vCorners
    } else {
      for (var c = 0; c < 8; c++) {
        if (vCorners[c].z <= clipZ) pts.push(vCorners[c])
      }
      if (pts.length > 0 && pts.length < 8) {
        for (var e = 0; e < AABB_EDGES.length; e++) {
          var a = vCorners[AABB_EDGES[e][0]]
          var b = vCorners[AABB_EDGES[e][1]]
          var aIn = a.z <= clipZ
          var bIn = b.z <= clipZ
          if (aIn === bIn) continue
          var t = (clipZ - a.z) / (b.z - a.z)
          pts.push({
            x: a.x + (b.x - a.x) * t,
            y: a.y + (b.y - a.y) * t,
            z: clipZ,
          })
        }
      }
    }

    var centerView = transformPoint3(
      ctx.view,
      (box.minX + box.maxX) * 0.5,
      (box.minY + box.maxY) * 0.5,
      (box.minZ + box.maxZ) * 0.5
    )

    if (pts.length === 0) {
      // Entirely behind the camera: place a directional off-screen anchor so
      // the overlay can clamp an edge pill pointing toward the entity.
      var dirX =
        Math.abs(centerView.x) > 0.01
          ? centerView.x < 0
            ? ctx.rect.left - 48
            : ctx.rect.right + 24
          : ctx.rect.left + ctx.rect.width * 0.5 - 12
      var dirY =
        Math.abs(centerView.x) > 0.01
          ? ctx.rect.top + ctx.rect.height * 0.5 - 12
          : ctx.rect.bottom + 24
      return {
        bounds: {x: dirX, y: dirY, width: 24, height: 24},
        behindCamera: true,
        viewDepth: -centerView.z,
      }
    }

    var minX = Infinity
    var minY = Infinity
    var maxX = -Infinity
    var maxY = -Infinity
    for (var i = 0; i < pts.length; i++) {
      var sp = projectViewPoint(pts[i].x, pts[i].y, pts[i].z, ctx)
      if (!sp) continue
      if (sp.x < minX) minX = sp.x
      if (sp.y < minY) minY = sp.y
      if (sp.x > maxX) maxX = sp.x
      if (sp.y > maxY) maxY = sp.y
    }
    if (!Number.isFinite(minX) || maxX <= minX || maxY <= minY) return null
    return {
      bounds: {x: minX, y: minY, width: maxX - minX, height: maxY - minY},
      behindCamera: false,
      viewDepth: -centerView.z,
    }
  }

  function isSkippedThreeNode(obj) {
    if (!obj || obj === _axesHelper) return true
    if (
      obj.isLight ||
      obj.isCamera ||
      obj.isHelper ||
      obj.isAxesHelper ||
      obj.isGridHelper ||
      obj.isBoxHelper ||
      obj.isCameraHelper ||
      obj.isDirectionalLightHelper ||
      obj.isPoints ||
      obj.isLine ||
      obj.isLineSegments
    ) {
      return true
    }
    if (typeof obj.type === 'string' && obj.type.endsWith('Helper')) {
      return true
    }
    return false
  }

  function getMaterials(mesh) {
    if (!mesh.material) return []
    return Array.isArray(mesh.material) ? mesh.material : [mesh.material]
  }

  function isMaterialVisible(mesh) {
    var mats = getMaterials(mesh)
    if (mats.length === 0) return true
    for (var i = 0; i < mats.length; i++) {
      var m = mats[i]
      if (!m || m.visible === false || m.colorWrite === false) continue
      if (m.transparent && typeof m.opacity === 'number' && m.opacity <= 0.02) {
        continue
      }
      return true
    }
    return false
  }

  function isBackSideOnly(mesh) {
    var mats = getMaterials(mesh)
    if (mats.length === 0) return false
    return mats.every(function (m) {
      return m && m.side === THREE_BACK_SIDE
    })
  }

  function isWireframeOrTranslucent(mesh) {
    var mats = getMaterials(mesh)
    if (mats.length === 0) return false
    return mats.every(function (m) {
      return (
        !m ||
        m.wireframe === true ||
        m.colorWrite === false ||
        (m.transparent && typeof m.opacity === 'number' && m.opacity < 0.35)
      )
    })
  }

  function getLocalGeometryBox(mesh) {
    if (mesh.isSprite) {
      return {
        min: {x: -0.5, y: -0.5, z: -0.05},
        max: {x: 0.5, y: 0.5, z: 0.05},
      }
    }
    if (mesh.isInstancedMesh) {
      if (!mesh.boundingBox && typeof mesh.computeBoundingBox === 'function') {
        try {
          mesh.computeBoundingBox()
        } catch (_err) {
          // Ignore and fall back to geometry.
        }
      }
      if (mesh.boundingBox && mesh.boundingBox.min && mesh.boundingBox.max) {
        return mesh.boundingBox
      }
    }
    var geom = mesh.geometry
    if (!geom) return null
    if (!geom.boundingBox && typeof geom.computeBoundingBox === 'function') {
      try {
        geom.computeBoundingBox()
      } catch (_err) {
        // Fall through to boundingSphere.
      }
    }
    if (geom.boundingBox && geom.boundingBox.min && geom.boundingBox.max) {
      var mn = geom.boundingBox.min
      var mx = geom.boundingBox.max
      if (
        Number.isFinite(mn.x) &&
        Number.isFinite(mn.y) &&
        Number.isFinite(mn.z) &&
        Number.isFinite(mx.x) &&
        Number.isFinite(mx.y) &&
        Number.isFinite(mx.z) &&
        mx.x >= mn.x &&
        mx.y >= mn.y &&
        mx.z >= mn.z
      ) {
        return geom.boundingBox
      }
    }
    if (
      !geom.boundingSphere &&
      typeof geom.computeBoundingSphere === 'function'
    ) {
      try {
        geom.computeBoundingSphere()
      } catch (_err) {
        return null
      }
    }
    var bs = geom.boundingSphere
    if (bs && bs.center && Number.isFinite(bs.radius) && bs.radius > 0) {
      return {
        min: {
          x: bs.center.x - bs.radius,
          y: bs.center.y - bs.radius,
          z: bs.center.z - bs.radius,
        },
        max: {
          x: bs.center.x + bs.radius,
          y: bs.center.y + bs.radius,
          z: bs.center.z + bs.radius,
        },
      }
    }
    return null
  }

  function computeThreeWorldBox(root, allowInvisibleMaterial) {
    var minX = Infinity
    var minY = Infinity
    var minZ = Infinity
    var maxX = -Infinity
    var maxY = -Infinity
    var maxZ = -Infinity
    var meshes = []
    var meshesTruncated = false
    var allBackSide = true

    function walk(node) {
      if (!node || node.visible === false || isSkippedThreeNode(node)) return
      if (
        (node.isMesh ||
          node.isSkinnedMesh ||
          node.isInstancedMesh ||
          node.isSprite) &&
        (allowInvisibleMaterial || isMaterialVisible(node))
      ) {
        var mw = node.matrixWorld && node.matrixWorld.elements
        var lb = isValidMat4(mw) ? getLocalGeometryBox(node) : null
        if (lb) {
          if (!isBackSideOnly(node)) allBackSide = false
          var xs = [lb.min.x, lb.max.x]
          var ys = [lb.min.y, lb.max.y]
          var zs = [lb.min.z, lb.max.z]
          for (var ix = 0; ix < 2; ix++) {
            for (var iy = 0; iy < 2; iy++) {
              for (var iz = 0; iz < 2; iz++) {
                var wp = transformPoint3(mw, xs[ix], ys[iy], zs[iz])
                if (wp.x < minX) minX = wp.x
                if (wp.y < minY) minY = wp.y
                if (wp.z < minZ) minZ = wp.z
                if (wp.x > maxX) maxX = wp.x
                if (wp.y > maxY) maxY = wp.y
                if (wp.z > maxZ) maxZ = wp.z
              }
            }
          }
          if (meshes.length < 32) {
            meshes.push({
              matrixWorld: mw,
              min: lb.min,
              max: lb.max,
              isInstanced: Boolean(node.isInstancedMesh),
            })
          } else {
            meshesTruncated = true
          }
        }
      }
      if (Array.isArray(node.children)) {
        for (var i = 0; i < node.children.length; i++) {
          walk(node.children[i])
        }
      }
    }

    walk(root)
    if (!Number.isFinite(minX)) return null
    return {
      minX: minX,
      minY: minY,
      minZ: minZ,
      maxX: maxX,
      maxY: maxY,
      maxZ: maxZ,
      meshes: meshes,
      meshesTruncated: meshesTruncated,
      allBackSide: allBackSide && meshes.length > 0,
    }
  }

  function extractThreeAssetName(obj, helpers) {
    var found = null
    function inspect(node, depth) {
      if (found || !node || depth > 3) return
      var mats = getMaterials(node)
      for (var i = 0; i < mats.length; i++) {
        var m = mats[i]
        if (!m) continue
        var map = m.map
        if (map) {
          var src =
            (map.image && (map.image.currentSrc || map.image.src)) ||
            (map.source && map.source.data && map.source.data.src) ||
            ''
          var stripped = helpers.stripAssetPath(src)
          if (stripped && helpers.isMeaningfulName(stripped)) {
            found = {name: stripped, path: src}
            return
          }
          if (map.name && helpers.isMeaningfulName(map.name)) {
            found = {name: map.name, path: map.name}
            return
          }
        }
        if (m.name && helpers.isMeaningfulName(m.name)) {
          found = {name: m.name, path: undefined}
          return
        }
      }
      if (Array.isArray(node.children)) {
        for (var c = 0; c < node.children.length && !found; c++) {
          inspect(node.children[c], depth + 1)
        }
      }
    }
    inspect(obj, 0)
    return found
  }

  function deriveThreeName(obj, helpers) {
    var ud = obj.userData || {}
    var candidates = [obj.name, ud.label, ud.name, ud.kind, ud.type]
    for (var i = 0; i < candidates.length; i++) {
      if (
        typeof candidates[i] === 'string' &&
        helpers.isMeaningfulName(candidates[i])
      ) {
        var asset = extractThreeAssetName(obj, helpers)
        var named = helpers.humanizeName(candidates[i])
        return {
          label: named.label,
          kind:
            typeof ud.kind === 'string' && ud.kind.trim()
              ? ud.kind
              : named.kind,
          assetPath: asset ? asset.path : undefined,
        }
      }
    }
    var fromAsset = extractThreeAssetName(obj, helpers)
    if (fromAsset) {
      var assetNamed = helpers.humanizeName(fromAsset.name)
      return {
        label: assetNamed.label,
        kind: assetNamed.kind,
        assetPath: fromAsset.path,
      }
    }
    return {label: 'Object', kind: undefined, assetPath: undefined}
  }

  function getThreeHierarchyPath(obj, scene) {
    var parts = []
    var cur = obj
    var depth = 0
    while (cur && cur !== scene && depth < 6) {
      var label =
        (typeof cur.name === 'string' && cur.name.trim()) ||
        cur.type ||
        'Object3D'
      parts.unshift(label.slice(0, 40))
      cur = cur.parent
      depth += 1
    }
    if (scene && scene.name) parts.unshift(scene.name.slice(0, 40))
    return parts.join('/') || undefined
  }

  function getThreeTransform(obj, box) {
    var mw = obj.matrixWorld && obj.matrixWorld.elements
    var pos = isValidMat4(mw)
      ? {x: mw[12], y: mw[13], z: mw[14]}
      : box
      ? {
          x: (box.minX + box.maxX) * 0.5,
          y: (box.minY + box.maxY) * 0.5,
          z: (box.minZ + box.maxZ) * 0.5,
        }
      : undefined
    var rot =
      obj.rotation &&
      Number.isFinite(obj.rotation.x) &&
      Number.isFinite(obj.rotation.y) &&
      Number.isFinite(obj.rotation.z)
        ? {x: obj.rotation.x, y: obj.rotation.y, z: obj.rotation.z}
        : undefined
    var sc =
      obj.scale &&
      Number.isFinite(obj.scale.x) &&
      Number.isFinite(obj.scale.y) &&
      Number.isFinite(obj.scale.z)
        ? {x: obj.scale.x, y: obj.scale.y, z: obj.scale.z}
        : undefined
    return {position: pos, rotation: rot, scale: sc}
  }

  function pickEntityOwnerForMesh(mesh, scene, helpers) {
    var chosen = mesh
    var cur = mesh.parent
    var meshIsSubpart = helpers.isSubpartName(mesh.name)
    while (cur && cur !== scene) {
      if (helpers.isMeaningfulName(cur.name)) {
        if (helpers.isBucketName(cur.name)) break
        chosen = cur
        // Stop at the nearest meaningfully named non-subpart parent/Group.
        if (!helpers.isSubpartName(cur.name)) break
      } else if (!meshIsSubpart && chosen !== mesh) {
        break
      }
      cur = cur.parent
    }
    return chosen
  }

  function buildCameraRay(clientX, clientY, ctx) {
    var ndcX = ((clientX - ctx.rect.left) / ctx.rect.width) * 2 - 1
    var ndcY = -((clientY - ctx.rect.top) / ctx.rect.height) * 2 + 1
    var projInv =
      ctx.camera.projectionMatrixInverse &&
      isValidMat4(ctx.camera.projectionMatrixInverse.elements)
        ? ctx.camera.projectionMatrixInverse.elements
        : invertMat4(ctx.proj)
    if (!projInv) return null

    var origin
    var target
    if (ctx.isOrtho) {
      var nearV = transformPoint3(projInv, ndcX, ndcY, -1)
      var farV = transformPoint3(projInv, ndcX, ndcY, 1)
      origin = transformPoint3(ctx.world, nearV.x, nearV.y, nearV.z)
      target = transformPoint3(ctx.world, farV.x, farV.y, farV.z)
    } else {
      origin = {x: ctx.world[12], y: ctx.world[13], z: ctx.world[14]}
      var midV = transformPoint3(projInv, ndcX, ndcY, 0.5)
      target = transformPoint3(ctx.world, midV.x, midV.y, midV.z)
    }
    var dx = target.x - origin.x
    var dy = target.y - origin.y
    var dz = target.z - origin.z
    var len = Math.hypot(dx, dy, dz)
    if (!Number.isFinite(len) || len < 1e-8) return null
    return {
      ox: origin.x,
      oy: origin.y,
      oz: origin.z,
      dx: dx / len,
      dy: dy / len,
      dz: dz / len,
    }
  }

  function rayIntersectAABB(
    ox,
    oy,
    oz,
    dx,
    dy,
    dz,
    minX,
    minY,
    minZ,
    maxX,
    maxY,
    maxZ
  ) {
    var tmin = -Infinity
    var tmax = Infinity
    var axes = [
      [ox, dx, minX, maxX],
      [oy, dy, minY, maxY],
      [oz, dz, minZ, maxZ],
    ]
    for (var i = 0; i < 3; i++) {
      var o = axes[i][0]
      var d = axes[i][1]
      var mn = axes[i][2]
      var mx = axes[i][3]
      if (Math.abs(d) < 1e-10) {
        if (o < mn || o > mx) return null
      } else {
        var t1 = (mn - o) / d
        var t2 = (mx - o) / d
        if (t1 > t2) {
          var tmp = t1
          t1 = t2
          t2 = tmp
        }
        if (t1 > tmin) tmin = t1
        if (t2 < tmax) tmax = t2
        if (tmin > tmax) return null
      }
    }
    if (tmax < 0) return null
    return tmin >= 0 ? tmin : 0
  }

  if (window.__pillowfortWebEditor?.setSelectionAdapter) {
    window.__pillowfortWebEditor.setSelectionAdapter('threejs', {
      defaultDragPlane: 'xz',
      requestRender: editorRenderFrame,
      getCanvas: function () {
        var r = getRenderer()
        return r ? r.domElement : null
      },
      getCameraPose: function () {
        var cam = getCamera()
        if (!cam || !cam.position) return null
        var round = function (v) {
          return Math.round(v * 100) / 100
        }
        var pose = {
          kind: '3d',
          position: {
            x: round(cam.position.x),
            y: round(cam.position.y),
            z: round(cam.position.z),
          },
          projection: cam.isOrthographicCamera ? 'orthographic' : 'perspective',
          zoom: Math.round(getCameraZoom() * 1000) / 1000,
        }
        var tgt = window._playgroundOrbitTarget
        if (
          tgt &&
          Number.isFinite(tgt.x) &&
          Number.isFinite(tgt.y) &&
          Number.isFinite(tgt.z)
        ) {
          pose.target = {x: round(tgt.x), y: round(tgt.y), z: round(tgt.z)}
        }
        if (typeof cam.fov === 'number' && Number.isFinite(cam.fov)) {
          pose.fov = round(cam.fov)
        }
        return pose
      },
      resolveTarget: function (target) {
        if (!target || typeof target !== 'object' || target.nodeType === 1) {
          return null
        }
        if (!target.isObject3D && !target.matrixWorld) return null
        var ctx = getThreeProjectionContext()
        var helpers = getEntityPicker()?.helpers
        if (!ctx) return null
        var cur = target
        var ancestorDepth = 0
        var reachedScene = false
        while (cur && ancestorDepth < 64) {
          if (cur.visible === false) return null
          if (ctx.scene && cur === ctx.scene) {
            reachedScene = true
            break
          }
          cur = cur.parent || null
          ancestorDepth += 1
        }
        if (ctx.scene && 'parent' in target && !reachedScene) return null
        var box = computeThreeWorldBox(target, true)
        if (!box) return null
        var projected = projectWorldBox(box, ctx)
        if (!projected) return null
        var xform = getThreeTransform(target, box)
        var asset = helpers ? extractThreeAssetName(target, helpers) : null
        return {
          bounds: projected.bounds,
          behindCamera: projected.behindCamera,
          position: xform.position,
          rotation: xform.rotation,
          scale: xform.scale,
          scene: (ctx.scene && ctx.scene.name) || undefined,
          hierarchyPath: getThreeHierarchyPath(target, ctx.scene),
          engineType: 'THREE.' + (target.type || 'Object3D'),
          assetPath: asset ? asset.path : undefined,
          depth: -projected.viewDepth,
        }
      },
      collectEntities: function (excludedTargets) {
        var ctx = getThreeProjectionContext()
        var helpers = getEntityPicker()?.helpers
        if (!ctx || !ctx.scene || !helpers) return []

        var owners = new Set()
        function collectMeshes(node) {
          if (
            !node ||
            node.visible === false ||
            excludedTargets.has(node) ||
            isSkippedThreeNode(node)
          ) {
            return
          }
          if (
            (node.isMesh ||
              node.isSkinnedMesh ||
              node.isInstancedMesh ||
              node.isSprite) &&
            isMaterialVisible(node)
          ) {
            if (
              !(
                helpers.isTriggerName(node.name) &&
                isWireframeOrTranslucent(node)
              )
            ) {
              var owner = pickEntityOwnerForMesh(node, ctx.scene, helpers)
              if (owner && !excludedTargets.has(owner)) {
                owners.add(owner)
              }
            }
          }
          if (Array.isArray(node.children)) {
            for (var i = 0; i < node.children.length; i++) {
              collectMeshes(node.children[i])
            }
          }
        }
        collectMeshes(ctx.scene)

        var camX = ctx.world[12]
        var camY = ctx.world[13]
        var camZ = ctx.world[14]
        var rectArea = ctx.rect.width * ctx.rect.height
        var results = []

        owners.forEach(function (owner) {
          var rawName = owner.name || ''
          if (helpers.isBackdropName(rawName)) return
          var box = computeThreeWorldBox(owner, false)
          if (!box) return
          var enclosesCamera =
            camX >= box.minX &&
            camX <= box.maxX &&
            camY >= box.minY &&
            camY <= box.maxY &&
            camZ >= box.minZ &&
            camZ <= box.maxZ
          if (box.allBackSide && enclosesCamera) return

          var projected = projectWorldBox(box, ctx)
          if (!projected) return
          var b = projected.bounds

          if (!projected.behindCamera) {
            // Compute visible intersection area against the canvas rect.
            var ix0 = Math.max(b.x, ctx.rect.left)
            var iy0 = Math.max(b.y, ctx.rect.top)
            var ix1 = Math.min(b.x + b.width, ctx.rect.right)
            var iy1 = Math.min(b.y + b.height, ctx.rect.bottom)
            var visW = Math.max(0, ix1 - ix0)
            var visH = Math.max(0, iy1 - iy0)
            var visArea = visW * visH

            if (enclosesCamera && visArea >= rectArea * 0.7) return
            if (
              visW >= ctx.rect.width * 0.88 &&
              visH >= ctx.rect.height * 0.88
            ) {
              return
            }
            if (
              GROUND_NAME_RE.test(rawName.trim()) &&
              visArea >= rectArea * 0.55
            ) {
              return
            }
            if ((b.width < 8 && b.height < 8) || b.width < 4 || b.height < 4) {
              return
            }
          }

          var named = deriveThreeName(owner, helpers)
          var xform = getThreeTransform(owner, box)
          results.push({
            id: getThreeEntityId(owner),
            label: named.label,
            kind: named.kind,
            bounds: b,
            behindCamera: projected.behindCamera,
            scene: ctx.scene.name || undefined,
            hierarchyPath: getThreeHierarchyPath(owner, ctx.scene),
            engineType: 'THREE.' + (owner.type || 'Object3D'),
            position: xform.position,
            rotation: xform.rotation,
            scale: xform.scale,
            assetPath: named.assetPath,
            _target: owner,
            _box: box,
            _depth: -projected.viewDepth,
          })
        })

        return results
      },
      pickAt: function (clientX, clientY, candidates) {
        var ctx = getThreeProjectionContext()
        var ray = ctx ? buildCameraRay(clientX, clientY, ctx) : null
        var scored = []

        for (var i = 0; i < candidates.length; i++) {
          var c = candidates[i]
          if (c.behindCamera) continue
          var b = c.bounds
          if (
            clientX < b.x ||
            clientX > b.x + b.width ||
            clientY < b.y ||
            clientY > b.y + b.height
          ) {
            continue
          }
          if (!ray || !c._box) {
            scored.push({entity: c, dist: -(c._depth || 0)})
            continue
          }
          var box = c._box
          var worldT = rayIntersectAABB(
            ray.ox,
            ray.oy,
            ray.oz,
            ray.dx,
            ray.dy,
            ray.dz,
            box.minX,
            box.minY,
            box.minZ,
            box.maxX,
            box.maxY,
            box.maxZ
          )
          if (worldT === null) continue

          // Refine against child meshes' oriented (local-space) AABBs when available.
          var bestT = null
          if (box.meshes && box.meshes.length > 0) {
            for (var m = 0; m < box.meshes.length; m++) {
              var entry = box.meshes[m]
              if (entry.isInstanced) {
                bestT = bestT === null ? worldT : Math.min(bestT, worldT)
                continue
              }
              var inv = invertMat4(entry.matrixWorld)
              if (!inv) {
                bestT = bestT === null ? worldT : Math.min(bestT, worldT)
                continue
              }
              var lo = transformPoint3(inv, ray.ox, ray.oy, ray.oz)
              var ld = transformDir3(inv, ray.dx, ray.dy, ray.dz)
              // Because `ld` is unnormalized, `t` stays directly in world units.
              var lt = rayIntersectAABB(
                lo.x,
                lo.y,
                lo.z,
                ld.x,
                ld.y,
                ld.z,
                entry.min.x,
                entry.min.y,
                entry.min.z,
                entry.max.x,
                entry.max.y,
                entry.max.z
              )
              if (lt !== null && (bestT === null || lt < bestT)) {
                bestT = lt
              }
            }
            if (bestT === null && box.meshesTruncated) {
              bestT = worldT
            }
          } else {
            bestT = worldT
          }
          if (bestT !== null) {
            scored.push({entity: c, dist: bestT})
          }
        }

        scored.sort(function (a, b) {
          if (Math.abs(a.dist - b.dist) > 0.05) return a.dist - b.dist
          var areaA = a.entity.bounds.width * a.entity.bounds.height
          var areaB = b.entity.bounds.width * b.entity.bounds.height
          return areaA - areaB
        })
        return scored.map(function (s) {
          return s.entity
        })
      },
      screenToWorld: function (clientX, clientY, _viewport, options) {
        var ctx = getThreeProjectionContext()
        var ray = ctx ? buildCameraRay(clientX, clientY, ctx) : null
        if (!ray) return null
        var tgt = window._playgroundOrbitTarget || {x: 0, y: 0, z: 0}
        var origin = options && options.planeOrigin ? options.planeOrigin : tgt
        if (options && options.plane === 'xy') {
          if (Math.abs(ray.dz) > 1e-4) {
            var tz =
              ((Number.isFinite(origin.z) ? origin.z : 0) - ray.oz) / ray.dz
            var tzOk = ctx.isOrtho ? Math.abs(tz) < 5000 : tz >= 0 && tz < 5000
            if (tzOk) {
              return {
                x: ray.ox + ray.dx * tz,
                y: ray.oy + ray.dy * tz,
                z: Number.isFinite(origin.z) ? origin.z : 0,
              }
            }
          }
          return null
        }
        var planeY = Number.isFinite(origin.y) ? origin.y : tgt.y
        if (Math.abs(ray.dy) > 1e-4) {
          var t = (planeY - ray.oy) / ray.dy
          var tOk = ctx.isOrtho ? Math.abs(t) < 5000 : t >= 0 && t < 5000
          if (tOk) {
            return {
              x: ray.ox + ray.dx * t,
              y: planeY,
              z: ray.oz + ray.dz * t,
            }
          }
        }
        if (options && options.planeOrigin) return null
        var dist =
          Math.hypot(tgt.x - ray.ox, tgt.y - ray.oy, tgt.z - ray.oz) || 10
        return {
          x: ray.ox + ray.dx * dist,
          y: ray.oy + ray.dy * dist,
          z: ray.oz + ray.dz * dist,
        }
      },
      worldToScreen: function (pos) {
        var ctx = getThreeProjectionContext()
        if (!ctx || !pos) return null
        var vp = transformPoint3(ctx.view, pos.x, pos.y, pos.z || 0)
        if (!ctx.isOrtho && vp.z > -ctx.near) {
          return {
            x: vp.x < 0 ? ctx.rect.left - 32 : ctx.rect.right + 32,
            y: ctx.rect.top + ctx.rect.height * 0.5,
            behindCamera: true,
          }
        }
        var sp = projectViewPoint(vp.x, vp.y, vp.z, ctx)
        return sp ? {x: sp.x, y: sp.y} : null
      },
      focusTarget: function (target, resolved) {
        var camera = getCamera()
        if (!camera || !camera.position) return false
        var pos =
          (resolved && resolved.position) || (target && target.worldPosition)
        if (!pos || !Number.isFinite(pos.x) || !Number.isFinite(pos.y)) {
          return false
        }
        var pz = Number.isFinite(pos.z) ? pos.z : 0
        var cur = window._playgroundOrbitTarget || {x: 0, y: 0, z: 0}
        var dx = pos.x - cur.x
        var dy = pos.y - cur.y
        var dz = pz - cur.z
        camera.position.x += dx
        camera.position.y += dy
        camera.position.z += dz
        window._playgroundOrbitTarget = {x: pos.x, y: pos.y, z: pz}
        if (typeof camera.lookAt === 'function') {
          camera.lookAt(pos.x, pos.y, pz)
        }
        editorRenderFrame()
        notifyThreeCameraChanged()
        return true
      },
    })
  }

  window.addEventListener('playground-first-render', function () {
    if (!isThreeAdapterActive()) return
    if (_pendingRecordingResume) {
      startGameplayRecording()
    }
    if (!_isPlaying) {
      enableEditorMode()
    }
  })
})
