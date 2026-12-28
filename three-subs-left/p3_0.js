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
var MatchAudio = class {
    manager;
    crowdSource = null;
    crowdFilter = null;
    crowdLfo = null;
    crowdRunning = false;
    constructor() {
      this.manager = createAudio({
        bgmVolume: 0.28,
        sfxVolume: 0.72,
        muteStorageKey: "dakkah_muted"
      });
    }
    unlock() {
      void this.manager.unlock();
    }
    isMuted() {
      return this.manager.isMuted();
    }
    toggleMute() {
      this.unlock();
      const next = !this.manager.isMuted();
      this.manager.setMuted(next);
      return next;
    }
    getCtx() {
      const ctx = this.manager.context;
      const sfx = this.manager.sfxGain;
      const bgm = this.manager.bgmGain;
      if (!ctx || !sfx || !bgm) return null;
      if (ctx.state === "suspended") {
        void ctx.resume();
      }
      return { ctx, sfx, bgm };
    }
    startCrowdBed() {
      this.unlock();
      const nodes = this.getCtx();
      if (!nodes || this.crowdRunning) return;
      const { ctx, bgm } = nodes;
      const sampleRate = ctx.sampleRate;
      const length = sampleRate * 4;
      const buffer = ctx.createBuffer(1, length, sampleRate);
      const data = buffer.getChannelData(0);
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + white * 0.029;
        b1 = 0.985 * b1 + white * 0.032;
        b2 = 0.95 * b2 + white * 0.048;
        data[i] = (b0 + b1 + b2 + white * 0.015) * 0.28;
      }
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.value = 540;
      filter.Q.value = 0.85;
      const bedGain = ctx.createGain();
      bedGain.gain.value = 0.34;
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.frequency.value = 0.22;
      lfoGain.gain.value = 110;
      lfo.connect(lfoGain);
      lfoGain.connect(filter.frequency);
      source.connect(filter);
      filter.connect(bedGain);
      bedGain.connect(bgm);
      source.start();
      lfo.start();
      this.crowdSource = source;
      this.crowdFilter = filter;
      this.crowdLfo = lfo;
      this.crowdRunning = true;
    }
    stopCrowdBed() {
      if (!this.crowdRunning) return;
      try {
        this.crowdSource?.stop();
        this.crowdLfo?.stop();
        this.crowdSource?.disconnect();
        this.crowdFilter?.disconnect();
        this.crowdLfo?.disconnect();
      } catch {
      }
      this.crowdSource = null;
      this.crowdFilter = null;
      this.crowdLfo = null;
      this.crowdRunning = false;
    }
    playWhistle(kind = "short") {
      const nodes = this.getCtx();
      if (!nodes) return;
      const { ctx, sfx } = nodes;
      const now = ctx.currentTime;
      const blast = (startOffset, duration, baseFreq) => {
        const t0 = now + startOffset;
        const t1 = t0 + duration;
        const osc1 = ctx.createOscillator();
        const osc2 = ctx.createOscillator();
        const ampMod = ctx.createOscillator();
        const ampModGain = ctx.createGain();
        const outGain = ctx.createGain();
        osc1.type = "sine";
        osc2.type = "triangle";
        osc1.frequency.setValueAtTime(baseFreq, t0);
        osc2.frequency.setValueAtTime(baseFreq + 155, t0);
        ampMod.frequency.value = 34;
        ampModGain.gain.value = 0.14;
        outGain.gain.setValueAtTime(1e-4, t0);
        outGain.gain.linearRampToValueAtTime(0.24, t0 + 0.02);
        outGain.gain.setValueAtTime(0.22, t1 - 0.04);
        outGain.gain.exponentialRampToValueAtTime(1e-4, t1);
        osc1.connect(outGain);
        osc2.connect(outGain);
        ampMod.connect(ampModGain);
        ampModGain.connect(outGain.gain);
        outGain.connect(sfx);
        osc1.start(t0);
        osc2.start(t0);
        ampMod.start(t0);
        osc1.stop(t1 + 0.02);
        osc2.stop(t1 + 0.02);
        ampMod.stop(t1 + 0.02);
      };
      if (kind === "kickoff") {
        blast(0, 0.36, 2720);
      } else if (kind === "fulltime") {
        blast(0, 0.2, 2740);
        blast(0.27, 0.2, 2740);
        blast(0.55, 0.52, 2680);
      } else {
        blast(0, 0.22, 2800);
      }
    }
    playCrowdReaction(kind) {
      const nodes = this.getCtx();
      if (!nodes) return;
      const { ctx, sfx } = nodes;
      const now = ctx.currentTime;
      const dur = kind === "cheer" ? 1.1 : 0.85;
      const sampleRate = ctx.sampleRate;
      const buffer = ctx.createBuffer(1, Math.floor(sampleRate * dur), sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.Q.value = kind === "cheer" ? 1.2 : 1.6;
      if (kind === "cheer") {
        filter.frequency.setValueAtTime(650, now);
        filter.frequency.exponentialRampToValueAtTime(1450, now + 0.35);
        filter.frequency.exponentialRampToValueAtTime(880, now + dur);
      } else {
        filter.frequency.setValueAtTime(520, now);
        filter.frequency.exponentialRampToValueAtTime(240, now + dur);
      }
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(1e-4, now);
      gain.gain.linearRampToValueAtTime(kind === "cheer" ? 0.36 : 0.28, now + 0.14);
      gain.gain.exponentialRampToValueAtTime(1e-4, now + dur);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(sfx);
      src.start(now);
      src.stop(now + dur + 0.02);
    }
    playTap(high = false) {
      const nodes = this.getCtx();
      if (!nodes) return;
      const { ctx, sfx } = nodes;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(high ? 620 : 420, now);
      osc.frequency.exponentialRampToValueAtTime(high ? 340 : 210, now + 0.055);
      gain.gain.setValueAtTime(0.16, now);
      gain.gain.exponentialRampToValueAtTime(1e-4, now + 0.06);
      osc.connect(gain);
      gain.connect(sfx);
      osc.start(now);
      osc.stop(now + 0.07);
    }
    playSubConfirm() {
      const nodes = this.getCtx();
      if (!nodes) return;
      const { ctx, sfx } = nodes;
      const now = ctx.currentTime;
      const freqs = [523.25, 659.25, 783.99];
      freqs.forEach((f, idx) => {
        const t0 = now + idx * 0.065;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(f, t0);
        gain.gain.setValueAtTime(1e-4, t0);
        gain.gain.linearRampToValueAtTime(0.18, t0 + 0.015);
        gain.gain.exponentialRampToValueAtTime(1e-4, t0 + 0.19);
        osc.connect(gain);
        gain.connect(sfx);
        osc.start(t0);
        osc.stop(t0 + 0.2);
      });
      this.playCrowdReaction("cheer");
    }
    playEventAlert() {
      const nodes = this.getCtx();
      if (!nodes) return;
      const { ctx, sfx } = nodes;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(440, now);
      osc.frequency.setValueAtTime(587.33, now + 0.11);
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 1400;
      gain.gain.setValueAtTime(1e-4, now);
      gain.gain.linearRampToValueAtTime(0.15, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(1e-4, now + 0.28);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(sfx);
      osc.start(now);
      osc.stop(now + 0.3);
    }
  };
;
var ARABIC_DIGITS = ["\u0660", "\u0661", "\u0662", "\u0663", "\u0664", "\u0665", "\u0666", "\u0667", "\u0668", "\u0669"];
;
function toArabicDigits(value) {
    return String(value).replace(/\d/g, (d) => ARABIC_DIGITS[Number(d)] ?? d);
  }
;
function createInitialPitch() {
    return [
      {
        id: "p1",
        name: "\u0637\u0627\u0631\u0642 \u0627\u0644\u0633\u062F",
        positionLabel: "\u062D\u0627\u0631\u0633",
        group: "gk",
        flank: "center",
        stamina: 100,
        baseDrain: 0.24,
        lowStaminaMinutes: 0,
        injured: false,
        isSubbedIn: false,
        subbedInMinute: null,
        drainModifier: 1,
        boostMinutes: 0
      },
      {
        id: "p2",
        name: "\u062D\u0645\u062F\u064A \u0627\u0644\u0635\u062E\u0631\u0629",
        positionLabel: "\u062F\u0641\u0627\u0639",
        group: "def",
        flank: "center",
        stamina: 98,
        baseDrain: 0.54,
        lowStaminaMinutes: 0,
        injured: false,
        isSubbedIn: false,
        subbedInMinute: null,
        drainModifier: 1,
        boostMinutes: 0
      },
      {
        id: "p3",
        name: "\u0639\u0627\u062F\u0644 \u062D\u062F\u064A\u062F",
        positionLabel: "\u062F\u0641\u0627\u0639",
        group: "def",
        flank: "center",
        stamina: 97,
        baseDrain: 0.58,
        lowStaminaMinutes: 0,
        injured: false,
        isSubbedIn: false,
        subbedInMinute: null,
        drainModifier: 1,
        boostMinutes: 0
      },
      {
        id: "p4",
        name: "\u0645\u064A\u062F\u0648 \u0637\u064A\u0627\u0631\u0629",
        positionLabel: "\u0638\u0647\u064A\u0631",
        group: "def",
        flank: "right",
        stamina: 96,
        baseDrain: 0.84,
        lowStaminaMinutes: 0,
        injured: false,
        isSubbedIn: false,
        subbedInMinute: null,
        drainModifier: 1,
        boostMinutes: 0
      },
      {
        id: "p5",
        name: "\u0633\u0639\u062F \u0635\u0627\u0631\u0648\u062E",
        positionLabel: "\u0638\u0647\u064A\u0631",
        group: "def",
        flank: "left",
        stamina: 97,
        baseDrain: 0.78,
        lowStaminaMinutes: 0,
        injured: false,
        isSubbedIn: false,
        subbedInMinute: null,
        drainModifier: 1,
        boostMinutes: 0
      },
      {
        id: "p6",
        name: "\u0643\u0631\u064A\u0645 \u0645\u0643\u0646\u0629",
        positionLabel: "\u0627\u0631\u062A\u0643\u0627\u0632",
        group: "mid",
        flank: "center",
        stamina: 95,
        baseDrain: 0.96,
        lowStaminaMinutes: 0,
        injured: false,
        isSubbedIn: false,
        subbedInMinute: null,
        drainModifier: 1,
        boostMinutes: 0
      },
      {
        id: "p7",
        name: "\u064A\u0648\u0633\u0641 \u0645\u0627\u064A\u0633\u062A\u0631\u0648",
        positionLabel: "\u0648\u0633\u0637",
        group: "mid",
        flank: "center",
        stamina: 96,
        baseDrain: 0.88,
        lowStaminaMinutes: 0,
        injured: false,
        isSubbedIn: false,
        subbedInMinute: null,
        drainModifier: 1,
        boostMinutes: 0
      },
      {
        id: "p8",
        name: "\u0623\u0634\u0631\u0641 \u0634\u0631\u0627\u0631\u0629",
        positionLabel: "\u0648\u0633\u0637",
        group: "mid",
        flank: "right",
        stamina: 95,
        baseDrain: 0.86,
        lowStaminaMinutes: 0,
        injured: false,
        isSubbedIn: false,
        subbedInMinute: null,
        drainModifier: 1,
        boostMinutes: 0
      },
      {
        id: "p9",
        name: "\u0628\u0644\u0627\u0644 \u0628\u0631\u0642",
        positionLabel: "\u062C\u0646\u0627\u062D",
        group: "fwd",
        flank: "right",
        stamina: 94,
        baseDrain: 1.12,
        lowStaminaMinutes: 0,
        injured: false,
        isSubbedIn: false,
        subbedInMinute: null,
        drainModifier: 1,
        boostMinutes: 0
      },
      {
        id: "p10",
        name: "\u0631\u0627\u0645\u064A \u0646\u0633\u0645\u0629",
        positionLabel: "\u062C\u0646\u0627\u062D",
        group: "fwd",
        flank: "left",
        stamina: 95,
        baseDrain: 1.04,
        lowStaminaMinutes: 0,
        injured: false,
        isSubbedIn: false,
        subbedInMinute: null,
        drainModifier: 1,
        boostMinutes: 0
      },
      {
        id: "p11",
        name: "\u0645\u0635\u0637\u0641\u0649 \u0642\u0646\u0627\u0635",
        positionLabel: "\u0645\u0647\u0627\u062C\u0645",
        group: "fwd",
        flank: "center",
        stamina: 96,
        baseDrain: 0.82,
        lowStaminaMinutes: 0,
        injured: false,
        isSubbedIn: false,
        subbedInMinute: null,
        drainModifier: 1,
        boostMinutes: 0
      }
    ];
  }
;
function createInitialBench() {
    return [
      {
        id: "b1",
        name: "\u0648\u0644\u064A\u062F \u062D\u064A\u0637",
        positionLabel: "\u062F\u0641\u0627\u0639",
        group: "def",
        baseDrain: 0.85,
        used: false
      },
      {
        id: "b2",
        name: "\u062A\u0627\u0645\u0631 \u062F\u064A\u0646\u0627\u0645\u0648",
        positionLabel: "\u0648\u0633\u0637",
        group: "mid",
        baseDrain: 1,
        used: false
      },
      {
        id: "b3",
        name: "\u0634\u0627\u062F\u064A \u0639\u0641\u0631\u064A\u062A",
        positionLabel: "\u062C\u0646\u0627\u062D",
        group: "fwd",
        baseDrain: 1.12,
        used: false
      },
      {
        id: "b4",
        name: "\u062D\u0633\u0627\u0645 \u062F\u0628\u0627\u0628\u0629",
        positionLabel: "\u0645\u0647\u0627\u062C\u0645",
        group: "fwd",
        baseDrain: 1.02,
        used: false
      }
    ];
  }
;
var TOUCHLINE_SHOUTS = [
    "\u0627\u0636\u063A\u0637 \u064A\u0627 \u062C\u062F\u0639\u060C \u0645\u062A\u0642\u0641\u0634 \u062A\u062A\u0641\u0631\u062C!",
    "\u0627\u0644\u0644\u064A \u0646\u064E\u0641\u0633\u0647 \u0627\u062A\u0642\u0637\u0639 \u064A\u0637\u0644\u0639 \u0641\u0648\u0631\u0627\u064B!",
    "\u0642\u0641\u0644 \u0627\u0644\u0646\u0635 \u064A\u0627 \u0643\u0627\u0628\u062A\u0646\u060C \u0627\u0644\u0645\u0633\u0627\u062D\u0627\u062A \u0641\u062A\u062D\u062A!",
    "\u0627\u0644\u062F\u0643\u0629 \u062C\u0627\u0647\u0632\u0629\u060C \u0628\u0633 \u0645\u062A\u0635\u0631\u0641\u0634 \u062A\u0628\u062F\u064A\u0644\u0627\u062A\u0643 \u0628\u062F\u0631\u064A!",
    "\u0627\u0644\u062E\u0635\u0645 \u0628\u064A\u062C\u0631\u064A \u0639\u0644\u064A\u0646\u0627\u060C \u0631\u0643\u0651\u0632 \u0641\u064A \u0627\u0644\u0639\u062F\u0627\u062F\u0627\u062A!",
    "\u0639\u0627\u0634 \u064A\u0627 \u0631\u062C\u0627\u0644\u0629\u060C \u0644\u0633\u0647 \u0627\u0644\u0645\u0627\u062A\u0634 \u0637\u0648\u064A\u0644!",
    "\u0639\u064A\u0646\u0643 \u0639\u0644\u0649 \u0627\u0644\u0644\u064A \u0628\u0627\u0644\u0644\u0648\u0646 \u0627\u0644\u0623\u062D\u0645\u0631\u060C \u0627\u0644\u0625\u0635\u0627\u0628\u0629 \u0642\u0631\u064A\u0628\u0629!"
  ];
;
function buildLimpingEvent(state, target) {
    return {
      id: "evt_limping",
      title: "\u0644\u0627\u0639\u0628\u0643 \u0628\u064A\u0639\u0631\u062C!",
      description: `${target.name} \u0645\u0627\u0633\u0643 \u0627\u0644\u062E\u0644\u0641\u064A\u0629 \u0648\u0646\u064E\u0641\u0633\u0647 \u062E\u0644\u0627\u0635 \u0639\u0644\u0649 \u0627\u0644\u062D\u0631\u0643\u0631\u0643 (${toArabicDigits(Math.round(target.stamina))}\u066A). \u0647\u062A\u0639\u0645\u0644 \u0625\u064A\u0647\u061F`,
      minute: Math.floor(state.minute),
      targetPlayerId: target.id,
      choices: [
        {
          id: "push_through",
          label: "\u0634\u062F \u062D\u064A\u0644\u0643 \u0648\u0643\u0645\u0644 \u0634\u0648\u064A\u0629!",
          effectHint: "\u0631\u0648\u062D \u0639\u0627\u0644\u064A\u0629 +\u0661\u0660\u060C \u0628\u0633 \u0637\u0627\u0642\u062A\u0647 \u0647\u062A\u0646\u0632\u0644 \u0668\u066A",
          apply: ({ state: s, targetPlayer }) => {
            s.morale = Math.min(100, s.morale + 10);
            if (targetPlayer) {
              targetPlayer.stamina = Math.max(5, targetPlayer.stamina - 8);
            }
            return `${targetPlayer?.name ?? "\u0627\u0644\u0644\u0627\u0639\u0628"} \u0631\u0628\u0637 \u0639\u0644\u0649 \u0646\u0641\u0633\u0647 \u0648\u0643\u0645\u0644\u060C \u0628\u0633 \u062E\u0644\u064A \u0628\u0627\u0644\u0643 \u0639\u0644\u064A\u0647!`;
          }
        },
        {
          id: "ice_slow",
          label: "\u0627\u0631\u0645\u064A \u0639\u0644\u064A\u0647 \u062A\u0644\u062C \u0648\u0647\u062F\u064A \u0627\u0644\u0631\u062A\u0645",
          effectHint: "\u064A\u0631\u062C\u0639\u0644\u0647 +\u0661\u0666\u066A \u0637\u0627\u0642\u0629\u060C \u0628\u0633 \u0627\u0644\u062A\u0646\u0638\u064A\u0645 \u064A\u0642\u0644 \u0634\u0648\u064A\u0629",
          apply: ({ state: s, targetPlayer }) => {
            s.shape = Math.max(20, s.shape - 8);
            if (targetPlayer) {
              targetPlayer.stamina = Math.min(100, targetPlayer.stamina + 16);
              targetPlayer.lowStaminaMinutes = 0;
            }
            return `\u0627\u0644\u0628\u062E\u0627\u062E \u0627\u0644\u0633\u062D\u0631\u064A \u0627\u0634\u062A\u063A\u0644! ${targetPlayer?.name ?? "\u0627\u0644\u0644\u0627\u0639\u0628"} \u0627\u0633\u062A\u0631\u062F \u0646\u0641\u0633\u0647 \u0634\u0648\u064A\u0629.`;
          }
        },
        {
          id: "stay_up",
          label: "\u0642\u0641 \u0642\u062F\u0627\u0645 \u0648\u0645\u0627 \u062A\u0631\u062C\u0639\u0634 \u062A\u062F\u0627\u0641\u0639",
          effectHint: "\u0646\u0632\u0648\u0644 \u0637\u0627\u0642\u062A\u0647 \u064A\u0642\u0644 \u0644\u0644\u0646\u0635\u060C \u0628\u0633 \u0627\u0644\u062F\u0641\u0627\u0639 \u064A\u062A\u0636\u063A\u0637",
          apply: ({ state: s, targetPlayer }) => {
            s.shape = Math.max(20, s.shape - 6);
            if (targetPlayer) {
              targetPlayer.drainModifier = 0.55;
              targetPlayer.stamina = Math.min(100, targetPlayer.stamina + 6);
            }
            return `${targetPlayer?.name ?? "\u0627\u0644\u0644\u0627\u0639\u0628"} \u0648\u0627\u0642\u0641 \u0642\u062F\u0627\u0645 \u0628\u064A\u0648\u0641\u0631 \u0645\u062C\u0647\u0648\u062F\u0647!`;
          }
        }
      ]
    };
  }
;
function buildRightFlankEvent(state) {
    return {
      id: "evt_right_flank",
      title: "\u0627\u0644\u062E\u0635\u0645 \u0628\u064A\u0636\u063A\u0637 \u0639\u0644\u0649 \u0646\u0627\u062D\u064A\u062A\u0643 \u0627\u0644\u064A\u0645\u064A\u0646!",
      description: "\u0627\u0644\u062C\u0646\u0627\u062D \u0628\u062A\u0627\u0639\u0647\u0645 \u0641\u0627\u062A\u062D \u0634\u0627\u0631\u0639 \u0646\u0627\u062D\u064A\u0629 \u0627\u0644\u064A\u0645\u064A\u0646 \u0648\u0628\u064A\u0639\u0645\u0644 \u0639\u0631\u0636\u064A\u0627\u062A \u0643\u0644 \u062B\u0627\u0646\u064A\u0629.",
      minute: Math.floor(state.minute),
      choices: [
        {
          id: "lock_right",
          label: "\u0642\u0641\u0644 \u0627\u0644\u064A\u0645\u064A\u0646 \u0648\u0627\u0631\u062C\u0639 \u062A\u0643\u062A\u0651\u0644",
          effectHint: "\u062A\u0646\u0638\u064A\u0645 \u062F\u0641\u0627\u0639\u064A +\u0661\u0666\u060C \u0628\u0633 \u0627\u0644\u062F\u0641\u0627\u0639 \u064A\u062A\u0639\u0628 \u0667\u066A",
          apply: ({ state: s }) => {
            s.shape = Math.min(100, s.shape + 16);
            s.momentumOpp = Math.max(0, s.momentumOpp - 22);
            for (const p of s.pitch) {
              if (p.group === "def" || p.flank === "right") {
                p.stamina = Math.max(8, p.stamina - 7);
              }
            }
            return "\u0642\u0641\u0644\u0646\u0627 \u0627\u0644\u0646\u0627\u062D\u064A\u0629 \u0627\u0644\u064A\u0645\u064A\u0646 \u0628\u0627\u0644\u0636\u0628\u0629 \u0648\u0627\u0644\u0645\u0641\u062A\u0627\u062D!";
          }
        },
        {
          id: "counter_right",
          label: "\u0627\u0636\u0631\u0628 \u0645\u0631\u062A\u062F\u0629 \u0641\u064A \u0636\u0647\u0631\u0647\u0645!",
          effectHint: "\u0641\u0631\u0635\u0629 \u062C\u0648\u0644 \u0643\u0628\u064A\u0631\u0629 +\u0661\u0664 \u062D\u0645\u0627\u0633\u060C \u0627\u0644\u0623\u062C\u0646\u062D\u0629 \u062A\u062A\u0639\u0628 \u0669\u066A",
          apply: ({ state: s }) => {
            s.morale = Math.min(100, s.morale + 14);
            s.momentumOur += 32;
            for (const p of s.pitch) {
              if (p.group === "fwd") {
                p.stamina = Math.max(8, p.stamina - 9);
              }
            }
            return "\u0645\u0631\u062A\u062F\u0629 \u0646\u0627\u0631\u064A\u0629 \u0641\u064A \u0636\u0647\u0631\u0647\u0645! \u0627\u0644\u062C\u0645\u0647\u0648\u0631 \u0642\u0627\u0645 \u064A\u0642\u0641!";
          }
        },
        {
          id: "switch_left",
          label: "\u0627\u0646\u0642\u0644 \u0627\u0644\u0644\u0639\u0628 \u0644\u0644\u0634\u0645\u0627\u0644 \u0648\u0627\u0647\u0631\u0628 \u0645\u0646 \u0627\u0644\u0636\u063A\u0637",
          effectHint: "\u062D\u0644 \u0645\u062A\u0648\u0627\u0632\u0646: +\u0667 \u062A\u0646\u0638\u064A\u0645\u060C \u062A\u0639\u0628 \u062E\u0641\u064A\u0641 \u0644\u0644\u0634\u0645\u0627\u0644",
          apply: ({ state: s }) => {
            s.shape = Math.min(100, s.shape + 7);
            for (const p of s.pitch) {
              if (p.flank === "left") {
                p.stamina = Math.max(10, p.stamina - 5);
              }
            }
            return "\u0642\u0644\u0628\u0646\u0627 \u0627\u0644\u0644\u0639\u0628 \u0639\u0644\u0649 \u0627\u0644\u0634\u0645\u0627\u0644 \u0648\u0647\u062F\u0651\u064A\u0646\u0627 \u0627\u0644\u0636\u063A\u0637!";
          }
        }
      ]
    };
  }
;
function buildCrowdSubEvent(state) {
    return {
      id: "evt_crowd_sub",
      title: "\u0627\u0644\u062C\u0645\u0647\u0648\u0631 \u0628\u064A\u0637\u0644\u0628 \u062A\u0628\u062F\u064A\u0644!",
      description: "\u0627\u0644\u0645\u062F\u0631\u062C \u0643\u0644\u0647 \u0628\u064A\u0647\u062A\u0641: \xAB\u064A\u0627 \u0643\u0648\u062A\u0634 \u0628\u062F\u0651\u0644 \u0628\u0642\u0649!\xBB \u0648\u0628\u064A\u0637\u0627\u0644\u0628\u0648\u0627 \u0628\u062F\u0645 \u062C\u062F\u064A\u062F \u0641\u064A \u0627\u0644\u0645\u0644\u0639\u0628.",
      minute: Math.floor(state.minute),
      choices: [
        {
          id: "hype_crowd",
          label: "\u0648\u0644\u0651\u0639 \u0627\u0644\u0645\u062F\u0631\u062C \u0648\u0627\u0636\u063A\u0637 \u0642\u062F\u0651\u0627\u0645!",
          effectHint: "\u062D\u0645\u0627\u0633 +\u0661\u0668 \u0648\u0641\u0631\u0635\u0629 \u0647\u062C\u0648\u0645\u060C \u0628\u0633 \u0627\u0644\u0637\u0627\u0642\u0629 \u062A\u0646\u0632\u0644 \u0623\u0633\u0631\u0639",
          apply: ({ state: s }) => {
            s.morale = Math.min(100, s.morale + 18);
            s.momentumOur += 26;
            s.tempoDrainMultiplier = 1.22;
            s.tempoTimerMinutes = 12;
            return "\u0627\u0644\u0645\u062F\u0631\u062C \u0648\u0644\u0639\u0647\u0627 \u0648\u0627\u0644\u0641\u0631\u064A\u0642 \u0637\u0627\u064A\u0631 \u0641\u064A \u0627\u0644\u0645\u0644\u0639\u0628!";
          }
        },
        {
          id: "calm_crowd",
          label: "\u0634\u0627\u0648\u0631 \u0644\u0647\u0645 \u0627\u0647\u062F\u0648\u0627.. \u0623\u0646\u0627 \u0627\u0644\u0645\u062F\u0631\u0628!",
          effectHint: "\u062A\u0646\u0638\u064A\u0645 +\u0661\u0662 \u0648\u0646\u0632\u0648\u0644 \u0627\u0644\u0637\u0627\u0642\u0629 \u064A\u0647\u062F\u0649 \u0634\u0648\u064A\u0629",
          apply: ({ state: s }) => {
            s.shape = Math.min(100, s.shape + 12);
            s.morale = Math.max(20, s.morale - 6);
            s.tempoDrainMultiplier = 0.84;
            s.tempoTimerMinutes = 12;
            return "\u0645\u0633\u0643\u062A \u0623\u0639\u0635\u0627\u0628\u0643 \u0648\u0647\u062F\u0651\u064A\u062A \u0627\u0644\u0631\u062A\u0645 \u0628\u062D\u0646\u0643\u0629!";
          }
        },
        {
          id: "warm_bench",
          label: "\u0642\u0648\u0651\u0645 \u0627\u0644\u062F\u0643\u0629 \u062A\u0633\u062E\u0651\u0646 \u0642\u062F\u0627\u0645\u0647\u0645",
          effectHint: "\u0627\u0644\u0628\u062F\u064A\u0644 \u0627\u0644\u062C\u0627\u064A \u0647\u064A\u0646\u0632\u0644 \u0628\u062A\u0623\u062B\u064A\u0631 \u0645\u0636\u0627\u0639\u0641 \u0648\u062D\u0645\u0627\u0633 +\u0668",
          apply: ({ state: s }) => {
            s.morale = Math.min(100, s.morale + 8);
            s.benchBoostActive = true;
            return "\u0627\u0644\u062F\u0643\u0629 \u0628\u062A\u0633\u062E\u0646 \u0648\u0627\u0644\u062C\u0645\u0647\u0648\u0631 \u0647\u062F\u064A \u0648\u0645\u0633\u062A\u0646\u064A \u0627\u0644\u062A\u0628\u062F\u064A\u0644!";
          }
        }
      ]
    };
  }
;
function computeCoachRating(state) {
    const goalDiff = state.ourScore - state.oppScore;
    const avgStamina = state.pitch.reduce((sum, p) => sum + p.stamina, 0) / state.pitch.length;
    let points = 50;
    points += goalDiff * 24;
    points -= state.injuries * 18;
    points += Math.min(18, state.subHistory.reduce((s, r) => s + r.impactScore, 0) * 0.45);
    points += (avgStamina - 35) * 0.35;
    if (goalDiff > 0 && state.injuries === 0 && points >= 84) {
      return {
        title: "\u0627\u0644\u0633\u064A\u0631 \u0628\u062A\u0627\u0639\u0646\u0627",
        quote: "\u062A\u0628\u062F\u064A\u0644\u0627\u062A \u0628\u0645\u0642\u0627\u0633 \u0627\u0644\u0633\u0627\u0639\u0629! \u0627\u0644\u0645\u062F\u0631\u062C \u0628\u064A\u0647\u062A\u0641 \u0628\u0627\u0633\u0645\u0643 \u0648\u0627\u0644\u062E\u0635\u0645 \u0644\u0633\u0647 \u0628\u064A\u062F\u0648\u0631 \u0639\u0644\u0649 \u0627\u0644\u0643\u0648\u0631\u0629."
      };
    }
    if (goalDiff > 0 || points >= 70) {
      return {
        title: "\u0623\u0633\u062A\u0627\u0630 \u0627\u0644\u062A\u0643\u062A\u064A\u0643",
        quote: "\u0642\u0631\u064A\u062A \u0627\u0644\u0645\u0627\u062A\u0634 \u0635\u062D \u064A\u0627 \u0643\u0627\u0628\u062A\u0646\u060C \u0627\u0644\u062A\u0628\u062F\u064A\u0644\u0627\u062A \u062C\u0627\u0628\u062A \u062D\u0642\u0647\u0627 \u0648\u0632\u064A\u0627\u062F\u0629!"
      };
    }
    if (goalDiff === 0 && points >= 48) {
      return {
        title: "\u0645\u062F\u0631\u0628 \u0646\u0635 \u0646\u0635",
        quote: "\u0637\u0644\u0639\u062A \u0628\u0646\u0642\u0637\u0629 \u0628\u0627\u0644\u0639\u0627\u0641\u064A\u0629\u060C \u0628\u0633 \u0641\u064A \u0627\u062A\u0646\u064A\u0646 \u0644\u0639\u064A\u0628\u0629 \u0643\u0627\u0646\u0648\u0627 \u0647\u064A\u0645\u0648\u062A\u0648\u0627 \u0641\u064A \u0627\u0644\u0645\u0644\u0639\u0628!"
      };
    }
    if (points >= 30) {
      return {
        title: "\u0643\u0648\u062A\u0634 \u0627\u0644\u0642\u0647\u0648\u0629",
        quote: "\u0643\u0644\u0627\u0645\u0643 \u0639\u0644\u0649 \u0627\u0644\u062E\u0637 \u062D\u0644\u0648\u060C \u0628\u0633 \u0627\u0644\u062A\u0628\u062F\u064A\u0644\u0627\u062A \u0627\u062A\u0623\u062E\u0631\u062A \u0648\u0627\u0644\u0645\u0627\u062A\u0634 \u0641\u0644\u062A \u0645\u0646\u0643!"
      };
    }
    return {
      title: "\u0645\u062F\u0631\u0628 \u0627\u0644\u0634\u0627\u0631\u0639",
      quote: "\u064A\u0627 \u0643\u0627\u0628\u062A\u0646 \u0627\u0644\u0644\u0639\u064A\u0628\u0629 \u0628\u062A\u0632\u062D\u0641 \u0639\u0644\u0649 \u0628\u0637\u0646\u0647\u0627 \u0648\u0625\u0646\u062A \u0644\u0633\u0647 \u0628\u062A\u0641\u0643\u0631 \u062A\u0628\u062F\u0651\u0644 \u0645\u064A\u0646!"
    };
  }
;
