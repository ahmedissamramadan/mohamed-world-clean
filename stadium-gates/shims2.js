(function(){var e=/^Failed to load: (?:https?:)?\/\/www\.gstatic\.com\/pillowfort\/(?:dev-[0-9a-f]+\/)?(?:storage|touch-gamepad|multiplayer)\/v\d+\.js(?:[?#].*)?$/i;function t(t){return!t.message.startsWith(`console.error: `)&&!t.message.startsWith(`WebGL `)&&!t.message.startsWith(`Game froze`)&&!t.message.startsWith(`ERROR: Condition "!is_inside_tree()" is true.`)&&!e.test(t.message)}function n(e,n=50){let r=0,a=0,o=new Set;return Object.assign(s=>{let c={...s,message:i(s.message,2e3),stack:i(s.stack,8e3)},l=[c.message,c.source??``,c.line??0].join(`|`);if(o.has(l))return;let u=t(c);(u?r>=n:a>=n)||(o.add(l),u?r+=1:a+=1,e(c))},{isNonCrashFull:()=>a>=n})}function r(e,t,n=`*`){try{e.parent.postMessage({type:`phaser-error`,message:t.message,source:t.source??``,line:t.line??0,column:t.column??0,stack:t.stack,timestamp:t.timestamp},n)}catch{}}function i(e,t){return e.length>t?`${e.slice(0,t)}...`:e}var a=[`ResizeObserver loop completed with undelivered notifications`,`ResizeObserver loop limit exceeded`],o=/(?:chrome|moz|safari|safari-web)-extension:\/\//i,s=new Map([[`InvalidStateError`,[`Failed to start the audio device`,`AudioDestinationNode is not initialized`]],[`SecurityError`,[`Pointer lock cannot be acquired immediately`]],[`WrongDocumentError`,[`The document is not visible`,`The document is not focused`,`The root document is not active`,`The root document of this element is not valid for pointer lock`]]]);function c(e,t,n={}){let{captureConsoleError:r=!1,shouldCaptureConsoleError:i,captureResourceErrors:a=!1,ignoreErrorMessage:o,logPrefix:s}=n,c=e.console.error,p=(...t)=>{if(s)try{c.apply(e.console,[s,...t])}catch{}},y=(e,{source:n,line:r,column:i,stack:a=``}={})=>{t({message:e,...n!==void 0&&{source:n},...r!==void 0&&{line:r},...i!==void 0&&{column:i},stack:a,timestamp:new Date().toISOString()})},b=new AbortController,{signal:x}=b;return e.addEventListener(`error`,t=>{let n=t.target;if(n&&n!==e&&n!==t.currentTarget){if(!a||!l(n)||n.hasAttribute(`data-pillowfort-optional`))return;let e=(n.getAttribute(`src`)??n.getAttribute(`href`)??``).trim();if(!e)return;let t=d(u(n)||e);p(`Failed to load resource:`,t),y(`Failed to load: ${t}`,{source:t,line:0,column:0});return}let r=Reflect.get(t,`message`);if(typeof r!=`string`||o?.(r)||h(r))return;let i=Reflect.get(t,`error`),s=Reflect.get(t,`filename`),c=Reflect.get(t,`lineno`),f=Reflect.get(t,`colno`),m=typeof s==`string`?d(s):``,_=typeof c==`number`?c:0,b=typeof f==`number`?f:0,x=i instanceof Error&&i.stack?String(i.stack):``;g(r,m,_,b,x)||v(m,x)||(p(r,`at`,`${m}:${_}`),y(r,{...m&&{source:m},..._?{line:_}:{},...b?{column:b}:{},stack:x}))},{capture:!0,signal:x}),e.addEventListener(`unhandledrejection`,e=>{let t=Reflect.get(e,`reason`),n=m(t,`name`);if(n===`NotAllowedError`||n===`AbortError`)return;let r=m(t,`stack`);if(v(``,r))return;let i=typeof t==`string`?t:m(t,`message`);if(!r.trim()&&i===`WKWebView API client did not respond to this postMessage`||_(n,i))return;let a=i?n?`${n}: ${i}`:i:String(t);p(`Uncaught (in promise)`,a),y(`Uncaught (in promise) ${a}`,{stack:r})},{signal:x}),e.addEventListener(`webglcontextlost`,e=>{let t=m(e,`statusMessage`),n=t?`: ${t}`:``;p(`WebGL context lost${n}`),y(`WebGL context lost${n}`)},{capture:!0,signal:x}),r&&(e.console.error=(...t)=>{try{c.apply(e.console,t)}catch{}if(!i||i())try{let e=[],n=``;for(let r of t)!n&&r instanceof Error&&r.stack&&(n=String(r.stack)),e.push(f(r));y(`console.error: ${e.join(` `)}`,{stack:n})}catch{}}),()=>{b.abort(),r&&(e.console.error=c)}}function l(e){let t=Reflect.get(e,`tagName`);return t===`SCRIPT`||t===`LINK`}function u(e){let t=Reflect.get(e,`src`);if(typeof t==`string`&&t)return t;let n=Reflect.get(e,`href`);return typeof n==`string`&&n?n:``}function d(e){let t=e;if(t.startsWith(`data:`)){let e=t.indexOf(`,`);e!==-1&&(t=`${t.slice(0,e+1)}...`)}return t.length>500?`${t.slice(0,500)}...`:t}function f(e){if(e instanceof Error)return`${e.name?`${e.name}: `:``}${e.message}`;if(typeof e==`string`)return e;if(p(e))try{return JSON.stringify(e)}catch{}return String(e)}function p(e){if(!e||typeof e!=`object`)return!1;if(Array.isArray(e))return e.length<=20;let t=Object.getPrototypeOf(e);return t!==Object.prototype&&t!==null?!1:Object.keys(e).length<=20}function m(e,t){if(typeof e!=`object`&&typeof e!=`function`||!e)return``;let n=Reflect.get(e,t);return typeof n==`string`?n:``}function h(e){return a.some(t=>e.startsWith(t))}function g(e,t,n,r,i){return(e===`Script error.`||e===`Script error`)&&!t&&n===0&&r===0&&!i.trim()}function _(e,t){let n=s.get(e);return n?n.some(e=>t.startsWith(e)):!1}function v(e,t){if(e)return o.test(e);if(!t)return!1;let n=t.split(`
`),r=n.find(e=>/^\s*at\s/.test(e))??n[0]??``;return o.test(r)}var y=250,b=1e3;function x(e,t){let n=new AbortController,r=e.performance.now(),i=0,a=!e.document.hidden;e.document.addEventListener(`visibilitychange`,()=>{a=!1},{signal:n.signal});let o=e.setInterval(()=>{let n=e.performance.now(),o=n-r-y;o>=b&&i<b/2&&a&&t({message:`Game froze for ${Math.round(o/1e3)} s`,stack:``,timestamp:new Date().toISOString()}),r=n,i=o,a=!e.document.hidden},y);return()=>{n.abort(),e.clearInterval(o)}}var S=!1,C=window.console.error,w=n(e=>{S||r(window,e)}),T=c(window,w,{captureConsoleError:!0,shouldCaptureConsoleError:()=>!w.isNonCrashFull(),captureResourceErrors:!0,logPrefix:`[PhaserGame]`}),E=null;document.currentScript?.hasAttribute(`data-report-freezes`)&&(E=x(window,e=>{try{C.call(window.console,`[PhaserGame]`,e.message)}catch{}w(e)})),window.__pillowfortStopRuntimeErrorCapture=()=>{S||(S=!0,T(),E?.(),E=null)}})();

;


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
