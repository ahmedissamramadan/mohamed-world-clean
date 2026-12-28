    (function () {
      'use strict';

      /* =====================================================================
         1. SYNTHESIZED WEB AUDIO ENGINE (Zero external files, iOS-safe unlock)
         ===================================================================== */
      class SoundEngine {
        constructor() {
          this.ctx = null;
          this.masterGain = null;
          this.bgmGain = null;
          this.sfxGain = null;
          this.muted = false;
          this.bgmTimer = null;
          this.bgmStep = 0;
          this.unlocked = false;
        }

        unlock() {
          if (!this.ctx) {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (!AudioCtx) return;
            this.ctx = new AudioCtx();
            this.masterGain = this.ctx.createGain();
            this.bgmGain = this.ctx.createGain();
            this.sfxGain = this.ctx.createGain();
            this.masterGain.gain.value = this.muted ? 0 : 0.85;
            this.bgmGain.gain.value = 0.16;
            this.sfxGain.gain.value = 0.65;
            this.bgmGain.connect(this.masterGain);
            this.sfxGain.connect(this.masterGain);
            this.masterGain.connect(this.ctx.destination);
          }
          if (this.ctx.state === 'suspended') {
            this.ctx.resume().catch(() => {});
          }
          this.unlocked = true;
          this.startBgm();
        }

        toggleMute() {
          this.muted = !this.muted;
          if (this.masterGain && this.ctx) {
            this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.85, this.ctx.currentTime, 0.02);
          }
          return this.muted;
        }

        startBgm() {
          if (this.bgmTimer || !this.ctx) return;
          // Upbeat stadium-arcade groove (124 BPM, 16th-note pulse)
          const bassNotes = [110, 0, 110, 130.81, 146.83, 0, 130.81, 98];
          const melodyNotes = [440, 0, 523.25, 0, 587.33, 523.25, 440, 392, 440, 0, 523.25, 659.25, 587.33, 0, 523.25, 0];
          this.bgmTimer = setInterval(() => {
            if (!this.ctx || this.ctx.state !== 'running' || this.muted) return;
            const t = this.ctx.currentTime;
            const s = this.bgmStep % 16;

            // Soft kick drum on beats 0, 4, 8, 12
            if (s % 4 === 0) {
              const osc = this.ctx.createOscillator();
              const g = this.ctx.createGain();
              osc.type = 'sine';
              osc.frequency.setValueAtTime(125, t);
              osc.frequency.exponentialRampToValueAtTime(42, t + 0.11);
              g.gain.setValueAtTime(0.32, t);
              g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
              osc.connect(g);
              g.connect(this.bgmGain);
              osc.start(t);
              osc.stop(t + 0.13);
            }

            // Crisp hi-hat offbeat
            if (s % 2 === 1) {
              this._noiseBurst(t, 0.03, 5500, 0.06, this.bgmGain);
            }

            // Funky bass
            const bNote = bassNotes[s % bassNotes.length];
            if (bNote && s % 2 === 0) {
              const osc = this.ctx.createOscillator();
              const g = this.ctx.createGain();
              osc.type = 'triangle';
              osc.frequency.setValueAtTime(bNote, t);
              g.gain.setValueAtTime(0.22, t);
              g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
              osc.connect(g);
              g.connect(this.bgmGain);
              osc.start(t);
              osc.stop(t + 0.17);
            }

            // Cheerful arcade lead
            const mNote = melodyNotes[s];
            if (mNote) {
              const osc = this.ctx.createOscillator();
              const g = this.ctx.createGain();
              osc.type = 'sine';
              osc.frequency.setValueAtTime(mNote, t);
              g.gain.setValueAtTime(0.11, t);
              g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
              osc.connect(g);
              g.connect(this.bgmGain);
              osc.start(t);
              osc.stop(t + 0.19);
            }

            this.bgmStep++;
          }, 125);
        }

        _noiseBurst(startTime, duration, freq, gainPeak, dest) {
          if (!this.ctx) return;
          const bufLen = Math.max(1, Math.floor(this.ctx.sampleRate * duration));
          const buf = this.ctx.createBuffer(1, bufLen, this.ctx.sampleRate);
          const data = buf.getChannelData(0);
          for (let i = 0; i < bufLen; i++) data[i] = Math.random() * 2 - 1;
          const src = this.ctx.createBufferSource();
          src.buffer = buf;
          const filter = this.ctx.createBiquadFilter();
          filter.type = 'bandpass';
          filter.frequency.value = freq;
          filter.Q.value = 1.2;
          const g = this.ctx.createGain();
          g.gain.setValueAtTime(gainPeak, startTime);
          g.gain.exponentialRampToValueAtTime(0.001, startTime + duration);
          src.connect(filter);
          filter.connect(g);
          g.connect(dest || this.sfxGain);
          src.start(startTime);
        }

        playTap() {
          if (!this.ctx || this.muted) return;
          const t = this.ctx.currentTime;
          const osc = this.ctx.createOscillator();
          const g = this.ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(520, t);
          osc.frequency.exponentialRampToValueAtTime(760, t + 0.05);
          g.gain.setValueAtTime(0.18, t);
          g.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
          osc.connect(g);
          g.connect(this.sfxGain);
          osc.start(t);
          osc.stop(t + 0.07);
        }

        playWhistle() {
          if (!this.ctx || this.muted) return;
          const t = this.ctx.currentTime;
          const osc = this.ctx.createOscillator();
          const lfo = this.ctx.createOscillator();
          const lfoGain = this.ctx.createGain();
          const g = this.ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(2850, t);
          lfo.frequency.value = 34;
          lfoGain.gain.value = 120;
          lfo.connect(lfoGain);
          lfoGain.connect(osc.frequency);
          g.gain.setValueAtTime(0.001, t);
          g.gain.linearRampToValueAtTime(0.24, t + 0.02);
          g.gain.setValueAtTime(0.24, t + 0.22);
          g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
          osc.connect(g);
          g.connect(this.sfxGain);
          osc.start(t);
          lfo.start(t);
          osc.stop(t + 0.31);
          lfo.stop(t + 0.31);
        }

        playPassSuccess(dangerLevel) {
          if (!this.ctx || this.muted) return;
          const t = this.ctx.currentTime;
          // Crisp ball kick thump
          const kick = this.ctx.createOscillator();
          const kg = this.ctx.createGain();
          kick.type = 'sine';
          kick.frequency.setValueAtTime(190, t);
          kick.frequency.exponentialRampToValueAtTime(55, t + 0.09);
          kg.gain.setValueAtTime(0.45, t);
          kg.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
          kick.connect(kg);
          kg.connect(this.sfxGain);
          kick.start(t);
          kick.stop(t + 0.11);

          // Rising chime scaling with danger level
          const baseFreq = 380 + dangerLevel * 65;
          const chime = this.ctx.createOscillator();
          const cg = this.ctx.createGain();
          chime.type = 'triangle';
          chime.frequency.setValueAtTime(baseFreq, t + 0.05);
          chime.frequency.exponentialRampToValueAtTime(baseFreq * 1.25, t + 0.19);
          cg.gain.setValueAtTime(0.22, t + 0.05);
          cg.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
          chime.connect(cg);
          cg.connect(this.sfxGain);
          chime.start(t + 0.05);
          chime.stop(t + 0.24);
        }

        playShootKick() {
          if (!this.ctx || this.muted) return;
          const t = this.ctx.currentTime;
          const osc = this.ctx.createOscillator();
          const g = this.ctx.createGain();
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(220, t);
          osc.frequency.exponentialRampToValueAtTime(48, t + 0.15);
          g.gain.setValueAtTime(0.42, t);
          g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
          osc.connect(g);
          g.connect(this.sfxGain);
          osc.start(t);
          osc.stop(t + 0.17);
          this._noiseBurst(t, 0.14, 1600, 0.24, this.sfxGain);
        }

        playGoal() {
          if (!this.ctx || this.muted) return;
          const t = this.ctx.currentTime;
          // Stadium crowd roar swell
          this._noiseBurst(t, 1.0, 950, 0.35, this.sfxGain);
          this._noiseBurst(t + 0.1, 0.9, 1750, 0.22, this.sfxGain);

          // Triumphant brassy fanfare triad
          const notes = [523.25, 659.25, 783.99, 1046.5];
          notes.forEach((freq, i) => {
            const osc = this.ctx.createOscillator();
            const g = this.ctx.createGain();
            osc.type = 'triangle';
            const st = t + i * 0.08;
            osc.frequency.setValueAtTime(freq, st);
            g.gain.setValueAtTime(0.26, st);
            g.gain.exponentialRampToValueAtTime(0.001, st + 0.42);
            osc.connect(g);
            g.connect(this.sfxGain);
            osc.start(st);
            osc.stop(st + 0.44);
          });
        }

        playIntercept() {
          if (!this.ctx || this.muted) return;
          const t = this.ctx.currentTime;
          this._noiseBurst(t, 0.15, 1100, 0.25, this.sfxGain);
          const osc = this.ctx.createOscillator();
          const g = this.ctx.createGain();
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(240, t);
          osc.frequency.exponentialRampToValueAtTime(95, t + 0.28);
          g.gain.setValueAtTime(0.28, t);
          g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
          osc.connect(g);
          g.connect(this.sfxGain);
          osc.start(t);
          osc.stop(t + 0.31);
        }

        playMiss() {
          if (!this.ctx || this.muted) return;
          const t = this.ctx.currentTime;
          // Post clang / descending sigh
          const osc = this.ctx.createOscillator();
          const g = this.ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(340, t);
          osc.frequency.exponentialRampToValueAtTime(160, t + 0.32);
          g.gain.setValueAtTime(0.28, t);
          g.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
          osc.connect(g);
          g.connect(this.sfxGain);
          osc.start(t);
          osc.stop(t + 0.35);
        }

        playMatchEnd(won) {
          if (!this.ctx || this.muted) return;
          const t = this.ctx.currentTime;
          const seq = won ? [523.25, 659.25, 783.99, 1046.5] : [392, 349.23, 311.13, 261.63];
          seq.forEach((f, i) => {
            const osc = this.ctx.createOscillator();
            const g = this.ctx.createGain();
            osc.type = won ? 'triangle' : 'sine';
            const st = t + i * 0.11;
            osc.frequency.setValueAtTime(f, st);
            g.gain.setValueAtTime(0.22, st);
            g.gain.exponentialRampToValueAtTime(0.001, st + 0.36);
            osc.connect(g);
            g.connect(this.sfxGain);
            osc.start(st);
            osc.stop(st + 0.38);
          });
        }
      }

      const sound = new SoundEngine();

      /* =====================================================================
         2. EGYPTIAN ARABIC COMMENTARY (Coach Mohamed)
         ===================================================================== */
      const LINES = {
        matchStart: [
          'يلا يا بطل! الماتش في إيدينا، ورّينا اللعب الجامد!',
          'ركّز معايا.. ٣ هجمات بس ونقلب الطرابيزة عليهم!',
          'الجمهور كله مستنيك يا كابتن.. ابدأ التمرير بحساب!'
        ],
        nextAttack: [
          'هجمة جديدة! هدّي أعصابك واختار صح.',
          'لسه في الملعب! يلا نبني هجمة منظمة.',
          'دي فرصتنا يا نجم.. كمّل ولا تشوط؟'
        ],
        lastAttack: [
          'آخر هجمة في الماتش! كل التركيز هنا يا بطل!',
          'الهجمة الأخيرة.. يا نكسب يا نطلع بحسرتنا!'
        ],
        passSuccess: [
          'يا سلام ع الباصة! الخطورة زادت!',
          'الله عليك يا فنان! عدّيت منهم زي الصاروخ!',
          'نقلة عالمية! الجون بقى أقرب!',
          'حلوة أوي يا معلم! كمّل ولا تركل دلوقتي؟'
        ],
        highRisk: [
          'يا ساتر! الخطر عالي أوي.. قلبك جامد تكمّل؟',
          'المدافعين قربوا منك! تشوط دلوقتي ولا تغامر؟'
        ],
        maxDanger: [
          'الخطورة فلّ ٥/٥! اركل دلوقتي وهاتها في المقص!',
          'أعلى خطورة! شوط يا بطل الجون فاضي قدامك!'
        ],
        intercepted: [
          'يالهوي اتقطعت! معلش اللي جاية أحلى!',
          'المدافع خطفها! كان لازم تشوط بدري شوية!',
          'خسارة! ركّز في الهجمة الجاية يا كابتن!'
        ],
        goal: [
          'جوووون! الله أكبر عليك يا نجم الماتش!',
          'في المقص يا معلم! الجمهور اتجنن في المدرجات!',
          'تسديدة صاروخية! هو ده الكلام يا بطل!'
        ],
        miss: [
          'آآآه ع العارضة! كانت قريبة أوي!',
          'الحارس طلعها بأعجوبة! متيأسش يا بطل!',
          'راحت جنب القائم بشعرة! الهجمة الجاية جون!'
        ],
        win: [
          'كسبنا الماتش يا بطل! شرّفت فريق محمد!',
          'فوز مستحق! أداء عالمي وتكتيك عالي أوي!'
        ],
        draw: [
          'تعادل بطعم الفوز! يلا ماتش تاني ونكسبهم!',
          'قربنا أوي! الماتش الجاي هنخلص عليهم!'
        ],
        loss: [
          'معلش يا كابتن، الكورة مكسب وخسارة.. نردّها في الماتش الجاي!',
          'ولا يهمك! عرفت طريقتهم، يلا ماتش تاني!'
        ]
      };

      function pick(arr) {
        return arr[Math.floor(Math.random() * arr.length)];
      }

      /* =====================================================================
         3. GAME STATE & EXACT RULES
         ===================================================================== */
      const BASE_RISK = [15, 25, 35, 45, 55]; // Danger 0->1, 1->2, 2->3, 3->4, 4->5
      const TOTAL_ATTACKS = 3;
      const MAX_DANGER = 5;

      const state = {
        screen: 'title', // 'title' | 'playing' | 'gameover'
        matchNumber: 1,
        score: 0,
        opponentScore: 1,
        attackIndex: 0, // 0, 1, 2
        attackResults: [null, null, null], // 'goal' | 'miss' | 'intercept'
        danger: 0, // 0..5
        stars: 0,
        animBusy: false,
        pendingNextAttackTimer: 0,
        pendingNextAction: null
      };

      function getRiskPercent() {
        if (state.danger >= MAX_DANGER) return 0;
        const base = BASE_RISK[state.danger] || 55;
        const matchBonus = (state.matchNumber - 1) * 5;
        return Math.min(85, base + matchBonus);
      }

      function getGoalChancePercent() {
        return 25 + state.danger * 15; // 25%, 40%, 55%, 70%, 85%, 100%
      }

      function getOpponentStartingGoals(matchNum) {
        // Match 1: 1 goal, Match 2: 1 goal, Match 3+: 2 goals max
        if (matchNum <= 2) return 1;
        return 2;
      }

      function formatOppLeadBanner(matchNum, oppGoals) {
        if (oppGoals === 1) return `⚠️ ماتش ${matchNum}: الخصم متقدم بهدف (1 - 0)`;
        if (oppGoals === 2) return `⚠️ ماتش ${matchNum}: الخصم متقدم بهدفين (2 - 0)`;
        return `⚠️ ماتش ${matchNum}: الخصم متقدم بـ ${oppGoals} أهداف (${oppGoals} - 0)`;
      }

      /* =====================================================================
         4. DOM REFERENCES
         ===================================================================== */
      const appEl = document.getElementById('app');
      const matchBadgeEl = document.getElementById('matchBadge');
      const muteBtn = document.getElementById('muteBtn');
      const playerScoreEl = document.getElementById('playerScoreEl');
      const oppScoreEl = document.getElementById('oppScoreEl');
      const attackLabelEl = document.getElementById('attackLabel');
      const attackPipsEl = document.getElementById('attackPips');
      const coachAvatarBox = document.getElementById('coachAvatarBox');
      const coachBrowsEl = document.getElementById('coachBrows');
      const coachMouthEl = document.getElementById('coachMouth');
      const coachTextEl = document.getElementById('coachText');
      const dangerValEl = document.getElementById('dangerVal');
      const dangerSegmentsEl = document.getElementById('dangerSegments');
      const riskValEl = document.getElementById('riskVal');
      const riskFillEl = document.getElementById('riskFill');
      const passBtn = document.getElementById('passBtn');
      const passSubLabel = document.getElementById('passSubLabel');
      const shootBtn = document.getElementById('shootBtn');
      const shootSubLabel = document.getElementById('shootSubLabel');
      const titleCard = document.getElementById('titleCard');
      const titleLeadBanner = document.getElementById('titleLeadBanner');
      const startBtn = document.getElementById('startBtn');
      const resultCard = document.getElementById('resultCard');
      const resultTitle = document.getElementById('resultTitle');
      const resPlayerScore = document.getElementById('resPlayerScore');
      const resOppScore = document.getElementById('resOppScore');
      const starsRow = document.getElementById('starsRow');
      const starsCaption = document.getElementById('starsCaption');
      const attackSummaryEl = document.getElementById('attackSummary');
      const resultQuote = document.getElementById('resultQuote');
      const nextMatchBtn = document.getElementById('nextMatchBtn');
      const resetRunBtn = document.getElementById('resetRunBtn');
      const shotCalloutEl = document.getElementById('shotCallout');
      const shotCalloutMainEl = document.getElementById('shotCalloutMain');
      const shotCalloutSubEl = document.getElementById('shotCalloutSub');

      /* =====================================================================
         5. COACH MOHAMED EXPRESSIONS & UI SYNC
         ===================================================================== */
      function setCoachMood(mood, text) {
        if (text) coachTextEl.textContent = text;
        coachAvatarBox.classList.remove('bounce');
        void coachAvatarBox.offsetWidth;
        coachAvatarBox.classList.add('bounce');

        if (mood === 'goal' || mood === 'win') {
          coachBrowsEl.innerHTML =
            '<path d="M28 23 Q33 20 36 23" fill="none" stroke="#1c1917" stroke-width="2.4" stroke-linecap="round"/>' +
            '<path d="M44 23 Q47 20 52 23" fill="none" stroke="#1c1917" stroke-width="2.4" stroke-linecap="round"/>';
          coachMouthEl.innerHTML =
            '<path d="M32 39 Q40 49 48 39 Z" fill="#991b1b" stroke="#451a03" stroke-width="1.6"/>' +
            '<path d="M34 40 L46 40" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round"/>';
        } else if (mood === 'worried') {
          coachBrowsEl.innerHTML =
            '<path d="M29 26 Q33 23 36 24" fill="none" stroke="#1c1917" stroke-width="2.4" stroke-linecap="round"/>' +
            '<path d="M44 24 Q47 23 51 26" fill="none" stroke="#1c1917" stroke-width="2.4" stroke-linecap="round"/>';
          coachMouthEl.innerHTML =
            '<ellipse cx="40" cy="42" rx="4.5" ry="3.5" fill="#7c2d12"/>';
        } else if (mood === 'oops' || mood === 'loss') {
          coachBrowsEl.innerHTML =
            '<path d="M29 23 L36 26" fill="none" stroke="#1c1917" stroke-width="2.4" stroke-linecap="round"/>' +
            '<path d="M51 23 L44 26" fill="none" stroke="#1c1917" stroke-width="2.4" stroke-linecap="round"/>';
          coachMouthEl.innerHTML =
            '<path d="M33 44 Q40 38 47 44" fill="none" stroke="#7c2d12" stroke-width="2.6" stroke-linecap="round"/>';
        } else {
          // idle / excited
          coachBrowsEl.innerHTML =
            '<path d="M29 25 Q33 22.5 36 25" fill="none" stroke="#1c1917" stroke-width="2.4" stroke-linecap="round"/>' +
            '<path d="M44 25 Q47 22.5 51 25" fill="none" stroke="#1c1917" stroke-width="2.4" stroke-linecap="round"/>';
          coachMouthEl.innerHTML =
            '<path d="M33 40 Q40 46 47 40" fill="none" stroke="#7c2d12" stroke-width="2.6" stroke-linecap="round"/>';
        }
      }

      function triggerShake(big) {
        appEl.classList.remove('shake-sm', 'shake-lg');
        void appEl.offsetWidth;
        appEl.classList.add(big ? 'shake-lg' : 'shake-sm');
      }

      function syncUI() {
        matchBadgeEl.textContent = `ماتش ${state.matchNumber}`;
        playerScoreEl.textContent = String(state.score);
        oppScoreEl.textContent = String(state.opponentScore);
        if (titleLeadBanner) {
          titleLeadBanner.textContent = formatOppLeadBanner(state.matchNumber, state.opponentScore);
        }

        const dispAttack = Math.min(state.attackIndex + 1, TOTAL_ATTACKS);
        attackLabelEl.textContent = `الهجمة ${dispAttack}/${TOTAL_ATTACKS}`;

        // Update attack pips
        const pips = attackPipsEl.querySelectorAll('.pip');
        pips.forEach((pip, i) => {
          pip.className = 'pip';
          const res = state.attackResults[i];
          if (res === 'goal') {
            pip.classList.add('goal');
            pip.textContent = '✓';
          } else if (res === 'miss' || res === 'intercept') {
            pip.classList.add('miss');
            pip.textContent = '✕';
          } else if (i === state.attackIndex && state.screen === 'playing') {
            pip.classList.add('current');
            pip.textContent = '⚽';
          } else {
            pip.textContent = '⚽';
          }
        });

        // Danger meter
        dangerValEl.textContent = `${state.danger} / ${MAX_DANGER}`;
        const segs = dangerSegmentsEl.querySelectorAll('.seg');
        segs.forEach((seg, i) => {
          seg.className = 'seg';
          if (i < state.danger) {
            seg.classList.add(`on-${state.danger}`);
          }
        });

        // Risk meter
        const risk = getRiskPercent();
        const goalChance = getGoalChancePercent();
        if (state.danger >= MAX_DANGER) {
          riskValEl.textContent = 'أقصى خطورة!';
          riskValEl.className = 'meter-val danger-val';
          riskFillEl.style.width = '100%';
          riskFillEl.className = 'risk-fill mid';
        } else {
          riskValEl.textContent = `${risk}%`;
          riskValEl.className = 'meter-val ' + (risk <= 25 ? 'risk-low' : risk <= 45 ? 'risk-mid' : 'risk-high');
          riskFillEl.style.width = `${Math.min(100, risk)}%`;
          riskFillEl.className = 'risk-fill ' + (risk <= 25 ? '' : risk <= 45 ? 'mid' : 'high');
        }

        // Action buttons
        const controlsActive = state.screen === 'playing' && !state.animBusy;
        passBtn.disabled = !controlsActive || state.danger >= MAX_DANGER;
        shootBtn.disabled = !controlsActive;

        if (state.danger >= MAX_DANGER) {
          passSubLabel.textContent = 'وصلت للحد الأقصى! اركل الآن';
          shootBtn.classList.add('max-ready');
        } else {
          passSubLabel.textContent = `خطر القطع: ${risk}% • +1 خطورة`;
          shootBtn.classList.remove('max-ready');
        }
        shootSubLabel.textContent = `نسبة الجون: ${goalChance}%`;

        // Modal visibility & layout mode
        const prevScreen = appEl.dataset.screen;
        appEl.dataset.screen = state.screen;
        titleCard.classList.toggle('visible', state.screen === 'title');
        resultCard.classList.toggle('visible', state.screen === 'gameover');
        if (prevScreen !== state.screen && typeof resizeCanvas === 'function') {
          resizeCanvas();
          renderPitch();
        }
      }

      /* =====================================================================
         6. 2D CANVAS PITCH RENDERER & ANIMATION ENGINE
         ===================================================================== */
      const canvas = document.getElementById('pitchCanvas');
      const ctx = canvas.getContext('2d');
      let cw = 640;
      let ch = 320;
      let dpr = 1;

      const anim = {
        time: 0,
        // Striker normalized position (x: 0.15..0.78 left-to-right toward goal on right)
        strikerX: 0.22,
        strikerY: 0.54,
        strikerTargetX: 0.22,
        strikerTargetY: 0.54,
        // Ball state
        ballX: 0.24,
        ballY: 0.55,
        ballZ: 0,
        ballSpin: 0,
        ballTrail: [],
        // Active action tween
        action: null, // { type: 'pass'|'intercept'|'goal'|'miss', t, dur, sx, sy, ex, ey, peakZ }
        // Keeper position
        keeperY: 0.5,
        keeperDive: 0,
        // Defender lunge
        defLunge: 0,
        // Net ripple
        netRipple: 0,
        // Floating banner text on canvas
        callout: null, // { text, color, t, dur }
        // Big center-pitch DOM shot callout
        shotBanner: null, // { type, main, sub, t, dur }
        // Flying star particles
        particles: []
      };

      function resizeCanvas() {
        const rect = canvas.parentElement.getBoundingClientRect();
        dpr = Math.min(window.devicePixelRatio || 1, 2);
        cw = Math.max(200, Math.floor(rect.width));
        ch = Math.max(140, Math.floor(rect.height));
        canvas.width = Math.floor(cw * dpr);
        canvas.height = Math.floor(ch * dpr);
      }

      window.addEventListener('resize', resizeCanvas);
      resizeCanvas();

      function dangerToStrikerX(d) {
        // Moves striker closer to the goal (on the right) as danger rises 0..5
        return 0.22 + d * 0.105; // 0.22 -> 0.745
      }

      function spawnStars(nx, ny, count, goldMode) {
        for (let i = 0; i < count; i++) {
          const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.5;
          const speed = 0.22 + Math.random() * 0.55;
          anim.particles.push({
            x: nx,
            y: ny,
            vx: Math.cos(ang) * speed,
            vy: Math.sin(ang) * speed - 0.15,
            size: 6 + Math.random() * 8,
            rot: Math.random() * Math.PI * 2,
            vrot: (Math.random() - 0.5) * 9,
            life: 0,
            maxLife: 0.65 + Math.random() * 0.45,
            color: goldMode
              ? (i % 3 === 0 ? '#ffffff' : i % 3 === 1 ? '#fbbf24' : '#34d399')
              : '#fca5a5',
            isStar: goldMode || i % 2 === 0
          });
        }
      }

      function showCallout(text, color) {
        anim.callout = { text, color, t: 0, dur: 1.05 };
      }

      function showShotCallout(type, mainText, subText, dur) {
        anim.shotBanner = { type, main: mainText, sub: subText || '', t: 0, dur: dur || 1.35 };
        if (!shotCalloutEl) return;
        shotCalloutMainEl.textContent = mainText;
        shotCalloutSubEl.textContent = subText || '';
        shotCalloutEl.className = `shot-callout ${type}`;
        void shotCalloutEl.offsetWidth;
        shotCalloutEl.classList.add('visible');
      }

      function hideShotCallout() {
        anim.shotBanner = null;
        if (shotCalloutEl) {
          shotCalloutEl.className = 'shot-callout';
        }
      }

      function resetAttackVisuals() {
        anim.strikerTargetX = dangerToStrikerX(state.danger);
        anim.strikerTargetY = 0.52;
        anim.strikerX = anim.strikerTargetX;
        anim.strikerY = anim.strikerTargetY;
        anim.ballX = anim.strikerX + 0.03;
        anim.ballY = anim.strikerY + 0.03;
        anim.ballZ = 0;
        anim.ballTrail = [];
        anim.action = null;
        anim.keeperDive = 0;
        anim.defLunge = 0;
      }

      function updateSim(dt) {
        const clampedDt = Math.min(dt, 0.05);
        anim.time += clampedDt;

        // Pending transition timer (deterministic with sim())
        if (state.pendingNextAttackTimer > 0) {
          state.pendingNextAttackTimer -= clampedDt;
          if (state.pendingNextAttackTimer <= 0) {
            state.pendingNextAttackTimer = 0;
            const fn = state.pendingNextAction;
            state.pendingNextAction = null;
            if (fn) fn();
          }
        }

        // Smooth striker movement
        anim.strikerX += (anim.strikerTargetX - anim.strikerX) * Math.min(1, clampedDt * 8);
        anim.strikerY += (anim.strikerTargetY - anim.strikerY) * Math.min(1, clampedDt * 8);

        // Keeper idle pacing or diving
        if (anim.action && (anim.action.type === 'goal' || anim.action.type === 'miss')) {
          const p = Math.min(1, anim.action.t / anim.action.dur);
          anim.keeperDive = Math.sin(p * Math.PI) * (anim.action.type === 'goal' ? 1 : -0.85);
          anim.keeperY = 0.5 + anim.keeperDive * 0.14;
        } else {
          anim.keeperDive *= Math.max(0, 1 - clampedDt * 6);
          anim.keeperY = 0.5 + Math.sin(anim.time * 2.6) * 0.08;
        }

        // Net ripple decay
        if (anim.netRipple > 0) {
          anim.netRipple = Math.max(0, anim.netRipple - clampedDt * 2.2);
        }

        // Active ball animation
        if (anim.action) {
          const a = anim.action;
          a.t += clampedDt;
          const p = Math.min(1, a.t / a.dur);
          const ease = 1 - Math.pow(1 - p, 2);

          anim.ballX = a.sx + (a.ex - a.sx) * ease;
          anim.ballY = a.sy + (a.ey - a.sy) * ease;
          anim.ballZ = Math.sin(p * Math.PI) * (a.peakZ || 18);
          anim.ballSpin += clampedDt * 18;

          anim.ballTrail.push({ x: anim.ballX, y: anim.ballY, z: anim.ballZ, alpha: 1 });
          if (anim.ballTrail.length > 14) anim.ballTrail.shift();

          if (a.type === 'intercept') {
            anim.defLunge = Math.sin(p * Math.PI);
          }

          if (p >= 1) {
            const onDone = a.onDone;
            anim.action = null;
            anim.defLunge = 0;
            if (onDone) onDone();
          }
        } else {
          // Idle ball bob next to striker
          anim.ballX += (anim.strikerX + 0.032 - anim.ballX) * Math.min(1, clampedDt * 10);
          anim.ballY += (anim.strikerY + 0.03 - anim.ballY) * Math.min(1, clampedDt * 10);
          anim.ballZ = Math.abs(Math.sin(anim.time * 3.5)) * 4;
          anim.ballSpin += clampedDt * 2;
        }

        // Fade ball trail
        for (let i = anim.ballTrail.length - 1; i >= 0; i--) {
          anim.ballTrail[i].alpha -= clampedDt * 3.2;
          if (anim.ballTrail[i].alpha <= 0) anim.ballTrail.splice(i, 1);
        }

        // Update star particles
        for (let i = anim.particles.length - 1; i >= 0; i--) {
          const pt = anim.particles[i];
          pt.life += clampedDt;
          pt.x += pt.vx * clampedDt;
          pt.y += pt.vy * clampedDt;
          pt.vy += 0.55 * clampedDt;
          pt.rot += pt.vrot * clampedDt;
          if (pt.life >= pt.maxLife) anim.particles.splice(i, 1);
        }

        // Update callout
        if (anim.callout) {
          anim.callout.t += clampedDt;
          if (anim.callout.t >= anim.callout.dur) anim.callout = null;
        }

        // Update big center-pitch shot callout
        if (anim.shotBanner) {
          anim.shotBanner.t += clampedDt;
          if (anim.shotBanner.t >= anim.shotBanner.dur) hideShotCallout();
        }
      }

      function drawStarShape(x, y, spikes, outerR, innerR, rot, color, alpha) {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(rot);
        ctx.globalAlpha = Math.max(0, alpha);
        ctx.beginPath();
        for (let i = 0; i < spikes * 2; i++) {
          const r = i % 2 === 0 ? outerR : innerR;
          const a = (i * Math.PI) / spikes;
          if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
          else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        ctx.closePath();
        ctx.fillStyle = color;
        ctx.fill();
        ctx.restore();
      }

      function drawPlayerSprite(nx, ny, kitMain, kitAccent, isStriker, scale) {
        const x = nx * cw;
        const y = ny * ch;
        const s = Math.min(cw, ch) * 0.072 * (scale || 1);
        const bob = Math.sin(anim.time * (isStriker ? 6 : 4) + nx * 12) * s * 0.08;

        ctx.save();
        ctx.translate(x, y);

        // Ground shadow
        ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
        ctx.beginPath();
        ctx.ellipse(0, s * 0.72, s * 0.58, s * 0.22, 0, 0, Math.PI * 2);
        ctx.fill();

        // Highlight ring under striker
        if (isStriker) {
          ctx.strokeStyle = 'rgba(251, 191, 36, 0.85)';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.ellipse(0, s * 0.72, s * 0.72, s * 0.28, 0, 0, Math.PI * 2);
          ctx.stroke();
        }

        ctx.translate(0, bob);

        // Legs
        ctx.strokeStyle = '#1e293b';
        ctx.lineWidth = Math.max(2.5, s * 0.18);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-s * 0.18, s * 0.28);
        ctx.lineTo(-s * 0.22, s * 0.66);
        ctx.moveTo(s * 0.18, s * 0.28);
        ctx.lineTo(s * 0.24, s * 0.66);
        ctx.stroke();

        // Jersey torso
        ctx.fillStyle = kitMain;
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.roundRect(-s * 0.36, -s * 0.26, s * 0.72, s * 0.62, s * 0.18);
        ctx.fill();
        ctx.stroke();

        // Jersey stripe
        ctx.fillStyle = kitAccent;
        ctx.fillRect(-s * 0.1, -s * 0.24, s * 0.2, s * 0.58);

        // Head
        ctx.fillStyle = '#e2a778';
        ctx.beginPath();
        ctx.arc(0, -s * 0.52, s * 0.32, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Hair cap
        ctx.fillStyle = '#1c1917';
        ctx.beginPath();
        ctx.arc(0, -s * 0.58, s * 0.31, Math.PI, Math.PI * 2);
        ctx.fill();

        ctx.restore();
      }

      function renderPitch() {
        ctx.save();
        ctx.scale(dpr, dpr);

        // 1. Striped Dark Green Grass
        const stripes = 10;
        const stripeW = cw / stripes;
        for (let i = 0; i < stripes; i++) {
          ctx.fillStyle = i % 2 === 0 ? '#14532d' : '#186336';
          ctx.fillRect(i * stripeW, 0, stripeW + 1, ch);
        }

        // Subtle stadium floodlight vignette
        const lightGrad = ctx.createRadialGradient(cw * 0.78, ch * 0.2, 10, cw * 0.7, ch * 0.5, cw * 0.75);
        lightGrad.addColorStop(0, 'rgba(254, 240, 138, 0.12)');
        lightGrad.addColorStop(1, 'rgba(0, 0, 0, 0.22)');
        ctx.fillStyle = lightGrad;
        ctx.fillRect(0, 0, cw, ch);

        // 2. Crisp White Pitch Markings
        const padX = Math.max(14, cw * 0.035);
        const padY = Math.max(12, ch * 0.06);
        const pitchW = cw - padX * 2;
        const pitchH = ch - padY * 2;

        ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
        ctx.lineWidth = 2.5;
        ctx.strokeRect(padX, padY, pitchW, pitchH);

        // Left half-line / center circle arc
        ctx.beginPath();
        ctx.arc(padX, ch * 0.5, Math.min(pitchW, pitchH) * 0.22, -Math.PI * 0.5, Math.PI * 0.5);
        ctx.stroke();

        // Right Penalty Box
        const boxW = pitchW * 0.28;
        const boxH = pitchH * 0.66;
        const boxX = padX + pitchW - boxW;
        const boxY = (ch - boxH) * 0.5;
        ctx.strokeRect(boxX, boxY, boxW, boxH);

        // 6-Yard Goal Box
        const sixW = pitchW * 0.1;
        const sixH = pitchH * 0.36;
        ctx.strokeRect(padX + pitchW - sixW, (ch - sixH) * 0.5, sixW, sixH);

        // Penalty arc
        ctx.beginPath();
        ctx.arc(boxX, ch * 0.5, pitchH * 0.16, Math.PI * 0.62, Math.PI * 1.38);
        ctx.stroke();

        // Penalty spot
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(padX + pitchW - boxW * 0.62, ch * 0.5, 3.5, 0, Math.PI * 2);
        ctx.fill();

        // 3. Danger Zone Progress Glow on Pitch
        if (state.danger > 0) {
          const glowX = anim.strikerX * cw;
          const glowR = Math.min(cw, ch) * (0.14 + state.danger * 0.02);
          const dg = ctx.createRadialGradient(glowX, anim.strikerY * ch, 4, glowX, anim.strikerY * ch, glowR);
          dg.addColorStop(0, `rgba(251, 191, 36, ${0.14 + state.danger * 0.04})`);
          dg.addColorStop(1, 'rgba(251, 191, 36, 0)');
          ctx.fillStyle = dg;
          ctx.fillRect(0, 0, cw, ch);
        }

        // 4. Goal Frame & Animated Net (Right Side)
        const goalH = pitchH * 0.34;
        const goalTop = (ch - goalH) * 0.5;
        const goalLineX = padX + pitchW;
        const goalDepth = Math.max(12, padX * 0.72);
        const ripple = Math.sin(anim.time * 28) * anim.netRipple * 7;

        // Net fill
        ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
        ctx.beginPath();
        ctx.moveTo(goalLineX, goalTop);
        ctx.quadraticCurveTo(goalLineX + goalDepth + ripple, ch * 0.5, goalLineX + goalDepth, goalTop + goalH);
        ctx.lineTo(goalLineX, goalTop + goalH);
        ctx.closePath();
        ctx.fill();

        // Net mesh lines
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
        ctx.lineWidth = 1;
        for (let i = 1; i <= 5; i++) {
          const gy = goalTop + (goalH * i) / 6;
          ctx.beginPath();
          ctx.moveTo(goalLineX, gy);
          ctx.lineTo(goalLineX + goalDepth + ripple * 0.5, gy);
          ctx.stroke();
        }
        // Goal posts
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 4.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(goalLineX, goalTop);
        ctx.lineTo(goalLineX + goalDepth * 0.85, goalTop);
        ctx.moveTo(goalLineX, goalTop + goalH);
        ctx.lineTo(goalLineX + goalDepth * 0.85, goalTop + goalH);
        ctx.stroke();

        // 5. Supporting Teammates (Mohamed's Team - Gold/Emerald)
        const mate1X = Math.max(0.14, anim.strikerX - 0.1);
        const mate2X = Math.min(0.76, anim.strikerX + 0.08);
        drawPlayerSprite(mate1X, 0.25, '#fbbf24', '#065f46', false, 0.88);
        drawPlayerSprite(mate2X, 0.79, '#fbbf24', '#065f46', false, 0.88);

        // 6. Opponent Defenders (Crimson/White) closing in as risk rises
        const riskFactor = Math.min(1, getRiskPercent() / 70);
        const def1X = Math.min(0.84, anim.strikerX + 0.15 - riskFactor * 0.055 - anim.defLunge * 0.08);
        const def1Y = 0.42 + anim.defLunge * 0.08;
        const def2X = Math.min(0.84, anim.strikerX + 0.13 - riskFactor * 0.045);
        const def2Y = 0.67;
        drawPlayerSprite(def1X, def1Y, '#dc2626', '#ffffff', false, 0.94);
        drawPlayerSprite(def2X, def2Y, '#dc2626', '#ffffff', false, 0.94);

        // 7. Goalkeeper (Blue/Black)
        drawPlayerSprite(0.915, anim.keeperY, '#2563eb', '#1e293b', false, 0.96);

        // 8. Your Striker (Bright Gold & White)
        drawPlayerSprite(anim.strikerX, anim.strikerY, '#f59e0b', '#ffffff', true, 1.08);

        // 9. Ball Trail
        for (let i = 0; i < anim.ballTrail.length; i++) {
          const tr = anim.ballTrail[i];
          const bx = tr.x * cw;
          const by = tr.y * ch - tr.z;
          ctx.fillStyle = state.danger >= 3
            ? `rgba(251, 191, 36, ${tr.alpha * 0.55})`
            : `rgba(255, 255, 255, ${tr.alpha * 0.4})`;
          ctx.beginPath();
          ctx.arc(bx, by, 4 + (i / anim.ballTrail.length) * 5, 0, Math.PI * 2);
          ctx.fill();
        }

        // 10. Football
        const bx = anim.ballX * cw;
        const by = anim.ballY * ch;
        const ballR = Math.max(7, Math.min(cw, ch) * 0.032);

        // Ball shadow
        ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
        ctx.beginPath();
        ctx.ellipse(bx, by + ballR * 0.7, ballR * 0.9, ballR * 0.38, 0, 0, Math.PI * 2);
        ctx.fill();

        // Ball body
        ctx.save();
        ctx.translate(bx, by - anim.ballZ);
        ctx.rotate(anim.ballSpin);
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(0, 0, ballR, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Pentagon patches
        ctx.fillStyle = '#1e293b';
        ctx.beginPath();
        ctx.arc(0, 0, ballR * 0.34, 0, Math.PI * 2);
        ctx.fill();
        for (let k = 0; k < 5; k++) {
          const ang = (k * Math.PI * 2) / 5;
          ctx.beginPath();
          ctx.arc(Math.cos(ang) * ballR * 0.78, Math.sin(ang) * ballR * 0.78, ballR * 0.2, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();

        // 11. Flying Star Particles
        for (let i = 0; i < anim.particles.length; i++) {
          const pt = anim.particles[i];
          const alpha = 1 - pt.life / pt.maxLife;
          if (pt.isStar) {
            drawStarShape(pt.x * cw, pt.y * ch, 5, pt.size, pt.size * 0.45, pt.rot, pt.color, alpha);
          } else {
            ctx.fillStyle = pt.color;
            ctx.globalAlpha = Math.max(0, alpha);
            ctx.beginPath();
            ctx.arc(pt.x * cw, pt.y * ch, pt.size * 0.4, 0, Math.PI * 2);
            ctx.fill();
            ctx.globalAlpha = 1;
          }
        }

        // 12. Floating Comic Callout Banner on Pitch
        if (anim.callout) {
          const c = anim.callout;
          const p = Math.min(1, c.t / c.dur);
          const scale = p < 0.18 ? 0.6 + (p / 0.18) * 0.52 : p < 0.32 ? 1.12 - ((p - 0.18) / 0.14) * 0.12 : 1;
          const alpha = p > 0.75 ? 1 - (p - 0.75) / 0.25 : 1;

          ctx.save();
          ctx.translate(cw * 0.5, ch * 0.28 - p * 14);
          ctx.scale(scale, scale);
          ctx.globalAlpha = Math.max(0, alpha);
          ctx.font = `900 ${Math.max(24, Math.min(42, cw * 0.068))}px ${getComputedStyle(document.body).fontFamily}`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.lineWidth = 6;
          ctx.strokeStyle = '#052e16';
          ctx.strokeText(c.text, 0, 0);
          ctx.fillStyle = c.color;
          ctx.fillText(c.text, 0, 0);
          ctx.restore();
        }

        ctx.restore();
      }

      /* =====================================================================
         7. CORE GAMEPLAY FLOW
         ===================================================================== */
      function startMatch(matchNumber) {
        sound.unlock();
        sound.playWhistle();
        hideShotCallout();
        state.screen = 'playing';
        state.matchNumber = matchNumber;
        state.score = 0;
        state.opponentScore = getOpponentStartingGoals(matchNumber);
        state.attackIndex = 0;
        state.attackResults = [null, null, null];
        state.danger = 0;
        state.stars = 0;
        state.animBusy = false;
        state.pendingNextAttackTimer = 0;
        state.pendingNextAction = null;

        resetAttackVisuals();
        const extraRiskNote = matchNumber > 1 ? ` (الخصم أشرس +${(matchNumber - 1) * 5}% خطر!)` : '';
        setCoachMood('idle', pick(LINES.matchStart) + extraRiskNote);
        syncUI();
      }

      function advanceAttackOrFinish() {
        hideShotCallout();
        state.attackIndex++;
        if (state.attackIndex >= TOTAL_ATTACKS) {
          finishMatch();
          return;
        }
        state.danger = 0;
        state.animBusy = false;
        resetAttackVisuals();
        if (state.attackIndex === TOTAL_ATTACKS - 1) {
          setCoachMood('worried', pick(LINES.lastAttack));
        } else {
          setCoachMood('idle', pick(LINES.nextAttack));
        }
        syncUI();
      }

      function finishMatch() {
        hideShotCallout();
        state.screen = 'gameover';
        state.animBusy = false;

        const won = state.score > state.opponentScore;
        const draw = state.score === state.opponentScore;

        if (won) {
          state.stars = state.matchNumber === 1 ? 3 : state.matchNumber === 2 ? 2 : 1;
          resultTitle.textContent = 'كسبت الماتش! 🏆';
          resultTitle.style.color = '#fbbf24';
          starsCaption.textContent =
            state.stars === 3
              ? '٣ نجوم! كسبت من أول ماتش يا بطل!'
              : state.stars === 2
              ? 'نجمتين! كسبت في الماتش التاني!'
              : 'نجمة! كسبت الماتش بإصرارك!';
          const q = pick(LINES.win);
          resultQuote.textContent = `محمد: «${q}»`;
          setCoachMood('win', q);
          spawnStars(0.5, 0.45, 28, true);
        } else if (draw) {
          state.stars = 0;
          resultTitle.textContent = 'تعادل! 🤝';
          resultTitle.style.color = '#fde047';
          starsCaption.textContent = 'مفيش نجوم المرة دي';
          const q = pick(LINES.draw);
          resultQuote.textContent = `محمد: «${q}»`;
          setCoachMood('idle', q);
        } else {
          state.stars = 0;
          resultTitle.textContent = 'خسرت الماتش 😅';
          resultTitle.style.color = '#fca5a5';
          starsCaption.textContent = 'مفيش نجوم المرة دي';
          const q = pick(LINES.loss);
          resultQuote.textContent = `محمد: «${q}»`;
          setCoachMood('loss', q);
        }

        sound.playMatchEnd(won);

        resPlayerScore.textContent = String(state.score);
        resOppScore.textContent = String(state.opponentScore);

        if (state.stars > 0) {
          starsRow.style.display = 'flex';
          const starEls = starsRow.querySelectorAll('.star-icon');
          starEls.forEach((el, idx) => {
            el.classList.toggle('lit', idx < state.stars);
          });
        } else {
          starsRow.style.display = 'none';
        }

        // Build per-attack summary chips
        attackSummaryEl.innerHTML = '';
        state.attackResults.forEach((res, idx) => {
          const chip = document.createElement('span');
          chip.className = 'summary-chip ' + (res === 'goal' ? 'goal' : 'miss');
          const label = res === 'goal' ? 'جون ⚽' : res === 'intercept' ? 'اتقطعت ❌' : 'ضاعت 🥅';
          chip.textContent = `هجمة ${idx + 1}: ${label}`;
          attackSummaryEl.appendChild(chip);
        });

        syncUI();
      }

      function handlePass() {
        if (state.screen !== 'playing' || state.animBusy || state.danger >= MAX_DANGER) return;
        sound.unlock();
        sound.playTap();
        state.animBusy = true;
        syncUI();

        const risk = getRiskPercent();
        const intercepted = Math.random() * 100 < risk;

        if (!intercepted) {
          const nextDanger = Math.min(MAX_DANGER, state.danger + 1);
          const nextX = dangerToStrikerX(nextDanger);
          const nextY = 0.44 + (nextDanger % 2) * 0.16;

          sound.playPassSuccess(nextDanger);
          if (navigator.vibrate) navigator.vibrate(14);

          anim.action = {
            type: 'pass',
            t: 0,
            dur: 0.36,
            sx: anim.ballX,
            sy: anim.ballY,
            ex: nextX + 0.03,
            ey: nextY + 0.02,
            peakZ: 14,
            onDone: () => {
              state.danger = nextDanger;
              state.animBusy = false;
              spawnStars(nextX, nextY, 8, true);
              showCallout('+1 خطورة! 🔥', '#fbbf24');

              if (state.danger >= MAX_DANGER) {
                setCoachMood('goal', pick(LINES.maxDanger));
              } else if (getRiskPercent() >= 45) {
                setCoachMood('worried', pick(LINES.highRisk));
              } else {
                setCoachMood('idle', pick(LINES.passSuccess));
              }
              syncUI();
            }
          };
          anim.strikerTargetX = nextX;
          anim.strikerTargetY = nextY;
        } else {
          // Intercepted!
          sound.playIntercept();
          triggerShake(false);
          if (navigator.vibrate) navigator.vibrate([25, 30, 25]);

          anim.action = {
            type: 'intercept',
            t: 0,
            dur: 0.42,
            sx: anim.ballX,
            sy: anim.ballY,
            ex: Math.min(0.84, anim.strikerX + 0.1),
            ey: 0.46,
            peakZ: 10,
            onDone: () => {
              state.attackResults[state.attackIndex] = 'intercept';
              spawnStars(anim.ballX, anim.ballY, 10, false);
              showShotCallout('intercept', 'اتقطعت! ❌', 'المدافع خطف الكورة!', 1.0);
              setCoachMood('oops', pick(LINES.intercepted));
              syncUI();
              state.pendingNextAttackTimer = 1.05;
              state.pendingNextAction = advanceAttackOrFinish;
            }
          };
        }
      }

      function handleShoot() {
        if (state.screen !== 'playing' || state.animBusy) return;
        sound.unlock();
        sound.playShootKick();
        state.animBusy = true;
        syncUI();

        const goalChance = getGoalChancePercent();
        const isGoal = Math.random() * 100 < goalChance;
        const isPowerShot = state.danger >= 3;

        if (isGoal) {
          anim.action = {
            type: 'goal',
            t: 0,
            dur: 0.44,
            sx: anim.ballX,
            sy: anim.ballY,
            ex: 0.96,
            ey: 0.42 + Math.random() * 0.16,
            peakZ: isPowerShot ? 28 : 18,
            onDone: () => {
              state.score++;
              state.attackResults[state.attackIndex] = 'goal';
              anim.netRipple = 1.0;
              sound.playGoal();
              triggerShake(true);
              if (navigator.vibrate) navigator.vibrate([30, 20, 45]);
              spawnStars(0.93, 0.5, isPowerShot ? 32 : 22, true);
              spawnStars(0.5, 0.5, isPowerShot ? 22 : 14, true);
              showShotCallout('goal', 'جووون! ⚽🔥', isPowerShot ? 'صاروخ في المقص!' : 'هدف عالمي!', 1.35);
              setCoachMood('goal', pick(LINES.goal));
              syncUI();
              state.pendingNextAttackTimer = 1.4;
              state.pendingNextAction = advanceAttackOrFinish;
            }
          };
        } else {
          // Missed / saved
          const missTop = Math.random() < 0.5;
          anim.action = {
            type: 'miss',
            t: 0,
            dur: 0.44,
            sx: anim.ballX,
            sy: anim.ballY,
            ex: 0.93,
            ey: missTop ? 0.25 : 0.76,
            peakZ: 22,
            onDone: () => {
              state.attackResults[state.attackIndex] = 'miss';
              sound.playMiss();
              triggerShake(false);
              if (navigator.vibrate) navigator.vibrate(25);
              spawnStars(0.92, missTop ? 0.28 : 0.72, 10, false);
              showShotCallout('miss', 'ضاعت! 😣', missTop ? 'راحت فوق العارضة!' : 'برّه القائم بشعرة!', 1.25);
              setCoachMood('oops', pick(LINES.miss));
              syncUI();
              state.pendingNextAttackTimer = 1.3;
              state.pendingNextAction = advanceAttackOrFinish;
            }
          };
        }
      }

      /* =====================================================================
         8. INPUT BINDINGS (Touch, Click, Keyboard, Gamepad)
         ===================================================================== */
      startBtn.addEventListener('click', () => startMatch(1));
      nextMatchBtn.addEventListener('click', () => startMatch(state.matchNumber + 1));
      resetRunBtn.addEventListener('click', () => startMatch(1));
      passBtn.addEventListener('click', handlePass);
      shootBtn.addEventListener('click', handleShoot);

      muteBtn.addEventListener('click', () => {
        sound.unlock();
        const isMuted = sound.toggleMute();
        muteBtn.textContent = isMuted ? '🔇' : '🔊';
      });

      window.addEventListener('keydown', (e) => {
        if (e.code === 'KeyM') {
          sound.unlock();
          muteBtn.textContent = sound.toggleMute() ? '🔇' : '🔊';
          return;
        }
        if (state.screen === 'title' && (e.code === 'Space' || e.code === 'Enter')) {
          e.preventDefault();
          startMatch(1);
        } else if (state.screen === 'gameover' && (e.code === 'Space' || e.code === 'Enter')) {
          e.preventDefault();
          startMatch(state.matchNumber + 1);
        } else if (state.screen === 'playing') {
          if (e.code === 'ArrowRight' || e.code === 'KeyD' || e.code === 'Digit1' || e.code === 'Space') {
            e.preventDefault();
            handlePass();
          } else if (e.code === 'ArrowLeft' || e.code === 'KeyA' || e.code === 'Digit2' || e.code === 'Enter') {
            e.preventDefault();
            handleShoot();
          }
        }
      });

      // Basic hardware gamepad polling
      let prevGpButtons = [false, false];
      function pollGamepad() {
        const pads = navigator.getGamepads ? navigator.getGamepads() : [];
        const pad = pads && pads[0];
        if (!pad) return;
        const aDown = !!(pad.buttons[0] && pad.buttons[0].pressed);
        const bDown = !!(pad.buttons[1] && pad.buttons[1].pressed);
        if (aDown && !prevGpButtons[0]) {
          if (state.screen === 'title') startMatch(1);
          else if (state.screen === 'gameover') startMatch(state.matchNumber + 1);
          else handlePass();
        }
        if (bDown && !prevGpButtons[1]) {
          if (state.screen === 'playing') handleShoot();
        }
        prevGpButtons = [aDown, bDown];
      }

      /* =====================================================================
         9. MAIN LOOP & WINDOW.GAME HANDLE
         ===================================================================== */
      let lastTs = 0;
      let paused = false;

      function frame(ts) {
        if (!lastTs) lastTs = ts;
        const dt = Math.min(0.05, Math.max(0, (ts - lastTs) / 1000));
        lastTs = ts;
        if (!paused) {
          pollGamepad();
          updateSim(dt);
          renderPitch();
        }
        requestAnimationFrame(frame);
      }
      requestAnimationFrame(frame);

      // Expose deterministic window.game API for automated verification
      window.game = {
        get state() {
          return {
            screen: state.screen,
            score: state.score,
            opponentScore: state.opponentScore,
            matchNumber: state.matchNumber,
            attackIndex: state.attackIndex,
            lives: Math.max(0, TOTAL_ATTACKS - state.attackIndex),
            danger: state.danger,
            riskPercent: getRiskPercent(),
            goalChancePercent: getGoalChancePercent(),
            stars: state.stars,
            animBusy: state.animBusy,
            muted: sound.muted,
            shotCallout: anim.shotBanner ? { type: anim.shotBanner.type, text: anim.shotBanner.main } : null,
            player: { x: anim.strikerX, y: anim.strikerY }
          };
        },
        sim(seconds) {
          const step = 1 / 60;
          let rem = Math.max(0, Number(seconds) || 0);
          while (rem > 0) {
            const dt = Math.min(step, rem);
            updateSim(dt);
            rem -= dt;
          }
          renderPitch();
        },
        pause() { paused = true; },
        resume() { paused = false; },
        startMatch(n) { startMatch(n || 1); },
        pass: handlePass,
        shoot: handleShoot
      };

      // Initial render
      syncUI();
      renderPitch();
    })();
  
