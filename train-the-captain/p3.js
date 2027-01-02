(() => {
  var __create = Object.create;
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __getProtoOf = Object.getPrototypeOf;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __commonJS = (cb, mod) => function __require() {
    try {
      return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
    } catch (e) {
      throw mod = 0, e;
    }
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
    // If the importer is in node compatibility mode or this is not an ESM
    // file that has been converted to a CommonJS file using a Babel-
    // compatible transform (i.e. "__esModule" has not been set), then set
    // "default" to the CommonJS "module.exports" for node compatibility.
    isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
    mod
  ));

  // ../tmp/pf-build-phaser-shim-Ri2rMP/phaser-global-shim.cjs
  var require_phaser_global_shim = __commonJS({
    "../tmp/pf-build-phaser-shim-Ri2rMP/phaser-global-shim.cjs"(exports, module) {
      module.exports = globalThis.Phaser;
    }
  });

  // src/main.ts
  var import_phaser2 = __toESM(require_phaser_global_shim());

  // ../opt/pillowfort/web-kit/platform.ts
  var HOST_STORAGE_TIMEOUT_MS = 2e3;
  var timedOutStorages = /* @__PURE__ */ new WeakSet();
  function getPillowfort() {
    return globalThis.pillowfort;
  }
  function callHostStorage(storage, fn) {
    if (timedOutStorages.has(storage)) {
      return Promise.reject(new Error("Host storage timed out"));
    }
    return new Promise((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        timedOutStorages.add(storage);
        console.warn(
          "[web-kit] host storage timed out; falling back to localStorage for this session."
        );
        reject(new Error("Host storage timed out"));
      }, HOST_STORAGE_TIMEOUT_MS);
      Promise.resolve().then(fn).then(
        (value) => {
          clearTimeout(timer);
          if (!settled) {
            settled = true;
            resolve(value);
          }
        },
        (err) => {
          clearTimeout(timer);
          if (!settled) {
            settled = true;
            reject(err);
          }
        }
      );
    });
  }
  function readLocalStorage(key, defaultValue) {
    try {
      const raw = globalThis.localStorage?.getItem(key);
      if (raw === null || raw === void 0) return defaultValue;
      return JSON.parse(raw);
    } catch {
      return defaultValue;
    }
  }
  function writeLocalStorage(key, value) {
    try {
      if (value === void 0) {
        globalThis.localStorage?.removeItem(key);
        return;
      }
      const serialized = JSON.stringify(value);
      if (serialized !== void 0) {
        globalThis.localStorage?.setItem(key, serialized);
      }
    } catch {
    }
  }
  async function loadState(key, defaultValue) {
    const storage = getPillowfort()?.storage;
    if (storage?.get) {
      try {
        const value = await callHostStorage(
          storage,
          () => storage.get(key, defaultValue)
        );
        return value === null || value === void 0 ? defaultValue : value;
      } catch {
      }
    }
    return readLocalStorage(key, defaultValue);
  }
  async function saveState(key, value) {
    const storage = getPillowfort()?.storage;
    if (storage?.set) {
      try {
        return await callHostStorage(storage, () => storage.set(key, value));
      } catch {
      }
    }
    writeLocalStorage(key, value);
    return value;
  }

  // ../opt/pillowfort/web-kit/audio.ts
  function clamp01(v) {
    return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0;
  }
  async function readSavedMute(key) {
    const val = await loadState(key, null);
    return typeof val === "boolean" ? val : null;
  }
  function writeSavedMute(key, muted) {
    void saveState(key, muted);
  }
  function createAudio(options = {}) {
    let bgmVolume = clamp01(options.bgmVolume ?? 0.5);
    let sfxVolume = clamp01(options.sfxVolume ?? 0.8);
    let muted = Boolean(options.muted ?? false);
    const muteStorageKey = options.muteStorageKey;
    const defaultSfxMinGapMs = Math.max(0, options.defaultSfxMinGapMs ?? 40);
    const now = options.now ?? (() => performance.now());
    let ctx = null;
    let masterGain = null;
    let bgmGain = null;
    let sfxGain = null;
    let disposed = false;
    let muteExplicitlySet = false;
    const rawBytes = /* @__PURE__ */ new Map();
    const decoded = /* @__PURE__ */ new Map();
    const pendingLoads = /* @__PURE__ */ new Map();
    const registeredKeys = /* @__PURE__ */ new Set();
    const pendingDecodes = /* @__PURE__ */ new Map();
    const lastSfxAt = /* @__PURE__ */ new Map();
    let currentBgm = null;
    let pendingBgm = null;
    let loadingBgmKey = null;
    let bgmGeneration = 0;
    if (muteStorageKey) {
      void readSavedMute(muteStorageKey).then((saved) => {
        if (!disposed && !muteExplicitlySet && saved !== null) {
          muted = saved;
          syncGains();
        }
      });
    }
    function syncGains() {
      if (masterGain) masterGain.gain.value = muted ? 0 : 1;
      if (bgmGain) bgmGain.gain.value = bgmVolume;
      if (sfxGain) sfxGain.gain.value = sfxVolume;
    }
    function ensureContext() {
      if (disposed) return null;
      if (ctx) return ctx;
      const ctor = options.createContext ?? (() => {
        const AudioCtx = globalThis.AudioContext ?? globalThis.webkitAudioContext;
        if (!AudioCtx) throw new Error("AudioContext unavailable");
        return new AudioCtx();
      });
      try {
        ctx = ctor();
        masterGain = ctx.createGain();
        bgmGain = ctx.createGain();
        sfxGain = ctx.createGain();
        bgmGain.connect(masterGain);
        sfxGain.connect(masterGain);
        masterGain.connect(ctx.destination);
        syncGains();
        return ctx;
      } catch {
        ctx = null;
        return null;
      }
    }
    async function fetchBytes(url) {
      try {
        const res = await fetch(String(url));
        if (!res.ok) return null;
        return await res.arrayBuffer();
      } catch {
        return null;
      }
    }
    async function resolveBuffer(keyOrUrl) {
      if (disposed) return null;
      const cached = decoded.get(keyOrUrl);
      if (cached) return cached;
      const inflight = pendingDecodes.get(keyOrUrl);
      if (inflight) return inflight;
      const task = (async () => {
        try {
          const pendingLoad = pendingLoads.get(keyOrUrl);
          if (pendingLoad) {
            await pendingLoad;
            if (disposed) return null;
            const afterLoad = decoded.get(keyOrUrl);
            if (afterLoad) return afterLoad;
          }
          const audioCtx = ensureContext();
          if (!audioCtx) return null;
          let bytes = rawBytes.get(keyOrUrl);
          if (!bytes) {
            if (registeredKeys.has(keyOrUrl)) return null;
            const fetched = await fetchBytes(keyOrUrl);
            if (!fetched || disposed) return null;
            bytes = fetched;
          }
          const buf = await audioCtx.decodeAudioData(bytes.slice(0));
          if (disposed) return null;
          rawBytes.delete(keyOrUrl);
          decoded.set(keyOrUrl, buf);
          return buf;
        } catch {
          rawBytes.delete(keyOrUrl);
          return null;
        } finally {
          pendingDecodes.delete(keyOrUrl);
        }
      })();
      pendingDecodes.set(keyOrUrl, task);
      return task;
    }
    function stopBgm(fadeMs = 0) {
      bgmGeneration++;
      pendingBgm = null;
      loadingBgmKey = null;
      if (!currentBgm) return;
      const active = currentBgm;
      currentBgm = null;
      try {
        if (fadeMs > 0 && ctx && active.gain.gain.linearRampToValueAtTime) {
          const t = ctx.currentTime;
          active.gain.gain.cancelScheduledValues?.(t);
          active.gain.gain.setValueAtTime?.(active.gain.gain.value, t);
          active.gain.gain.linearRampToValueAtTime(0, t + fadeMs / 1e3);
          active.source.stop(t + fadeMs / 1e3);
        } else {
          active.source.stop();
        }
      } catch {
      }
    }
    function startBgmNow(key, opts, gen) {
      loadingBgmKey = key;
      void resolveBuffer(key).then((buffer) => {
        if (gen === bgmGeneration && loadingBgmKey === key) {
          loadingBgmKey = null;
        }
        if (disposed || gen !== bgmGeneration || !buffer || !ctx || !bgmGain) {
          return;
        }
        if (ctx.state === "suspended") {
          pendingBgm = { key, opts };
          return;
        }
        const source = ctx.createBufferSource();
        const gain = ctx.createGain();
        const targetVol = clamp01(opts.volume ?? 1);
        source.buffer = buffer;
        source.loop = opts.loop ?? true;
        source.connect(gain);
        gain.connect(bgmGain);
        const fadeMs = Math.max(0, opts.fadeMs ?? 0);
        if (fadeMs > 0 && gain.gain.linearRampToValueAtTime) {
          const t = ctx.currentTime;
          gain.gain.setValueAtTime?.(0, t);
          gain.gain.linearRampToValueAtTime(targetVol, t + fadeMs / 1e3);
        } else {
          gain.gain.value = targetVol;
        }
        source.onended = () => {
          if (currentBgm?.source === source) {
            currentBgm = null;
          }
        };
        source.start();
        currentBgm = { key, source, gain };
      });
    }
    function playBgm(keyOrUrl, opts = {}) {
      if (disposed) return;
      if (currentBgm?.key === keyOrUrl || loadingBgmKey === keyOrUrl) return;
      stopBgm(opts.fadeMs ?? 0);
      const gen = ++bgmGeneration;
      const audioCtx = ensureContext();
      if (!audioCtx || audioCtx.state === "suspended") {
        pendingBgm = { key: keyOrUrl, opts };
        return;
      }
      startBgmNow(keyOrUrl, opts, gen);
    }
    async function unlock() {
      if (disposed) return;
      const audioCtx = ensureContext();
      if (!audioCtx) return;
      if (audioCtx.state === "suspended") {
        try {
          await audioCtx.resume();
        } catch {
          return;
        }
      }
      if (audioCtx.state === "running") {
        abort.abort();
        if (pendingBgm && !disposed) {
          const { key, opts } = pendingBgm;
          pendingBgm = null;
          startBgmNow(key, opts, bgmGeneration);
        }
      }
    }
    const abort = new AbortController();
    const win = globalThis.window;
    if (win?.addEventListener) {
      const onGesture = () => {
        void unlock();
      };
      win.addEventListener("pointerdown", onGesture, { signal: abort.signal });
      win.addEventListener("keydown", onGesture, { signal: abort.signal });
    }
    return {
      get context() {
        return ctx;
      },
      get bgmGain() {
        return bgmGain;
      },
      get sfxGain() {
        return sfxGain;
      },
      unlock,
      async load(tracks) {
        if (disposed) return { loaded: [], failed: Object.keys(tracks) };
        const loaded = [];
        const failed = [];
        await Promise.all(
          Object.entries(tracks).map(([key, url]) => {
            registeredKeys.add(key);
            const task = (async () => {
              const bytes = await fetchBytes(url);
              if (!bytes || disposed) {
                failed.push(key);
                return;
              }
              if (ctx) {
                try {
                  const buf = await ctx.decodeAudioData(bytes.slice(0));
                  if (disposed) {
                    failed.push(key);
                    return;
                  }
                  decoded.set(key, buf);
                  loaded.push(key);
                  return;
                } catch {
                  failed.push(key);
                  return;
                }
              }
              rawBytes.set(key, bytes);
              loaded.push(key);
            })();
            const tracked = task.finally(() => {
              if (pendingLoads.get(key) === tracked) {
                pendingLoads.delete(key);
              }
            });
            pendingLoads.set(key, tracked);
            return tracked;
          })
        );
        return { loaded, failed };
      },
      playBgm,
      stopBgm,
      playSfx(keyOrUrl, opts = {}) {
        if (disposed || muted) return;
        const audioCtx = ensureContext();
        if (!audioCtx || audioCtx.state === "suspended" || !sfxGain) return;
        const minGap = opts.minGapMs ?? defaultSfxMinGapMs;
        const t = now();
        const prev = lastSfxAt.get(keyOrUrl);
        if (minGap > 0 && prev !== void 0 && t - prev < minGap) return;
        lastSfxAt.set(keyOrUrl, t);
        void resolveBuffer(keyOrUrl).then((buffer) => {
          if (disposed || muted || !buffer || !ctx || !sfxGain) return;
          const source = ctx.createBufferSource();
          const gain = ctx.createGain();
          source.buffer = buffer;
          const baseRate = opts.rate ?? 1;
          const jitter = opts.jitter ?? 0;
          if (source.playbackRate) {
            source.playbackRate.value = jitter > 0 ? Math.max(0.25, baseRate + (Math.random() * 2 - 1) * jitter) : baseRate;
          }
          gain.gain.value = clamp01(opts.volume ?? 1);
          source.connect(gain);
          gain.connect(sfxGain);
          source.start();
        });
      },
      setMuted(next) {
        muteExplicitlySet = true;
        muted = Boolean(next);
        syncGains();
        if (muteStorageKey) writeSavedMute(muteStorageKey, muted);
      },
      toggleMute() {
        muteExplicitlySet = true;
        muted = !muted;
        syncGains();
        if (muteStorageKey) writeSavedMute(muteStorageKey, muted);
        return muted;
      },
      isMuted: () => muted,
      setBgmVolume(volume) {
        bgmVolume = clamp01(volume);
        syncGains();
      },
      setSfxVolume(volume) {
        sfxVolume = clamp01(volume);
        syncGains();
      },
      dispose() {
        disposed = true;
        stopBgm();
        abort.abort();
        const toClose = ctx;
        ctx = null;
        masterGain = null;
        bgmGain = null;
        sfxGain = null;
        void toClose?.close?.().catch(() => {
        });
      }
    };
  }

  // src/audio.ts
  var GameAudio = class {
    mgr;
    loaded = false;
    bgmStarted = false;
    constructor() {
      this.mgr = createAudio({
        bgmVolume: 0.32,
        sfxVolume: 0.72,
        muteStorageKey: "train_captain_muted",
        defaultSfxMinGapMs: 45
      });
    }
    async initAndUnlock() {
      this.mgr.unlock();
      if (!this.loaded) {
        this.loaded = true;
        await this.mgr.load({
          bgm: "assets/audio/bgm_stadium.mp3",
          click: "assets/audio/sfx_click.wav",
          shot: "assets/audio/sfx_label_shot.wav",
          pass: "assets/audio/sfx_label_pass.wav",
          scan: "assets/audio/sfx_scan.wav",
          correct: "assets/audio/sfx_correct.wav",
          wrong: "assets/audio/sfx_wrong.wav",
          stageClear: "assets/audio/sfx_stage_clear.wav",
          fanfareHigh: "assets/audio/sfx_fanfare_high.wav",
          fanfareLow: "assets/audio/sfx_fanfare_low.wav"
        });
      }
      if (!this.bgmStarted) {
        this.bgmStarted = true;
        this.mgr.playBgm("bgm", { loop: true, volume: 0.32, fadeMs: 600 });
      }
    }
    isMuted() {
      return this.mgr.isMuted();
    }
    toggleMute() {
      this.mgr.toggleMute();
      return this.mgr.isMuted();
    }
    playClick() {
      this.mgr.playSfx("click", { volume: 0.65, jitter: 0.04 });
    }
    playLabel(type) {
      this.mgr.playSfx(type === "shot" ? "shot" : "pass", { volume: 0.75, jitter: 0.03 });
    }
    playScan() {
      this.mgr.playSfx("scan", { volume: 0.65 });
    }
    playConfirm(isRight) {
      this.mgr.playSfx(isRight ? "correct" : "wrong", { volume: 0.75 });
    }
    playStageClear() {
      this.mgr.playSfx("stageClear", { volume: 0.75 });
    }
    playResult(stars) {
      this.mgr.playSfx(stars >= 2 ? "fanfareHigh" : "fanfareLow", { volume: 0.8 });
    }
  };

  // src/scenes/StadiumScene.ts
  var import_phaser = __toESM(require_phaser_global_shim());
  var StadiumScene = class extends import_phaser.default.Scene {
    bgImage = null;
    vignette = null;
    motes = [];
    elapsed = 0;
    constructor() {
      super("StadiumScene");
    }
    preload() {
      this.load.image("stadium_bg", "assets/backgrounds/stadium_bg.png");
      this.load.image("icon_shot", "assets/sprites/icon_shot.png");
      this.load.image("icon_pass", "assets/sprites/icon_pass.png");
      this.load.image("star_gold", "assets/sprites/star_gold.png");
      this.load.image("captains_eye", "assets/sprites/captains_eye.png");
    }
    create() {
      this.elapsed = 0;
      this.motes = [];
      const { width, height } = this.scale;
      this.bgImage = this.add.image(width / 2, height / 2, "stadium_bg").setDepth(0);
      this.vignette = this.add.rectangle(width / 2, height / 2, width, height, 402962, 0.22).setDepth(1);
      this.layoutBackground(width, height);
      for (let i = 0; i < 24; i++) {
        const r = import_phaser.default.Math.FloatBetween(2, 5.5);
        const color = i % 3 === 0 ? 16773286 : 16237361;
        const mote = this.add.circle(
          import_phaser.default.Math.FloatBetween(0, width),
          import_phaser.default.Math.FloatBetween(0, height),
          r,
          color,
          0.35
        ).setDepth(2);
        this.motes.push({
          sprite: mote,
          vx: import_phaser.default.Math.FloatBetween(-12, 12),
          vy: import_phaser.default.Math.FloatBetween(-18, -6),
          baseAlpha: import_phaser.default.Math.FloatBetween(0.18, 0.45),
          phase: import_phaser.default.Math.FloatBetween(0, Math.PI * 2)
        });
      }
      this.scale.on("resize", this.handleResize, this);
      this.events.once("shutdown", () => {
        this.scale.off("resize", this.handleResize, this);
      });
    }
    handleResize(gameSize) {
      if (!this.scene.isActive()) return;
      this.layoutBackground(gameSize.width, gameSize.height);
    }
    layoutBackground(width, height) {
      if (!this.bgImage || !this.vignette) return;
      const tex = this.textures.get("stadium_bg").getSourceImage();
      const imgW = tex?.width || 2048;
      const imgH = tex?.height || 1024;
      const coverScale = Math.max(width / imgW, height / imgH) * 1.03;
      this.bgImage.setPosition(width / 2, height / 2).setScale(coverScale);
      this.vignette.setPosition(width / 2, height / 2).setSize(width, height);
    }
    update(_time, delta) {
      this.stepSimulation(delta / 1e3);
    }
    stepSimulation(dtSec) {
      const dt = Math.min(dtSec, 0.05);
      this.elapsed += dt;
      const { width, height } = this.scale;
      if (this.bgImage) {
        this.bgImage.x = width / 2 + Math.sin(this.elapsed * 0.35) * 6;
        this.bgImage.y = height / 2 + Math.cos(this.elapsed * 0.28) * 3;
      }
      for (const m of this.motes) {
        m.sprite.x += m.vx * dt;
        m.sprite.y += m.vy * dt;
        m.sprite.alpha = m.baseAlpha * (0.65 + 0.35 * Math.sin(this.elapsed * 2.1 + m.phase));
        if (m.sprite.y < -12) {
          m.sprite.y = height + 12;
          m.sprite.x = import_phaser.default.Math.FloatBetween(0, width);
        }
        if (m.sprite.x < -12) m.sprite.x = width + 12;
        if (m.sprite.x > width + 12) m.sprite.x = -12;
      }
    }
    triggerLabelVfx(type) {
      if (!this.scene.isActive()) return;
      const { width, height } = this.scale;
      const key = type === "shot" ? "icon_shot" : "icon_pass";
      const startX = type === "shot" ? width * 0.2 : width * 0.8;
      const endX = type === "shot" ? width * 0.82 : width * 0.18;
      const startY = height * 0.82;
      const peakY = type === "shot" ? height * 0.22 : height * 0.36;
      const icon = this.add.image(startX, startY, key).setScale(0.26).setDepth(5).setAlpha(0.95);
      this.tweens.add({
        targets: icon,
        x: endX,
        y: peakY,
        scale: 0.42,
        angle: type === "shot" ? 28 : -20,
        alpha: 0,
        duration: 720,
        ease: "Cubic.easeOut",
        onComplete: () => icon.destroy()
      });
    }
    triggerScanPulse() {
      if (!this.scene.isActive()) return;
      const { width, height } = this.scale;
      const ring = this.add.circle(width / 2, height / 2, 36, 16237361, 0).setStrokeStyle(5, 16773286, 0.9).setDepth(5);
      this.tweens.add({
        targets: ring,
        scale: 9,
        alpha: 0,
        duration: 680,
        ease: "Quad.easeOut",
        onComplete: () => ring.destroy()
      });
    }
    triggerCelebration(stars) {
      if (!this.scene.isActive()) return;
      const { width, height } = this.scale;
      const count = stars === 3 ? 22 : stars === 2 ? 12 : 6;
      for (let i = 0; i < count; i++) {
        const startX = import_phaser.default.Math.FloatBetween(width * 0.15, width * 0.85);
        const star = this.add.image(startX, height + 30, "star_gold").setScale(import_phaser.default.Math.FloatBetween(0.14, 0.26)).setDepth(6);
        this.tweens.add({
          targets: star,
          y: import_phaser.default.Math.FloatBetween(height * 0.12, height * 0.55),
          x: startX + import_phaser.default.Math.FloatBetween(-90, 90),
          angle: import_phaser.default.Math.FloatBetween(-180, 180),
          alpha: { from: 1, to: 0 },
          duration: import_phaser.default.Math.Between(1100, 1850),
          delay: i * 55,
          ease: "Cubic.easeOut",
          onComplete: () => star.destroy()
        });
      }
    }
  };

  // src/data/clips.ts
  var SHOT_CLIPS = [
    { id: "s1", text: "\u0627\u0644\u0645\u0647\u0627\u062C\u0645 \u0634\u0627\u0637 \u0627\u0644\u0643\u0648\u0631\u0629 \u0628\u0642\u0648\u0629 \u0646\u0627\u062D\u064A\u0629 \u0627\u0644\u062C\u0648\u0644!", trueType: "shot" },
    { id: "s2", text: "\u0627\u0644\u0644\u0627\u0639\u0628 \u0633\u062F\u062F \u0627\u0644\u0643\u0648\u0631\u0629 \u0645\u0628\u0627\u0634\u0631\u0629 \u0639\u0644\u0649 \u0627\u0644\u0645\u0631\u0645\u0649!", trueType: "shot" },
    { id: "s3", text: "\u062A\u0633\u062F\u064A\u062F\u0629 \u0642\u0648\u064A\u0629 \u062C\u062F\u0627\u064B \u0645\u0646 \u0628\u0631\u0629 \u0645\u0646\u0637\u0642\u0629 \u0627\u0644\u062C\u0632\u0627\u0621!", trueType: "shot" },
    { id: "s4", text: "\u0634\u0627\u0637 \u0627\u0644\u0643\u0648\u0631\u0629 \u0641\u064A \u0627\u0644\u0632\u0627\u0648\u064A\u0629 \u0639\u0634\u0627\u0646 \u064A\u062C\u064A\u0628 \u062C\u0648\u0644!", trueType: "shot" },
    { id: "s5", text: "\u0633\u062F\u062F \u0627\u0644\u0643\u0648\u0631\u0629 \u0628\u0631\u062C\u0644\u0647 \u0627\u0644\u064A\u0645\u064A\u0646 \u0646\u0627\u062D\u064A\u0629 \u0627\u0644\u0634\u0628\u0643\u0629!", trueType: "shot" },
    { id: "s6", text: "\u062A\u0633\u062F\u064A\u062F\u0629 \u0633\u0631\u064A\u0639\u0629 \u0639\u0644\u0649 \u0627\u0644\u0645\u0631\u0645\u0649 \u0648\u0627\u0644\u062D\u0627\u0631\u0633 \u0628\u064A\u0646\u0637 \u0639\u0644\u064A\u0647\u0627!", trueType: "shot" },
    { id: "s7", text: "\u0627\u0644\u0645\u0647\u0627\u062C\u0645 \u0634\u0627\u0637 \u0627\u0644\u0643\u0648\u0631\u0629 \u0628\u0636\u0631\u0628\u0629 \u0648\u0627\u062D\u062F\u0629 \u0641\u064A \u0627\u062A\u062C\u0627\u0647 \u0627\u0644\u062C\u0648\u0644!", trueType: "shot" },
    { id: "s8", text: "\u0633\u062F\u062F \u0627\u0644\u0643\u0648\u0631\u0629 \u062C\u0627\u0645\u062F \u0641\u0648\u0642 \u0627\u0644\u0639\u0627\u0631\u0636\u0629 \u0628\u0634\u0648\u064A\u0629!", trueType: "shot" }
  ];
  var PASS_CLIPS = [
    { id: "p1", text: "\u0627\u0644\u0644\u0627\u0639\u0628 \u0628\u0627\u0635\u0649 \u0627\u0644\u0643\u0648\u0631\u0629 \u0628\u0647\u062F\u0648\u0621 \u0644\u0632\u0645\u064A\u0644\u0647 \u0641\u064A \u0627\u0644\u0646\u0635!", trueType: "pass" },
    { id: "p2", text: "\u062A\u0645\u0631\u064A\u0631\u0629 \u0642\u0635\u064A\u0631\u0629 \u062D\u0644\u0648\u0629 \u0644\u0635\u0627\u062D\u0628\u0647 \u0639\u0644\u0649 \u0627\u0644\u0637\u0631\u0641!", trueType: "pass" },
    { id: "p3", text: "\u0645\u0631\u0631 \u0627\u0644\u0643\u0648\u0631\u0629 \u0644\u0632\u0645\u064A\u0644\u0647 \u0627\u0644\u0641\u0627\u0636\u064A \u0642\u062F\u0627\u0645\u0647!", trueType: "pass" },
    { id: "p4", text: "\u0639\u0645\u0644 \u0628\u0627\u0635 \u0623\u0631\u0636\u064A \u0633\u0631\u064A\u0639 \u0644\u0635\u0627\u062D\u0628\u0647 \u0641\u064A \u0627\u0644\u0645\u0644\u0639\u0628!", trueType: "pass" },
    { id: "p5", text: "\u062A\u0645\u0631\u064A\u0631\u0629 \u0630\u0643\u064A\u0629 \u0628\u064A\u0646 \u0627\u0644\u0645\u062F\u0627\u0641\u0639\u064A\u0646 \u0644\u0632\u0645\u064A\u0644\u0647!", trueType: "pass" },
    { id: "p6", text: "\u0628\u0627\u0635\u0649 \u0627\u0644\u0643\u0648\u0631\u0629 \u0628\u0644\u0645\u0633\u0629 \u0648\u0627\u062D\u062F\u0629 \u0644\u0635\u0627\u062D\u0628\u0647 \u0627\u0644\u0644\u064A \u0628\u064A\u062C\u0631\u064A!", trueType: "pass" },
    { id: "p7", text: "\u0645\u0631\u0631 \u0627\u0644\u0643\u0648\u0631\u0629 \u0644\u0644\u0646\u0627\u062D\u064A\u0629 \u0627\u0644\u062A\u0627\u0646\u064A\u0629 \u0639\u0634\u0627\u0646 \u0632\u0645\u064A\u0644\u0647 \u064A\u0633\u062A\u0644\u0645\u0647\u0627!", trueType: "pass" },
    { id: "p8", text: "\u062A\u0645\u0631\u064A\u0631\u0629 \u0647\u0627\u062F\u064A\u0629 \u0644\u0632\u0645\u064A\u0644\u0647 \u0639\u0634\u0627\u0646 \u064A\u0628\u062F\u0623 \u0627\u0644\u0647\u062C\u0645\u0629!", trueType: "pass" }
  ];
  function shuffleArray(arr) {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }
  function buildRoundClips() {
    const shots = shuffleArray(SHOT_CLIPS);
    const passes = shuffleArray(PASS_CLIPS);
    const trainRaw = [...shots.slice(0, 3), ...passes.slice(0, 3)];
    const trainClips = shuffleArray(trainRaw);
    const twoShots = Math.random() < 0.5;
    const testRaw = twoShots ? [shots[3], passes[3], shots[4]] : [passes[3], shots[3], passes[4]];
    const testClips = shuffleArray(testRaw);
    return { trainClips, testClips };
  }
  function clipTypeArabic(type) {
    return type === "shot" ? "\u062A\u0633\u062F\u064A\u062F\u0629" : "\u062A\u0645\u0631\u064A\u0631\u0629";
  }
  function oppositeType(type) {
    return type === "shot" ? "pass" : "shot";
  }
  function trainCaptainsEye(trainClips, userLabels) {
    let shotCorrectCount = 0;
    let passCorrectCount = 0;
    for (const clip of trainClips) {
      const chosen = userLabels[clip.id];
      if (clip.trueType === "shot" && chosen === "shot") shotCorrectCount++;
      if (clip.trueType === "pass" && chosen === "pass") passCorrectCount++;
    }
    return {
      shotCorrectCount,
      passCorrectCount,
      totalTrainCorrect: shotCorrectCount + passCorrectCount,
      totalTrainClips: trainClips.length,
      shotMappedTo: shotCorrectCount >= 2 ? "shot" : "pass",
      passMappedTo: passCorrectCount >= 2 ? "pass" : "shot"
    };
  }
  function evaluateTestClips(model, testClips) {
    const usedNoiseError = { shot: false, pass: false };
    const classSeenCount = { shot: 0, pass: 0 };
    const classTotals = { shot: 0, pass: 0 };
    for (const c of testClips) classTotals[c.trueType]++;
    return testClips.map((clip) => {
      classSeenCount[clip.trueType]++;
      const rightCount = clip.trueType === "shot" ? model.shotCorrectCount : model.passCorrectCount;
      let predictedType;
      let reasonText;
      if (rightCount === 3) {
        predictedType = clip.trueType;
        reasonText = "\u0639\u064A\u0646 \u0627\u0644\u0643\u0627\u0628\u062A\u0646 \u0627\u062A\u0639\u0644\u0645\u062A \u062F\u0647 \u0628\u0648\u0636\u0648\u062D \u0645\u0646 \u0623\u0645\u062B\u0644\u062A\u0643 \u0641\u064A \u0627\u0644\u0645\u0631\u062D\u0644\u0629 \u0627\u0644\u0623\u0648\u0644\u0649.";
      } else if (rightCount === 2) {
        const isLastOfClass = classSeenCount[clip.trueType] === classTotals[clip.trueType];
        if (!usedNoiseError[clip.trueType] && isLastOfClass) {
          usedNoiseError[clip.trueType] = true;
          predictedType = oppositeType(clip.trueType);
          reasonText = "\u0639\u064A\u0646 \u0627\u0644\u0643\u0627\u0628\u062A\u0646 \u0627\u062A\u0644\u062E\u0628\u0637\u062A \u0634\u0648\u064A\u0629 \u0639\u0634\u0627\u0646 \u0643\u0627\u0646 \u0641\u064A\u0647 \u0645\u062B\u0627\u0644 \u0645\u062E\u062A\u0644\u0641 \u0641\u064A \u0627\u0644\u062A\u0639\u0644\u064A\u0645.";
        } else {
          predictedType = clip.trueType;
          reasonText = "\u0639\u064A\u0646 \u0627\u0644\u0643\u0627\u0628\u062A\u0646 \u0627\u0641\u062A\u0643\u0631\u062A \u0623\u063A\u0644\u0628 \u0627\u0644\u0623\u0645\u062B\u0644\u0629 \u0627\u0644\u0644\u064A \u0639\u0644\u0651\u0645\u062A\u0647\u0627 \u0644\u0647\u0627.";
        }
      } else {
        predictedType = oppositeType(clip.trueType);
        reasonText = "\u0639\u064A\u0646 \u0627\u0644\u0643\u0627\u0628\u062A\u0646 \u0627\u062A\u0639\u0644\u0645\u062A \u0627\u0644\u062A\u0633\u0645\u064A\u0629 \u062F\u064A \u0645\u0646 \u0627\u0644\u0623\u0645\u062B\u0644\u0629 \u0627\u0644\u0644\u064A \u0627\u062E\u062A\u0631\u062A\u0647\u0627 \u0641\u064A \u0627\u0644\u0645\u0631\u062D\u0644\u0629 \u0627\u0644\u0623\u0648\u0644\u0649.";
      }
      return {
        clip,
        predictedType,
        predictionIsActuallyRight: predictedType === clip.trueType,
        childConfirmed: null,
        reasonText
      };
    });
  }
  function computeStars(accuracyPercent) {
    if (accuracyPercent >= 85) return 3;
    if (accuracyPercent >= 50) return 2;
    return 1;
  }
  function getCoachResultFeedback(accuracyPercent, stars) {
    if (stars === 3) {
      return {
        mood: "cheer",
        message: "\u0628\u0631\u0627\u0641\u0648 \u0639\u0644\u064A\u0643 \u064A\u0627 \u0628\u0637\u0644! \u0627\u0644\u0623\u0645\u062B\u0644\u0629 \u0627\u0644\u0644\u064A \u0639\u0644\u0651\u0645\u062A\u0647\u0627 \u0644\u0639\u064A\u0646 \u0627\u0644\u0643\u0627\u0628\u062A\u0646 \u0643\u0627\u0646\u062A \u0648\u0627\u0636\u062D\u0629 \u0648\u0645\u0638\u0628\u0648\u0637\u0629\u060C \u0639\u0634\u0627\u0646 \u0643\u062F\u0647 \u0627\u0644\u0643\u0645\u0628\u064A\u0648\u062A\u0631 \u0627\u062A\u0639\u0644\u0651\u0645 \u0635\u062D \u0648\u062A\u0648\u0642\u0651\u0639 \u0643\u0644 \u0627\u0644\u0643\u0644\u064A\u0628\u0627\u062A \u0628\u062F\u0642\u0629 \u0639\u0627\u0644\u064A\u0629!"
      };
    }
    if (stars === 2) {
      return {
        mood: "encourage",
        message: "\u0634\u0627\u0637\u0631 \u064A\u0627 \u0628\u0637\u0644! \u0639\u064A\u0646 \u0627\u0644\u0643\u0627\u0628\u062A\u0646 \u0627\u062A\u0639\u0644\u0651\u0645\u062A \u0643\u0648\u064A\u0633\u060C \u0628\u0633 \u0643\u0627\u0646 \u0641\u064A\u0647 \u0645\u062B\u0627\u0644 \u0623\u0648 \u0627\u062A\u0646\u064A\u0646 \u0645\u062A\u0644\u062E\u0628\u0637\u064A\u0646 \u0641\u064A \u0627\u0644\u062A\u0639\u0644\u064A\u0645. \u0644\u0645\u0627 \u0643\u0644 \u0627\u0644\u0623\u0645\u062B\u0644\u0629 \u062A\u0643\u0648\u0646 \u0648\u0627\u0636\u062D\u0629\u060C \u0627\u0644\u0643\u0645\u0628\u064A\u0648\u062A\u0631 \u0628\u064A\u062A\u0639\u0644\u0651\u0645 \u0628\u062F\u0642\u0629 100%!"
      };
    }
    return {
      mood: "encourage",
      message: "\u062E\u0644\u064A \u0628\u0627\u0644\u0643 \u064A\u0627 \u0628\u0637\u0644! \u0627\u0644\u0623\u0645\u062B\u0644\u0629 \u0641\u064A \u0645\u0631\u062D\u0644\u0629 \u0627\u0644\u062A\u0639\u0644\u064A\u0645 \u0643\u0627\u0646\u062A \u0645\u062A\u0644\u062E\u0628\u0637\u0629\u060C \u0648\u062F\u0647 \u062E\u0644\u0651\u0649 \u0639\u064A\u0646 \u0627\u0644\u0643\u0627\u0628\u062A\u0646 \u062A\u062A\u0639\u0644\u0651\u0645 \u063A\u0644\u0637. \u0627\u0644\u0643\u0645\u0628\u064A\u0648\u062A\u0631 \u0628\u064A\u062A\u0639\u0644\u0651\u0645 \u0645\u0646 \u0627\u0644\u0623\u0645\u062B\u0644\u0629 \u0627\u0644\u0644\u064A \u0628\u0646\u0633\u0645\u0651\u064A\u0647\u0627 \u2014 \u064A\u0644\u0627 \u0646\u062C\u0631\u0651\u0628 \u062A\u0627\u0646\u064A \u0628\u0623\u0645\u062B\u0644\u0629 \u0648\u0627\u0636\u062D\u0629!"
    };
  }

  // src/ui/GameUI.ts
  var COACH_SPRITE = {
    welcome: "assets/sprites/captain_welcome.png",
    think: "assets/sprites/captain_think.png",
    cheer: "assets/sprites/captain_cheer.png",
    encourage: "assets/sprites/captain_encourage.png"
  };
  var ARABIC_DIGITS = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"];
  function toArabicNum(n) {
    return String(n).replace(/\d/g, (d) => ARABIC_DIGITS[Number(d)] ?? d);
  }
  var GameUI = class {
    root;
    audio;
    getScene;
    stage = "title";
    trainClips = [];
    testClips = [];
    userLabels = {};
    model = null;
    evaluations = [];
    testIndex = 0;
    isScanning = false;
    scanTimer = null;
    coachMood = "welcome";
    coachText = "";
    // Drag-and-drop state
    draggingClipId = null;
    dragGhost = null;
    dragStartX = 0;
    dragStartY = 0;
    dragActive = false;
    constructor(root, audio, getScene) {
      this.root = root;
      this.audio = audio;
      this.getScene = getScene;
      this.preloadUiSprites();
      this.resetRoundData();
      this.render();
    }
    preloadUiSprites() {
      const urls = [
        ...Object.values(COACH_SPRITE),
        "assets/sprites/captains_eye.png",
        "assets/sprites/icon_shot.png",
        "assets/sprites/icon_pass.png",
        "assets/sprites/star_gold.png"
      ];
      for (const url of urls) {
        const img = new Image();
        img.src = url;
      }
    }
    resetRoundData() {
      const round = buildRoundClips();
      this.trainClips = round.trainClips;
      this.testClips = round.testClips;
      this.userLabels = {};
      this.model = null;
      this.evaluations = [];
      this.testIndex = 0;
      this.isScanning = false;
      if (this.scanTimer !== null) {
        window.clearTimeout(this.scanTimer);
        this.scanTimer = null;
      }
      this.coachMood = "welcome";
      this.coachText = "\u0623\u0647\u0644\u0627\u064B \u064A\u0627 \u0628\u0637\u0644! \u0627\u0642\u0631\u0623 \u0643\u0644 \u0643\u0644\u064A\u0628 \u0648\u0627\u062E\u062A\u0627\u0631 \xAB\u062A\u0633\u062F\u064A\u062F\u0629\xBB \u0648\u0644\u0627 \xAB\u062A\u0645\u0631\u064A\u0631\u0629\xBB \u2014 \u062F\u0648\u0633 \u0639\u0644\u0649 \u0627\u0644\u0632\u0631\u0627\u0631 \u0623\u0648 \u0627\u0633\u062D\u0628 \u0627\u0644\u0643\u0644\u064A\u0628 \u0644\u0644\u0635\u0646\u062F\u0648\u0642 \u062A\u062D\u062A.";
    }
    getSnapshot() {
      const labeledCount = Object.keys(this.userLabels).length;
      const accuracyPercent = this.getAccuracyPercent();
      const stars = computeStars(accuracyPercent);
      const screen = this.stage === "title" ? "title" : this.stage === "result" ? "gameover" : "playing";
      return {
        screen,
        stage: this.stage,
        score: this.stage === "result" ? accuracyPercent : labeledCount * 10,
        lives: 3,
        labeledCount,
        testIndex: this.testIndex,
        accuracyPercent,
        stars,
        player: { x: 0, y: 0 }
      };
    }
    getAccuracyPercent() {
      if (this.evaluations.length === 0) return 0;
      const correct = this.evaluations.filter((e) => e.predictionIsActuallyRight).length;
      return Math.round(correct / this.evaluations.length * 100);
    }
    startGame() {
      void this.audio.initAndUnlock();
      this.audio.playClick();
      this.resetRoundData();
      this.stage = "train";
      this.render();
    }
    restart() {
      void this.audio.initAndUnlock();
      this.audio.playClick();
      this.resetRoundData();
      this.stage = "train";
      this.render();
    }
    labelClipByIndex(index, label) {
      const clip = this.trainClips[index];
      if (!clip || this.stage !== "train") return;
      this.labelClip(clip.id, label);
    }
    labelClip(clipId, label) {
      void this.audio.initAndUnlock();
      this.userLabels[clipId] = label;
      this.audio.playLabel(label);
      this.getScene()?.triggerLabelVfx(label);
      const count = Object.keys(this.userLabels).length;
      if (count < this.trainClips.length) {
        this.coachMood = "think";
        this.coachText = label === "shot" ? `\u062A\u0645\u0627\u0645! \u062D\u0637\u0651\u064A\u0646\u0627 \u0627\u0644\u0643\u0644\u064A\u0628 \u0641\u064A \xAB\u062A\u0633\u062F\u064A\u062F\u0629\xBB. \u0641\u0627\u0636\u0644 ${toArabicNum(this.trainClips.length - count)} \u0643\u0644\u064A\u0628\u0627\u062A \u0646\u0639\u0644\u0651\u0645\u0647\u0627 \u0644\u0639\u064A\u0646 \u0627\u0644\u0643\u0627\u0628\u062A\u0646.` : `\u062A\u0645\u0627\u0645! \u062D\u0637\u0651\u064A\u0646\u0627 \u0627\u0644\u0643\u0644\u064A\u0628 \u0641\u064A \xAB\u062A\u0645\u0631\u064A\u0631\u0629\xBB. \u0641\u0627\u0636\u0644 ${toArabicNum(this.trainClips.length - count)} \u0643\u0644\u064A\u0628\u0627\u062A \u0646\u0639\u0644\u0651\u0645\u0647\u0627 \u0644\u0639\u064A\u0646 \u0627\u0644\u0643\u0627\u0628\u062A\u0646.`;
      } else {
        this.coachMood = "cheer";
        this.coachText = "\u0639\u0638\u064A\u0645 \u062C\u062F\u0627\u064B! \u062E\u0644\u0651\u0635\u0646\u0627 \u062A\u0639\u0644\u064A\u0645 \u0627\u0644\u0640 6 \u0643\u0644\u064A\u0628\u0627\u062A. \u064A\u0644\u0627 \u0646\u062F\u0648\u0633 \xAB\u0643\u0645\u0651\u0644 \u0644\u0644\u0627\u062E\u062A\u0628\u0627\u0631\xBB \u0639\u0634\u0627\u0646 \u0646\u0634\u0648\u0641 \u0639\u064A\u0646 \u0627\u0644\u0643\u0627\u0628\u062A\u0646 \u0627\u062A\u0639\u0644\u0645\u062A \u0625\u064A\u0647!";
      }
      this.render();
    }
    goToTest() {
      if (this.stage !== "train") return;
      if (Object.keys(this.userLabels).length < this.trainClips.length) return;
      void this.audio.initAndUnlock();
      this.audio.playStageClear();
      this.model = trainCaptainsEye(this.trainClips, this.userLabels);
      this.evaluations = evaluateTestClips(this.model, this.testClips);
      this.testIndex = 0;
      this.stage = "test";
      this.startScanForCurrentTest();
    }
    startScanForCurrentTest() {
      this.isScanning = true;
      this.coachMood = "think";
      this.coachText = "\u0639\u064A\u0646 \u0627\u0644\u0643\u0627\u0628\u062A\u0646 \u0628\u062A\u0628\u0635 \u0639\u0644\u0649 \u0627\u0644\u0643\u0644\u064A\u0628 \u0627\u0644\u062C\u062F\u064A\u062F \u0648\u0628\u062A\u0641\u062A\u0643\u0631 \u0627\u0644\u0623\u0645\u062B\u0644\u0629 \u0627\u0644\u0644\u064A \u0639\u0644\u0651\u0645\u062A\u0647\u0627 \u0644\u0647\u0627...";
      this.audio.playScan();
      this.getScene()?.triggerScanPulse();
      this.render();
      if (this.scanTimer !== null) window.clearTimeout(this.scanTimer);
      this.scanTimer = window.setTimeout(() => {
        this.scanTimer = null;
        if (this.stage !== "test") return;
        this.isScanning = false;
        this.coachMood = "welcome";
        this.coachText = "\u0634\u0648\u0641 \u062A\u0648\u0642\u0639 \u0639\u064A\u0646 \u0627\u0644\u0643\u0627\u0628\u062A\u0646! \u0642\u0648\u0644\u064A: \u0627\u0644\u062A\u0648\u0642\u0639 \u062F\u0647 \u0635\u062D \u0648\u0644\u0627 \u063A\u0644\u0637\u061F";
        this.render();
      }, 520);
    }
    confirmCurrentTest(choice) {
      if (this.stage !== "test") return;
      const current = this.evaluations[this.testIndex];
      if (!current || current.childConfirmed !== null) return;
      if (this.scanTimer !== null) {
        window.clearTimeout(this.scanTimer);
        this.scanTimer = null;
        this.isScanning = false;
      }
      void this.audio.initAndUnlock();
      current.childConfirmed = choice;
      const childJudgedAccurately = choice === "right" && current.predictionIsActuallyRight || choice === "wrong" && !current.predictionIsActuallyRight;
      this.audio.playConfirm(current.predictionIsActuallyRight);
      const trueLabel = clipTypeArabic(current.clip.trueType);
      if (current.predictionIsActuallyRight) {
        this.coachMood = "cheer";
        this.coachText = childJudgedAccurately ? `\u0628\u0631\u0627\u0641\u0648! \u0641\u0639\u0644\u0627\u064B \u0627\u0644\u0643\u0644\u064A\u0628 \u062F\u0647 \xAB${trueLabel}\xBB \u0648\u0639\u064A\u0646 \u0627\u0644\u0643\u0627\u0628\u062A\u0646 \u062A\u0648\u0642\u0639\u062A\u0647 \u0635\u062D!` : `\u062E\u0644\u064A \u0628\u0627\u0644\u0643! \u0627\u0644\u0643\u0644\u064A\u0628 \u062F\u0647 \u0641\u0639\u0644\u0627\u064B \xAB${trueLabel}\xBB\u060C \u064A\u0639\u0646\u064A \u0639\u064A\u0646 \u0627\u0644\u0643\u0627\u0628\u062A\u0646 \u062A\u0648\u0642\u0639\u062A\u0647 \u0635\u062D!`;
      } else {
        this.coachMood = "encourage";
        this.coachText = childJudgedAccurately ? `\u0634\u0627\u0637\u0631 \u0625\u0646\u0643 \u062E\u062F\u062A \u0628\u0627\u0644\u0643! \u0627\u0644\u0643\u0644\u064A\u0628 \u062F\u0647 \u0643\u0627\u0646 \xAB${trueLabel}\xBB\u060C \u0648\u0639\u064A\u0646 \u0627\u0644\u0643\u0627\u0628\u062A\u0646 \u0627\u062A\u0644\u062E\u0628\u0637\u062A \u0641\u064A\u0647.` : `\u062E\u0644\u064A \u0628\u0627\u0644\u0643! \u0627\u0644\u0643\u0644\u064A\u0628 \u062F\u0647 \u0643\u0627\u0646 \xAB${trueLabel}\xBB\u060C \u0641\u062A\u0648\u0642\u0639 \u0639\u064A\u0646 \u0627\u0644\u0643\u0627\u0628\u062A\u0646 \u0627\u0644\u0645\u0631\u0629 \u062F\u064A \u0643\u0627\u0646 \u063A\u0644\u0637.`;
      }
      this.render();
    }
    nextTestOrResult() {
      if (this.stage !== "test") return;
      const current = this.evaluations[this.testIndex];
      if (!current || current.childConfirmed === null) return;
      void this.audio.initAndUnlock();
      this.audio.playClick();
      if (this.testIndex < this.evaluations.length - 1) {
        this.testIndex++;
        this.startScanForCurrentTest();
      } else {
        this.stage = "result";
        const accuracy = this.getAccuracyPercent();
        const stars = computeStars(accuracy);
        const feedback = getCoachResultFeedback(accuracy, stars);
        this.coachMood = feedback.mood;
        this.coachText = feedback.message;
        this.audio.playResult(stars);
        this.getScene()?.triggerCelebration(stars);
        this.render();
      }
    }
    handleKeyDown(key) {
      if (this.stage === "title" && (key === "Enter" || key === " ")) {
        this.startGame();
        return;
      }
      if (this.stage === "train" && key === "Enter") {
        if (Object.keys(this.userLabels).length === this.trainClips.length) {
          this.goToTest();
        }
        return;
      }
      if (this.stage === "test" && !this.isScanning) {
        const current = this.evaluations[this.testIndex];
        if (!current) return;
        if (current.childConfirmed === null) {
          if (key === "1") this.confirmCurrentTest("right");
          else if (key === "2") this.confirmCurrentTest("wrong");
        } else if (key === "Enter" || key === " ") {
          this.nextTestOrResult();
        }
        return;
      }
      if (this.stage === "result" && (key === "Enter" || key === " ")) {
        this.restart();
      }
    }
    render() {
      this.root.innerHTML = "";
      if (this.stage === "title") {
        this.renderTitle();
        return;
      }
      const shell = document.createElement("div");
      shell.className = "play-shell";
      shell.appendChild(this.buildTopHud());
      if (this.stage !== "result") {
        shell.appendChild(this.buildCoachBanner());
      }
      if (this.stage === "train") {
        shell.appendChild(this.buildTrainStage());
      } else if (this.stage === "test") {
        shell.appendChild(this.buildTestStage());
      } else if (this.stage === "result") {
        shell.appendChild(this.buildResultStage());
      }
      this.root.appendChild(shell);
    }
    renderTitle() {
      const wrap = document.createElement("div");
      wrap.className = "title-screen";
      const card = document.createElement("div");
      card.className = "title-card interactive";
      const heroes = document.createElement("div");
      heroes.className = "title-heroes";
      heroes.innerHTML = `
      <img class="title-coach-img" src="${COACH_SPRITE.welcome}" alt="\u0627\u0644\u0643\u0627\u0628\u062A\u0646 \u0645\u062D\u0645\u062F" />
      <img class="title-eye-img" src="data:image/webp;base64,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" alt="\u0639\u064A\u0646 \u0627\u0644\u0643\u0627\u0628\u062A\u0646" />
    `;
      const h1 = document.createElement("h1");
      h1.className = "game-title";
      h1.textContent = "\u062F\u0631\u0651\u0628 \u0627\u0644\u0643\u0627\u0628\u062A\u0646";
      const sub = document.createElement("p");
      sub.className = "game-subtitle";
      sub.textContent = "\u0633\u0627\u0639\u062F \u0627\u0644\u0643\u0627\u0628\u062A\u0646 \u0645\u062D\u0645\u062F \u064A\u062F\u0631\u0651\u0628 \xAB\u0639\u064A\u0646 \u0627\u0644\u0643\u0627\u0628\u062A\u0646\xBB \u0639\u0634\u0627\u0646 \u062A\u0641\u0631\u0651\u0642 \u0628\u064A\u0646 \u0627\u0644\u062A\u0633\u062F\u064A\u062F\u0629 \u0648\u0627\u0644\u062A\u0645\u0631\u064A\u0631\u0629 \u0648\u062A\u062A\u0639\u0644\u0645 \u0625\u0646 \u0627\u0644\u0643\u0645\u0628\u064A\u0648\u062A\u0631 \u0628\u064A\u062A\u0639\u0644\u0645 \u0645\u0646 \u0627\u0644\u0623\u0645\u062B\u0644\u0629.";
      const steps = document.createElement("div");
      steps.className = "title-steps";
      steps.innerHTML = `
      <span class="step-pill">1) \u0627\u0644\u062A\u0639\u0644\u064A\u0645</span>
      <span class="step-pill">2) \u0627\u0644\u0627\u062E\u062A\u0628\u0627\u0631</span>
      <span class="step-pill">3) \u0627\u0644\u0646\u062A\u064A\u062C\u0629</span>
    `;
      const startBtn = document.createElement("button");
      startBtn.type = "button";
      startBtn.id = "btn-start";
      startBtn.className = "gold-btn btn-xl pulse-ready";
      startBtn.textContent = "\u0627\u0628\u062F\u0623 \u0627\u0644\u062A\u062F\u0631\u064A\u0628";
      startBtn.addEventListener("click", () => this.startGame());
      card.append(heroes, h1, sub, steps, startBtn);
      wrap.appendChild(card);
      this.root.appendChild(wrap);
    }
    buildTopHud() {
      const hud = document.createElement("div");
      hud.className = "top-hud interactive";
      const brand = document.createElement("div");
      brand.className = "hud-brand";
      brand.innerHTML = `
      <img src="data:image/webp;base64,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" alt="\u0639\u064A\u0646 \u0627\u0644\u0643\u0627\u0628\u062A\u0646" />
      <span>\u062F\u0631\u0651\u0628 \u0627\u0644\u0643\u0627\u0628\u062A\u0646</span>
    `;
      const stepper = document.createElement("div");
      stepper.className = "stage-stepper";
      const items = [
        { id: "train", label: "1) \u0627\u0644\u062A\u0639\u0644\u064A\u0645" },
        { id: "test", label: "2) \u0627\u0644\u0627\u062E\u062A\u0628\u0627\u0631" },
        { id: "result", label: "3) \u0627\u0644\u0646\u062A\u064A\u062C\u0629" }
      ];
      const order = ["train", "test", "result"];
      const currentIdx = order.indexOf(this.stage);
      items.forEach((item, idx) => {
        const pill = document.createElement("span");
        pill.className = "stepper-item";
        if (idx === currentIdx) pill.classList.add("active");
        else if (idx < currentIdx) pill.classList.add("done");
        pill.textContent = item.label;
        stepper.appendChild(pill);
      });
      const muteBtn = document.createElement("button");
      muteBtn.type = "button";
      muteBtn.className = "mute-btn";
      muteBtn.textContent = this.audio.isMuted() ? "\u0627\u0644\u0635\u0648\u062A: \u0645\u0642\u0641\u0648\u0644" : "\u0627\u0644\u0635\u0648\u062A: \u0634\u063A\u0651\u0627\u0644";
      muteBtn.addEventListener("click", () => {
        void this.audio.initAndUnlock();
        const muted = this.audio.toggleMute();
        muteBtn.textContent = muted ? "\u0627\u0644\u0635\u0648\u062A: \u0645\u0642\u0641\u0648\u0644" : "\u0627\u0644\u0635\u0648\u062A: \u0634\u063A\u0651\u0627\u0644";
      });
      hud.append(brand, stepper, muteBtn);
      return hud;
    }
    buildCoachBanner() {
      const banner = document.createElement("div");
      banner.className = "coach-banner interactive";
      banner.innerHTML = `
      <div class="coach-avatar-wrap">
        <img src="${COACH_SPRITE[this.coachMood]}" alt="\u0627\u0644\u0643\u0627\u0628\u062A\u0646 \u0645\u062D\u0645\u062F" />
      </div>
      <div class="coach-speech">
        <div class="coach-name">\u0627\u0644\u0643\u0627\u0628\u062A\u0646 \u0645\u062D\u0645\u062F</div>
        <p class="coach-text">${this.coachText}</p>
      </div>
    `;
      return banner;
    }
    buildTrainStage() {
      const container = document.createElement("div");
      container.className = "train-stage";
      const list = document.createElement("div");
      list.className = "clips-list interactive";
      this.trainClips.forEach((clip, idx) => {
        const chosen = this.userLabels[clip.id];
        const row = document.createElement("div");
        row.className = `clip-row${chosen ? " labeled" : ""}`;
        row.dataset.clipId = clip.id;
        const info = document.createElement("div");
        info.className = "clip-info";
        info.innerHTML = `
        <span class="clip-num">${toArabicNum(idx + 1)}</span>
        <span class="clip-sentence">${clip.text}</span>
      `;
        const actions = document.createElement("div");
        actions.className = "clip-actions";
        const shotBtn = document.createElement("button");
        shotBtn.type = "button";
        shotBtn.className = `gold-btn btn-choice${chosen === "shot" ? " selected" : ""}`;
        shotBtn.innerHTML = `<img src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" alt="" /><span>\u062A\u0633\u062F\u064A\u062F\u0629</span>`;
        shotBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          this.labelClip(clip.id, "shot");
        });
        const passBtn = document.createElement("button");
        passBtn.type = "button";
        passBtn.className = `gold-btn btn-choice${chosen === "pass" ? " selected" : ""}`;
        passBtn.innerHTML = `<img src="data:image/webp;base64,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" alt="" /><span>\u062A\u0645\u0631\u064A\u0631\u0629</span>`;
        passBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          this.labelClip(clip.id, "pass");
        });
        actions.append(shotBtn, passBtn);
        row.append(info, actions);
        row.addEventListener("pointerdown", (e) => {
          if (e.target.closest("button")) return;
          this.beginPointerDrag(e, clip, row);
        });
        list.appendChild(row);
      });
      const footer = document.createElement("div");
      footer.className = "train-footer interactive";
      const shotCount = Object.values(this.userLabels).filter((v) => v === "shot").length;
      const passCount = Object.values(this.userLabels).filter((v) => v === "pass").length;
      const totalLabeled = shotCount + passCount;
      const allDone = totalLabeled === this.trainClips.length;
      const dropBoxes = document.createElement("div");
      dropBoxes.className = "drop-boxes";
      dropBoxes.innerHTML = `
      <div class="drop-box" data-drop-type="shot">
        <img src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" alt="" />
        <span>\u0635\u0646\u062F\u0648\u0642 \u0627\u0644\u062A\u0633\u062F\u064A\u062F\u0627\u062A</span>
        <span class="drop-count">${toArabicNum(shotCount)}</span>
      </div>
      <div class="drop-box" data-drop-type="pass">
        <img src="data:image/webp;base64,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" alt="" />
        <span>\u0635\u0646\u062F\u0648\u0642 \u0627\u0644\u062A\u0645\u0631\u064A\u0631\u0627\u062A</span>
        <span class="drop-count">${toArabicNum(passCount)}</span>
      </div>
    `;
      const ctaWrap = document.createElement("div");
      ctaWrap.className = "train-cta-wrap";
      const progress = document.createElement("div");
      progress.className = "train-progress-text";
      progress.textContent = `\u062A\u0645 \u062A\u0639\u0644\u064A\u0645 ${toArabicNum(totalLabeled)} \u0645\u0646 ${toArabicNum(this.trainClips.length)}`;
      const nextBtn = document.createElement("button");
      nextBtn.type = "button";
      nextBtn.id = "btn-go-test";
      nextBtn.className = `gold-btn${allDone ? " pulse-ready" : ""}`;
      nextBtn.disabled = !allDone;
      nextBtn.textContent = "\u0643\u0645\u0651\u0644 \u0644\u0644\u0627\u062E\u062A\u0628\u0627\u0631";
      nextBtn.addEventListener("click", () => this.goToTest());
      ctaWrap.append(progress, nextBtn);
      footer.append(dropBoxes, ctaWrap);
      container.append(list, footer);
      return container;
    }
    beginPointerDrag(e, clip, rowEl) {
      this.draggingClipId = clip.id;
      this.dragStartX = e.clientX;
      this.dragStartY = e.clientY;
      this.dragActive = false;
      const onMove = (ev) => {
        if (!this.draggingClipId) return;
        const dx = ev.clientX - this.dragStartX;
        const dy = ev.clientY - this.dragStartY;
        if (!this.dragActive && Math.hypot(dx, dy) > 10) {
          this.dragActive = true;
          rowEl.classList.add("dragging-source");
          const ghost = document.createElement("div");
          ghost.className = "drag-ghost";
          ghost.textContent = clip.text;
          document.body.appendChild(ghost);
          this.dragGhost = ghost;
        }
        if (this.dragActive && this.dragGhost) {
          this.dragGhost.style.left = `${ev.clientX}px`;
          this.dragGhost.style.top = `${ev.clientY}px`;
          this.highlightHoveredDropBox(ev.clientX, ev.clientY);
        }
      };
      const onUp = (ev) => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onUp);
        rowEl.classList.remove("dragging-source");
        if (this.dragGhost) {
          this.dragGhost.remove();
          this.dragGhost = null;
        }
        const clipId = this.draggingClipId;
        const wasActive = this.dragActive;
        this.draggingClipId = null;
        this.dragActive = false;
        const dropType = this.getHoveredDropBoxType(ev.clientX, ev.clientY);
        this.clearDropBoxHighlights();
        if (wasActive && clipId && dropType) {
          this.labelClip(clipId, dropType);
        }
      };
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onUp);
    }
    highlightHoveredDropBox(x, y) {
      const boxes = this.root.querySelectorAll(".drop-box");
      boxes.forEach((box) => {
        const r = box.getBoundingClientRect();
        const inside = x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
        box.classList.toggle("drop-hover", inside);
      });
    }
    getHoveredDropBoxType(x, y) {
      const boxes = this.root.querySelectorAll(".drop-box");
      for (const box of boxes) {
        const r = box.getBoundingClientRect();
        if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) {
          const t = box.dataset.dropType;
          if (t === "shot" || t === "pass") return t;
        }
      }
      return null;
    }
    clearDropBoxHighlights() {
      this.root.querySelectorAll(".drop-box.drop-hover").forEach((el) => {
        el.classList.remove("drop-hover");
      });
    }
    buildTestStage() {
      const wrap = document.createElement("div");
      wrap.className = "test-stage";
      const current = this.evaluations[this.testIndex];
      if (!current) return wrap;
      const card = document.createElement("div");
      card.className = "test-card interactive";
      const badge = document.createElement("div");
      badge.className = "test-badge";
      badge.textContent = `\u0643\u0644\u064A\u0628 \u0627\u0644\u0627\u062E\u062A\u0628\u0627\u0631 ${toArabicNum(this.testIndex + 1)} \u0645\u0646 ${toArabicNum(this.evaluations.length)}`;
      const clipBox = document.createElement("div");
      clipBox.className = "test-clip-box";
      clipBox.textContent = current.clip.text;
      const predBox = document.createElement("div");
      predBox.className = "eye-prediction-box";
      const eyeImg = document.createElement("img");
      eyeImg.className = `eye-scan-img${this.isScanning ? " scanning" : ""}`;
      eyeImg.src = "assets/sprites/captains_eye.png";
      eyeImg.alt = "\u0639\u064A\u0646 \u0627\u0644\u0643\u0627\u0628\u062A\u0646";
      const predContent = document.createElement("div");
      predContent.className = "prediction-content";
      if (this.isScanning) {
        predContent.innerHTML = `
        <div class="prediction-label">\u0639\u064A\u0646 \u0627\u0644\u0643\u0627\u0628\u062A\u0646 \u0628\u062A\u0641\u0643\u0651\u0631...</div>
        <div class="prediction-value">\u062C\u0627\u0631\u064A \u0627\u0644\u062A\u062D\u0644\u064A\u0644</div>
      `;
      } else {
        const iconPath = current.predictedType === "shot" ? "assets/sprites/icon_shot.png" : "assets/sprites/icon_pass.png";
        predContent.innerHTML = `
        <div class="prediction-label">\u062A\u0648\u0642\u0639 \u0639\u064A\u0646 \u0627\u0644\u0643\u0627\u0628\u062A\u0646:</div>
        <div class="prediction-value">
          <img src="${iconPath}" alt="" />
          <span>${clipTypeArabic(current.predictedType)}</span>
        </div>
        <div class="prediction-note">${current.reasonText}</div>
      `;
      }
      predBox.append(eyeImg, predContent);
      card.append(badge, clipBox, predBox);
      if (!this.isScanning) {
        if (current.childConfirmed === null) {
          const prompt = document.createElement("div");
          prompt.className = "confirm-prompt";
          prompt.textContent = "\u0647\u0644 \u062A\u0648\u0642\u0639 \u0639\u064A\u0646 \u0627\u0644\u0643\u0627\u0628\u062A\u0646 \u062F\u0647 \u0635\u062D \u0648\u0644\u0627 \u063A\u0644\u0637\u061F";
          const btns = document.createElement("div");
          btns.className = "confirm-buttons";
          const rightBtn = document.createElement("button");
          rightBtn.type = "button";
          rightBtn.id = "btn-confirm-right";
          rightBtn.className = "gold-btn";
          rightBtn.textContent = "\u062A\u0648\u0642\u0639 \u0635\u062D";
          rightBtn.addEventListener("click", () => this.confirmCurrentTest("right"));
          const wrongBtn = document.createElement("button");
          wrongBtn.type = "button";
          wrongBtn.id = "btn-confirm-wrong";
          wrongBtn.className = "gold-btn";
          wrongBtn.textContent = "\u062A\u0648\u0642\u0639 \u063A\u0644\u0637";
          wrongBtn.addEventListener("click", () => this.confirmCurrentTest("wrong"));
          btns.append(rightBtn, wrongBtn);
          card.append(prompt, btns);
        } else {
          const verdict = document.createElement("div");
          verdict.className = `verdict-box ${current.predictionIsActuallyRight ? "verdict-good" : "verdict-bad"}`;
          const trueLabel = clipTypeArabic(current.clip.trueType);
          verdict.textContent = current.predictionIsActuallyRight ? `\u0627\u0644\u0646\u062A\u064A\u062C\u0629: \u062A\u0648\u0642\u0639 \u0639\u064A\u0646 \u0627\u0644\u0643\u0627\u0628\u062A\u0646 \u0643\u0627\u0646 \u0635\u062D! \u0627\u0644\u0643\u0644\u064A\u0628 \u062F\u0647 \u0641\u0639\u0644\u0627\u064B \xAB${trueLabel}\xBB.` : `\u0627\u0644\u0646\u062A\u064A\u062C\u0629: \u062A\u0648\u0642\u0639 \u0639\u064A\u0646 \u0627\u0644\u0643\u0627\u0628\u062A\u0646 \u0643\u0627\u0646 \u063A\u0644\u0637! \u0627\u0644\u0643\u0644\u064A\u0628 \u062F\u0647 \u0627\u0644\u062D\u0642\u064A\u0642\u064A \xAB${trueLabel}\xBB.`;
          const nextBtn = document.createElement("button");
          nextBtn.type = "button";
          nextBtn.id = "btn-next-test";
          nextBtn.className = "gold-btn pulse-ready";
          nextBtn.textContent = this.testIndex < this.evaluations.length - 1 ? "\u0627\u0644\u0643\u0644\u064A\u0628 \u0627\u0644\u0644\u064A \u0628\u0639\u062F\u0647" : "\u0634\u0648\u0641 \u0627\u0644\u0646\u062A\u064A\u062C\u0629";
          nextBtn.addEventListener("click", () => this.nextTestOrResult());
          card.append(verdict, nextBtn);
        }
      }
      wrap.appendChild(card);
      return wrap;
    }
    buildResultStage() {
      const wrap = document.createElement("div");
      wrap.className = "result-stage";
      const accuracy = this.getAccuracyPercent();
      const stars = computeStars(accuracy);
      const feedback = getCoachResultFeedback(accuracy, stars);
      const card = document.createElement("div");
      card.className = "result-card interactive";
      const header = document.createElement("div");
      header.className = "result-header";
      const accWrap = document.createElement("div");
      accWrap.className = "result-accuracy-wrap";
      accWrap.innerHTML = `
      <div class="result-accuracy-label">\u062F\u0642\u0629 \u0639\u064A\u0646 \u0627\u0644\u0643\u0627\u0628\u062A\u0646</div>
      <div class="result-accuracy-value">${toArabicNum(accuracy)}%</div>
    `;
      const starsRow = document.createElement("div");
      starsRow.className = "stars-row";
      for (let i = 1; i <= 3; i++) {
        const img = document.createElement("img");
        img.src = "assets/sprites/star_gold.png";
        img.alt = "\u0646\u062C\u0645\u0629";
        img.className = `star-img ${i <= stars ? "lit" : "dim"}`;
        img.style.animationDelay = `${(i - 1) * 140}ms`;
        starsRow.appendChild(img);
      }
      header.append(accWrap, starsRow);
      const feedbackBox = document.createElement("div");
      feedbackBox.className = "result-feedback-box";
      feedbackBox.innerHTML = `
      <img src="${COACH_SPRITE[feedback.mood]}" alt="\u0627\u0644\u0643\u0627\u0628\u062A\u0646 \u0645\u062D\u0645\u062F" />
      <p class="result-feedback-text">${feedback.message}</p>
    `;
      const recap = document.createElement("div");
      recap.className = "result-recap";
      this.evaluations.forEach((ev, idx) => {
        const item = document.createElement("div");
        item.className = `recap-item ${ev.predictionIsActuallyRight ? "ok" : "miss"}`;
        item.innerHTML = `
        <div class="recap-status">\u0643\u0644\u064A\u0628 ${toArabicNum(idx + 1)}: ${ev.predictionIsActuallyRight ? "\u062A\u0648\u0642\u0639 \u0635\u062D" : "\u062A\u0648\u0642\u0639 \u063A\u0644\u0637"}</div>
        <div>\u0627\u0644\u062A\u0648\u0642\u0639: ${clipTypeArabic(ev.predictedType)} | \u0627\u0644\u062D\u0642\u064A\u0642\u064A: ${clipTypeArabic(ev.clip.trueType)}</div>
      `;
        recap.appendChild(item);
      });
      const playAgainBtn = document.createElement("button");
      playAgainBtn.type = "button";
      playAgainBtn.id = "btn-play-again";
      playAgainBtn.className = "gold-btn btn-xl pulse-ready";
      playAgainBtn.textContent = "\u0627\u0644\u0639\u0628 \u062A\u0627\u0646\u064A";
      playAgainBtn.addEventListener("click", () => this.restart());
      card.append(header, feedbackBox, recap, playAgainBtn);
      wrap.appendChild(card);
      return wrap;
    }
  };

  // src/main.ts
  function boot() {
    const container = document.getElementById("game-canvas-container");
    const uiRoot = document.getElementById("ui-root");
    if (!container || !uiRoot) return;
    const audio = new GameAudio();
    const stadiumScene = new StadiumScene();
    const phaserGame = new import_phaser2.default.Game({
      type: import_phaser2.default.AUTO,
      parent: container,
      width: window.innerWidth,
      height: window.innerHeight,
      backgroundColor: "#0b3b1e",
      scale: {
        mode: import_phaser2.default.Scale.RESIZE,
        autoCenter: import_phaser2.default.Scale.CENTER_BOTH
      },
      render: {
        antialias: true,
        pixelArt: false,
        roundPixels: false,
        mipmapFilter: "LINEAR_MIPMAP_LINEAR"
      },
      scene: [stadiumScene]
    });
    const attachContextLoss = () => {
      const canvas = phaserGame.canvas;
      if (!canvas) return;
      canvas.addEventListener("webglcontextlost", (ev) => {
        ev.preventDefault();
      });
    };
    attachContextLoss();
    const ui = new GameUI(uiRoot, audio, () => {
      const s = phaserGame.scene.getScene("StadiumScene");
      return s && s.scene.isActive() ? s : null;
    });
    window.addEventListener("keydown", (ev) => {
      if (ev.repeat) return;
      ui.handleKeyDown(ev.key);
    });
    let prevA = false;
    const pollGamepad = () => {
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      const pad = pads?.[0];
      if (pad) {
        const aPressed = Boolean(pad.buttons?.[0]?.pressed);
        if (aPressed && !prevA) {
          ui.handleKeyDown("Enter");
        }
        prevA = aPressed;
      }
      requestAnimationFrame(pollGamepad);
    };
    requestAnimationFrame(pollGamepad);
    window.game = {
      get state() {
        return ui.getSnapshot();
      },
      sim(seconds) {
        const s = phaserGame.scene.getScene("StadiumScene");
        if (s && s.scene.isActive()) {
          const steps = Math.max(1, Math.round(seconds * 60));
          const dt = seconds / steps;
          for (let i = 0; i < steps; i++) {
            s.stepSimulation(dt);
          }
        }
      },
      pause() {
        phaserGame.scene.pause("StadiumScene");
      },
      resume() {
        phaserGame.scene.resume("StadiumScene");
      },
      startGame() {
        ui.startGame();
      },
      labelClip(index, label) {
        ui.labelClipByIndex(index, label);
      },
      goToTest() {
        ui.goToTest();
      },
      confirmTest(choice) {
        ui.confirmCurrentTest(choice);
      },
      nextTestOrResult() {
        ui.nextTestOrResult();
      },
      restart() {
        ui.restart();
      }
    };
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})
