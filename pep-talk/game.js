    (() => {
      "use strict";

      /* =========================================================
       * 1. WEB AUDIO SYNTHESIZER (BGM + SFX, ZERO EXTERNAL FILES)
       * ========================================================= */
      class SoundEngine {
        constructor() {
          this.ctx = null;
          this.masterGain = null;
          this.bgmGain = null;
          this.sfxGain = null;
          this.muted = false;
          this.bgmTimer = null;
          this.bgmStep = 0;
          this.isBgmPlaying = false;
        }

        unlock() {
          if (!this.ctx) {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (!AudioCtx) return;
            this.ctx = new AudioCtx();
            this.masterGain = this.ctx.createGain();
            this.masterGain.gain.value = this.muted ? 0 : 0.85;
            this.masterGain.connect(this.ctx.destination);

            this.bgmGain = this.ctx.createGain();
            this.bgmGain.gain.value = 0.14;
            this.bgmGain.connect(this.masterGain);

            this.sfxGain = this.ctx.createGain();
            this.sfxGain.gain.value = 0.42;
            this.sfxGain.connect(this.masterGain);
          }
          if (this.ctx && this.ctx.state === "suspended") {
            this.ctx.resume().catch(() => {});
          }
          if (!this.isBgmPlaying) {
            this.startBgm();
          }
        }

        toggleMute() {
          this.muted = !this.muted;
          if (this.masterGain && this.ctx) {
            this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.85, this.ctx.currentTime, 0.03);
          }
          return this.muted;
        }

        startBgm() {
          if (!this.ctx || this.isBgmPlaying) return;
          this.isBgmPlaying = true;
          // Upbeat locker-room groove (112 BPM -> 8th note ~268ms)
          const bassNotes = [146.83, 146.83, 174.61, 196.00, 220.00, 196.00, 174.61, 164.81]; // D3 minor/dorian vibe
          const melodyNotes = [293.66, 0, 349.23, 392.00, 440.00, 0, 392.00, 349.23, 329.63, 0, 293.66, 349.23, 392.00, 0, 329.63, 0];

          const tick = () => {
            if (!this.ctx || !this.isBgmPlaying) return;
            if (this.ctx.state === "running" && !this.muted) {
              const now = this.ctx.currentTime;
              const bFreq = bassNotes[this.bgmStep % bassNotes.length];
              const mFreq = melodyNotes[this.bgmStep % melodyNotes.length];

              // Soft warm bass pulse
              if (this.bgmStep % 2 === 0) {
                const osc = this.ctx.createOscillator();
                const g = this.ctx.createGain();
                osc.type = "triangle";
                osc.frequency.setValueAtTime(bFreq, now);
                g.gain.setValueAtTime(0.001, now);
                g.gain.linearRampToValueAtTime(0.28, now + 0.02);
                g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
                osc.connect(g);
                g.connect(this.bgmGain);
                osc.start(now);
                osc.stop(now + 0.24);
              }

              // Light plucky synth melody
              if (mFreq > 0) {
                const osc = this.ctx.createOscillator();
                const g = this.ctx.createGain();
                osc.type = "sine";
                osc.frequency.setValueAtTime(mFreq, now);
                g.gain.setValueAtTime(0.001, now);
                g.gain.linearRampToValueAtTime(0.18, now + 0.015);
                g.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
                osc.connect(g);
                g.connect(this.bgmGain);
                osc.start(now);
                osc.stop(now + 0.2);
              }

              // Soft shaker/hat pulse on off-beats
              if (this.bgmStep % 2 === 1) {
                this._noiseBurst(0.035, 3200, 0.07, this.bgmGain);
              }
              this.bgmStep++;
            }
          };

          this.bgmTimer = window.setInterval(tick, 265);
        }

        _noiseBurst(duration, hpFreq, peakGain, dest) {
          if (!this.ctx) return;
          const len = Math.floor(this.ctx.sampleRate * duration);
          const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
          const data = buf.getChannelData(0);
          for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
          const src = this.ctx.createBufferSource();
          src.buffer = buf;
          const filter = this.ctx.createBiquadFilter();
          filter.type = "highpass";
          filter.frequency.value = hpFreq;
          const g = this.ctx.createGain();
          const now = this.ctx.currentTime;
          g.gain.setValueAtTime(peakGain, now);
          g.gain.exponentialRampToValueAtTime(0.001, now + duration);
          src.connect(filter);
          filter.connect(g);
          g.connect(dest || this.sfxGain);
          src.start(now);
        }

        playTap() {
          if (!this.ctx || this.muted) return;
          const now = this.ctx.currentTime;
          const osc = this.ctx.createOscillator();
          const g = this.ctx.createGain();
          osc.type = "sine";
          osc.frequency.setValueAtTime(520, now);
          osc.frequency.exponentialRampToValueAtTime(280, now + 0.06);
          g.gain.setValueAtTime(0.24, now);
          g.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
          osc.connect(g);
          g.connect(this.sfxGain);
          osc.start(now);
          osc.stop(now + 0.08);
        }

        playMoraleUp() {
          if (!this.ctx || this.muted) return;
          const now = this.ctx.currentTime;
          const notes = [523.25, 659.25, 783.99, 1046.5];
          notes.forEach((f, idx) => {
            const t = now + idx * 0.065;
            const osc = this.ctx.createOscillator();
            const g = this.ctx.createGain();
            osc.type = "triangle";
            osc.frequency.setValueAtTime(f, t);
            g.gain.setValueAtTime(0.001, t);
            g.gain.linearRampToValueAtTime(0.28, t + 0.015);
            g.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
            osc.connect(g);
            g.connect(this.sfxGain);
            osc.start(t);
            osc.stop(t + 0.25);
          });
        }

        playMoraleDown() {
          if (!this.ctx || this.muted) return;
          const now = this.ctx.currentTime;
          const notes = [240, 185];
          notes.forEach((f, idx) => {
            const t = now + idx * 0.11;
            const osc = this.ctx.createOscillator();
            const g = this.ctx.createGain();
            osc.type = "sawtooth";
            osc.frequency.setValueAtTime(f, t);
            osc.frequency.linearRampToValueAtTime(f - 28, t + 0.14);
            const filter = this.ctx.createBiquadFilter();
            filter.type = "lowpass";
            filter.frequency.value = 650;
            g.gain.setValueAtTime(0.22, t);
            g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
            osc.connect(filter);
            filter.connect(g);
            g.connect(this.sfxGain);
            osc.start(t);
            osc.stop(t + 0.19);
          });
        }

        playWhistle() {
          if (!this.ctx || this.muted) return;
          const now = this.ctx.currentTime;
          // Trilled referee whistle
          const osc = this.ctx.createOscillator();
          const lfo = this.ctx.createOscillator();
          const lfoGain = this.ctx.createGain();
          const g = this.ctx.createGain();

          osc.type = "sine";
          osc.frequency.setValueAtTime(2850, now);
          osc.frequency.linearRampToValueAtTime(2720, now + 0.36);

          lfo.type = "sine";
          lfo.frequency.value = 34;
          lfoGain.gain.value = 95;
          lfo.connect(lfoGain);
          lfoGain.connect(osc.frequency);

          g.gain.setValueAtTime(0.001, now);
          g.gain.linearRampToValueAtTime(0.28, now + 0.03);
          g.gain.setValueAtTime(0.25, now + 0.28);
          g.gain.exponentialRampToValueAtTime(0.001, now + 0.42);

          osc.connect(g);
          g.connect(this.sfxGain);
          osc.start(now);
          lfo.start(now);
          osc.stop(now + 0.44);
          lfo.stop(now + 0.44);
        }

        playWin() {
          if (!this.ctx || this.muted) return;
          const now = this.ctx.currentTime;
          const chord = [523.25, 659.25, 783.99, 1046.5, 1318.5];
          chord.forEach((f, i) => {
            const t = now + i * 0.085;
            const osc = this.ctx.createOscillator();
            const g = this.ctx.createGain();
            osc.type = "triangle";
            osc.frequency.setValueAtTime(f, t);
            g.gain.setValueAtTime(0.001, t);
            g.gain.linearRampToValueAtTime(0.3, t + 0.02);
            g.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
            osc.connect(g);
            g.connect(this.sfxGain);
            osc.start(t);
            osc.stop(t + 0.56);
          });
          // Brief crowd cheer shimmer
          this._noiseBurst(0.45, 900, 0.14, this.sfxGain);
        }

        playDraw() {
          if (!this.ctx || this.muted) return;
          const now = this.ctx.currentTime;
          [392, 440, 493.88].forEach((f, i) => {
            const t = now + i * 0.11;
            const osc = this.ctx.createOscillator();
            const g = this.ctx.createGain();
            osc.type = "triangle";
            osc.frequency.setValueAtTime(f, t);
            g.gain.setValueAtTime(0.22, t);
            g.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
            osc.connect(g);
            g.connect(this.sfxGain);
            osc.start(t);
            osc.stop(t + 0.35);
          });
        }

        playLoss() {
          if (!this.ctx || this.muted) return;
          const now = this.ctx.currentTime;
          [311.13, 277.18, 246.94, 207.65].forEach((f, i) => {
            const t = now + i * 0.14;
            const osc = this.ctx.createOscillator();
            const g = this.ctx.createGain();
            osc.type = "sawtooth";
            osc.frequency.setValueAtTime(f, t);
            const filter = this.ctx.createBiquadFilter();
            filter.type = "lowpass";
            filter.frequency.value = 600;
            g.gain.setValueAtTime(0.2, t);
            g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
            osc.connect(filter);
            filter.connect(g);
            g.connect(this.sfxGain);
            osc.start(t);
            osc.stop(t + 0.36);
          });
        }
      }

      const sound = new SoundEngine();

      /* =========================================================
       * 2. INLINE SVG CARTOON ART (COACH MOHAMED & PLAYERS)
       * ========================================================= */
      function renderCoachSVG(mood = "normal") {
        // Cartoon Egyptian coach Mohamed in dark-green & white tracksuit + whistle
        const browY = mood === "worried" ? 31 : mood === "pumped" ? 29 : 30;
        const leftBrowRot = mood === "worried" ? -12 : mood === "pumped" ? 12 : 0;
        const rightBrowRot = mood === "worried" ? 12 : mood === "pumped" ? -12 : 0;
        let mouthPath = "M 41 53 Q 50 59 59 53"; // warm smile
        if (mood === "happy" || mood === "pumped") {
          mouthPath = "M 39 52 Q 50 63 61 52 Z";
        } else if (mood === "worried") {
          mouthPath = "M 42 56 Q 50 51 58 56";
        }
        const mouthFill = (mood === "happy" || mood === "pumped") ? "#ffffff" : "none";

        return `
          <svg viewBox="0 0 100 100" width="100%" height="100%" role="img" aria-label="كابتن محمد">
            <defs>
              <linearGradient id="trackGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="#157a44"/>
                <stop offset="100%" stop-color="#0a4424"/>
              </linearGradient>
            </defs>
            <!-- Shoulders / Tracksuit -->
            <path d="M 14 98 C 16 74, 30 68, 50 68 C 70 68, 84 74, 86 98 Z" fill="url(#trackGrad)" stroke="#072b16" stroke-width="2.5"/>
            <!-- White tracksuit stripes on shoulders -->
            <path d="M 24 75 L 19 96" stroke="#ffffff" stroke-width="3.5" stroke-linecap="round"/>
            <path d="M 76 75 L 81 96" stroke="#ffffff" stroke-width="3.5" stroke-linecap="round"/>
            <!-- White collar + zipper -->
            <path d="M 38 68 L 50 80 L 62 68" fill="#ffffff" stroke="#0b3b20" stroke-width="1.5"/>
            <line x1="50" y1="78" x2="50" y2="98" stroke="#e5f4eb" stroke-width="2.2"/>
            <!-- Whistle cord & gold whistle -->
            <path d="M 41 70 Q 50 88 59 70" fill="none" stroke="#ffd13b" stroke-width="2"/>
            <ellipse cx="50" cy="86" rx="5.5" ry="3.5" fill="#f5b700" stroke="#7c5400" stroke-width="1.3"/>
            <!-- Neck -->
            <rect x="43" y="59" width="14" height="12" rx="5" fill="#d99b6c"/>
            <!-- Ears -->
            <circle cx="27" cy="43" r="5.5" fill="#d99b6c"/>
            <circle cx="73" cy="43" r="5.5" fill="#d99b6c"/>
            <!-- Head -->
            <rect x="28" y="18" width="44" height="46" rx="20" fill="#e4a97a" stroke="#8a5632" stroke-width="1.8"/>
            <!-- Hair (short neat dark hair) -->
            <path d="M 27 34 C 27 16, 40 12, 50 12 C 62 12, 73 17, 73 34 C 68 25, 60 22, 50 22 C 39 22, 32 25, 27 34 Z" fill="#1f1b18"/>
            <!-- Eyebrows -->
            <rect x="34" y="${browY}" width="11" height="3.2" rx="1.6" fill="#1f1b18" transform="rotate(${leftBrowRot} 39.5 ${browY + 1.5})"/>
            <rect x="55" y="${browY}" width="11" height="3.2" rx="1.6" fill="#1f1b18" transform="rotate(${rightBrowRot} 60.5 ${browY + 1.5})"/>
            <!-- Eyes -->
            <circle cx="40" cy="40" r="3.4" fill="#1a1a1a"/>
            <circle cx="60" cy="40" r="3.4" fill="#1a1a1a"/>
            <circle cx="41.2" cy="38.8" r="1.1" fill="#ffffff"/>
            <circle cx="61.2" cy="38.8" r="1.1" fill="#ffffff"/>
            <!-- Nose -->
            <path d="M 50 40 L 48 47 L 53 47" fill="none" stroke="#a66b43" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
            <!-- Classic Egyptian Coach Mustache -->
            <path d="M 38 51 Q 44 46 50 49 Q 56 46 62 51 Q 56 52 50 51 Q 44 52 38 51 Z" fill="#231e1b"/>
            <!-- Mouth -->
            <path d="${mouthPath}" fill="${mouthFill}" stroke="#6c2c1b" stroke-width="2.2" stroke-linecap="round"/>
          </svg>
        `;
      }

      function renderPlayerSVG(player) {
        const skin = player.skin;
        const hair = player.hair;
        const jersey = player.jersey;
        const num = player.number;
        const expr = player.talked ? (player.lastWasGood ? "happy" : "upset") : player.state;

        let eyes = `
          <circle cx="39" cy="40" r="3.3" fill="#1b1b1b"/>
          <circle cx="61" cy="40" r="3.3" fill="#1b1b1b"/>
          <circle cx="40" cy="38.8" r="1.1" fill="#fff"/>
          <circle cx="62" cy="38.8" r="1.1" fill="#fff"/>
        `;
        let mouth = `<path d="M 42 54 Q 50 59 58 54" fill="none" stroke="#6a2e1d" stroke-width="2.4" stroke-linecap="round"/>`;
        let extra = "";

        if (expr === "nervous") {
          mouth = `<path d="M 41 55 Q 45 52 50 55 Q 55 58 59 55" fill="none" stroke="#6a2e1d" stroke-width="2.3" stroke-linecap="round"/>`;
          extra = `<path d="M 73 28 C 76 34, 77 38, 73 40 C 69 38, 70 34, 73 28 Z" fill="#38bdf8"/>`; // sweat drop
        } else if (expr === "tired") {
          eyes = `
            <path d="M 34 40 Q 39 43 44 40" fill="none" stroke="#1b1b1b" stroke-width="2.6" stroke-linecap="round"/>
            <path d="M 56 40 Q 61 43 66 40" fill="none" stroke="#1b1b1b" stroke-width="2.6" stroke-linecap="round"/>
          `;
          mouth = `<ellipse cx="50" cy="55" rx="5" ry="3.5" fill="#7c2d12"/>`;
        } else if (expr === "unfocused") {
          eyes = `
            <circle cx="37" cy="39" r="3.3" fill="#1b1b1b"/>
            <circle cx="63" cy="41" r="3.3" fill="#1b1b1b"/>
          `;
          mouth = `<line x1="43" y1="55" x2="57" y2="54" stroke="#6a2e1d" stroke-width="2.4" stroke-linecap="round"/>`;
          extra = `<text x="72" y="30" font-size="16" font-weight="900" fill="#7c3aed">؟</text>`;
        } else if (expr === "hyped") {
          mouth = `<path d="M 40 52 Q 50 63 60 52 Z" fill="#ffffff" stroke="#7f1d1d" stroke-width="2.2"/>`;
          extra = `<path d="M 74 22 L 77 29 L 70 29 Z" fill="#ef4444"/>`;
        } else if (expr === "happy") {
          mouth = `<path d="M 39 51 Q 50 63 61 51 Z" fill="#ffffff" stroke="#14532d" stroke-width="2.2"/>`;
          extra = `<text x="70" y="29" font-size="15">✨</text>`;
        } else if (expr === "upset") {
          mouth = `<path d="M 41 58 Q 50 51 59 58" fill="none" stroke="#7f1d1d" stroke-width="2.5" stroke-linecap="round"/>`;
        }

        return `
          <svg viewBox="0 0 100 100" width="100%" height="100%" role="img" aria-label="${player.name}">
            <!-- Jersey -->
            <path d="M 16 98 C 18 74, 31 68, 50 68 C 69 68, 82 74, 84 98 Z" fill="${jersey}" stroke="#0b2e1a" stroke-width="2.2"/>
            <path d="M 39 68 Q 50 77 61 68" fill="none" stroke="#ffffff" stroke-width="3"/>
            <text x="50" y="92" text-anchor="middle" font-size="14" font-weight="900" fill="#ffffff">${num}</text>
            <!-- Neck -->
            <rect x="43" y="59" width="14" height="11" rx="5" fill="${skin}"/>
            <!-- Head -->
            <rect x="28" y="19" width="44" height="45" rx="19" fill="${skin}" stroke="#7c4e2d" stroke-width="1.6"/>
            <!-- Hair -->
            <path d="M 27 35 C 26 16, 40 12, 50 12 C 62 12, 74 17, 73 35 C 67 24, 59 22, 50 22 C 40 22, 33 24, 27 35 Z" fill="${hair}"/>
            ${eyes}
            ${mouth}
            ${extra}
          </svg>
        `;
      }

      /* =========================================================
       * 3. GAME DATA (EGYPTIAN ARABIC NAMES, STATES & LINES)
       * ========================================================= */
      const PLAYER_POOL = [
        { name: "كريم", role: "مهاجم", number: 9, skin: "#e5ac7e", hair: "#1f1a17", jersey: "#157a44" },
        { name: "شادي", role: "صانع ألعاب", number: 10, skin: "#d99867", hair: "#271f1a", jersey: "#157a44" },
        { name: "عمرو", role: "مدافع", number: 4, skin: "#c88656", hair: "#161413", jersey: "#157a44" },
        { name: "يوسف", role: "جناح يمين", number: 7, skin: "#e9b68a", hair: "#2b211b", jersey: "#157a44" },
        { name: "طارق", role: "خط وسط", number: 8, skin: "#d69565", hair: "#1c1816", jersey: "#157a44" },
        { name: "مصطفى", role: "مهاجم", number: 11, skin: "#c9895b", hair: "#191614", jersey: "#157a44" },
        { name: "أحمد", role: "ظهير أيسر", number: 3, skin: "#e2a676", hair: "#231c18", jersey: "#157a44" },
        { name: "حسن", role: "خط وسط", number: 6, skin: "#bd7c4d", hair: "#141211", jersey: "#157a44" },
        { name: "عمر", role: "جناح شمال", number: 14, skin: "#e7b082", hair: "#261d17", jersey: "#157a44" },
        { name: "رامي", role: "حارس مرمى", number: 1, skin: "#d89968", hair: "#1d1917", jersey: "#0e647a" },
        { name: "وليد", role: "مدافع", number: 5, skin: "#cb8b5c", hair: "#1a1715", jersey: "#157a44" },
        { name: "سامح", role: "صانع ألعاب", number: 15, skin: "#e1a575", hair: "#241d19", jersey: "#157a44" }
      ];

      const STATES = {
        nervous: {
          id: "nervous",
          label: "متوتر",
          icon: "😰",
          badgeClass: "state-nervous",
          bestCategory: "calm",
          worstCategory: "hype",
          tip: "كان متوتر أوي، جملة التهدئة هي اللي بتطمنه وتفك الضغط عنه (والتحفيز القوي بيزوّد توتره!)."
        },
        tired: {
          id: "tired",
          label: "تعبان",
          icon: "😮‍💨",
          badgeClass: "state-tired",
          bestCategory: "rest",
          worstCategory: "hype",
          tip: "كان تعبان ومجهد، جملة الراحة البدنية وتوزيع المجهود هي اللي بتخليه يسترد عافيته."
        },
        unfocused: {
          id: "unfocused",
          label: "مش مركز",
          icon: "😵",
          badgeClass: "state-unfocused",
          bestCategory: "tactics",
          worstCategory: "rest",
          tip: "كان سرحان ومش مركز، جملة التكتيك الواضحة هي اللي بترجّعه للماتش بدور محدد."
        },
        hyped: {
          id: "hyped",
          label: "متحفز أوي",
          icon: "🔥",
          badgeClass: "state-hyped",
          bestCategory: "hype",
          worstCategory: "calm",
          tip: "كان متحفز وداخل سخن، جملة التحفيز القوية هي اللي بتستغل حماسه صح في الملعب."
        }
      };

      const SPEECH_LINES = {
        calm: [
          "«خد نفس عميق يا بطل، مفيش ضغط عليك.. العب بهدوء زي التمرين وأنا واثق فيك.»",
          "«ما تشيلش هم الجون اللي دخل، إحنا لسه في الماتش.. اهدى وركّز في أول لمسة بس.»",
          "«إنت لعيب كبير، انسى اللي فات وخلي أعصابك في تلاجة الشوط التاني.»"
        ],
        tactics: [
          "«بص على السبورة: اقفل العمق، استلم بين الخطوط والعب البينية السريعة على الطرف.»",
          "«دورك واضح الشوط التاني: أول ما نقطع الكورة تتحرك في ضهر المدافع على طول.»",
          "«خليك مع رقم ٨ في الضغط، واول ما تستلم افتح اللعب يمين من غير ما تعطل الكورة.»"
        ],
        hype: [
          "«يلا يا وحش! عايزك تنزل تاكل النجيلة وتوريهم مين اللي بيكسب هنا!»",
          "«دي لحظتك يا بطل! انزل بكل قوتك، الجمهور مستنيك تقلب الماتش دلوقتي!»",
          "«عايز روح مقاتل في كل كرة مشتركة.. إحنا مش هنطلع من هنا غير بالفوز!»"
        ],
        rest: [
          "«ريّح عضلاتك واشرب مية واتمدّد دقيقتين، وما تجريش على الفاضي أول ١٠ دقايق.»",
          "«بذلت مجهود بدني جبار الشوط الأول.. افرد رجلك وريّح جسمك ووزّع طاقتك عشان تكمل للآخر.»",
          "«روح ارتاح على البنش، أنا مش هحرقك في الشوط التاني.»"
        ]
      };

      const REACTIONS = {
        good: {
          nervous: [
            "«تسلم يا كابتن.. كلامك طمني، حسيت الحمل نزل من على كتفي!»",
            "«حاضر يا كابتن، هديت خلاص وداخل الشوط التاني بأعصاب هادية.»"
          ],
          tired: [
            "«آه والله كنت محتاج ألتقط نفسي.. تمام يا كابتن هوزّع مجهودي صح.»",
            "«كده فرقت معايا أوي، شربت مية ورجعتلي طاقتي للشوط التاني!»"
          ],
          unfocused: [
            "«وصلت يا كابتن! كده دوري واضح قدامي ومش هسرح تاني.»",
            "«تمام التمام، الخطة دخلت دماغي وهنفذها بالحرف في الملعب!»"
          ],
          hyped: [
            "«أيوة كده يا كابتن! ده الكلام اللي يشعلل الملعب.. استعد للجون!»",
            "«حاضر يا كابتن، هنزل أكل النجيلة وأجيبلك الماتش بإذن الله!»"
          ]
        },
        bad: {
          nervous_hype: [
            "«يا كابتن الضغط زاد عليّا أوي! حاسس رجلي بتترعش أكتر!»",
            "«كده التوتر ضرب عندي في السما.. خايف أغلط تاني!»"
          ],
          nervous: [
            "«لسه متوتر يا كابتن.. كنت محتاج أهدى الأول قبل أي كلام تاني.»"
          ],
          tired: [
            "«مش قادر يا كابتن، نفسي مقطوع ومحتاج أرتاح شوية مش أضغط على نفسي!»",
            "«رجلي تقيلة أوي.. الكلام ده ما ساعدنيش أسترد نفسي.»"
          ],
          unfocused: [
            "«معلش يا كابتن.. لسه تايه ومش فاهم أعمل إيه بالظبط في الملعب.»",
            "«طب واللعب هيكون إزاي؟ لسه مش مجمع دوري في الخطة!»"
          ],
          hyped: [
            "«إيه البرود ده يا كابتن؟ كنت سخن وعايز أنزل أفرمهم، كده حمستي وقعت!»",
            "«حسيت إننا بنلعب ودي مش ماتش مهم.. حماسي هدي خالص!»"
          ]
        }
      };

      /* =========================================================
       * 4. GAME STATE & HELPERS
       * ========================================================= */
      const state = {
        screen: "title", // 'title' | 'playing' | 'second_half' | 'gameover'
        matchNumber: 1,
        score: 0, // total stars / points tracked
        lives: 3,
        stars: 0,
        players: [],
        timeLeft: 90,
        timerRunning: false,
        paused: false,
        avgMorale: 55,
        talkedCount: 0,
        result: null, // 'win' | 'draw' | 'loss'
        finalOurGoals: 0,
        finalOppGoals: 1,
        highlights: [],
        hlIndex: 0,
        hlTimer: 0,
        coachMood: "normal",
        mistakes: []
      };

      const el = {
        screens: {
          title: document.getElementById("screen-title"),
          playing: document.getElementById("screen-playing"),
          second_half: document.getElementById("screen-second-half"),
          gameover: document.getElementById("screen-gameover")
        },
        titleCoachSvg: document.getElementById("title-coach-svg"),
        coachDockAvatar: document.getElementById("coach-dock-avatar"),
        coachSpeechText: document.getElementById("coach-speech-text"),
        hudPlayerProgress: document.getElementById("hud-player-progress"),
        endCoachAvatar: document.getElementById("end-coach-avatar"),
        hudMatch: document.getElementById("hud-match"),
        hudAvgText: document.getElementById("hud-avg-text"),
        hudAvgBar: document.getElementById("hud-avg-bar"),
        hudTimer: document.getElementById("hud-timer"),
        playersGrid: document.getElementById("players-grid"),
        talkHint: document.getElementById("talk-hint"),
        btnSecondHalf: document.getElementById("btn-second-half"),
        liveScore: document.getElementById("live-score"),
        highlightsFeed: document.getElementById("highlights-feed"),
        btnAdvanceHl: document.getElementById("btn-advance-hl"),
        btnToResults: document.getElementById("btn-to-results"),
        endResultTitle: document.getElementById("end-result-title"),
        endStars: document.getElementById("end-stars"),
        endScorePill: document.getElementById("end-score-pill"),
        endMoralePill: document.getElementById("end-morale-pill"),
        endMatchPill: document.getElementById("end-match-pill"),
        endCoachTip: document.getElementById("end-coach-tip")
      };

      function toArabicDigits(num) {
        return String(num).replace(/\d/g, d => "٠١٢٣٤٥٦٧٨٩"[d]);
      }

      function shuffle(arr) {
        const a = arr.slice();
        for (let i = a.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [a[i], a[j]] = [a[j], a[i]];
        }
        return a;
      }

      function pickRandom(arr) {
        return arr[Math.floor(Math.random() * arr.length)];
      }

      function randInt(min, max) {
        return Math.floor(Math.random() * (max - min + 1)) + min;
      }

      function moraleColor(val) {
        if (val >= 75) return "#16a34a";
        if (val >= 50) return "#f59e0b";
        return "#dc2626";
      }

      function showScreen(name) {
        state.screen = name;
        Object.entries(el.screens).forEach(([key, node]) => {
          node.classList.toggle("active", key === name);
        });
        window.scrollTo({ top: 0, behavior: "instant" });
      }

      function setCoach(mood, text) {
        state.coachMood = mood;
        el.coachDockAvatar.innerHTML = renderCoachSVG(mood);
        el.coachDockAvatar.classList.remove("bounce");
        void el.coachDockAvatar.offsetWidth;
        el.coachDockAvatar.classList.add("bounce");
        if (text) el.coachSpeechText.textContent = text;
      }

      /* =========================================================
       * 5. MATCH GENERATION & DIFFICULTY SCALING
       * ========================================================= */
      function generateMatch(matchNum) {
        state.matchNumber = matchNum;
        state.talkedCount = 0;
        state.result = null;
        state.mistakes = [];
        // Halftime timer: 90s on Match 1, tighter by 5s per match down to 70s
        state.timeLeft = Math.max(70, 95 - matchNum * 5);
        state.timerRunning = true;
        lastTs = performance.now();

        // Pick 3 distinct players
        const chosenRoster = shuffle(PLAYER_POOL).slice(0, 3);

        // Choose states with increasing difficulty
        // Match 1: 3 distinct states (at least 1 nervous/tired/unfocused/hyped)
        // Match 2+: higher chance of nervous & unfocused (trickier traps)
        let stateKeys;
        if (matchNum === 1) {
          stateKeys = shuffle(["nervous", "tired", "unfocused", "hyped"]).slice(0, 3);
        } else if (matchNum === 2) {
          stateKeys = shuffle(["nervous", "unfocused", pickRandom(["tired", "hyped"])]);
        } else {
          // Harder matches: guaranteed nervous + unfocused + random hard state
          stateKeys = shuffle(["nervous", "unfocused", pickRandom(["nervous", "tired", "hyped"])]);
        }

        // Base starting morale scales gently downward with match difficulty,
        // while keeping 3 correct choices (+16..+20) always able to clear 75!
        const minStart = matchNum === 1 ? 58 : matchNum === 2 ? 56 : 55;
        const maxStart = matchNum === 1 ? 63 : matchNum === 2 ? 60 : 58;

        const allCats = ["calm", "tactics", "hype", "rest"];

        state.players = chosenRoster.map((p, idx) => {
          const stKey = stateKeys[idx];
          const stInfo = STATES[stKey];
          const startMorale = randInt(minStart, maxStart);

          // Build 3 choices: always include bestCategory; for nervous, always include 'hype' trap
          const pickedCats = [stInfo.bestCategory];
          if (stKey === "nervous" && !pickedCats.includes("hype")) {
            pickedCats.push("hype");
          }
          const remaining = shuffle(allCats.filter(c => !pickedCats.includes(c)));
          while (pickedCats.length < 3 && remaining.length > 0) {
            pickedCats.push(remaining.pop());
          }

          const choices = shuffle(pickedCats).map(cat => ({
            category: cat,
            text: pickRandom(SPEECH_LINES[cat])
          }));

          return {
            ...p,
            index: idx,
            state: stKey,
            stateInfo: stInfo,
            morale: startMorale,
            talked: false,
            chosenCategory: null,
            lastDelta: 0,
            lastWasGood: false,
            reaction: "",
            choices
          };
        });

        recomputeMorale();
        renderPlayingScreen();
        showScreen("playing");

        const introLine = matchNum === 1
          ? "إحنا خسرانين 0 - 1! كلّم التلاتة صح عشان نرفع روحهم فوق ٧٥ ونقلب الماتش!"
          : `ماتش ${toArabicDigits(matchNum)} أصعب شوية! اللعيبة مضغوطة أكتر.. ركّز في حالة كل واحد قبل ما تتكلم!`;
        setCoach("normal", introLine);
      }

      function recomputeMorale() {
        if (!state.players.length) return;
        const sum = state.players.reduce((acc, p) => acc + p.morale, 0);
        state.avgMorale = Math.round(sum / state.players.length);
        el.hudAvgText.textContent = String(state.avgMorale);
        el.hudAvgBar.style.width = `${state.avgMorale}%`;
        el.hudAvgBar.style.backgroundColor = moraleColor(state.avgMorale);
      }

      function renderPlayingScreen() {
        el.hudMatch.textContent = `ماتش ${toArabicDigits(state.matchNumber)}`;
        updateTimerUI();
        const currentPlayerNum = Math.min(3, state.talkedCount + 1);
        el.hudPlayerProgress.textContent = state.talkedCount >= 3
          ? `لاعب ٣ من ٣ ✓`
          : `لاعب ${toArabicDigits(currentPlayerNum)} من ٣`;
        el.hudPlayerProgress.classList.toggle("all-done", state.talkedCount >= 3);
        el.talkHint.style.display = state.talkedCount < 3 ? "block" : "none";
        el.btnSecondHalf.style.display = state.talkedCount >= 3 ? "inline-flex" : "none";

        el.playersGrid.innerHTML = "";
        state.players.forEach((p, idx) => {
          const card = document.createElement("article");
          card.className = "player-card" + (p.talked ? (p.lastWasGood ? " done-good" : " done-bad") : "");
          card.dataset.playerIndex = String(idx);

          const deltaHtml = p.talked
            ? `<span class="morale-delta ${p.lastDelta >= 0 ? "plus" : "minus"}"><bdi class="score-inline">${p.lastDelta >= 0 ? "+" : ""}${p.lastDelta}</bdi></span>`
            : "";

          const choicesHtml = p.choices.map((ch, cIdx) => {
            let cls = "choice-btn";
            if (p.talked && p.chosenCategory === ch.category) {
              cls += p.lastWasGood ? " picked-good" : " picked-bad";
            }
            return `
              <button
                type="button"
                class="${cls}"
                data-player="${idx}"
                data-choice="${cIdx}"
                ${p.talked ? "disabled" : ""}
              >${ch.text}</button>
            `;
          }).join("");

          card.innerHTML = `
            <div class="player-header">
              <div class="player-avatar">${renderPlayerSVG(p)}</div>
              <div class="player-meta">
                <div class="player-name-row">
                  <h3 class="player-name">${p.name}</h3>
                  <span class="player-role">${p.role}</span>
                </div>
                <span class="state-badge ${p.stateInfo.badgeClass}">
                  <span>${p.stateInfo.icon}</span>
                  <span>${p.stateInfo.label}</span>
                </span>
              </div>
            </div>

            <div class="morale-section">
              <div class="morale-label-row">
                <span>الروح المعنوية</span>
                <div>
                  ${deltaHtml}
                  <strong><bdi class="score-inline">${p.morale} / 100</bdi></strong>
                </div>
              </div>
              <div class="morale-track">
                <div class="morale-fill" style="width:${p.morale}%;background:${moraleColor(p.morale)};"></div>
              </div>
            </div>

            <div class="choices-list">${choicesHtml}</div>

            <div class="reaction-box ${p.talked ? "show " + (p.lastWasGood ? "good" : "bad") : ""}">
              ${p.reaction}
            </div>
          `;

          el.playersGrid.appendChild(card);
        });
      }

      function handleChoice(playerIdx, choiceIdx) {
        sound.unlock();
        const p = state.players[playerIdx];
        if (!p || p.talked || state.screen !== "playing") return;

        const choice = p.choices[choiceIdx];
        if (!choice) return;

        const isCorrect = choice.category === p.stateInfo.bestCategory;
        const isNervousHypeTrap = p.state === "nervous" && choice.category === "hype";

        let delta;
        if (isCorrect) {
          // +15 to +20 (slightly higher floor on harder matches so 3/3 always reaches >= 75)
          const minGain = state.matchNumber >= 2 ? 18 : 16;
          delta = randInt(minGain, 20);
        } else if (isNervousHypeTrap) {
          // Extra punishing trap for hyping a nervous player (-13 to -15)
          delta = -randInt(13, 15);
        } else {
          // Wrong choice: -10 to -15
          delta = -randInt(10, 15);
        }

        p.talked = true;
        p.chosenCategory = choice.category;
        p.lastDelta = delta;
        p.lastWasGood = isCorrect;
        p.morale = Math.max(0, Math.min(100, p.morale + delta));

        if (isCorrect) {
          p.reaction = pickRandom(REACTIONS.good[p.state]);
          sound.playMoraleUp();
          if (navigator.vibrate) navigator.vibrate(15);
        } else {
          p.reaction = isNervousHypeTrap
            ? pickRandom(REACTIONS.bad.nervous_hype)
            : pickRandom(REACTIONS.bad[p.state]);
          sound.playMoraleDown();
          if (navigator.vibrate) navigator.vibrate([25, 30, 25]);
          state.mistakes.push({
            playerName: p.name,
            stateLabel: p.stateInfo.label,
            tip: p.stateInfo.tip,
            wasNervousTrap: isNervousHypeTrap
          });
        }

        state.talkedCount = state.players.filter(pl => pl.talked).length;
        recomputeMorale();
        renderPlayingScreen();

        if (state.talkedCount >= 3) {
          if (state.avgMorale >= 75) {
            setCoach("pumped", "الله عليك يا كابتن! الروح المعنوية في السما.. يلا ننزل الشوط التاني نقلب الماتش!");
          } else if (state.avgMorale >= 50) {
            setCoach("normal", "الشغل مش بطال، الفريق متماسك.. يلا ننزل الشوط التاني ونحارب على النتيجة!");
          } else {
            setCoach("worried", "الروح واقعة شوية يا كابتن.. ربنا يستر في الشوط التاني، يلا ننزل الملعب!");
          }
        } else if (isCorrect) {
          setCoach("happy", `برافو! كلامك مع ${p.name} جاب نتيجة هايلة (+${delta}).. كمّل مع الباقي!`);
        } else if (isNervousHypeTrap) {
          setCoach("worried", `خلي بالك! ${p.name} كان متوتر والتحفيز القوي ضغطه أكتر (${delta}).. ركّز مع اللي جاي!`);
        } else {
          setCoach("worried", `لأ مش دي يا كابتن! ${p.name} ما ارتاحش للكلام ده (${delta}).. ركّز في حالة الباقي!`);
        }
      }

      /* =========================================================
       * 6. SECOND HALF HIGHLIGHTS (3 QUICK 2-LINE MOMENTS)
       * ========================================================= */
      function startSecondHalf() {
        sound.unlock();
        sound.playWhistle();
        state.timerRunning = false;
        recomputeMorale();

        const avg = state.avgMorale;
        const [p1, p2, p3] = state.players;
        const n1 = p1 ? p1.name : "كريم";
        const n2 = p2 ? p2.name : "شادي";
        const n3 = p3 ? p3.name : "عمرو";

        if (avg >= 75) {
          state.result = "win";
          const bigWin = avg >= 84;
          state.finalOurGoals = bigWin ? 3 : 2;
          state.finalOppGoals = 1;
          state.highlights = [
            {
              min: "٥٦'",
              scoreText: "١ - ١",
              kind: "hl-goal",
              text: `${n1} بيضغط بقوة ويقطع الكورة من نص الملعب ويمررها لـ${n2}..\nتسديدة صاروخية في المقص وجوووول التعادل! الفريق رجع للماتش!`
            },
            {
              min: "٧٣'",
              scoreText: "٢ - ١",
              kind: "hl-goal",
              text: `هجمة منظمة زي الكتاب ما بيقول! ${n3} يبعت عرضية متقنة على رأس ${n1}..\nجووووول التقدم! أوضة اللبس فرقت واللعيبة بتاكل النجيلة!`
            },
            {
              min: "٨٩'",
              scoreText: bigWin ? "٣ - ١" : "٢ - ١",
              kind: bigWin ? "hl-goal" : "",
              text: bigWin
                ? `مرتدة سريعة في آخر دقيقة و${n2} يحط الجون التالت بلمسة فنية رائعة!\nصفارة النهاية وفوز تاريخي بعد ما كنا خسرانين في الشوط الأول!`
                : `${n3} بيستميت في الدفاع ويشتّت آخر كرة خطيرة للخصم بكل هدوء..\nصفارة الحكم! عملنا ريمونتادا جامدة وكسبنا الماتش ٢ - ١!`
            }
          ];
        } else if (avg >= 50) {
          state.result = "draw";
          state.finalOurGoals = 1;
          state.finalOppGoals = 1;
          state.highlights = [
            {
              min: "٥٨'",
              scoreText: "٠ - ١",
              kind: "",
              text: `الفريق نزل الشوط التاني أحسن شوية، و${n1} بيحاول يضغط على الدفاع..\nتسديدة قوية لكن بتمر جنب القائم بسنتيمترات!`
            },
            {
              min: "٧٦'",
              scoreText: "١ - ١",
              kind: "hl-goal",
              text: `أخيراً! ${n2} بيتحرك بذكاء ويستلم تمريرة ${n3} جوه منطقة الجزاء..\nجووول التعادل! الجماهير بتشجع واللعيبة بتحاول تخطف الفوز.`
            },
            {
              min: "٩٠'",
              scoreText: "١ - ١",
              kind: "",
              text: `محاولة أخيرة من ${n1} في الوقت بدل الضائع لكن حارس الخصم يمسكها..\nصفارة النهاية بالتعادل ١ - ١.. كان فاضل تكة بسيطة على الفوز!`
            }
          ];
        } else {
          state.result = "loss";
          state.finalOurGoals = 0;
          state.finalOppGoals = 2;
          state.highlights = [
            {
              min: "٥٥'",
              scoreText: "٠ - ١",
              kind: "hl-bad",
              text: `باين إن اللعيبة لسه متأثرة بالتوتر والتعب من الشوط الأول..\n${n1} بيضيع تمريرة سهلة والخصم بياخد السيطرة على نص الملعب.`
            },
            {
              min: "٧٢'",
              scoreText: "٠ - ٢",
              kind: "hl-bad",
              text: `عدم تركيز في الدفاع و${n3} بيتأخر في التغطية على الهجمة المرتدة..\nالخصم بيسجل الجون التاني والمهمة بتبقى صعبة أوي!`
            },
            {
              min: "٨٨'",
              scoreText: "٠ - ٢",
              kind: "hl-bad",
              text: `${n2} بيحاول يعمل مجهود فردي لكن من غير مساندة من زمايله..\nصفارة النهاية بخسارة ٠ - ٢.. كلام أوضة اللبس المرة الجاية هيفرق!`
            }
          ];
        }

        state.hlIndex = 0;
        state.hlTimer = 0;
        el.liveScore.textContent = "٠ - ١";
        el.highlightsFeed.innerHTML = "";
        el.btnAdvanceHl.style.display = "inline-flex";
        el.btnToResults.style.display = "none";

        showScreen("second_half");
        revealNextHighlight();
      }

      function revealNextHighlight() {
        if (state.hlIndex >= state.highlights.length) return;
        const hl = state.highlights[state.hlIndex];
        state.hlIndex++;
        state.hlTimer = 0;

        el.liveScore.textContent = hl.scoreText;

        const card = document.createElement("div");
        card.className = `highlight-card ${hl.kind}`;
        card.innerHTML = `
          <span class="hl-minute">الدقيقة ${hl.min}</span>
          <p class="hl-text">${hl.text.replace(/\n/g, "<br>")}</p>
        `;
        el.highlightsFeed.appendChild(card);

        if (hl.kind === "hl-goal") {
          sound.playMoraleUp();
        } else if (hl.kind === "hl-bad") {
          sound.playMoraleDown();
        } else {
          sound.playTap();
        }

        if (state.hlIndex >= state.highlights.length) {
          el.btnAdvanceHl.style.display = "none";
          el.btnToResults.style.display = "inline-flex";
          sound.playWhistle();
        }
      }

      /* =========================================================
       * 7. END SCREEN & STARS LOGIC
       * ========================================================= */
      function showEndScreen() {
        state.timerRunning = false;
        let earnedStars = 0;
        if (state.result === "win") {
          // 3 stars on Match 1, 2 stars on Match 2, 1 star on Match 3+
          earnedStars = state.matchNumber === 1 ? 3 : state.matchNumber === 2 ? 2 : 1;
          state.stars = Math.max(state.stars, earnedStars);
          state.score += earnedStars * 100 + state.avgMorale;
          el.endResultTitle.textContent = "فوز تاريخي! قلبت الماتش! 🏆";
          el.endResultTitle.className = "result-banner result-win";
          el.endCoachAvatar.innerHTML = renderCoachSVG("pumped");
          sound.playWin();
        } else if (state.result === "draw") {
          earnedStars = 0;
          state.score += state.avgMorale;
          el.endResultTitle.textContent = "تعادل بطعم الصمود 🤝";
          el.endResultTitle.className = "result-banner result-draw";
          el.endCoachAvatar.innerHTML = renderCoachSVG("normal");
          sound.playDraw();
        } else {
          earnedStars = 0;
          state.lives = Math.max(0, state.lives - 1);
          el.endResultTitle.textContent = "خسارة صعبة.. تتعوض! ⚽";
          el.endResultTitle.className = "result-banner result-loss";
          el.endCoachAvatar.innerHTML = renderCoachSVG("worried");
          sound.playLoss();
        }

        // Only render star icons when 1-3 stars are earned; hide stars on 0
        if (earnedStars > 0) {
          el.endStars.innerHTML = [1, 2, 3].map(i =>
            `<span class="${i <= earnedStars ? "star-on" : "star-off"}">★</span>`
          ).join("");
          el.endStars.setAttribute("aria-label", `${toArabicDigits(earnedStars)} من ٣ نجوم`);
        } else {
          el.endStars.innerHTML = `<span class="no-stars-badge">ولا نجمة — جرّب ماتش تاني</span>`;
          el.endStars.setAttribute("aria-label", "ولا نجمة");
        }

        el.endScorePill.textContent = `النتيجة: ${toArabicDigits(state.finalOurGoals)} - ${toArabicDigits(state.finalOppGoals)}`;
        el.endMoralePill.textContent = `متوسط المعنويات: ${state.avgMorale} / 100`;
        el.endMatchPill.textContent = `ماتش ${toArabicDigits(state.matchNumber)}`;

        // Coach Mohamed's tailored tip
        if (state.result === "win") {
          el.endCoachTip.textContent = state.matchNumber === 1
            ? "يا سلام عليك يا كابتن! قريت نفسيات التلاتة صح من أول ماتش وجبت الـ٣ نجوم.. جرب «ماتش تاني» وشوف هتعمل إيه في التحدي الأصعب!"
            : "إدارة أوضة لبس عالمية! عرفت تتعامل مع ضغط الماتش ورفعت معنويات الفريق فوق ٧٥. جاهز للماتش الجاي؟";
        } else if (state.mistakes.length > 0) {
          const m = state.mistakes[0];
          el.endCoachTip.textContent = `اسمع مني يا كابتن: ${m.playerName} ${m.tip} لو ظبطنا الكلام في أوضة اللبس هنعدي الـ٧٥ ونكسب الماتش الجاي!`;
        } else if (state.talkedCount < 3) {
          el.endCoachTip.textContent = "الوقت خلص قبل ما تتكلم مع كل اللعيبة! المرة الجاية كلّم التلاتة بسرعة عشان نرفع متوسط المعنويات لـ٧٥ أو أكتر.";
        } else {
          el.endCoachTip.textContent = "كنا قريبين أوي من الفوز! حاول تقرأ حالة كل لاعب بدقة عشان نوصل متوسط المعنويات لـ٧٥ أو أكتر.";
        }

        showScreen("gameover");
      }

      /* =========================================================
       * 8. TIMER & SIMULATION LOOP (DETERMINISTIC VIA sim())
       * ========================================================= */
      function updateTimerUI() {
        const secs = Math.max(0, Math.ceil(state.timeLeft));
        el.hudTimer.textContent = `⏱ ${secs}`;
        el.hudTimer.classList.toggle("urgent", secs <= 15 && state.talkedCount < 3);
      }

      function stepSimulation(dt) {
        if (state.paused) return;
        if (state.screen === "playing" && state.timerRunning && state.talkedCount < 3) {
          state.timeLeft = Math.max(0, state.timeLeft - dt);
          updateTimerUI();
          if (state.timeLeft <= 0) {
            startSecondHalf();
          }
        } else if (state.screen === "second_half" && state.hlIndex < state.highlights.length) {
          state.hlTimer += dt;
          if (state.hlTimer >= 1.85) {
            revealNextHighlight();
          }
        }
      }

      let lastTs = performance.now();
      function rafLoop(ts) {
        const dt = Math.min(0.1, Math.max(0, (ts - lastTs) / 1000));
        lastTs = ts;
        stepSimulation(dt);
        requestAnimationFrame(rafLoop);
      }

      /* =========================================================
       * 9. EVENT LISTENERS & INITIALIZATION
       * ========================================================= */
      function updateMuteIcons() {
        const icon = sound.muted ? "🔇" : "🔊";
        document.querySelectorAll(".mute-toggle").forEach(btn => {
          btn.textContent = icon;
        });
      }

      document.querySelectorAll(".mute-toggle").forEach(btn => {
        btn.addEventListener("click", () => {
          sound.unlock();
          sound.toggleMute();
          updateMuteIcons();
        });
      });

      document.getElementById("btn-start").addEventListener("click", () => {
        sound.unlock();
        sound.playTap();
        state.lives = 3;
        state.score = 0;
        state.stars = 0;
        generateMatch(1);
      });

      el.playersGrid.addEventListener("click", (e) => {
        const btn = e.target.closest(".choice-btn");
        if (!btn || btn.disabled) return;
        const pIdx = Number(btn.dataset.player);
        const cIdx = Number(btn.dataset.choice);
        handleChoice(pIdx, cIdx);
      });

      el.btnSecondHalf.addEventListener("click", () => {
        startSecondHalf();
      });

      el.btnAdvanceHl.addEventListener("click", () => {
        sound.unlock();
        revealNextHighlight();
      });

      el.btnToResults.addEventListener("click", () => {
        sound.unlock();
        sound.playTap();
        showEndScreen();
      });

      document.getElementById("btn-next-match").addEventListener("click", () => {
        sound.unlock();
        sound.playTap();
        generateMatch(state.matchNumber + 1);
      });

      document.getElementById("btn-restart-all").addEventListener("click", () => {
        sound.unlock();
        sound.playTap();
        state.lives = 3;
        state.score = 0;
        state.stars = 0;
        generateMatch(1);
      });

      window.addEventListener("keydown", (e) => {
        if (e.key === "m" || e.key === "M") {
          sound.unlock();
          sound.toggleMute();
          updateMuteIcons();
          return;
        }
        if (e.key === "Enter" || e.key === " ") {
          if (state.screen === "title") {
            e.preventDefault();
            document.getElementById("btn-start").click();
          } else if (state.screen === "playing" && state.talkedCount >= 3) {
            e.preventDefault();
            startSecondHalf();
          } else if (state.screen === "second_half") {
            e.preventDefault();
            if (state.hlIndex < state.highlights.length) {
              revealNextHighlight();
            } else {
              showEndScreen();
            }
          }
          return;
        }
        if (state.screen === "playing" && (e.key === "1" || e.key === "2" || e.key === "3")) {
          const nextIdx = state.players.findIndex(p => !p.talked);
          if (nextIdx >= 0) {
            handleChoice(nextIdx, Number(e.key) - 1);
          }
        }
      });

      // Render initial Coach Mohamed SVG on title screen
      el.titleCoachSvg.innerHTML = renderCoachSVG("pumped");
      el.coachDockAvatar.innerHTML = renderCoachSVG("normal");
      el.endCoachAvatar.innerHTML = renderCoachSVG("normal");

      // Expose deterministic debug/playtest handle
      window.game = {
        get state() {
          return {
            screen: state.screen === "second_half" ? "playing" : state.screen,
            phase: state.screen,
            score: state.score,
            lives: state.lives,
            matchNumber: state.matchNumber,
            stars: state.stars,
            avgMorale: state.avgMorale,
            talkedCount: state.talkedCount,
            timeLeft: Math.round(state.timeLeft),
            result: state.result,
            player: { name: "محمد", mood: state.coachMood }
          };
        },
        sim(seconds) {
          const steps = Math.max(1, Math.ceil(seconds / 0.1));
          const dt = seconds / steps;
          for (let i = 0; i < steps; i++) {
            stepSimulation(dt);
          }
        },
        pause() {
          state.paused = true;
        },
        resume() {
          state.paused = false;
        }
      };

      requestAnimationFrame(rafLoop);
    })();
  
