
// ── Telemetry Recording ─────────────────────────────────────────────
var _telemetryState = {
  active: false,
  randomSeed: 0,
  startTimeMs: 0,
  frameCount: 0,
  rafTimestamps: [],
  inputEvents: [],
  chunkIndex: 0,
  flushTimer: null,
  origMathRandom: Math.random
};

function mulberry32(a) {
  return function() {
    var t = (a += 0x6D2B79F5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

var origRaf = window.requestAnimationFrame;
window.requestAnimationFrame = function(cb) {
  return origRaf.call(window, function(ts) {
    if (_telemetryState.active) {
      if (_telemetryState.startTimeMs === 0) {
        _telemetryState.startTimeMs = ts;
      }
      _telemetryState.rafTimestamps.push(ts);
      _telemetryState.frameCount++;
    }
    cb(ts);
  });
};

function recordInputEvent(eventType, details) {
  if (!_telemetryState.active) return;
  _telemetryState.inputEvents.push({
    frame_index: _telemetryState.frameCount,
    event_type: eventType,
    key: details.key || '',
    code: details.code || '',
    pointer_x: details.x !== undefined ? details.x : 0,
    pointer_y: details.y !== undefined ? details.y : 0
  });
}

function _pfAddInputListener(eventType, readDetails) {
  window.addEventListener(eventType, function(e) {
    if (!_telemetryState.active) return;
    try {
      recordInputEvent(eventType, readDetails(e));
    } catch (_e) {
      // Ignore cross-compartment/Xray property access errors (e.g. Firefox opaque-origin frames).
    }
  }, true);
}

_pfAddInputListener('keydown', function(e) { return { key: e.key, code: e.code }; });
_pfAddInputListener('keyup', function(e) { return { key: e.key, code: e.code }; });
_pfAddInputListener('pointerdown', function(e) { return { button: e.button, x: e.clientX, y: e.clientY }; });
_pfAddInputListener('pointermove', function(e) { return { x: e.clientX, y: e.clientY }; });
_pfAddInputListener('pointerup', function(e) { return { button: e.button, x: e.clientX, y: e.clientY }; });

async function sha256Hex(str) {
  var buffer = new TextEncoder().encode(str);
  var hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
  var hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(function(b) { return b.toString(16).padStart(2, '0'); }).join('');
}

async function flushTelemetryChunk() {
  if (!_telemetryState.active) return;
  if (_telemetryState.rafTimestamps.length === 0 && _telemetryState.inputEvents.length === 0) return;

  var canvasHash = '';
  try {
    var canvas = document.querySelector('canvas');
    if (canvas) {
      canvasHash = await sha256Hex(canvas.toDataURL('image/png'));
    }
  } catch (_e) {}

  var chunk = {
    random_seed: _telemetryState.chunkIndex === 0 ? _telemetryState.randomSeed : 0,
    raf_timestamps: _telemetryState.rafTimestamps,
    input_events: _telemetryState.inputEvents,
    start_time_ms: _telemetryState.startTimeMs,
    chunk_end_canvas_hash: canvasHash
  };

  try {
    window.parent.postMessage({
      type: 'gameplay-telemetry-chunk',
      chunkIndex: _telemetryState.chunkIndex,
      chunk: chunk
    }, '*');
  } catch (_err) {}

  _telemetryState.chunkIndex++;
  _telemetryState.rafTimestamps = [];
  _telemetryState.inputEvents = [];
}

window.addEventListener('message', function(e) {
  if (!e.data) return;
  if (e.data.type === 'gameplay-start-session') {
    var seed = e.data.randomSeed || 1;
    _telemetryState.active = true;
    _telemetryState.randomSeed = seed;
    _telemetryState.startTimeMs = 0;
    _telemetryState.frameCount = 0;
    _telemetryState.rafTimestamps = [];
    _telemetryState.inputEvents = [];
    _telemetryState.chunkIndex = 0;

    Math.random = mulberry32(seed);

    if (_telemetryState.flushTimer) clearInterval(_telemetryState.flushTimer);
    _telemetryState.flushTimer = setInterval(flushTelemetryChunk, 5000);
  } else if (e.data.type === 'gameplay-end-session') {
    flushTelemetryChunk();
    _telemetryState.active = false;
    if (_telemetryState.flushTimer) {
      clearInterval(_telemetryState.flushTimer);
      _telemetryState.flushTimer = null;
    }
    Math.random = _telemetryState.origMathRandom;
  }
});
