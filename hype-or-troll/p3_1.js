function registerAutoSave(callback, options = {}) {
    const storage = getPillowfort()?.storage;
    if (storage?.onAutoSave && !timedOutStorages.has(storage)) {
      return storage.onAutoSave(async (reason) => {
        const data = await callback(reason);
        if (timedOutStorages.has(storage)) {
          await persistAutoSaveResult(data, options);
          return void 0;
        }
        mirrorAutoSaveToLocalStorage(data, options);
        return data;
      }, options);
    }
    let disposed = false;
    const run = async (reason) => {
      if (disposed) return;
      try {
        const data = await callback(reason);
        await persistAutoSaveResult(data, options);
      } catch (error) {
        console.error("[web-kit] auto-save:", error);
      }
    };
    const abort = new AbortController();
    const listenerOpts = { signal: abort.signal };
    const doc = globalThis.document;
    const win = globalThis.window;
    doc?.addEventListener(
      "visibilitychange",
      () => {
        if (doc?.visibilityState === "hidden") void run("visibilitychange");
      },
      listenerOpts
    );
    win?.addEventListener("pagehide", () => void run("pagehide"), listenerOpts);
    const rawInterval = options.intervalMs ?? 1e4;
    let timer = null;
    if (Number.isFinite(rawInterval) && rawInterval > 0) {
      const clampedMs = Math.max(1e3, rawInterval);
      timer = setInterval(() => void run("interval"), clampedMs);
    }
    return () => {
      disposed = true;
      abort.abort();
      if (timer !== null) clearInterval(timer);
    };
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
var SoundEngine = class {
    audio;
    bgmTimer = null;
    bgmPlaying = false;
    step = 0;
    intensity = 1;
    // Hijaz / upbeat Egyptian arcade scale in Hz (D4, Eb4, F#4, G4, A4, Bb4, C5, D5)
    melody = [
      293.66,
      369.99,
      392,
      440,
      392,
      369.99,
      311.13,
      293.66,
      440,
      466.16,
      440,
      392,
      369.99,
      311.13,
      369.99,
      293.66
    ];
    bass = [
      146.83,
      146.83,
      146.83,
      164.81,
      146.83,
      146.83,
      110,
      130.81,
      146.83,
      146.83,
      174.61,
      164.81,
      146.83,
      130.81,
      110,
      146.83
    ];
    constructor() {
      this.audio = createAudio({
        bgmVolume: 0.24,
        sfxVolume: 0.65,
        muteStorageKey: "hype_or_troll_muted"
      });
    }
    unlock() {
      this.audio.unlock();
    }
    isMuted() {
      return this.audio.isMuted();
    }
    toggleMute() {
      const muted = this.audio.toggleMute();
      if (muted) {
        this.stopBgmLoop();
      } else if (this.bgmPlaying) {
        this.scheduleNextBeat();
      }
      return muted;
    }
    setIntensity(level) {
      this.intensity = Math.max(1, Math.min(2, level));
    }
    startBgm() {
      this.bgmPlaying = true;
      this.audio.unlock();
      if (!this.audio.isMuted() && this.bgmTimer === null) {
        this.scheduleNextBeat();
      }
    }
    stopBgm() {
      this.bgmPlaying = false;
      this.stopBgmLoop();
    }
    stopBgmLoop() {
      if (this.bgmTimer !== null) {
        window.clearTimeout(this.bgmTimer);
        this.bgmTimer = null;
      }
    }
    scheduleNextBeat() {
      if (!this.bgmPlaying || this.audio.isMuted()) {
        this.bgmTimer = null;
        return;
      }
      this.playBgmStep(this.step);
      this.step = (this.step + 1) % 16;
      const stepMs = Math.round(215 - (this.intensity - 1) * 42);
      this.bgmTimer = window.setTimeout(() => this.scheduleNextBeat(), stepMs);
    }
    playBgmStep(idx) {
      const ctx = this.audio.context;
      const bus = this.audio.bgmGain;
      if (!ctx || !bus || ctx.state !== "running") return;
      const now = ctx.currentTime;
      if (idx === 0 || idx === 3 || idx === 8 || idx === 12) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(idx % 8 === 0 ? 128 : 168, now);
        osc.frequency.exponentialRampToValueAtTime(52, now + 0.09);
        gain.gain.setValueAtTime(0.28, now);
        gain.gain.exponentialRampToValueAtTime(1e-3, now + 0.11);
        osc.connect(gain);
        gain.connect(bus);
        osc.start(now);
        osc.stop(now + 0.12);
      }
      if (idx % 2 === 1) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "square";
        osc.frequency.setValueAtTime(860 + idx % 4 * 110, now);
        osc.frequency.exponentialRampToValueAtTime(240, now + 0.035);
        gain.gain.setValueAtTime(0.055, now);
        gain.gain.exponentialRampToValueAtTime(1e-3, now + 0.04);
        osc.connect(gain);
        gain.connect(bus);
        osc.start(now);
        osc.stop(now + 0.045);
      }
      if (idx % 2 === 0) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sawtooth";
        const filter = ctx.createBiquadFilter();
        filter.type = "lowpass";
        filter.frequency.value = 420;
        osc.frequency.setValueAtTime(this.bass[idx], now);
        gain.gain.setValueAtTime(0.14, now);
        gain.gain.exponentialRampToValueAtTime(1e-3, now + 0.18);
        osc.connect(filter);
        filter.connect(gain);
        gain.connect(bus);
        osc.start(now);
        osc.stop(now + 0.19);
      }
      if (idx % 2 === 0 || idx === 5 || idx === 13) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(this.melody[idx], now);
        gain.gain.setValueAtTime(0.14, now);
        gain.gain.exponentialRampToValueAtTime(1e-3, now + 0.15);
        osc.connect(gain);
        gain.connect(bus);
        osc.start(now);
        osc.stop(now + 0.16);
      }
    }
    tone(freq, endFreq, duration, type, vol, delay = 0) {
      if (this.audio.isMuted()) return;
      const ctx = this.audio.context;
      const bus = this.audio.sfxGain;
      if (!ctx || !bus || ctx.state !== "running") return;
      const start = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, start);
      if (endFreq !== freq) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), start + duration);
      }
      gain.gain.setValueAtTime(vol, start);
      gain.gain.exponentialRampToValueAtTime(1e-3, start + duration);
      osc.connect(gain);
      gain.connect(bus);
      osc.start(start);
      osc.stop(start + duration + 0.01);
    }
    playPop() {
      this.tone(420, 680, 0.065, "sine", 0.16);
    }
    playSelect() {
      this.tone(520, 640, 0.05, "triangle", 0.22);
    }
    playExpireNudge() {
      this.tone(360, 280, 0.075, "triangle", 0.18, 0);
      this.tone(280, 220, 0.09, "sine", 0.15, 0.065);
    }
    playCorrect(combo) {
      const boost = Math.min(combo, 12) * 26;
      this.tone(520 + boost, 660 + boost, 0.09, "triangle", 0.28, 0);
      this.tone(780 + boost, 980 + boost, 0.14, "sine", 0.26, 0.055);
    }
    playWrong() {
      this.tone(210, 125, 0.16, "sawtooth", 0.28, 0);
      this.tone(165, 95, 0.2, "square", 0.2, 0.06);
    }
    playComboMilestone() {
      this.tone(523.25, 523.25, 0.09, "triangle", 0.28, 0);
      this.tone(659.25, 659.25, 0.09, "triangle", 0.28, 0.07);
      this.tone(783.99, 783.99, 0.12, "triangle", 0.3, 0.14);
      this.tone(1046.5, 1046.5, 0.22, "sine", 0.32, 0.22);
    }
    playLegend() {
      this.tone(587.33, 587.33, 0.08, "sine", 0.26, 0);
      this.tone(880, 880, 0.1, "sine", 0.28, 0.07);
      this.tone(1174.66, 1174.66, 0.22, "triangle", 0.3, 0.14);
    }
    playShield() {
      this.tone(330, 990, 0.28, "sine", 0.3, 0);
      this.tone(660, 1320, 0.32, "triangle", 0.24, 0.08);
    }
    playRuleAlert() {
      this.tone(740, 740, 0.1, "square", 0.2, 0);
      this.tone(987, 987, 0.16, "square", 0.22, 0.11);
    }
    playRoundWin() {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((n, i) => {
        this.tone(n, n, i === 3 ? 0.34 : 0.12, "triangle", 0.3, i * 0.09);
      });
    }
    playRoundLose() {
      const notes = [330, 277, 220, 146];
      notes.forEach((n, i) => {
        this.tone(n, n * 0.9, 0.18, "sawtooth", 0.25, i * 0.11);
      });
    }
  };
;
var CanvasFX = class {
    canvas;
    ctx;
    width = 390;
    height = 844;
    time = 0;
    hypeRatio = 0.35;
    toxicRatio = 0.1;
    shieldActive = false;
    particles = [];
    labels = [];
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext("2d");
      this.resize();
    }
    resize() {
      const rect = this.canvas.parentElement?.getBoundingClientRect();
      const w = Math.max(240, Math.round(rect?.width || 390));
      const h = Math.max(400, Math.round(rect?.height || 844));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.width = w;
      this.height = h;
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
      if (this.ctx) {
        this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
    }
    setAtmosphere(hype, toxicity, shieldActive) {
      this.hypeRatio = Math.max(0, Math.min(1, hype / 100));
      this.toxicRatio = Math.max(0, Math.min(1, toxicity / 100));
      this.shieldActive = shieldActive;
    }
    burst(kind) {
      const cx = this.width * 0.5;
      const cy = this.height * 0.42;
      const count = kind === "win" ? 38 : kind === "legend" || kind === "shield" ? 24 : 14;
      const palettes = {
        correct: ["#26d97f", "#f8c630", "#ffe58a"],
        wrong: ["#ff4757", "#ff8a65", "#b81d2c"],
        legend: ["#f8c630", "#fff2a8", "#ff9e1b", "#ffffff"],
        shield: ["#38f2ff", "#26d97f", "#f8c630"],
        win: ["#f8c630", "#26d97f", "#38b6ff", "#ff9e1b", "#ffffff"]
      };
      const colors = palettes[kind];
      for (let i = 0; i < count; i++) {
        const angle = Math.PI * 2 * i / count + (Math.random() - 0.5) * 0.4;
        const speed = 75 + Math.random() * 190;
        this.particles.push({
          x: cx + (Math.random() - 0.5) * 80,
          y: cy + (Math.random() - 0.5) * 40,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 60,
          size: 5 + Math.random() * 7,
          color: colors[i % colors.length],
          life: 0,
          maxLife: 0.65 + Math.random() * 0.5,
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 9,
          shape: kind === "wrong" ? "circle" : i % 2 === 0 ? "star" : "rect"
        });
      }
    }
    spawnLabel(text, color) {
      this.labels.push({
        x: this.width * (0.32 + Math.random() * 0.36),
        y: this.height * 0.34,
        vy: -48,
        text,
        color,
        life: 0,
        maxLife: 0.95
      });
    }
    update(dt) {
      this.time += dt;
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.life += dt;
        if (p.life >= p.maxLife) {
          this.particles.splice(i, 1);
          continue;
        }
        p.vy += 260 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.vrot * dt;
      }
      for (let i = this.labels.length - 1; i >= 0; i--) {
        const l = this.labels[i];
        l.life += dt;
        if (l.life >= l.maxLife) {
          this.labels.splice(i, 1);
          continue;
        }
        l.y += l.vy * dt;
      }
    }
    render() {
      const ctx = this.ctx;
      if (!ctx) return;
      const w = this.width;
      const h = this.height;
      ctx.clearRect(0, 0, w, h);
      ctx.save();
      ctx.translate(w * 0.5, h * 0.14);
      const beamCount = 6;
      const spin = this.time * 0.16;
      for (let i = 0; i < beamCount; i++) {
        const a = spin + i * Math.PI * 2 / beamCount;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, Math.max(w, h) * 1.2, a, a + 0.22);
        ctx.closePath();
        if (this.shieldActive) {
          ctx.fillStyle = "rgba(56, 242, 255, 0.06)";
        } else if (this.toxicRatio > 0.65) {
          ctx.fillStyle = "rgba(255, 71, 87, 0.065)";
        } else {
          ctx.fillStyle = `rgba(248, 198, 48, ${0.035 + this.hypeRatio * 0.04})`;
        }
        ctx.fill();
      }
      ctx.restore();
      ctx.fillStyle = "rgba(248, 198, 48, 0.045)";
      for (let x = 16; x < w; x += 26) {
        for (let y = h - 180; y < h; y += 26) {
          ctx.beginPath();
          ctx.arc(x, y, 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      if (this.toxicRatio > 0.65 && !this.shieldActive) {
        const pulse = 0.5 + 0.5 * Math.sin(this.time * 8);
        const alpha = (this.toxicRatio - 0.6) * 0.45 * (0.6 + 0.4 * pulse);
        const grad = ctx.createRadialGradient(w * 0.5, h * 0.5, w * 0.25, w * 0.5, h * 0.5, h * 0.65);
        grad.addColorStop(0, "rgba(255, 71, 87, 0)");
        grad.addColorStop(1, `rgba(255, 71, 87, ${alpha.toFixed(3)})`);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);
      }
      if (this.shieldActive) {
        const pulse = 0.5 + 0.5 * Math.sin(this.time * 10);
        ctx.strokeStyle = `rgba(56, 242, 255, ${(0.35 + 0.35 * pulse).toFixed(2)})`;
        ctx.lineWidth = 8;
        ctx.strokeRect(4, 4, w - 8, h - 8);
      }
      for (const p of this.particles) {
        const alpha = Math.max(0, 1 - p.life / p.maxLife);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.strokeStyle = "#050914";
        ctx.lineWidth = 2;
        if (p.shape === "circle") {
          ctx.beginPath();
          ctx.arc(0, 0, p.size * 0.65, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        } else if (p.shape === "rect") {
          ctx.fillRect(-p.size * 0.7, -p.size * 0.35, p.size * 1.4, p.size * 0.7);
          ctx.strokeRect(-p.size * 0.7, -p.size * 0.35, p.size * 1.4, p.size * 0.7);
        } else {
          this.drawStar(ctx, 0, 0, 5, p.size, p.size * 0.45);
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
      }
      for (const l of this.labels) {
        const alpha = Math.max(0, 1 - l.life / l.maxLife);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.font = "900 18px Cairo, Tahoma, Arial, sans-serif";
        ctx.textAlign = "center";
        ctx.strokeStyle = "#050914";
        ctx.lineWidth = 5;
        ctx.strokeText(l.text, l.x, l.y);
        ctx.fillStyle = l.color;
        ctx.fillText(l.text, l.x, l.y);
        ctx.restore();
      }
    }
    drawStar(ctx, cx, cy, spikes, outerR, innerR) {
      let rot = Math.PI / 2 * 3;
      const step = Math.PI / spikes;
      ctx.beginPath();
      ctx.moveTo(cx, cy - outerR);
      for (let i = 0; i < spikes; i++) {
        ctx.lineTo(cx + Math.cos(rot) * outerR, cy + Math.sin(rot) * outerR);
        rot += step;
        ctx.lineTo(cx + Math.cos(rot) * innerR, cy + Math.sin(rot) * innerR);
        rot += step;
      }
      ctx.closePath();
    }
  };
;
var SELECTION_DURATION = 3;
;
var DEFAULT_SAVE = {
    schemaVersion: 1,
    bestStars: [0, 0, 0, 0, 0],
    unlockedRound: 1,
    highScore: 0
  };
;
