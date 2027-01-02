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
        message: "\u0634\u0627\u0637\u0631 \u064A\u0627 \u0628\u0637\u0644! \u0639\u064A\u0646 \u0627\u0644\u0643\u0627\u0628\u062A\u0646 \u0627\u062A\u0639\u0644\u0651\u0645\u062A \u0643\u0648\u064A\u0633\u060C \u0628\u0633 \u0643\u0627\u0646 \u0641\u064A\u0647 \u0645\u062B\u0627\u0644 \u0623\u0648 \u0627\u062A\u0646\u064A\u0646 \u0645\u062A\u0644\u062E\u0628\u0637\u064A\u0646 \u0641\u064A \u0627\u0644\u062A\u0639\u0644\u064A\u0645. \u0644\u0645\u0627 \u0643\u0644 \u0627\u0644\u0623\u0645\u062B\u0644\u0629 \u062A\u0643\u0648\u0646 \u0648\u0627\u0636\u062D\u0629\u060C \u0627\u0644\u0643\u0645\u0628\u064A\u0648\u062A\u0631 \u0628\u064A\u062A\u0639\u0644\u0651\u0645 \u0628\u062F\u0642\u0629 \u0661\u0660\u0660\u066A!"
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
  var ARABIC_DIGITS = ["\u0660", "\u0661", "\u0662", "\u0663", "\u0664", "\u0665", "\u0666", "\u0667", "\u0668", "\u0669"];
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
        this.coachText = "\u0639\u0638\u064A\u0645 \u062C\u062F\u0627\u064B! \u062E\u0644\u0651\u0635\u0646\u0627 \u062A\u0639\u0644\u064A\u0645 \u0627\u0644\u0640 \u0666 \u0643\u0644\u064A\u0628\u0627\u062A. \u064A\u0644\u0627 \u0646\u062F\u0648\u0633 \xAB\u0643\u0645\u0651\u0644 \u0644\u0644\u0627\u062E\u062A\u0628\u0627\u0631\xBB \u0639\u0634\u0627\u0646 \u0646\u0634\u0648\u0641 \u0639\u064A\u0646 \u0627\u0644\u0643\u0627\u0628\u062A\u0646 \u0627\u062A\u0639\u0644\u0645\u062A \u0625\u064A\u0647!";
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
      <img class="title-eye-img" src=window.__IMGS[1] alt="\u0639\u064A\u0646 \u0627\u0644\u0643\u0627\u0628\u062A\u0646" />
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
      <span class="step-pill">\u0661) \u0627\u0644\u062A\u0639\u0644\u064A\u0645</span>
      <span class="step-pill">\u0662) \u0627\u0644\u0627\u062E\u062A\u0628\u0627\u0631</span>
      <span class="step-pill">\u0663) \u0627\u0644\u0646\u062A\u064A\u062C\u0629</span>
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
      <img src=window.__IMGS[2] alt="\u0639\u064A\u0646 \u0627\u0644\u0643\u0627\u0628\u062A\u0646" />
      <span>\u062F\u0631\u0651\u0628 \u0627\u0644\u0643\u0627\u0628\u062A\u0646</span>
    `;
      const stepper = document.createElement("div");
      stepper.className = "stage-stepper";
      const items = [
        { id: "train", label: "\u0661) \u0627\u0644\u062A\u0639\u0644\u064A\u0645" },
        { id: "test", label: "\u0662) \u0627\u0644\u0627\u062E\u062A\u0628\u0627\u0631" },
        { id: "result", label: "\u0663) \u0627\u0644\u0646\u062A\u064A\u062C\u0629" }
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
        shotBtn.innerHTML = `<img src=window.__IMGS[3] alt="" /><span>\u062A\u0633\u062F\u064A\u062F\u0629</span>`;
        shotBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          this.labelClip(clip.id, "shot");
        });
        const passBtn = document.createElement("button");
        passBtn.type = "button";
        passBtn.className = `gold-btn btn-choice${chosen === "pass" ? " selected" : ""}`;
        passBtn.innerHTML = `<img src=window.__IMGS[4] alt="" /><span>\u062A\u0645\u0631\u064A\u0631\u0629</span>`;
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
        <img src=window.__IMGS[5] alt="" />
        <span>\u0635\u0646\u062F\u0648\u0642 \u0627\u0644\u062A\u0633\u062F\u064A\u062F\u0627\u062A</span>
        <span class="drop-count">${toArabicNum(shotCount)}</span>
      </div>
      <div class="drop-box" data-drop-type="pass">
        <img src=window.__IMGS[6] alt="" />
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
      <div class="result-accuracy-value">${toArabicNum(accuracy)}\u066A</div>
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
})();

