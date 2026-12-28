<script>
// ── Web Storage stand-ins ────────────────────────────────────────────
//
// The frame runs in an opaque origin, where touching localStorage or
// sessionStorage throws a SecurityError. Games commonly keep high scores and
// settings there, so give them in-memory Storage objects that last as long as
// the frame. Published games run on their own origin with real storage.
// TODO(b/579343925): Persist editor game storage across reloads, e.g. through
// the Pillowfort storage SDK host, instead of keeping it in memory.
(function() {
  function createMemoryStorage() {
    var items = new Map();
    var storage = {
      getItem: function(key) {
        key = String(key);
        return items.has(key) ? items.get(key) : null;
      },
      setItem: function(key, value) { items.set(String(key), String(value)); },
      removeItem: function(key) { items.delete(String(key)); },
      clear: function() { items.clear(); },
      key: function(index) {
        var keys = Array.from(items.keys());
        return index >= 0 && index < keys.length ? keys[index] : null;
      }
    };
    Object.defineProperty(storage, 'length', {
      get: function() { return items.size; }
    });
    if (typeof Proxy === 'undefined') {
      return storage;
    }
    return new Proxy(storage, {
      get: function(target, prop, receiver) {
        if (prop in target || typeof prop === 'symbol') {
          return Reflect.get(target, prop, receiver);
        }
        return target.getItem(prop);
      },
      set: function(target, prop, value, receiver) {
        if (prop in target || typeof prop === 'symbol') {
          return Reflect.set(target, prop, value, receiver);
        }
        target.setItem(prop, value);
        return true;
      },
      deleteProperty: function(target, prop) {
        if (prop in target) {
          return Reflect.deleteProperty(target, prop);
        }
        target.removeItem(prop);
        return true;
      },
      has: function(target, prop) {
        return Reflect.has(target, prop) || items.has(String(prop));
      }
    });
  }
  ['localStorage', 'sessionStorage'].forEach(function(name) {
    try {
      if (window[name]) return;
    } catch (e) {
      // SecurityError: opaque origin. Fall through to the stand-in.
    }
    try {
      Object.defineProperty(window, name, {
        configurable: true,
        value: createMemoryStorage()
      });
    } catch (e) {
      // Leave the property alone if the browser won't let us replace it.
    }
  });
})();

// ── Gamepad API fallback ─────────────────────────────────────────────
//
// Sandboxed iframes without allow-same-origin run in an opaque origin where
// browsers or parent Permissions-Policy headers can still throw SecurityError
// on navigator.getGamepads() (b/593148714). Engines like Phaser poll it every
// frame without a try/catch, flooding errors or breaking the loop. Wrap it so
// blocked calls return [] while preserving real gamepads when permitted.
(function() {
  if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
    return;
  }
  var origGetGamepads = navigator.getGamepads;
  var safeGetGamepads = function() {
    try {
      return origGetGamepads.call(this);
    } catch (e) {
      return [];
    }
  };
  try {
    Object.defineProperty(navigator, 'getGamepads', {
      configurable: true,
      writable: true,
      enumerable: true,
      value: safeGetGamepads
    });
  } catch (e) {
    try {
      if (typeof Navigator !== 'undefined' && Navigator.prototype) {
        Object.defineProperty(Navigator.prototype, 'getGamepads', {
          configurable: true,
          writable: true,
          enumerable: true,
          value: safeGetGamepads
        });
      }
    } catch (e2) {}
  }
})();

// ── ServiceWorker API fallback ───────────────────────────────────────
//
// Reading navigator.serviceWorker in an opaque-origin sandboxed iframe throws
// SecurityError synchronously, even on defensive checks like
// `if (navigator.serviceWorker)`. Remove the configurable property so both
// `'serviceWorker' in navigator` and `navigator.serviceWorker` are safe/falsy,
// falling back to an undefined getter if deletion is disallowed, while leaving
// permitted contexts untouched.
(function() {
  if (typeof navigator === 'undefined') return;
  try {
    void navigator.serviceWorker;
    return;
  } catch (e) {
    // SecurityError: opaque sandboxed origin. Fall through to safe removal/getter.
  }
  try {
    delete navigator.serviceWorker;
  } catch (e) {}
  try {
    if (typeof Navigator !== 'undefined' && Navigator.prototype) {
      delete Navigator.prototype.serviceWorker;
    }
  } catch (e) {}
  if (!('serviceWorker' in navigator)) return;
  try {
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      enumerable: true,
      get: function() { return undefined; }
    });
  } catch (e) {
    try {
      if (typeof Navigator !== 'undefined' && Navigator.prototype) {
        Object.defineProperty(Navigator.prototype, 'serviceWorker', {
          configurable: true,
          enumerable: true,
          get: function() { return undefined; }
        });
      }
    } catch (e2) {}
  }
})();

// ── Fetch Assets Securely via the Parent ─────────────────────────────
//
// Note pitfalls:
//
// 1. Sandboxed Iframe Base URL:
//    The game iframe must be sandboxed for security, running under a unique 'blob:' URL in an opaque origin.
//    When the browser tries to load relative resources (like script src="js/main.js"), resolving relative
//    paths against a blob URL throws a DOM SyntaxError.
//    If we inject a base href pointing to the backend's file-serving URL to allow relative paths, the
//    browser performs direct HTTP requests. However, requests from an opaque origin carry no
//    authentication cookies, so the backend and the login proxies reject them.
//
// 2. SameSite / CORS localhost:
//    To support development on localhost (e.g. fe=LOCAL / localhost:5173), the main page origin is cross-origin
//    from the production backend. Even if we configure 'withCredentials=true' or 'crossOrigin=use-credentials'
//    on asset fetches, modern browser security engines block 3rd party cookies on cross-site requests under
//    standard SameSite=Lax policies. The backend fails to authenticate the requests and redirects them to
//    corporate Google SSO (302 Found), triggering a fatal CORS blocking error.
//
// The above are addressed by a PostMessage Asset Bridge:
//    We bypass the browser's network layer entirely for relative game assets. We inject a monkeypatch script
//    at the top of the iframe HTML to intercept all asset-loading APIs (XMLHttpRequest, fetch, Image constructor,
//    and DOM media elements).
//    When a game tries to load an asset (like "assets/bird.png"), the override catches it, pauses the request,
//    and posts a message back to the React parent window.
//    The React parent window, running in the main authenticated context, reads the file from its project
//    files cache and posts back its bytes (an ArrayBuffer) and MIME type.
//    The iframe override wraps the bytes in a Blob URL of its own origin and points the request at it,
//    resolving the fetch successfully without ever hitting the network or cross-origin barriers!
//    (A Blob URL created by the parent would belong to the parent's origin, which the opaque frame can't load.)

var ASSET_FETCH_TIMEOUT_MS = 15000;

function isAssetUrl(url) {
  if (!url) return false;
  var str = String(url);
  return (
    !str.startsWith('http:') &&
    !str.startsWith('https:') &&
    !str.startsWith('data:') &&
    !str.startsWith('blob:') &&
    !str.startsWith('//')
  );
}

// The iframe document is a blob: URL (opaque path, no document base URL), so
// the browser cannot resolve protocol-relative URLs ("//cdn.example.com/x.js")
// against it. Give them an explicit https: scheme so they still load.
function resolveProtocolRelative(url) {
  if (typeof url === 'string' && url.startsWith('//')) {
    return 'https:' + url;
  }
  return url;
}

/**
 * Sends an asset-fetch request to the parent window via postMessage and
 * invokes callback(err, objectUrl) with a Blob URL created in this frame.
 * Includes a timeout to prevent silent hangs if the parent never replies.
 */
function requestAssetFromParent(url, callback) {
  var requestId = Math.random().toString(36).slice(2);
  var timer = setTimeout(function() {
    window.removeEventListener('message', onMessage);
    callback(new Error('Asset fetch timed out after ' + ASSET_FETCH_TIMEOUT_MS + 'ms: ' + url));
  }, ASSET_FETCH_TIMEOUT_MS);
  function onMessage(e) {
    // Only the parent (the editor) answers asset requests.
    if (e.source !== window.parent) return;
    if (e.data && e.data.type === 'phaser-fetch-asset-response' && e.data.requestId === requestId) {
      clearTimeout(timer);
      window.removeEventListener('message', onMessage);
      if (e.data.error) {
        callback(new Error(e.data.error));
      } else if (Object.prototype.toString.call(e.data.data) === '[object ArrayBuffer]') {
        var blob = new Blob([e.data.data], {
          type: typeof e.data.mimeType === 'string' ? e.data.mimeType : ''
        });
        callback(null, URL.createObjectURL(blob));
      } else {
        callback(new Error('Malformed asset response for ' + url));
      }
    }
  }
  window.addEventListener('message', onMessage);
  window.parent.postMessage({
    type: 'phaser-fetch-asset',
    requestId: requestId,
    url: url
  }, '*');
}

// 1. Intercept XMLHttpRequest (used by Phaser's Loader)
var originalOpen = XMLHttpRequest.prototype.open;
var originalSend = XMLHttpRequest.prototype.send;

XMLHttpRequest.prototype.open = function(method, url) {
  this._interceptedUrl = url;
  this._interceptedMethod = method;
  if (isAssetUrl(url)) {
    return originalOpen.call(this, method, 'data:,', true);
  }
  var args = Array.prototype.slice.call(arguments);
  args[1] = resolveProtocolRelative(url);
  return originalOpen.apply(this, args);
};

XMLHttpRequest.prototype.send = function(body) {
  var xhr = this;
  var url = xhr._interceptedUrl;
  if (isAssetUrl(url)) {
    // Save responseType — browsers reset it when open() is called again.
    var savedResponseType = xhr.responseType;
    requestAssetFromParent(url, function(err, objectUrl) {
      if (err) {
        xhr.dispatchEvent(new Event('error'));
      } else {
        originalOpen.call(xhr, xhr._interceptedMethod, objectUrl, true);
        xhr.responseType = savedResponseType;
        originalSend.call(xhr, body);
      }
    });
    return;
  }
  return originalSend.apply(this, arguments);
};

// 2. Intercept fetch()
var originalFetch = window.fetch;
window.fetch = function(input, init) {
  var url = typeof input === 'string' ? input : (input instanceof URL ? input.href : (input && input.url));
  if (isAssetUrl(url)) {
    return new Promise(function(resolve, reject) {
      // Merge a Request's options with init now, as the native fetch() does,
      // so its headers and signal carry over and bad options reject up front.
      // OriginalRequest is the native constructor that block 2b saves.
      var options = typeof OriginalRequest === 'function' &&
          input instanceof OriginalRequest
        ? new OriginalRequest(input, init)
        : init;
      requestAssetFromParent(url, function(err, objectUrl) {
        if (err) {
          reject(err);
        } else {
          originalFetch(objectUrl, options).then(resolve, reject);
        }
      });
    });
  }
  if (typeof input === 'string' && input.startsWith('//')) {
    return originalFetch.call(this, resolveProtocolRelative(input), init);
  }
  return originalFetch.apply(this, arguments);
};

// 2b. Intercept the Request constructor.
// Libraries built on the Fetch API (e.g. Three.js FileLoader, behind
// GLTFLoader and AudioLoader) call fetch(new Request(url)). The native
// constructor resolves url against the blob: document and throws on relative
// paths, so build the Request on a placeholder URL and report the asset path
// as its url, which the fetch() patch above routes through the parent.
var OriginalRequest = window.Request;
if (typeof OriginalRequest === 'function') {
  // Also on clones, which the native clone() would give the placeholder URL.
  var withAssetUrl = function(request, url) {
    Object.defineProperty(request, 'url', {value: url});
    Object.defineProperty(request, 'clone', {
      value: function() {
        return withAssetUrl(OriginalRequest.prototype.clone.call(request), url);
      }
    });
    return request;
  };
  window.Request = function(input, init) {
    var isRequest = input instanceof OriginalRequest;
    var url = isRequest ? input.url : input;
    if (typeof url === 'string' && isAssetUrl(url)) {
      return withAssetUrl(
        new OriginalRequest(isRequest ? input : 'data:,', init), url);
    }
    return new OriginalRequest(resolveProtocolRelative(input), init);
  };
  window.Request.prototype = OriginalRequest.prototype;
}

var MEDIA_TAGS = {img: true, audio: true, video: true, source: true};

function reloadParentMediaIfSource(element) {
  if (element.tagName &&
      element.tagName.toLowerCase() === 'source' &&
      element.parentNode &&
      typeof element.parentNode.load === 'function') {
    try {
      element.parentNode.load();
    } catch (e) {}
  }
}

// Helper: overrides the 'src' property of a media element to route asset
// loads through the parent Comlink bridge.
// NOTE: The fallback path uses element.setAttribute('src', ...) which writes
// directly to the DOM attribute without re-triggering this property setter,
// avoiding an infinite loop. This invariant depends on setAttribute NOT being
// overridden by any polyfill or library to sync back to the property.
function overrideSrcProperty(element) {
  Object.defineProperty(element, 'src', {
    set: function(value) {
      element._pendingAssetSrc = null;
      element._assetRequestToken = (element._assetRequestToken || 0) + 1;
      var token = element._assetRequestToken;
      if (isAssetUrl(value)) {
        requestAssetFromParent(value, function(err, objectUrl) {
          if (element._assetRequestToken !== token) return;
          if (err) {
            // Let loaders listening for 'error' (Three.js ImageLoader, Phaser)
            // fail instead of waiting forever.
            element.dispatchEvent(new Event('error'));
          } else {
            element.setAttribute('src', objectUrl);
            reloadParentMediaIfSource(element);
          }
        });
      } else {
        element.setAttribute('src', resolveProtocolRelative(value));
        reloadParentMediaIfSource(element);
      }
    },
    get: function() {
      return element.getAttribute('src') || '';
    },
    configurable: true
  });
}

// 3. Intercept document.createElement (for dynamic img/audio/video/source tags)
var originalCreateElement = document.createElement;
document.createElement = function(tagName) {
  var element = originalCreateElement.apply(document, arguments);
  var tag = tagName.toLowerCase();
  if (MEDIA_TAGS[tag]) {
    overrideSrcProperty(element);
  }
  return element;
};

// 3b. Intercept document.createElementNS for HTML media elements.
// Three.js's ImageLoader (behind TextureLoader and CubeTextureLoader) creates
// its images with createElementNS('http://www.w3.org/1999/xhtml', 'img'),
// which bypasses the createElement patch above.
var HTML_NAMESPACE = 'http://www.w3.org/1999/xhtml';
var originalCreateElementNS = document.createElementNS;
document.createElementNS = function(namespaceURI, qualifiedName) {
  var element = originalCreateElementNS.apply(document, arguments);
  var tag = String(qualifiedName).toLowerCase();
  if (namespaceURI === HTML_NAMESPACE && MEDIA_TAGS[tag]) {
    overrideSrcProperty(element);
  }
  return element;
};

// 4. Intercept the Image constructor.
// Preserve the prototype chain so that (new Image()) instanceof Image === true.
var OriginalImage = window.Image;
window.Image = function() {
  var img = new OriginalImage(arguments[0], arguments[1]);
  overrideSrcProperty(img);
  return img;
};
window.Image.prototype = OriginalImage.prototype;

// 4b. Observe DOM-inserted media elements (innerHTML, insertAdjacentHTML,
// setAttribute). HTML parsed into the DOM bypasses createElement / Image,
// so relative src attributes would otherwise fail against the blob: origin.
var MEDIA_SRC_SELECTOR = 'img[src], audio[src], video[src], source[src]';

function isHtmlMediaElement(node) {
  if (!node || node.nodeType !== 1 || !node.tagName) return false;
  if (node.namespaceURI && node.namespaceURI !== HTML_NAMESPACE) return false;
  return Boolean(MEDIA_TAGS[node.tagName.toLowerCase()]);
}

function rewriteMediaElementSrc(element) {
  if (!isHtmlMediaElement(element)) return;
  var rawSrc = element.getAttribute('src');
  if (!rawSrc || !rawSrc.trim()) {
    if (element._pendingAssetSrc) {
      element._pendingAssetSrc = null;
      element._assetRequestToken = (element._assetRequestToken || 0) + 1;
    }
    return;
  }
  if (rawSrc.startsWith('//')) {
    element._pendingAssetSrc = null;
    element._assetRequestToken = (element._assetRequestToken || 0) + 1;
    element.setAttribute('src', resolveProtocolRelative(rawSrc));
    reloadParentMediaIfSource(element);
    return;
  }
  if (!isAssetUrl(rawSrc)) {
    if (element._pendingAssetSrc) {
      element._pendingAssetSrc = null;
      element._assetRequestToken = (element._assetRequestToken || 0) + 1;
    }
    return;
  }
  if (element._pendingAssetSrc === rawSrc) {
    return;
  }
  element._pendingAssetSrc = rawSrc;
  element._assetRequestToken = (element._assetRequestToken || 0) + 1;
  var token = element._assetRequestToken;
  requestAssetFromParent(rawSrc, function(err, objectUrl) {
    if (element._assetRequestToken !== token) return;
    element._pendingAssetSrc = null;
    if (element.getAttribute('src') !== rawSrc) return;
    if (err) {
      element.dispatchEvent(new Event('error'));
    } else {
      element.setAttribute('src', objectUrl);
      reloadParentMediaIfSource(element);
    }
  });
}

function scanMediaTree(node) {
  if (!node || node.nodeType !== 1) return;
  if (isHtmlMediaElement(node)) {
    rewriteMediaElementSrc(node);
  }
  if (node.firstElementChild && typeof node.querySelectorAll === 'function') {
    var descendants = node.querySelectorAll(MEDIA_SRC_SELECTOR);
    for (var i = 0; i < descendants.length; i++) {
      rewriteMediaElementSrc(descendants[i]);
    }
  }
}

if (typeof MutationObserver === 'function') {
  var observeRoot = document.documentElement || document;
  if (observeRoot) {
    if (window.__pillowfortAssetObserver) {
      try {
        window.__pillowfortAssetObserver.disconnect();
      } catch (e) {}
    }
    var assetObserver = new MutationObserver(function(mutations) {
      for (var i = 0; i < mutations.length; i++) {
        var mutation = mutations[i];
        if (mutation.type === 'attributes') {
          rewriteMediaElementSrc(mutation.target);
        } else if (mutation.type === 'childList') {
          for (var j = 0; j < mutation.addedNodes.length; j++) {
            scanMediaTree(mutation.addedNodes[j]);
          }
        }
      }
    });
    assetObserver.observe(observeRoot, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['src']
    });
    window.__pillowfortAssetObserver = assetObserver;
    scanMediaTree(observeRoot);
  }
}

// 5. Forward keyboard shortcuts to the parent window.
// Keydown events inside the sandboxed iframe don't propagate to the
// parent's window listeners. We relay modifier-key combos (Ctrl/Cmd + key)
// and Escape so React-handled shortcuts (Ctrl+K, Ctrl+P, Escape, etc.)
// work even when the game iframe has focus.
// Important: we do NOT call e.preventDefault() here — the Phaser/ThreeJS
// editor bridge may also need these events for its own functionality.
document.addEventListener('keydown', function(e) {
  if (!((e.ctrlKey || e.metaKey) || e.key === 'Escape')) return;
  if (
    (e.ctrlKey || e.metaKey) &&
    !e.shiftKey &&
    !e.altKey &&
    typeof e.key === 'string' &&
    e.key.toLowerCase() === 'z'
  ) {
    var target = e.target;
    var tag =
      target && typeof target.tagName === 'string'
        ? target.tagName.toLowerCase()
        : '';
    if (
      tag === 'input' ||
      tag === 'textarea' ||
      tag === 'select' ||
      (target && target.isContentEditable)
    ) {
      return;
    }
  }
  window.parent.postMessage({
    type: 'playground-keydown',
    key: e.key,
    code: e.code,
    ctrlKey: e.ctrlKey,
    metaKey: e.metaKey,
    shiftKey: e.shiftKey,
    altKey: e.altKey,
    repeat: e.repeat,
  }, '*');
});

// Cmd/Ctrl+P (with or without Shift) is the parent's Play/Stop and
// Pause/Resume shortcut; Cmd/Ctrl+K toggles the prompt bar; Cmd/Ctrl+\ toggles
// the conversation thread. Forwarding alone doesn't stop the browser's Print
// dialog or search/omnibox bar for a keypress inside this iframe, so prevent
// default here. This lives in the bridge rather than phaser-editor.js /
// threejs-editor.js because those only listen for keys while in edit mode, and
// the shortcuts must also work in play mode and for both engines. Capture
// phase, so a game that stops propagation can't bring browser shortcuts back.
// Matches the parent's check: ⌘ on Mac (where Ctrl+P/K have native text
// bindings), Ctrl elsewhere, and the typed letter (or backslash).
var isMacPlatform = (function() {
  var platform = navigator.platform || navigator.userAgent || '';
  return /Mac/i.test(platform) && !/iPhone|iPad|iPod/i.test(platform);
})();
window.addEventListener('keydown', function(e) {
  var isModifierPressed = isMacPlatform
    ? e.metaKey && !e.ctrlKey
    : e.ctrlKey && !e.metaKey;
  if (!isModifierPressed || e.altKey) return;
  // Prefer the typed letter, so layouts such as Dvorak (where the physical P
  // key types R and physical K key types V) keep their own shortcuts. Only
  // when the layout doesn't type Latin letters at all (e.g. Cyrillic, where
  // e.key is 'з' or 'л') fall back to the physical key.
  var key = e.key || '';
  var typesLatinLetter = /^[a-z]$/i.test(key);
  var lowerKey = key.toLowerCase();
  var isPKey = typesLatinLetter ? lowerKey === 'p' : e.code === 'KeyP';
  var isKKey = typesLatinLetter ? lowerKey === 'k' : e.code === 'KeyK';
  var isBackslashKey =
    key === '\\' || (!typesLatinLetter && e.code === 'Backslash');
  if (isPKey || isKKey || isBackslashKey) {
    e.preventDefault();
  }
}, true);

// 6. Forward pointer presses to the parent window.
// Pointer events inside the sandboxed iframe never reach the parent's
// document, so the parent cannot tell "the user clicked the game" apart from
// "the pointer merely moved over the game" (the editor focuses the iframe on
// pointerenter, which makes window blur an unreliable proxy). Relaying an
// explicit press lets parent UI — e.g. the agent box — dismiss itself only on
// a genuine click. Capture phase so the game cannot swallow it, and no
// preventDefault so gameplay is unaffected.
document.addEventListener('pointerdown', function() {
  window.parent.postMessage({type: 'playground-pointerdown'}, '*');
}, true);

// 7. Forward pointer lock changes to the parent window.
// Play mode treats pointer lock as active game focus so any click-to-focus
// nudge toast is dismissed when a game locks the cursor.
document.addEventListener('pointerlockchange', function() {
  window.parent.postMessage({
    type: 'playground-pointerlock-change',
    locked: Boolean(document.pointerLockElement),
  }, '*');
});
</script>
<script data-report-freezes="">
(function(){var e=/^Failed to load: (?:https?:)?\/\/www\.gstatic\.com\/pillowfort\/(?:dev-[0-9a-f]+\/)?(?:storage|touch-gamepad|multiplayer)\/v\d+\.js(?:[?#].*)?$/i;function t(t){return!t.message.startsWith(`console.error: `)&&!t.message.startsWith(`WebGL `)&&!t.message.startsWith(`Game froze`)&&!t.message.startsWith(`ERROR: Condition "!is_inside_tree()" is true.`)&&!e.test(t.message)}function n(e,n=50){let r=0,a=0,o=new Set;return Object.assign(s=>{let c={...s,message:i(s.message,2e3),stack:i(s.stack,8e3)},l=[c.message,c.source??``,c.line??0].join(`|`);if(o.has(l))return;let u=t(c);(u?r>=n:a>=n)||(o.add(l),u?r+=1:a+=1,e(c))},{isNonCrashFull:()=>a>=n})}function r(e,t,n=`*`){try{e.parent.postMessage({type:`phaser-error`,message:t.message,source:t.source??``,line:t.line??0,column:t.column??0,stack:t.stack,timestamp:t.timestamp},n)}catch{}}function i(e,t){return e.length>t?`${e.slice(0,t)}...`:e}var a=[`ResizeObserver loop completed with undelivered notifications`,`ResizeObserver loop limit exceeded`],o=/(?:chrome|moz|safari|safari-web)-extension:\/\//i,s=new Map([[`InvalidStateError`,[`Failed to start the audio device`,`AudioDestinationNode is not initialized`]],[`SecurityError`,[`Pointer lock cannot be acquired immediately`]],[`WrongDocumentError`,[`The document is not visible`,`The document is not focused`,`The root document is not active`,`The root document of this element is not valid for pointer lock`]]]);function c(e,t,n={}){let{captureConsoleError:r=!1,shouldCaptureConsoleError:i,captureResourceErrors:a=!1,ignoreErrorMessage:o,logPrefix:s}=n,c=e.console.error,p=(...t)=>{if(s)try{c.apply(e.console,[s,...t])}catch{}},y=(e,{source:n,line:r,column:i,stack:a=``}={})=>{t({message:e,...n!==void 0&&{source:n},...r!==void 0&&{line:r},...i!==void 0&&{column:i},stack:a,timestamp:new Date().toISOString()})},b=new AbortController,{signal:x}=b;return e.addEventListener(`error`,t=>{let n=t.target;if(n&&n!==e&&n!==t.currentTarget){if(!a||!l(n)||n.hasAttribute(`data-pillowfort-optional`))return;let e=(n.getAttribute(`src`)??n.getAttribute(`href`)??``).trim();if(!e)return;let t=d(u(n)||e);p(`Failed to load resource:`,t),y(`Failed to load: ${t}`,{source:t,line:0,column:0});return}let r=Reflect.get(t,`message`);if(typeof r!=`string`||o?.(r)||h(r))return;let i=Reflect.get(t,`error`),s=Reflect.get(t,`filename`),c=Reflect.get(t,`lineno`),f=Reflect.get(t,`colno`),m=typeof s==`string`?d(s):``,_=typeof c==`number`?c:0,b=typeof f==`number`?f:0,x=i instanceof Error&&i.stack?String(i.stack):``;g(r,m,_,b,x)||v(m,x)||(p(r,`at`,`${m}:${_}`),y(r,{...m&&{source:m},..._?{line:_}:{},...b?{column:b}:{},stack:x}))},{capture:!0,signal:x}),e.addEventListener(`unhandledrejection`,e=>{let t=Reflect.get(e,`reason`),n=m(t,`name`);if(n===`NotAllowedError`||n===`AbortError`)return;let r=m(t,`stack`);if(v(``,r))return;let i=typeof t==`string`?t:m(t,`message`);if(!r.trim()&&i===`WKWebView API client did not respond to this postMessage`||_(n,i))return;let a=i?n?`${n}: ${i}`:i:String(t);p(`Uncaught (in promise)`,a),y(`Uncaught (in promise) ${a}`,{stack:r})},{signal:x}),e.addEventListener(`webglcontextlost`,e=>{let t=m(e,`statusMessage`),n=t?`: ${t}`:``;p(`WebGL context lost${n}`),y(`WebGL context lost${n}`)},{capture:!0,signal:x}),r&&(e.console.error=(...t)=>{try{c.apply(e.console,t)}catch{}if(!i||i())try{let e=[],n=``;for(let r of t)!n&&r instanceof Error&&r.stack&&(n=String(r.stack)),e.push(f(r));y(`console.error: ${e.join(` `)}`,{stack:n})}catch{}}),()=>{b.abort(),r&&(e.console.error=c)}}function l(e){let t=Reflect.get(e,`tagName`);return t===`SCRIPT`||t===`LINK`}function u(e){let t=Reflect.get(e,`src`);if(typeof t==`string`&&t)return t;let n=Reflect.get(e,`href`);return typeof n==`string`&&n?n:``}function d(e){let t=e;if(t.startsWith(`data:`)){let e=t.indexOf(`,`);e!==-1&&(t=`${t.slice(0,e+1)}...`)}return t.length>500?`${t.slice(0,500)}...`:t}function f(e){if(e instanceof Error)return`${e.name?`${e.name}: `:``}${e.message}`;if(typeof e==`string`)return e;if(p(e))try{return JSON.stringify(e)}catch{}return String(e)}function p(e){if(!e||typeof e!=`object`)return!1;if(Array.isArray(e))return e.length<=20;let t=Object.getPrototypeOf(e);return t!==Object.prototype&&t!==null?!1:Object.keys(e).length<=20}function m(e,t){if(typeof e!=`object`&&typeof e!=`function`||!e)return``;let n=Reflect.get(e,t);return typeof n==`string`?n:``}function h(e){return a.some(t=>e.startsWith(t))}function g(e,t,n,r,i){return(e===`Script error.`||e===`Script error`)&&!t&&n===0&&r===0&&!i.trim()}function _(e,t){let n=s.get(e);return n?n.some(e=>t.startsWith(e)):!1}function v(e,t){if(e)return o.test(e);if(!t)return!1;let n=t.split(`
`),r=n.find(e=>/^\s*at\s/.test(e))??n[0]??``;return o.test(r)}var y=250,b=1e3;function x(e,t){let n=new AbortController,r=e.performance.now(),i=0,a=!e.document.hidden;e.document.addEventListener(`visibilitychange`,()=>{a=!1},{signal:n.signal});let o=e.setInterval(()=>{let n=e.performance.now(),o=n-r-y;o>=b&&i<b/2&&a&&t({message:`Game froze for ${Math.round(o/1e3)} s`,stack:``,timestamp:new Date().toISOString()}),r=n,i=o,a=!e.document.hidden},y);return()=>{n.abort(),e.clearInterval(o)}}var S=!1,C=window.console.error,w=n(e=>{S||r(window,e)}),T=c(window,w,{captureConsoleError:!0,shouldCaptureConsoleError:()=>!w.isNonCrashFull(),captureResourceErrors:!0,logPrefix:`[PhaserGame]`}),E=null;document.currentScript?.hasAttribute(`data-report-freezes`)&&(E=x(window,e=>{try{C.call(window.console,`[PhaserGame]`,e.message)}catch{}w(e)})),window.__pillowfortStopRuntimeErrorCapture=()=>{S||(S=!0,T(),E?.(),E=null)}})();
</script>
<script>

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

</script>
