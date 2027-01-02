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
})()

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
