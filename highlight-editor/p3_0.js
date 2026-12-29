var HOST_STORAGE_TIMEOUT_MS = 2e3;
;
var timedOutStorages = /* @__PURE__ */ new WeakSet();
;
function getPillowfort() {
    return globalThis.pillowfort;
  }
;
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
;
function readLocalStorage(key, defaultValue) {
    try {
      const raw = globalThis.localStorage?.getItem(key);
      if (raw === null || raw === void 0) return defaultValue;
      return JSON.parse(raw);
    } catch {
      return defaultValue;
    }
  }
;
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
;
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
;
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
;
function clamp01(v) {
    return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0;
  }
;
async function readSavedMute(key) {
    const val = await loadState(key, null);
    return typeof val === "boolean" ? val : null;
  }
;
function writeSavedMute(key, muted) {
    void saveState(key, muted);
  }
;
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
;
var StudioAudio = class {
    audio;
    loadStarted = false;
    tracksLoaded = false;
    bgmStarted = false;
    constructor() {
      this.audio = createAudio({
        bgmVolume: 0.32,
        sfxVolume: 0.72,
        muteStorageKey: "montage_highlights_muted",
        defaultSfxMinGapMs: 40
      });
    }
    async initAndUnlock() {
      this.audio.unlock();
      if (!this.loadStarted) {
        this.loadStarted = true;
        await this.audio.load({
          bgm: "assets/audio/bgm_studio.mp3",
          pickup: "assets/audio/sfx_pickup.wav",
          drop: "assets/audio/sfx_drop.wav",
          button: "assets/audio/sfx_button.wav",
          correct: "assets/audio/sfx_correct.wav",
          wrong: "assets/audio/sfx_wrong.wav",
          star: "assets/audio/sfx_star.wav",
          victory: "assets/audio/sfx_victory.wav"
        });
        this.tracksLoaded = true;
      }
      if (this.tracksLoaded && !this.bgmStarted && !this.audio.isMuted()) {
        this.bgmStarted = true;
        this.audio.playBgm("bgm", { loop: true, volume: 0.3, fadeMs: 400 });
      }
    }
    play(key, opts) {
      this.audio.unlock();
      if (!this.tracksLoaded || this.audio.isMuted()) return;
      this.audio.playSfx(key, {
        volume: opts?.volume ?? 0.85,
        rate: opts?.rate ?? 1,
        jitter: key === "pickup" || key === "drop" ? 0.04 : 0
      });
    }
    toggleMute() {
      this.audio.unlock();
      const muted = this.audio.toggleMute();
      if (!muted && this.tracksLoaded && !this.bgmStarted) {
        this.bgmStarted = true;
        this.audio.playBgm("bgm", { loop: true, volume: 0.3, fadeMs: 300 });
      }
      return muted;
    }
    isMuted() {
      return this.audio.isMuted();
    }
    dispose() {
      this.audio.dispose();
    }
  };
;
var CONFETTI_COLORS = ["#f7c948", "#2ecc71", "#ffe57f", "#ffffff", "#34d399", "#f59e0b"];
;
var StudioBackdrop = class {
    canvas;
    ctx;
    bgImg;
    bgReady = false;
    width = 1280;
    height = 720;
    elapsed = 0;
    confetti = [];
    motes = [];
    resizeHandler;
    constructor(canvas) {
      this.canvas = canvas;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        throw new Error("Could not initialize 2D context for backdrop canvas");
      }
      this.ctx = ctx;
      this.bgImg = new Image();
      this.bgImg.onload = () => {
        this.bgReady = true;
      };
      this.bgImg.src = "assets/backgrounds/stadium_studio.png";
      for (let i = 0; i < 28; i++) {
        this.motes.push({
          x: Math.random(),
          y: Math.random(),
          r: 1.2 + Math.random() * 2.2,
          speedY: 8e-3 + Math.random() * 0.014,
          driftPhase: Math.random() * Math.PI * 2,
          alpha: 0.14 + Math.random() * 0.28
        });
      }
      this.resizeHandler = () => this.resize();
      window.addEventListener("resize", this.resizeHandler);
      this.resize();
    }
    resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.width = Math.max(1, window.innerWidth);
      this.height = Math.max(1, window.innerHeight);
      this.canvas.width = Math.floor(this.width * dpr);
      this.canvas.height = Math.floor(this.height * dpr);
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    burstConfetti(count = 75) {
      for (let i = 0; i < count; i++) {
        const fromLeft = i % 2 === 0;
        const startX = fromLeft ? this.width * 0.18 : this.width * 0.82;
        const startY = this.height * 0.42;
        const angle = fromLeft ? -Math.PI * (0.2 + Math.random() * 0.45) : -Math.PI * (0.35 + Math.random() * 0.45);
        const speed = 220 + Math.random() * 420;
        this.confetti.push({
          x: startX + (Math.random() - 0.5) * 80,
          y: startY + (Math.random() - 0.5) * 40,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 90,
          size: 6 + Math.random() * 7,
          color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
          rotation: Math.random() * Math.PI * 2,
          vRot: (Math.random() - 0.5) * 10,
          life: 0,
          maxLife: 2.2 + Math.random() * 1.4
        });
      }
    }
    step(dt) {
      const clamped = Math.min(Math.max(dt, 0), 0.1);
      this.elapsed += clamped;
      for (const m of this.motes) {
        m.y -= m.speedY * clamped;
        if (m.y < -0.05) {
          m.y = 1.05;
          m.x = Math.random();
        }
      }
      for (let i = this.confetti.length - 1; i >= 0; i--) {
        const p = this.confetti[i];
        p.life += clamped;
        if (p.life >= p.maxLife) {
          this.confetti.splice(i, 1);
          continue;
        }
        p.vy += 460 * clamped;
        p.vx *= Math.pow(0.985, clamped * 60);
        p.x += p.vx * clamped;
        p.y += p.vy * clamped;
        p.rotation += p.vRot * clamped;
      }
      this.render();
    }
    render() {
      const ctx = this.ctx;
      const w = this.width;
      const h = this.height;
      ctx.clearRect(0, 0, w, h);
      if (this.bgReady) {
        const imgRatio = this.bgImg.naturalWidth / this.bgImg.naturalHeight;
        const viewRatio = w / h;
        let drawW = w;
        let drawH = h;
        let ox = 0;
        let oy = 0;
        if (viewRatio > imgRatio) {
          drawW = w;
          drawH = w / imgRatio;
          oy = (h - drawH) * 0.42;
        } else {
          drawH = h;
          drawW = h * imgRatio;
          ox = (w - drawW) * 0.5;
        }
        ctx.drawImage(this.bgImg, ox, oy, drawW, drawH);
      } else {
        const grad = ctx.createLinearGradient(0, 0, 0, h);
        grad.addColorStop(0, "#0c1622");
        grad.addColorStop(0.55, "#194d2c");
        grad.addColorStop(1, "#0b1018");
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);
      }
      ctx.save();
      ctx.globalCompositeOperation = "screen";
      const sway = Math.sin(this.elapsed * 0.7) * 0.05;
      const beamOrigins = [
        { x: w * 0.16, y: h * 0.14, dir: 0.42 + sway },
        { x: w * 0.84, y: h * 0.14, dir: -0.42 - sway }
      ];
      for (const b of beamOrigins) {
        const grad = ctx.createRadialGradient(b.x, b.y, 6, b.x, b.y, Math.max(w, h) * 0.55);
        grad.addColorStop(0, "rgba(255, 232, 160, 0.16)");
        grad.addColorStop(0.5, "rgba(255, 214, 110, 0.05)");
        grad.addColorStop(1, "rgba(255, 214, 110, 0)");
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(b.x, b.y);
        ctx.lineTo(b.x + Math.sin(b.dir - 0.24) * h * 1.1, b.y + Math.cos(b.dir - 0.24) * h * 1.1);
        ctx.lineTo(b.x + Math.sin(b.dir + 0.24) * h * 1.1, b.y + Math.cos(b.dir + 0.24) * h * 1.1);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
      const vignette = ctx.createLinearGradient(0, 0, 0, h);
      vignette.addColorStop(0, "rgba(8, 13, 22, 0.52)");
      vignette.addColorStop(0.35, "rgba(8, 13, 22, 0.26)");
      vignette.addColorStop(0.75, "rgba(8, 13, 22, 0.58)");
      vignette.addColorStop(1, "rgba(6, 10, 18, 0.82)");
      ctx.fillStyle = vignette;
      ctx.fillRect(0, 0, w, h);
      ctx.save();
      for (const m of this.motes) {
        const mx = (m.x + Math.sin(this.elapsed * 0.8 + m.driftPhase) * 0.015) * w;
        const my = m.y * h;
        ctx.fillStyle = `rgba(255, 232, 164, ${m.alpha.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(mx, my, m.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      if (this.confetti.length > 0) {
        ctx.save();
        for (const p of this.confetti) {
          const fade = Math.max(0, 1 - p.life / p.maxLife);
          ctx.save();
          ctx.globalAlpha = Math.min(1, fade * 1.4);
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rotation);
          ctx.fillStyle = p.color;
          ctx.fillRect(-p.size * 0.5, -p.size * 0.3, p.size, p.size * 0.6);
          ctx.restore();
        }
        ctx.restore();
      }
    }
    dispose() {
      window.removeEventListener("resize", this.resizeHandler);
    }
  };
;
var MAX_ATTEMPTS_PER_ROUND = 3;
;
var ROUNDS = [
    {
      roundNumber: 1,
      title: "\u0627\u0644\u062C\u0648\u0644\u0629 \u0661: \u0645\u0627\u062A\u0634 \u0627\u0644\u0628\u062F\u0627\u064A\u0629",
      introLine: "\u0623\u0647\u0644\u0627\u064B \u0628\u064A\u0643 \u064A\u0627 \u0645\u0648\u0646\u062A\u064A\u0631! \u0631\u062A\u0651\u0628 \u0627\u0644\u0640 \u0664 \u0643\u0644\u064A\u0628\u0627\u062A \u062F\u0648\u0644 \u0645\u0646 \u0623\u0648\u0644 \u0627\u0644\u0645\u0627\u062A\u0634 \u0644\u0622\u062E\u0631\u0647!",
      clips: [
        {
          id: "r1_c1",
          order: 0,
          icon: "\u26BD",
          text: "\u0627\u0644\u062D\u0643\u0645 \u0635\u0641\u0651\u0631 \u0648\u0628\u062F\u0623 \u0627\u0644\u0645\u0627\u062A\u0634 \u0645\u0646 \u0646\u0635 \u0627\u0644\u0645\u0644\u0639\u0628!"
        },
        {
          id: "r1_c2",
          order: 1,
          icon: "\u{1F3C3}",
          text: "\u0647\u062C\u0645\u0629 \u0633\u0631\u064A\u0639\u0629 \u0648\u062A\u0645\u0631\u064A\u0631\u0629 \u062D\u0644\u0648\u0629 \u0646\u0627\u062D\u064A\u0629 \u0627\u0644\u062C\u0648\u0646!"
        },
        {
          id: "r1_c3",
          order: 2,
          icon: "\u{1F945}",
          text: "\u0634\u0648\u0637\u0629 \u0635\u0627\u0631\u0648\u062E\u064A\u0629 \u0648\u0627\u0644\u0643\u0648\u0631\u0629 \u062F\u062E\u0644\u062A \u0627\u0644\u0634\u0628\u0643\u0629... \u062C\u0648\u0648\u0648\u0644!"
        },
        {
          id: "r1_c4",
          order: 3,
          icon: "\u{1F389}",
          text: "\u0627\u0644\u062D\u0643\u0645 \u0635\u0641\u0651\u0631 \u0627\u0644\u0646\u0647\u0627\u064A\u0629 \u0648\u0627\u0644\u0641\u0631\u064A\u0642 \u0627\u062D\u062A\u0641\u0644 \u0628\u0627\u0644\u0641\u0648\u0632!"
        }
      ]
    },
    {
      roundNumber: 2,
      title: "\u0627\u0644\u062C\u0648\u0644\u0629 \u0662: \u0645\u0627\u062A\u0634 \u0627\u0644\u0625\u062B\u0627\u0631\u0629",
      introLine: "\u0627\u0644\u0645\u0631\u0629 \u062F\u064A \u0665 \u0643\u0644\u064A\u0628\u0627\u062A \u064A\u0627 \u0628\u0637\u0644! \u0631\u0643\u0651\u0632 \u0641\u064A \u0627\u0644\u0623\u062D\u062F\u0627\u062B \u0648\u0631\u062A\u0651\u0628\u0647\u0645 \u0635\u062D!",
      clips: [
        {
          id: "r2_c1",
          order: 0,
          icon: "\u{1F4E3}",
          text: "\u0627\u0644\u062C\u0645\u0647\u0648\u0631 \u0628\u064A\u0634\u062C\u0639 \u0648\u0627\u0644\u0644\u0627\u0639\u064A\u0628\u0629 \u0646\u0627\u0632\u0644\u064A\u0646 \u0623\u0631\u0636 \u0627\u0644\u0645\u0644\u0639\u0628!"
        },
        {
          id: "r2_c2",
          order: 1,
          icon: "\u{1F45F}",
          text: "\u0636\u0631\u0628\u0629 \u0627\u0644\u0628\u062F\u0627\u064A\u0629 \u0648\u0627\u0644\u0643\u0648\u0631\u0629 \u0628\u062A\u062A\u0628\u0627\u0635\u0649 \u0628\u064A\u0646 \u0627\u0644\u0644\u0627\u0639\u064A\u0628\u0629!"
        },
        {
          id: "r2_c3",
          order: 2,
          icon: "\u{1F9E4}",
          text: "\u0634\u0648\u0637\u0629 \u0642\u0648\u064A\u0629 \u0628\u0633 \u0627\u0644\u062D\u0627\u0631\u0633 \u0637\u0627\u0631 \u0648\u0635\u062F\u0651\u0647\u0627 \u0628\u0628\u0631\u0627\u0639\u0629!"
        },
        {
          id: "r2_c4",
          order: 3,
          icon: "\u{1F3AF}",
          text: "\u0631\u0643\u0644\u0629 \u0631\u0643\u0646\u064A\u0629 \u0648\u0631\u0623\u0633\u064A\u0629 \u062C\u0645\u064A\u0644\u0629 \u0647\u0632\u0651\u062A \u0627\u0644\u0634\u0628\u0643\u0629... \u062C\u0648\u0648\u0648\u0644!"
        },
        {
          id: "r2_c5",
          order: 4,
          icon: "\u{1F3C6}",
          text: "\u0635\u0627\u0641\u0631\u0629 \u0627\u0644\u0646\u0647\u0627\u064A\u0629 \u0648\u0627\u0644\u0644\u0627\u0639\u064A\u0628\u0629 \u0628\u064A\u0631\u0641\u0639\u0648\u0627 \u0627\u0644\u0643\u0623\u0633 \u0641\u0648\u0642!"
        }
      ]
    },
    {
      roundNumber: 3,
      title: "\u0627\u0644\u062C\u0648\u0644\u0629 \u0663: \u0627\u0644\u0646\u0647\u0627\u0626\u064A \u0627\u0644\u0643\u0628\u064A\u0631",
      introLine: "\u0648\u0635\u0644\u0646\u0627 \u0644\u0644\u0646\u0647\u0627\u0626\u064A \u0627\u0644\u0643\u0628\u064A\u0631! \u0666 \u0643\u0644\u064A\u0628\u0627\u062A \u0639\u0627\u064A\u0632\u064A\u0646 \u0645\u0648\u0646\u062A\u064A\u0631 \u0641\u0646\u0627\u0646 \u0632\u064A\u0643!",
      clips: [
        {
          id: "r3_c1",
          order: 0,
          icon: "\u{1F91D}",
          text: "\u0642\u0628\u0644 \u0627\u0644\u0628\u062F\u0627\u064A\u0629.. \u0627\u0644\u0644\u0627\u0639\u064A\u0628\u0629 \u0628\u064A\u0633\u0644\u0645\u0648\u0627 \u0639\u0644\u0649 \u0628\u0639\u0636 \u0628\u0631\u0648\u062D \u0631\u064A\u0627\u0636\u064A\u0629!"
        },
        {
          id: "r3_c2",
          order: 1,
          icon: "\u23F1\uFE0F",
          text: "\u0628\u062F\u0627\u064A\u0629 \u0627\u0644\u0634\u0648\u0637 \u0627\u0644\u0623\u0648\u0644 \u0648\u0647\u062C\u0645\u0629 \u062E\u0637\u064A\u0631\u0629 \u0645\u0646 \u0623\u0648\u0644 \u062F\u0642\u064A\u0642\u0629!"
        },
        {
          id: "r3_c3",
          order: 2,
          icon: "\u{1F7E8}",
          text: "\u062A\u062F\u062E\u0644 \u0642\u0648\u064A.. \u0648\u0627\u0644\u062D\u0643\u0645 \u0637\u0644\u0639 \u0627\u0644\u0643\u0627\u0631\u062A \u0627\u0644\u0623\u0635\u0641\u0631!"
        },
        {
          id: "r3_c4",
          order: 3,
          icon: "\u26A1",
          text: "\u0627\u0644\u0634\u0648\u0637 \u0627\u0644\u062A\u0627\u0646\u064A \u0628\u062F\u0623 \u0628\u0647\u062C\u0645\u0629 \u0645\u0631\u062A\u062F\u0629 \u0633\u0631\u064A\u0639\u0629 \u062C\u062F\u0627\u064B!"
        },
        {
          id: "r3_c5",
          order: 4,
          icon: "\u{1F31F}",
          text: "\u0641\u064A \u0622\u062E\u0631 \u062F\u0642\u064A\u0642\u0629.. \u0647\u062F\u0641 \u0627\u0644\u0641\u0648\u0632 \u0627\u0644\u0642\u0627\u062A\u0644 \u0641\u064A \u0627\u0644\u0645\u0642\u0635!"
        },
        {
          id: "r3_c6",
          order: 5,
          icon: "\u{1F38A}",
          text: "\u0627\u0644\u0645\u0627\u062A\u0634 \u062E\u0644\u0635 \u0648\u0627\u0644\u0645\u0644\u0639\u0628 \u0643\u0644\u0647 \u0628\u064A\u062D\u062A\u0641\u0644 \u0628\u0627\u0644\u0628\u0637\u0644!"
        }
      ]
    }
  ];
;
var CAPTAIN_LINES = {
    welcome: "\u0623\u0647\u0644\u0627\u064B \u064A\u0627 \u0628\u0637\u0644 \u0641\u064A \u0627\u0633\u062A\u0648\u062F\u064A\u0648 \u0627\u0644\u0645\u0648\u0646\u062A\u0627\u062C! \u062C\u0627\u0647\u0632 \u062A\u0631\u062A\u0651\u0628 \u0647\u0627\u064A\u0644\u062A\u0633 \u0627\u0644\u0645\u0627\u062A\u0634\u061F",
    incomplete: "\u0644\u0633\u0647 \u0641\u064A \u062E\u0627\u0646\u0627\u062A \u0641\u0627\u0636\u064A\u0629 \u064A\u0627 \u0641\u0646\u0627\u0646! \u062D\u0637 \u0643\u0644 \u0627\u0644\u0643\u0644\u064A\u0628\u0627\u062A \u0641\u064A \u0627\u0644\u0634\u0631\u064A\u0637 \u0627\u0644\u0623\u0648\u0644.",
    placeGood: [
      "\u062D\u0644\u0648 \u0623\u0648\u064A! \u0643\u0645\u0651\u0644 \u062A\u0631\u062A\u064A\u0628 \u0628\u0627\u0642\u064A \u0627\u0644\u0643\u0644\u064A\u0628\u0627\u062A.",
      "\u062A\u0645\u0627\u0645 \u0643\u062F\u0647! \u0634\u0648\u0641 \u0627\u0644\u0643\u0644\u064A\u0628 \u0627\u0644\u0644\u064A \u0628\u0639\u062F\u0647 \u0645\u0643\u0627\u0646\u0647 \u0641\u064A\u0646.",
      "\u0634\u063A\u0644 \u0645\u0648\u0646\u062A\u064A\u0631 \u0645\u062D\u062A\u0631\u0641! \u064A\u0644\u0627 \u0643\u0645\u0651\u0644 \u0627\u0644\u0634\u0631\u064A\u0637."
    ],
    correct: [
      "\u064A\u0627 \u0633\u0644\u0627\u0627\u0627\u0627\u0645 \u0639\u0644\u064A\u0643! \u062A\u0631\u062A\u064A\u0628 \u0645\u064A\u0629 \u0645\u064A\u0629 \u0648\u0645\u0648\u0646\u062A\u0627\u062C \u0639\u0627\u0644\u0645\u064A!",
      "\u0628\u0631\u0627\u0641\u0648 \u064A\u0627 \u0628\u0637\u0644! \u0627\u0644\u062D\u0644\u0642\u0629 \u0637\u0644\u0639\u062A \u062A\u062D\u0641\u0629 \u0628\u062C\u062F!",
      "\u0639\u0627\u0634 \u064A\u0627 \u0645\u0648\u0646\u062A\u064A\u0631! \u062F\u0647 \u0623\u062D\u0644\u0649 \u0647\u0627\u064A\u0644\u062A\u0633 \u0634\u0641\u062A\u0647 \u0641\u064A \u062D\u064A\u0627\u062A\u064A!"
    ],
    wrong: [
      "\u0647\u0647\u0647\u0647\u0647 \u0627\u0633\u062A\u0646\u0649 \u0628\u0633.. \u0627\u0644\u0645\u0627\u062A\u0634 \u0627\u062A\u0642\u0644\u0628 \u0643\u062F\u0647! \u0628\u0635 \u0639\u0644\u0649 \u0627\u0644\u0643\u0631\u0648\u062A \u0627\u0644\u062D\u0645\u0631\u0627 \u0648\u0639\u062F\u0651\u0644\u0647\u0627!",
      "\u064A\u0627 \u0646\u0647\u0627\u0631 \u0623\u0628\u064A\u0636! \u0643\u062F\u0647 \u0627\u0644\u062C\u0645\u0647\u0648\u0631 \u0647\u064A\u062A\u0644\u062E\u0628\u0637! \u0631\u0643\u0651\u0632 \u0641\u064A \u0627\u0644\u0643\u0631\u0648\u062A \u0627\u0644\u0645\u062A\u0639\u0644\u0651\u0645\u0629 \u0628\u0627\u0644\u0623\u062D\u0645\u0631!",
      "\u0642\u0631\u0628\u062A \u0623\u0648\u064A \u064A\u0627 \u0643\u0627\u0628\u062A\u0646! \u0628\u0633 \u0641\u064A \u0643\u0631\u0648\u062A \u0645\u0634 \u0641\u064A \u0645\u0643\u0627\u0646\u0647\u0627.. \u062C\u0631\u0651\u0628 \u062A\u0628\u062F\u0651\u0644 \u0627\u0644\u062D\u0645\u0631\u0627!"
    ],
    fail: "\u0648\u0644\u0627 \u064A\u0647\u0645\u0643 \u064A\u0627 \u0628\u0637\u0644! \u062D\u062A\u0649 \u0623\u0643\u0628\u0631 \u0627\u0644\u0645\u0648\u0646\u062A\u064A\u0631\u064A\u0646 \u0628\u064A\u063A\u0644\u0637\u0648\u0627.. \u064A\u0644\u0627 \u0646\u062C\u0631\u0651\u0628 \u0627\u0644\u062C\u0648\u0644\u0629 \u062A\u0627\u0646\u064A!",
    finalHigh: "\u0623\u0633\u0637\u0648\u0631\u0629 \u0627\u0644\u0627\u0633\u062A\u0648\u062F\u064A\u0648! \u062C\u0628\u062A \u0646\u062C\u0648\u0645 \u0643\u062A\u064A\u0631 \u0648\u062E\u0644\u064A\u062A \u0627\u0644\u062D\u0644\u0642\u0629 \u062A\u0631\u0646\u062F!",
    finalMid: "\u0634\u063A\u0644 \u062C\u0645\u064A\u0644 \u062C\u062F\u0627\u064B \u064A\u0627 \u0645\u0648\u0646\u062A\u064A\u0631! \u0627\u0644\u0645\u0631\u0629 \u0627\u0644\u062C\u0627\u064A\u0629 \u0647\u062A\u062C\u064A\u0628 \u0643\u0644 \u0627\u0644\u0646\u062C\u0648\u0645!"
  };
;
function toArabicDigits(num) {
    const digits = ["\u0660", "\u0661", "\u0662", "\u0663", "\u0664", "\u0665", "\u0666", "\u0667", "\u0668", "\u0669"];
    return String(num).split("").map((ch) => ch >= "0" && ch <= "9" ? digits[Number(ch)] : ch).join("");
  }
;
function shuffleClips(items) {
    const arr = [...items];
    for (let attempt = 0; attempt < 12; attempt++) {
      for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
      }
      const alreadySorted = arr.every((item, idx) => item.order === idx);
      if (!alreadySorted) return arr;
    }
    if (arr.length > 1) {
      [arr[0], arr[1]] = [arr[1], arr[0]];
    }
    return arr;
  }
;
var STORAGE_KEY = "montage_highlights_progress_v1";
;
var MOOD_FRAME_INDEX = {
    welcome: 0,
    cheer: 1,
    tease: 2,
    proud: 3
  };
;
var HEART_SVG = `<svg viewBox="0 0 24 24" class="icon-heart" aria-hidden="true"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>`;
;
var STAR_SVG = `<svg viewBox="0 0 24 24" class="icon-star" aria-hidden="true"><path d="M12 2l2.92 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l7.08-1.01L12 2z"/></svg>`;
;
var SOUND_ON_SVG = `<svg viewBox="0 0 24 24" class="icon-sound" aria-hidden="true"><path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z"/></svg>`;
;
var SOUND_OFF_SVG = `<svg viewBox="0 0 24 24" class="icon-sound" aria-hidden="true"><path d="M16.5 12c0-1.77-1.02-3.29-2.5-4.03v2.21l2.45 2.45c.03-.2.05-.41.05-.63zm2.5 0c0 .94-.2 1.82-.54 2.64l1.51 1.51C20.63 14.91 21 13.5 21 12c0-4.28-2.99-7.86-7-8.77v2.06c2.89.86 5 3.54 5 6.71zM4.27 3L3 4.27 7.73 9H3v6h4l5 5v-6.73l4.25 4.25c-.67.52-1.42.93-2.25 1.18v2.06c1.38-.31 2.63-.95 3.69-1.81L19.73 21 21 19.73l-9-9L4.27 3zM12 4L9.91 6.09 12 8.18V4z"/></svg>`;
;
