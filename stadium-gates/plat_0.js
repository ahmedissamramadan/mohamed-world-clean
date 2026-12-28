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
var StadiumAudio = class {
    audio;
    bgmTimer = null;
    step = 0;
    intensity = 0;
    // 0..1 based on wave/pressure
    bgmPlaying = false;
    constructor() {
      this.audio = createAudio({
        bgmVolume: 0.28,
        sfxVolume: 0.65,
        muteStorageKey: "mohamed_stadium_mute_v1"
      });
    }
    unlock() {
      this.audio.unlock();
    }
    isMuted() {
      return this.audio.isMuted();
    }
    toggleMute() {
      this.audio.unlock();
      return this.audio.toggleMute();
    }
    setIntensity(value) {
      this.intensity = Math.max(0, Math.min(1, value));
    }
    startBgm() {
      if (this.bgmPlaying) return;
      this.audio.unlock();
      this.bgmPlaying = true;
      this.step = 0;
      this.scheduleLoop();
    }
    stopBgm() {
      this.bgmPlaying = false;
      if (this.bgmTimer !== null) {
        window.clearInterval(this.bgmTimer);
        this.bgmTimer = null;
      }
    }
    scheduleLoop() {
      if (this.bgmTimer !== null) {
        window.clearInterval(this.bgmTimer);
      }
      this.bgmTimer = window.setInterval(() => {
        if (!this.bgmPlaying || this.audio.isMuted()) return;
        const ctx = this.audio.context;
        const bgmGain = this.audio.bgmGain;
        if (!ctx || !bgmGain || ctx.state !== "running") return;
        const now = ctx.currentTime + 0.02;
        const s = this.step % 16;
        const isDum = s === 0 || s === 6 || s === 12;
        const isTak = s === 2 || s === 5 || s === 8 || s === 11 || s === 14 || s === 15;
        if (isDum) {
          this.playDrum(ctx, bgmGain, now, 115, 48, 0.16, 0.28);
        }
        if (isTak) {
          this.playSnap(ctx, bgmGain, now, s === 2 || s === 8 ? 0.12 : 0.07);
        }
        const chordMap = {
          0: [293.66, 349.23, 440],
          // Dm
          4: [293.66, 369.99, 440],
          // D major / upbeat lift
          8: [329.63, 392, 493.88],
          // Em
          12: [261.63, 329.63, 392]
          // C
        };
        const notes = chordMap[s];
        if (notes) {
          const vol = 0.045 + this.intensity * 0.025;
          for (const freq of notes) {
            this.playSynthTone(ctx, bgmGain, now, freq, 0.22, "triangle", vol);
          }
        }
        if (this.intensity > 0.35 && (s === 3 || s === 7 || s === 10 || s === 14)) {
          const lead = [587.33, 659.25, 698.46, 587.33][s % 4];
          this.playSynthTone(ctx, bgmGain, now, lead, 0.11, "sine", 0.035);
        }
        this.step++;
      }, 235);
    }
    playDrum(ctx, dest, time, startFreq, endFreq, dur, gainVal) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(startFreq, time);
      osc.frequency.exponentialRampToValueAtTime(endFreq, time + dur);
      g.gain.setValueAtTime(gainVal, time);
      g.gain.exponentialRampToValueAtTime(1e-3, time + dur);
      osc.connect(g);
      g.connect(dest);
      osc.start(time);
      osc.stop(time + dur + 0.02);
    }
    playSnap(ctx, dest, time, gainVal) {
      const bufferSize = Math.floor(ctx.sampleRate * 0.045);
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.28));
      }
      const noise = ctx.createBufferSource();
      noise.buffer = buffer;
      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.setValueAtTime(1850, time);
      filter.Q.setValueAtTime(2.2, time);
      const g = ctx.createGain();
      g.gain.setValueAtTime(gainVal, time);
      g.gain.exponentialRampToValueAtTime(1e-3, time + 0.045);
      noise.connect(filter);
      filter.connect(g);
      g.connect(dest);
      noise.start(time);
    }
    playSynthTone(ctx, dest, time, freq, dur, type, gainVal) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, time);
      g.gain.setValueAtTime(1e-3, time);
      g.gain.linearRampToValueAtTime(gainVal, time + 0.02);
      g.gain.exponentialRampToValueAtTime(1e-3, time + dur);
      osc.connect(g);
      g.connect(dest);
      osc.start(time);
      osc.stop(time + dur + 0.02);
    }
    withSfx(fn) {
      this.audio.unlock();
      if (this.audio.isMuted()) return;
      const ctx = this.audio.context;
      const dest = this.audio.sfxGain;
      if (!ctx || !dest) return;
      if (ctx.state === "suspended") {
        ctx.resume().catch(() => {
        });
      }
      fn(ctx, dest, ctx.currentTime);
    }
    playTap(higher = true) {
      this.withSfx((ctx, dest, now) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = "triangle";
        const base = higher ? 520 : 370;
        osc.frequency.setValueAtTime(base, now);
        osc.frequency.exponentialRampToValueAtTime(higher ? 740 : 280, now + 0.07);
        g.gain.setValueAtTime(0.24, now);
        g.gain.exponentialRampToValueAtTime(1e-3, now + 0.08);
        osc.connect(g);
        g.connect(dest);
        osc.start(now);
        osc.stop(now + 0.09);
      });
    }
    playToggle(isOpen) {
      this.withSfx((ctx, dest, now) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = "square";
        osc.frequency.setValueAtTime(isOpen ? 320 : 480, now);
        osc.frequency.exponentialRampToValueAtTime(isOpen ? 540 : 210, now + 0.11);
        g.gain.setValueAtTime(0.16, now);
        g.gain.exponentialRampToValueAtTime(1e-3, now + 0.12);
        osc.connect(g);
        g.connect(dest);
        osc.start(now);
        osc.stop(now + 0.13);
      });
    }
    playWhistle() {
      this.withSfx((ctx, dest, now) => {
        const osc = ctx.createOscillator();
        const lfo = ctx.createOscillator();
        const lfoGain = ctx.createGain();
        const g = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(2650, now);
        osc.frequency.linearRampToValueAtTime(2820, now + 0.12);
        osc.frequency.linearRampToValueAtTime(2600, now + 0.34);
        lfo.type = "sine";
        lfo.frequency.setValueAtTime(34, now);
        lfoGain.gain.setValueAtTime(140, now);
        lfo.connect(lfoGain);
        lfoGain.connect(osc.frequency);
        g.gain.setValueAtTime(1e-3, now);
        g.gain.linearRampToValueAtTime(0.22, now + 0.03);
        g.gain.setValueAtTime(0.22, now + 0.24);
        g.gain.exponentialRampToValueAtTime(1e-3, now + 0.38);
        osc.connect(g);
        g.connect(dest);
        osc.start(now);
        lfo.start(now);
        osc.stop(now + 0.4);
        lfo.stop(now + 0.4);
      });
    }
    playWarning() {
      this.withSfx((ctx, dest, now) => {
        for (let i = 0; i < 2; i++) {
          const t = now + i * 0.13;
          this.playSynthTone(ctx, dest, t, 640, 0.1, "sawtooth", 0.12);
        }
      });
    }
    playCrush() {
      this.withSfx((ctx, dest, now) => {
        this.playDrum(ctx, dest, now, 130, 38, 0.35, 0.45);
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(240, now);
        osc.frequency.linearRampToValueAtTime(175, now + 0.38);
        g.gain.setValueAtTime(0.24, now);
        g.gain.exponentialRampToValueAtTime(1e-3, now + 0.42);
        osc.connect(g);
        g.connect(dest);
        osc.start(now);
        osc.stop(now + 0.44);
      });
    }
    playEmergency() {
      this.withSfx((ctx, dest, now) => {
        const notes = [523.25, 659.25, 783.99, 1046.5];
        notes.forEach((f, idx) => {
          this.playSynthTone(ctx, dest, now + idx * 0.055, f, 0.18, "triangle", 0.24);
        });
      });
    }
    playWaveClear() {
      this.withSfx((ctx, dest, now) => {
        const notes = [440, 554.37, 659.25];
        notes.forEach((f, idx) => {
          this.playSynthTone(ctx, dest, now + idx * 0.07, f, 0.22, "triangle", 0.2);
        });
      });
    }
    playGameOver(won) {
      this.withSfx((ctx, dest, now) => {
        const notes = won ? [523.25, 659.25, 783.99, 1046.5] : [392, 349.23, 311.13, 261.63];
        notes.forEach((f, idx) => {
          this.playSynthTone(ctx, dest, now + idx * 0.12, f, 0.32, won ? "triangle" : "sawtooth", 0.2);
        });
      });
    }
  };
;
var StadiumBackdrop = class {
    canvas;
    ctx;
    width = 390;
    height = 844;
    time = 0;
    redFlash = 0;
    goldFlash = 0;
    sparks = [];
    onResizeBound;
    constructor(canvas) {
      this.canvas = canvas;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        throw new Error("Could not acquire 2D canvas context");
      }
      this.ctx = ctx;
      for (let i = 0; i < 26; i++) {
        this.sparks.push({
          x: Math.random(),
          y: Math.random(),
          vx: (Math.random() - 0.5) * 0.015,
          vy: -0.012 - Math.random() * 0.022,
          size: 1.5 + Math.random() * 2.5,
          alpha: 0.25 + Math.random() * 0.5,
          phase: Math.random() * Math.PI * 2
        });
      }
      this.onResizeBound = () => this.resize();
      window.addEventListener("resize", this.onResizeBound);
      this.resize();
    }
    resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.width = window.innerWidth || 390;
      this.height = window.innerHeight || 844;
      this.canvas.width = Math.max(1, Math.floor(this.width * dpr));
      this.canvas.height = Math.max(1, Math.floor(this.height * dpr));
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    triggerCrushFlash() {
      this.redFlash = 1;
    }
    triggerEmergencyFlash() {
      this.goldFlash = 1;
    }
    update(dt, crowdLevel) {
      this.time += dt;
      this.redFlash = Math.max(0, this.redFlash - dt * 2.2);
      this.goldFlash = Math.max(0, this.goldFlash - dt * 2);
      const speedBoost = 1 + crowdLevel * 0.8;
      for (const s of this.sparks) {
        s.x += s.vx * dt * speedBoost;
        s.y += s.vy * dt * speedBoost;
        if (s.y < -0.05) {
          s.y = 1.05;
          s.x = Math.random();
        }
        if (s.x < -0.05) s.x = 1.05;
        if (s.x > 1.05) s.x = -0.05;
      }
      this.render();
    }
    render() {
      const ctx = this.ctx;
      const w = this.width;
      const h = this.height;
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, "#070d1f");
      grad.addColorStop(0.55, "#0b132b");
      grad.addColorStop(1, "#131d3b");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
      ctx.save();
      const leftAngle = 0.32 + Math.sin(this.time * 0.7) * 0.14;
      const rightAngle = -0.32 + Math.cos(this.time * 0.63) * 0.14;
      this.drawBeam(ctx, w * 0.08, -20, leftAngle, h * 0.95);
      this.drawBeam(ctx, w * 0.92, -20, rightAngle, h * 0.95);
      ctx.restore();
      ctx.save();
      ctx.strokeStyle = "rgba(255, 209, 102, 0.07)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(w * 0.5, h * 0.55, w * 0.44, h * 0.34, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(w * 0.5, h * 0.55, Math.min(w, h) * 0.11, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      for (const s of this.sparks) {
        const twinkle = 0.5 + 0.5 * Math.sin(this.time * 3.2 + s.phase);
        ctx.fillStyle = `rgba(255, 209, 102, ${(s.alpha * twinkle).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(s.x * w, s.y * h, s.size, 0, Math.PI * 2);
        ctx.fill();
      }
      if (this.redFlash > 0.01) {
        ctx.fillStyle = `rgba(255, 59, 92, ${(this.redFlash * 0.32).toFixed(3)})`;
        ctx.fillRect(0, 0, w, h);
      }
      if (this.goldFlash > 0.01) {
        ctx.fillStyle = `rgba(255, 209, 102, ${(this.goldFlash * 0.25).toFixed(3)})`;
        ctx.fillRect(0, 0, w, h);
      }
    }
    drawBeam(ctx, originX, originY, tilt, length) {
      ctx.save();
      ctx.translate(originX, originY);
      ctx.rotate(tilt);
      const beamGrad = ctx.createLinearGradient(0, 0, 0, length);
      beamGrad.addColorStop(0, "rgba(255, 209, 102, 0.14)");
      beamGrad.addColorStop(0.6, "rgba(255, 209, 102, 0.035)");
      beamGrad.addColorStop(1, "rgba(255, 209, 102, 0)");
      ctx.fillStyle = beamGrad;
      ctx.beginPath();
      ctx.moveTo(-14, 0);
      ctx.lineTo(14, 0);
      ctx.lineTo(135, length);
      ctx.lineTo(-135, length);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    dispose() {
      window.removeEventListener("resize", this.onResizeBound);
    }
  };
;
var ARABIC_DIGITS = ["\u0660", "\u0661", "\u0662", "\u0663", "\u0664", "\u0665", "\u0666", "\u0667", "\u0668", "\u0669"];
;
function toArabicDigits(value) {
    return String(value).replace(/\d/g, (d) => ARABIC_DIGITS[Number(d)] ?? d);
  }
;
var GATE_NAMES = [
    "\u0628\u0648\u0627\u0628\u0629 \u0661",
    "\u0628\u0648\u0627\u0628\u0629 \u0662",
    "\u0628\u0648\u0627\u0628\u0629 \u0663",
    "\u0628\u0648\u0627\u0628\u0629 \u0664",
    "\u0628\u0648\u0627\u0628\u0629 \u0665",
    "\u0628\u0648\u0627\u0628\u0629 \u0666"
  ];
;
function formatPreWaveWarning(gateIds) {
    if (gateIds.length === 0) return "";
    if (gateIds.length === 1) {
      const name = GATE_NAMES[gateIds[0]] ?? `\u0628\u0648\u0627\u0628\u0629 ${toArabicDigits(gateIds[0] + 1)}`;
      return `\u062A\u0646\u0628\u064A\u0647: \u0623\u0634\u062F \u0632\u062D\u0645\u0629 \u062C\u0627\u064A\u0629 \u0639\u0644\u0649 ${name} \u2014 \u062C\u0647\u0632 \u0627\u0644\u0645\u0646\u0638\u0645\u064A\u0646!`;
    }
    const first = GATE_NAMES[gateIds[0]] ?? `\u0628\u0648\u0627\u0628\u0629 ${toArabicDigits(gateIds[0] + 1)}`;
    const second = GATE_NAMES[gateIds[1]] ?? `\u0628\u0648\u0627\u0628\u0629 ${toArabicDigits(gateIds[1] + 1)}`;
    return `\u062A\u0646\u0628\u064A\u0647: \u0623\u0634\u062F \u0632\u062D\u0645\u0629 \u062C\u0627\u064A\u0629 \u0639\u0644\u0649 ${first} \u0648${second}!`;
  }
;
var WAVES = [
    {
      waveNumber: 1,
      name: "\u062A\u0633\u062E\u064A\u0646 \u0627\u0644\u062C\u0645\u0647\u0648\u0631",
      duration: 9,
      prepTime: 8,
      baseFans: [22, 10, 8, 20, 9, 11]
    },
    {
      waveNumber: 2,
      name: "\u0632\u062D\u0645\u0629 \u0646\u0635 \u0633\u0627\u0639\u0629",
      duration: 10,
      prepTime: 7,
      baseFans: [12, 28, 26, 10, 14, 12]
    },
    {
      waveNumber: 3,
      name: "\u062F\u062E\u0644\u0629 \u0627\u0644\u0645\u062F\u0631\u062C\u0627\u062A",
      duration: 11,
      prepTime: 7,
      baseFans: [26, 12, 14, 28, 30, 12]
    },
    {
      waveNumber: 4,
      name: "\u0642\u0628\u0644 \u0627\u0644\u0635\u0641\u0627\u0631\u0629 \u0628\u0634\u0648\u064A\u0629",
      duration: 11,
      prepTime: 7,
      baseFans: [32, 28, 12, 14, 24, 34]
    },
    {
      waveNumber: 5,
      name: "\u0630\u0631\u0648\u0629 \u0627\u0644\u0645\u0627\u062A\u0634",
      duration: 12,
      prepTime: 7,
      baseFans: [34, 30, 32, 26, 28, 36]
    }
  ];
;
var MOHAMED_LINES = {
    welcome: "\u0623\u0647\u0644\u0627 \u0628\u064A\u0643 \u0641\u064A \u0644\u064A\u0644\u0629 \u0627\u0644\u0645\u0627\u062A\u0634! \u0648\u0632\u0639 \u0627\u0644\u0645\u0646\u0638\u0645\u064A\u0646 \u0639\u0644\u0649 \u0627\u0644\u0628\u0648\u0627\u0628\u0627\u062A \u0627\u0644\u0644\u064A \u0639\u0644\u064A\u0647\u0627 \u0636\u063A\u0637 \u062C\u0627\u064A.",
    prepNext: [
      "\u062E\u062F \u0646\u0641\u0633\u0643 \u0628\u0633\u0631\u0639\u0629! \u0628\u0635 \u0639\u0644\u0649 \u0639\u0644\u0627\u0645\u0629 \u0627\u0644\u0632\u062D\u0645\u0629 \u0627\u0644\u062C\u0627\u064A\u0629 \u0648\u062D\u0631\u0643 \u0627\u0644\u0645\u0646\u0638\u0645\u064A\u0646.",
      "\u0627\u0644\u0645\u0648\u062C\u0629 \u0627\u0644\u062C\u0627\u064A\u0629 \u0642\u0631\u0628\u062A! \u0627\u0642\u0641\u0644 \u0627\u0644\u0628\u0648\u0627\u0628\u0629 \u0627\u0644\u0645\u0632\u062F\u062D\u0645\u0629 \u0644\u0648 \u0639\u0627\u064A\u0632 \u062A\u062D\u0648\u0644 \u0627\u0644\u062C\u0645\u0647\u0648\u0631 \u0644\u0644\u064A \u062C\u0646\u0628\u0647\u0627.",
      "\u0631\u0643\u0632 \u064A\u0627 \u0628\u0637\u0644! \u0648\u0632\u0639 \u0641\u0631\u064A\u0642\u0643 \u0642\u0628\u0644 \u0645\u0627 \u0627\u0644\u062C\u0645\u0627\u0647\u064A\u0631 \u062A\u0643\u0628\u0633 \u0639\u0644\u0649 \u0627\u0644\u0628\u0648\u0627\u0628\u0627\u062A.",
      "\u0622\u062E\u0631 \u0645\u0648\u062C\u0629 \u0642\u0628\u0644 \u0627\u0644\u0635\u0641\u0627\u0631\u0629! \u062E\u0644\u064A \u0627\u0644\u0645\u0646\u0638\u0645\u064A\u0646 \u0641\u064A \u0623\u0642\u0635\u0649 \u062C\u0627\u0647\u0632\u064A\u0629."
    ],
    waveStart: [
      "\u0627\u0644\u0645\u0648\u062C\u0629 \u0628\u062F\u0623\u062A! \u0627\u0644\u062C\u0645\u0627\u0647\u064A\u0631 \u062F\u0627\u062E\u0644\u0629 \u0628\u0642\u0648\u0629 \u0639\u0644\u0649 \u0627\u0644\u0627\u0633\u062A\u0627\u062F!",
      "\u064A\u0644\u0627 \u064A\u0627 \u0634\u0628\u0627\u0628! \u0627\u0644\u062F\u0641\u0639\u0629 \u0627\u0644\u062A\u0627\u0646\u064A\u0629 \u0648\u0635\u0644\u062A \u0627\u0644\u0628\u0648\u0627\u0628\u0627\u062A!",
      "\u0627\u0644\u0645\u062F\u0631\u062C\u0627\u062A \u0628\u062A\u062A\u0645\u0644\u064A! \u062E\u0644\u064A \u0639\u064A\u0646\u0643 \u0639\u0644\u0649 \u0639\u062F\u0627\u062F \u0627\u0644\u0636\u063A\u0637!",
      "\u0627\u0644\u0632\u062D\u0645\u0629 \u0628\u062A\u0632\u064A\u062F \u0623\u0648\u064A! \u0623\u0648\u0639\u0649 \u062A\u0633\u064A\u0628 \u0628\u0648\u0627\u0628\u0629 \u0644\u0648\u062D\u062F\u0647\u0627!",
      "\u0627\u0644\u0645\u0648\u062C\u0629 \u0627\u0644\u0623\u062E\u064A\u0631\u0629! \u0643\u0644 \u0627\u0644\u062C\u0645\u0627\u0647\u064A\u0631 \u0628\u062A\u062C\u0631\u064A \u0639\u0634\u0627\u0646 \u062A\u0644\u062D\u0642 \u0627\u0644\u0635\u0641\u0627\u0631\u0629!"
    ],
    highPressure: [
      "\u062E\u0644\u064A \u0628\u0627\u0644\u0643 \u064A\u0627 \u0643\u0627\u0628\u062A\u0646! \u0627\u0644\u0636\u063A\u0637 \u0628\u064A\u0639\u0644\u0649 \u062C\u0627\u0645\u062F \u0639\u0646\u062F ",
      "\u0625\u0644\u062D\u0642 \u0628\u0633\u0631\u0639\u0629! \u0627\u0644\u0637\u0627\u0628\u0648\u0631 \u0628\u064A\u0643\u0628\u0631 \u0639\u0646\u062F ",
      "\u0627\u0644\u0645\u0646\u0638\u0645\u064A\u0646 \u0645\u0634 \u0645\u0644\u0627\u062D\u0642\u064A\u0646 \u0639\u0646\u062F "
    ],
    crush: [
      "\u064A\u0627 \u0633\u0627\u062A\u0631! \u062D\u0635\u0644 \u062A\u062F\u0627\u0641\u0639 \u0639\u0646\u062F ",
      "\u0623\u0648\u0639\u0649 \u064A\u0627 \u0643\u0627\u0628\u062A\u0646! \u0627\u0644\u0636\u063A\u0637 \u0627\u0646\u0641\u062C\u0631 \u0639\u0646\u062F ",
      "\u0625\u0644\u062D\u0642 \u0627\u0644\u0627\u0633\u062A\u0627\u062F! \u062A\u062F\u0627\u0641\u0639 \u062C\u0627\u0645\u062F \u0639\u0646\u062F "
    ],
    emergencyArmed: "\u0627\u062E\u062A\u0627\u0631 \u0623\u064A \u0628\u0648\u0627\u0628\u0629 \u0632\u062D\u0645\u0629 \u0639\u0634\u0627\u0646 \u062A\u062E\u0644\u064A \u0637\u0627\u0628\u0648\u0631\u0647\u0627 \u0641\u064A \u062B\u0627\u0646\u064A\u0629!",
    emergencyUsed: "\u064A\u0627 \u0633\u0644\u0627\u0645 \u0639\u0644\u064A\u0643! \u0625\u062E\u0644\u0627\u0621 \u0627\u0644\u0637\u0648\u0627\u0631\u0626 \u0646\u0638\u0641 \u0627\u0644\u0628\u0648\u0627\u0628\u0629 \u0641\u064A \u0644\u062D\u0638\u0629!",
    gateClosed: "\u062A\u0645\u0627\u0645! \u0642\u0641\u0644\u062A \u0627\u0644\u0628\u0648\u0627\u0628\u0629 \u0648\u0647\u0646\u062D\u0648\u0644 \u0623\u063A\u0644\u0628 \u0627\u0644\u062C\u0645\u0647\u0648\u0631 \u0627\u0644\u062C\u0627\u064A \u0644\u0644\u0628\u0648\u0627\u0628\u0627\u062A \u0627\u0644\u0644\u064A \u062C\u0646\u0628\u0647\u0627.",
    gateOpened: "\u0627\u0644\u0628\u0648\u0627\u0628\u0629 \u0627\u062A\u0641\u062A\u062D\u062A \u062A\u0627\u0646\u064A \u0648\u062C\u0627\u0647\u0632\u0629 \u062A\u0633\u062A\u0642\u0628\u0644 \u0627\u0644\u062C\u0645\u0627\u0647\u064A\u0631.",
    cannotCloseLast: "\u0645\u0627 \u064A\u0646\u0641\u0639\u0634 \u062A\u0642\u0641\u0644 \u0643\u0644 \u0627\u0644\u0628\u0648\u0627\u0628\u0627\u062A! \u0644\u0627\u0632\u0645 \u0628\u0648\u0627\u0628\u0629 \u0648\u0627\u062D\u062F\u0629 \u0639\u0644\u0649 \u0627\u0644\u0623\u0642\u0644 \u062A\u0641\u0636\u0644 \u0645\u0641\u062A\u0648\u062D\u0629.",
    cleanWave: [
      "\u0627\u0644\u0644\u0647 \u064A\u0646\u0648\u0631 \u0639\u0644\u064A\u0643! \u0645\u0648\u062C\u0629 \u0639\u062F\u062A \u0645\u0646 \u063A\u064A\u0631 \u0648\u0644\u0627 \u063A\u0644\u0637\u0629!",
      "\u062A\u0646\u0638\u064A\u0645 \u0639\u0627\u0644\u0645\u064A \u064A\u0627 \u0643\u0627\u0628\u062A\u0646! \u0627\u0644\u062C\u0645\u0627\u0647\u064A\u0631 \u0645\u0628\u0633\u0648\u0637\u0629 \u0648\u0645\u0631\u062A\u0627\u062D\u0629!",
      "\u0634\u063A\u0644 \u0627\u062D\u062A\u0631\u0627\u0641\u064A! \u0627\u0644\u0627\u0633\u062A\u0627\u062F \u0645\u0627\u0634\u064A \u0632\u064A \u0627\u0644\u0633\u0627\u0639\u0629!"
    ]
  };
;
function pickAdvice(safety, crushes) {
    if (safety >= 90 && crushes === 0) {
      return "\u062A\u0646\u0638\u064A\u0645 \u0639\u0627\u0644\u0645\u064A \u064A\u0627 \u0643\u0627\u0628\u062A\u0646! \u0648\u0632\u0639\u062A \u0627\u0644\u0645\u0646\u0638\u0645\u064A\u0646 \u0628\u062F\u0642\u0629 \u0648\u062E\u0644\u064A\u062A \u0644\u064A\u0644\u0629 \u0627\u0644\u0645\u0627\u062A\u0634 \u0623\u0645\u0627\u0646 \u0645\u064A\u0629 \u0641\u064A \u0627\u0644\u0645\u064A\u0629.";
    }
    if (safety >= 80) {
      return "\u0623\u062F\u0627\u0621 \u0645\u0645\u062A\u0627\u0632 \u062C\u062F\u0627! \u0634\u0648\u064A\u0629 \u062A\u0631\u0643\u064A\u0632 \u0628\u062F\u0631\u064A \u0639\u0644\u0649 \u0627\u0644\u0628\u0648\u0627\u0628\u0627\u062A \u0627\u0644\u0644\u064A \u0639\u0644\u064A\u0647\u0627 \u0639\u0644\u0627\u0645\u0629 \u0627\u0644\u0632\u062D\u0645\u0629 \u0648\u0647\u062A\u0628\u0642\u0649 \u0645\u064A\u0629 \u0641\u064A \u0627\u0644\u0645\u064A\u0629.";
    }
    if (safety >= 55) {
      return "\u0634\u063A\u0644 \u062D\u0644\u0648! \u062C\u0631\u0628 \u062A\u0642\u0641\u0644 \u0628\u0648\u0627\u0628\u0629 \u0632\u062D\u0645\u0629 \u0642\u0628\u0644 \u0627\u0644\u0645\u0648\u062C\u0629 \u0639\u0634\u0627\u0646 \u062A\u0648\u0632\u0639 \u0627\u0644\u062C\u0645\u0647\u0648\u0631 \u0639\u0644\u0649 \u0627\u0644\u0628\u0648\u0627\u0628\u0627\u062A \u0627\u0644\u0644\u064A \u0641\u064A\u0647\u0627 \u0645\u0646\u0638\u0645\u064A\u0646.";
    }
    if (safety > 0) {
      return "\u0639\u062F\u062A \u0639\u0644\u0649 \u062E\u064A\u0631 \u0627\u0644\u0645\u0631\u0629 \u062F\u064A! \u0627\u0633\u062D\u0628 \u0627\u0644\u0645\u0646\u0638\u0645\u064A\u0646 \u0645\u0646 \u0627\u0644\u0628\u0648\u0627\u0628\u0627\u062A \u0627\u0644\u0641\u0627\u0636\u064A\u0629 \u0648\u062D\u0637\u0647\u0645 \u0639\u0646\u062F \u0627\u0644\u0628\u0648\u0627\u0628\u0627\u062A \u0627\u0644\u0644\u064A \u0639\u0644\u064A\u0647\u0627 \u0633\u0647\u0645 \u0627\u0644\u0632\u062D\u0645\u0629.";
    }
    return "\u0627\u0644\u0632\u062D\u0645\u0629 \u0643\u0627\u0646\u062A \u0623\u0642\u0648\u0649 \u0627\u0644\u0645\u0631\u0629 \u062F\u064A! \u0631\u0643\u0632 \u0639\u0644\u0649 \u0627\u0644\u0628\u0648\u0627\u0628\u0627\u062A \u0627\u0644\u0645\u0645\u064A\u0632\u0629 \u0628\u0627\u0644\u062F\u0647\u0628\u064A \u0648\u0627\u0633\u062A\u062E\u062F\u0645 \u0625\u062E\u0644\u0627\u0621 \u0627\u0644\u0637\u0648\u0627\u0631\u0626 \u0648\u0642\u062A \u0627\u0644\u062E\u0637\u0631.";
  }
;
function pickFinalBadge(safety) {
    if (safety >= 80) return "\u0645\u0646\u0638\u0645 \u0623\u0633\u0637\u0648\u0631\u064A!";
    if (safety >= 45) return "\u0635\u0641\u0627\u0631\u0629 \u0627\u0644\u0628\u062F\u0627\u064A\u0629!";
    if (safety > 0) return "\u0646\u062C\u0648\u062A \u0628\u0627\u0644\u0639\u0627\u0641\u064A\u0629!";
    return "\u0627\u0644\u0632\u062D\u0645\u0629 \u063A\u0644\u0628\u062A\u0646\u0627!";
  }
;
