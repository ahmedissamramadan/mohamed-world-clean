<script>
    (() => {
      'use strict';

      // Arabic numeral formatter
      const AR_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
      function toAr(n) {
        return String(n).replace(/\d/g, d => AR_DIGITS[Number(d)]);
      }

      // Egyptian Arabic Commentary by Coach Mohamed
      const COMMENTS = {
        start: [
          'يلا يا بطل! الخصم متقدم بهدف، ركّز وورّينا اللعب!',
          'انزل الملعب بقلبك! ٣ هجمات كفاية نقلب بيهم النتيجة!'
        ],
        perfect: [
          'يا سلام عاللمسة! تمريرة دهب!',
          'أستاذ ورئيس قسم! كمّل يا بطل!',
          'الله عليك يا فنان! في المقص!',
          'عاش يا نجم! الدفاع اتفرّج عليها!',
          'يا جماله يا جماله! تمريرة عالمية!'
        ],
        acceptable: [
          'عدّت بس ركّز أكتر في اللي جاية!',
          'ماشي حالها، خلّي عينك عالأخضر!',
          'حلوة، بس المرة الجاية عايزينها في النص!'
        ],
        intercept: [
          'يا خسارة اتقطعت! ولا يهمك عوضها!',
          'الدفاع قراها! هدّي أعصابك في الهجمة الجاية!',
          'معلش يا بطل، ركّز ولسه الماتش في إيدينا!'
        ],
        shotPrompt: [
          'قدام الجون! دوس في الأخضر وهات الجون!',
          'لحظة الحسم يا هداف! شوطها في الشبكة!',
          'الجون مفتوحلك! ركّز ودوس في الأخضر!'
        ],
        goal: [
          'جوووون! الله عليك يا هداف!',
          'في الشبكة! ولّعت الملعب كله!',
          'جوووون عالمي! الجمهور كله بيهتفلك!'
        ],
        miss: [
          'آه يا خسارة ضاعت! الحارس طلعها!',
          'قريبة أوي! الجاية في الشبكة إن شاء الله!',
          'معلش يا نجم، ركّز في الهجمة الجاية!'
        ],
        rematch: [
          'ماتش جديد وصعوبة أعلى! ورّيهم إنك قدّها!',
          'الدفاع المرة دي أسرع، بس إنت أسرع يا بطل!'
        ]
      };

      function pick(arr) {
        return arr[Math.floor(Math.random() * arr.length)];
      }

      // ============================================================
      // WEB AUDIO ENGINE (100% Procedural, Zero External Assets)
      // ============================================================
      class SoundEngine {
        constructor() {
          this.ctx = null;
          this.masterGain = null;
          this.bgmGain = null;
          this.sfxGain = null;
          this.muted = false;
          this.bgmTimer = null;
          this.bgmStep = 0;
          this.bgmRunning = false;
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
            this.bgmGain.gain.value = 0.16;
            this.bgmGain.connect(this.masterGain);

            this.sfxGain = this.ctx.createGain();
            this.sfxGain.gain.value = 0.72;
            this.sfxGain.connect(this.masterGain);
          }
          if (this.ctx && this.ctx.state === 'suspended') {
            this.ctx.resume().catch(() => {});
          }
        }

        toggleMute() {
          this.muted = !this.muted;
          if (this.masterGain && this.ctx) {
            this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.85, this.ctx.currentTime, 0.02);
          }
          return this.muted;
        }

        startBgm() {
          this.unlock();
          if (!this.ctx || this.bgmRunning) return;
          this.bgmRunning = true;
          // Upbeat stadium-arcade Egyptian-inspired groove (~118 BPM, 16th/8th steps)
          const melody = [293.66, 0, 349.23, 392.0, 440.0, 0, 392.0, 349.23, 329.63, 0, 392.0, 440.0, 523.25, 0, 440.0, 392.0];
          const bass = [146.83, 0, 0, 146.83, 174.61, 0, 196.0, 0, 130.81, 0, 0, 130.81, 164.81, 0, 196.0, 0];
          const stepMs = 250; // ~120 BPM eighth notes

          const tick = () => {
            if (!this.bgmRunning || !this.ctx || this.ctx.state !== 'running') return;
            const now = this.ctx.currentTime;
            const idx = this.bgmStep % melody.length;

            // Darbuka-style light kick/dum on 0, 3, 6, 8, 11
            if (idx === 0 || idx === 3 || idx === 8 || idx === 11) {
              this._playDrum(now, 115, 0.14, 0.24);
            } else if (idx % 2 === 1) {
              // Crisp tak percussive tap
              this._playTick(now, 0.06);
            }

            // Bass pulse
            if (bass[idx] > 0) {
              this._playNote(now, bass[idx], 'triangle', 0.18, 0.28, this.bgmGain);
            }

            // Plucky lead
            if (melody[idx] > 0) {
              this._playNote(now, melody[idx], 'sine', 0.14, 0.16, this.bgmGain);
            }

            this.bgmStep++;
          };

          tick();
          this.bgmTimer = window.setInterval(tick, stepMs);
        }

        stopBgm() {
          this.bgmRunning = false;
          if (this.bgmTimer) {
            clearInterval(this.bgmTimer);
            this.bgmTimer = null;
          }
        }

        _playNote(time, freq, type, duration, vol, dest) {
          const osc = this.ctx.createOscillator();
          const g = this.ctx.createGain();
          osc.type = type;
          osc.frequency.setValueAtTime(freq, time);
          g.gain.setValueAtTime(0.001, time);
          g.gain.exponentialRampToValueAtTime(vol, time + 0.015);
          g.gain.exponentialRampToValueAtTime(0.001, time + duration);
          osc.connect(g);
          g.connect(dest);
          osc.start(time);
          osc.stop(time + duration + 0.02);
        }

        _playDrum(time, startFreq, dur, vol) {
          const osc = this.ctx.createOscillator();
          const g = this.ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(startFreq, time);
          osc.frequency.exponentialRampToValueAtTime(45, time + dur);
          g.gain.setValueAtTime(vol, time);
          g.gain.exponentialRampToValueAtTime(0.001, time + dur);
          osc.connect(g);
          g.connect(this.bgmGain);
          osc.start(time);
          osc.stop(time + dur + 0.02);
        }

        _playTick(time, vol) {
          const bufferSize = Math.floor(this.ctx.sampleRate * 0.03);
          const buf = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
          const data = buf.getChannelData(0);
          for (let i = 0; i < bufferSize; i++) {
            data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.25));
          }
          const src = this.ctx.createBufferSource();
          src.buffer = buf;
          const filter = this.ctx.createBiquadFilter();
          filter.type = 'highpass';
          filter.frequency.value = 1800;
          const g = this.ctx.createGain();
          g.gain.value = vol;
          src.connect(filter);
          filter.connect(g);
          g.connect(this.bgmGain);
          src.start(time);
        }

        playWhistle() {
          this.unlock();
          if (!this.ctx) return;
          const now = this.ctx.currentTime;
          [2650, 2820].forEach(f => {
            const osc = this.ctx.createOscillator();
            const g = this.ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(f, now);
            osc.frequency.linearRampToValueAtTime(f + 120, now + 0.12);
            osc.frequency.linearRampToValueAtTime(f - 40, now + 0.34);
            g.gain.setValueAtTime(0.001, now);
            g.gain.linearRampToValueAtTime(0.2, now + 0.03);
            g.gain.setValueAtTime(0.18, now + 0.28);
            g.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
            osc.connect(g);
            g.connect(this.sfxGain);
            osc.start(now);
            osc.stop(now + 0.4);
          });
        }

        playKick() {
          this.unlock();
          if (!this.ctx) return;
          const now = this.ctx.currentTime;
          const osc = this.ctx.createOscillator();
          const g = this.ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(170, now);
          osc.frequency.exponentialRampToValueAtTime(48, now + 0.11);
          g.gain.setValueAtTime(0.45, now);
          g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
          osc.connect(g);
          g.connect(this.sfxGain);
          osc.start(now);
          osc.stop(now + 0.14);
        }

        playPerfect() {
          this.playKick();
          if (!this.ctx) return;
          const now = this.ctx.currentTime;
          [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
            this._playNote(now + i * 0.045, freq, 'triangle', 0.24, 0.28, this.sfxGain);
          });
        }

        playAcceptable() {
          this.playKick();
          if (!this.ctx) return;
          const now = this.ctx.currentTime;
          this._playNote(now + 0.02, 440, 'sine', 0.14, 0.22, this.sfxGain);
          this._playNote(now + 0.09, 523.25, 'sine', 0.16, 0.2, this.sfxGain);
        }

        playFail() {
          this.unlock();
          if (!this.ctx) return;
          const now = this.ctx.currentTime;
          const osc = this.ctx.createOscillator();
          const g = this.ctx.createGain();
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(220, now);
          osc.frequency.exponentialRampToValueAtTime(95, now + 0.32);
          g.gain.setValueAtTime(0.24, now);
          g.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
          osc.connect(g);
          g.connect(this.sfxGain);
          osc.start(now);
          osc.stop(now + 0.36);
        }

        playGoal() {
          this.playKick();
          if (!this.ctx) return;
          const now = this.ctx.currentTime;
          // Fanfare chord
          [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
            this._playNote(now + i * 0.06, freq, 'triangle', 0.55, 0.32, this.sfxGain);
          });
          // Stadium crowd roar burst
          const dur = 1.05;
          const bufferSize = Math.floor(this.ctx.sampleRate * dur);
          const buf = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
          const data = buf.getChannelData(0);
          for (let i = 0; i < bufferSize; i++) {
            data[i] = (Math.random() * 2 - 1);
          }
          const src = this.ctx.createBufferSource();
          src.buffer = buf;
          const filter = this.ctx.createBiquadFilter();
          filter.type = 'bandpass';
          filter.frequency.value = 950;
          filter.Q.value = 0.8;
          const g = this.ctx.createGain();
          g.gain.setValueAtTime(0.001, now);
          g.gain.linearRampToValueAtTime(0.28, now + 0.15);
          g.gain.exponentialRampToValueAtTime(0.001, now + dur);
          src.connect(filter);
          filter.connect(g);
          g.connect(this.sfxGain);
          src.start(now);
        }

        playVictory() {
          this.unlock();
          if (!this.ctx) return;
          const now = this.ctx.currentTime;
          const notes = [523.25, 659.25, 783.99, 1046.5, 987.77, 1046.5];
          const times = [0, 0.1, 0.2, 0.32, 0.48, 0.6];
          notes.forEach((f, i) => {
            this._playNote(now + times[i], f, 'triangle', 0.36, 0.3, this.sfxGain);
          });
        }
      }

      const sound = new SoundEngine();

      // ============================================================
      // DOM ELEMENTS
      // ============================================================
      const appEl = document.getElementById('app');
      const canvas = document.getElementById('pitchCanvas');
      const ctx = canvas.getContext('2d');
      const stageWrap = document.getElementById('stageWrap');
      const flashLayer = document.getElementById('flashLayer');
      const feedbackBanner = document.getElementById('feedbackBanner');

      const playerScoreEl = document.getElementById('playerScoreEl');
      const oppScoreEl = document.getElementById('oppScoreEl');
      const attackLabel = document.getElementById('attackLabel');
      const attackDotsEl = document.getElementById('attackDots');
      const levelBadge = document.getElementById('levelBadge');
      const muteBtn = document.getElementById('muteBtn');

      const coachAvatar = document.getElementById('coachAvatar');
      const coachBubble = document.getElementById('coachBubble');
      const coachText = document.getElementById('coachText');
      const coachMouth = document.getElementById('coachMouth');

      const stepChips = Array.from(document.querySelectorAll('.step-chip'));
      const timingBarWrap = document.getElementById('timingBarWrap');
      const acceptableZoneEl = document.getElementById('acceptableZone');
      const greenZoneEl = document.getElementById('greenZone');
      const stopMarkerEl = document.getElementById('stopMarker');
      const indicatorLineEl = document.getElementById('indicatorLine');

      const tapBtn = document.getElementById('tapBtn');
      const tapBtnLabel = document.getElementById('tapBtnLabel');
      const tapBtnSub = document.getElementById('tapBtnSub');

      const titleScreen = document.getElementById('titleScreen');
      const startBtn = document.getElementById('startBtn');
      const gameOverScreen = document.getElementById('gameOverScreen');
      const rematchBtn = document.getElementById('rematchBtn');
      const endTitle = document.getElementById('endTitle');
      const starsRow = document.getElementById('starsRow');
      const starNote = document.getElementById('starNote');
      const endPlayerScore = document.getElementById('endPlayerScore');
      const endOppScore = document.getElementById('endOppScore');
      const statGoals = document.getElementById('statGoals');
      const statPerfects = document.getElementById('statPerfects');
      const statLevel = document.getElementById('statLevel');
      const endCoachQuote = document.getElementById('endCoachQuote');

      // Device-aware hint
      const isCoarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
      tapBtnSub.textContent = isCoarse
        ? 'المس الزر أو أي مكان في الشاشة'
        : 'اضغط هنا أو مسافة أو أي مكان في الملعب';

      // ============================================================
      // GAME STATE & CONFIGURATION
      // ============================================================
      const ATTACKS_PER_MATCH = 3;
      const PASSES_PER_ATTACK = 4; // steps 0,1,2,3 = passes; step 4 = final shot

      // Normalized player formation positions on the pitch (x: 0..1, y: 0..1 from bottom to top goal)
      const ATTACKER_SPOTS = [
        { x: 0.22, y: 0.80 }, // Starter
        { x: 0.72, y: 0.70 }, // Pass 1 target
        { x: 0.30, y: 0.56 }, // Pass 2 target
        { x: 0.68, y: 0.43 }, // Pass 3 target
        { x: 0.48, y: 0.31 }  // Pass 4 target (striker ready to shoot!)
      ];

      const DEFENDER_BASE = [
        { x: 0.47, y: 0.74 },
        { x: 0.50, y: 0.61 },
        { x: 0.48, y: 0.47 },
        { x: 0.52, y: 0.36 }
      ];

      const state = {
        screen: 'title', // 'title' | 'playing' | 'gameover'
        phase: 'idle',   // 'idle' | 'timing' | 'resolving'
        paused: false,
        score: 0,
        opponentScore: 1,
        lives: ATTACKS_PER_MATCH, // remaining attacks
        attackIndex: 0, // 0..2
        attackResults: [null, null, null], // null | 'goal' | 'miss'
        step: 0, // 0..3 passes, 4 shot
        difficultyLevel: 1,
        matchNumber: 0, // total matches played (used for 1st/2nd/3rd match star rule)
        stars: 0,
        perfectPasses: 0,
        totalPasses: 0,

        // Timing bar
        indicatorPos: 0.15,
        indicatorDir: 1,
        indicatorSpeed: 0.62,
        greenCenter: 0.5,
        greenBaseCenter: 0.5,
        greenWidth: 0.24,
        acceptableMargin: 0.11,
        zoneDriftAmp: 0,
        zoneDriftSpeed: 0,
        zoneDriftPhase: 0,
        lastStopPos: null,
        lastStopKind: null,

        // Resolution timer
        resolveTimer: 0,
        pendingNextAction: null,

        // Pitch animation state
        time: 0,
        ball: { x: 0.22, y: 0.80, fromX: 0.22, fromY: 0.80, toX: 0.22, toY: 0.80, t: 1, dur: 0.45, arc: 0.08, spin: 0, trail: [] },
        gkX: 0.5,
        gkTargetX: 0.5,
        netRipple: 0,
        shakeTime: 0,
        shakeMag: 0,
        particles: [],
        defenders: DEFENDER_BASE.map(d => ({ x: d.x, y: d.y })),
        player: { x: 0.22, y: 0.80 }
      };

      // ============================================================
      // COACH MOHAMED & UI HELPERS
      // ============================================================
      let bannerTimer = null;
      function showFeedback(text, kind) {
        feedbackBanner.textContent = text;
        feedbackBanner.className = 'show ' + kind;
        if (bannerTimer) clearTimeout(bannerTimer);
        bannerTimer = setTimeout(() => {
          feedbackBanner.classList.remove('show');
        }, kind === 'goal' ? 1250 : 820);
      }

      function triggerFlash() {
        flashLayer.classList.add('active');
        timingBarWrap.classList.add('perfect-glow');
        requestAnimationFrame(() => {
          setTimeout(() => {
            flashLayer.classList.remove('active');
          }, 50);
          setTimeout(() => {
            timingBarWrap.classList.remove('perfect-glow');
          }, 360);
        });
      }

      function setCoachComment(text, mood = 'idle') {
        coachText.textContent = text;
        coachBubble.classList.remove('pop');
        void coachBubble.offsetWidth;
        coachBubble.classList.add('pop');
        setTimeout(() => coachBubble.classList.remove('pop'), 180);

        coachAvatar.classList.remove('cheer', 'goal', 'oops');
        void coachAvatar.offsetWidth;
        if (mood === 'cheer' || mood === 'goal' || mood === 'oops') {
          coachAvatar.classList.add(mood);
        }
        // Expressive mouth shape
        if (mood === 'oops') {
          coachMouth.setAttribute('d', 'M53 65 Q60 60 67 65');
          coachMouth.setAttribute('fill', 'none');
        } else {
          coachMouth.setAttribute('d', 'M51 60 Q60 68 69 60 Z');
          coachMouth.setAttribute('fill', '#ffffff');
        }
      }

      function updateHud() {
        playerScoreEl.textContent = toAr(state.score);
        oppScoreEl.textContent = toAr(state.opponentScore);
        const shownAttack = Math.min(state.attackIndex + 1, ATTACKS_PER_MATCH);
        attackLabel.textContent = `الهجمة ${toAr(shownAttack)} / ${toAr(ATTACKS_PER_MATCH)}`;
        levelBadge.textContent = `المستوى ${toAr(state.difficultyLevel)}`;

        // Attack dots
        const dots = attackDotsEl.children;
        for (let i = 0; i < ATTACKS_PER_MATCH; i++) {
          const dot = dots[i];
          dot.className = 'attack-dot';
          if (state.attackResults[i] === 'goal') {
            dot.classList.add('goal');
          } else if (state.attackResults[i] === 'miss') {
            dot.classList.add('miss');
          } else if (i === state.attackIndex && state.screen === 'playing') {
            dot.classList.add('current');
          }
        }

        // Step chips
        stepChips.forEach((chip, idx) => {
          chip.classList.remove('active', 'done');
          if (idx < state.step) {
            chip.classList.add('done');
          } else if (idx === state.step && state.screen === 'playing') {
            chip.classList.add('active');
          }
        });

        // Tap button style for final shot
        const isShot = state.step === PASSES_PER_ATTACK;
        tapBtn.classList.toggle('shot-ready', isShot && state.screen === 'playing');
        tapBtnLabel.textContent = isShot ? 'شوووت! ⚽' : 'دوس';
      }

      function updateTimingBarDOM() {
        const gLeft = Math.max(0, state.greenCenter - state.greenWidth / 2);
        const gWidth = Math.min(1 - gLeft, state.greenWidth);

        greenZoneEl.style.left = (gLeft * 100).toFixed(2) + '%';
        greenZoneEl.style.width = (gWidth * 100).toFixed(2) + '%';
        greenZoneEl.classList.toggle('shot-mode', state.step === PASSES_PER_ATTACK);

        if (state.step < PASSES_PER_ATTACK && state.acceptableMargin > 0) {
          const aLeft = Math.max(0, gLeft - state.acceptableMargin);
          const aRight = Math.min(1, gLeft + gWidth + state.acceptableMargin);
          acceptableZoneEl.style.display = 'block';
          acceptableZoneEl.style.left = (aLeft * 100).toFixed(2) + '%';
          acceptableZoneEl.style.width = ((aRight - aLeft) * 100).toFixed(2) + '%';
        } else {
          acceptableZoneEl.style.display = 'none';
        }

        indicatorLineEl.style.left = (state.indicatorPos * 100).toFixed(2) + '%';
      }

      function showStopMarker(pos, kind) {
        state.lastStopPos = pos;
        state.lastStopKind = kind;
        stopMarkerEl.style.left = (pos * 100).toFixed(2) + '%';
        stopMarkerEl.className = 'visible ' + kind;
      }

      function fadeStopMarker() {
        if (state.lastStopPos !== null && state.lastStopKind) {
          stopMarkerEl.className = 'faded ' + state.lastStopKind;
        }
      }

      function clearStopMarker() {
        state.lastStopPos = null;
        state.lastStopKind = null;
        stopMarkerEl.className = '';
      }

      // ============================================================
      // STEP & DIFFICULTY SETUP
      // ============================================================
      function configureStep(stepIdx) {
        state.step = stepIdx;
        if (stepIdx > 0) {
          fadeStopMarker();
        } else {
          clearStopMarker();
        }
        const diff = state.difficultyLevel - 1;
        const speedMult = Math.min(1.85, 1 + diff * 0.14);
        const widthMult = Math.max(0.58, 1 - diff * 0.10);

        const baseSpeeds = [0.60, 0.72, 0.84, 0.96, 1.08];
        const baseWidths = [0.24, 0.20, 0.17, 0.145, 0.118];
        const baseMargins = [0.11, 0.10, 0.09, 0.08, 0];

        state.indicatorSpeed = baseSpeeds[stepIdx] * speedMult;
        state.greenWidth = baseWidths[stepIdx] * widthMult;
        state.acceptableMargin = baseMargins[stepIdx] * Math.max(0.7, widthMult);

        // Opponent defense pressure shifts the green zone slightly on later passes & higher levels
        if (stepIdx === 0 && diff === 0) {
          state.greenBaseCenter = 0.5;
          state.zoneDriftAmp = 0;
          state.zoneDriftSpeed = 0;
        } else {
          const maxOffset = Math.min(0.18, 0.05 + stepIdx * 0.025 + diff * 0.025);
          state.greenBaseCenter = 0.5 + (Math.random() * 2 - 1) * maxOffset;
          // Gentle live defender pressure drift from pass 2 onward or level 2+
          state.zoneDriftAmp = (stepIdx >= 1 || diff > 0) ? Math.min(0.10, 0.025 + stepIdx * 0.012 + diff * 0.015) : 0;
          state.zoneDriftSpeed = 1.2 + stepIdx * 0.35 + diff * 0.25;
          state.zoneDriftPhase = Math.random() * Math.PI * 2;
        }
        state.greenCenter = state.greenBaseCenter;

        // Place indicator away from the green zone at step start for fair reaction time
        state.indicatorPos = state.greenCenter > 0.5 ? 0.06 : 0.94;
        state.indicatorDir = state.greenCenter > 0.5 ? 1 : -1;

        state.phase = 'timing';
        updateHud();
        updateTimingBarDOM();

        if (stepIdx === PASSES_PER_ATTACK) {
          setCoachComment(pick(COMMENTS.shotPrompt), 'cheer');
        }
      }

      function startAttack(attackIdx) {
        state.attackIndex = attackIdx;
        state.lives = ATTACKS_PER_MATCH - attackIdx;
        const startSpot = ATTACKER_SPOTS[0];
        state.ball.x = startSpot.x;
        state.ball.y = startSpot.y;
        state.ball.fromX = startSpot.x;
        state.ball.fromY = startSpot.y;
        state.ball.toX = startSpot.x;
        state.ball.toY = startSpot.y;
        state.ball.t = 1;
        state.ball.trail = [];
        state.player.x = startSpot.x;
        state.player.y = startSpot.y;
        state.gkX = 0.5;
        state.gkTargetX = 0.5;
        configureStep(0);
      }

      function startMatch(isRematch = false) {
        sound.unlock();
        sound.startBgm();
        sound.playWhistle();

        if (isRematch) {
          state.difficultyLevel += 1;
        }
        state.matchNumber += 1;
        state.screen = 'playing';
        state.score = 0;
        state.opponentScore = 1;
        state.lives = ATTACKS_PER_MATCH;
        state.attackIndex = 0;
        state.attackResults = [null, null, null];
        state.perfectPasses = 0;
        state.totalPasses = 0;
        state.stars = 0;
        state.particles = [];
        state.pendingNextAction = null;
        state.resolveTimer = 0;

        titleScreen.classList.add('hidden');
        gameOverScreen.classList.add('hidden');
        appEl.classList.remove('modal-open');
        resizeCanvas();

        setCoachComment(isRematch ? pick(COMMENTS.rematch) : pick(COMMENTS.start), 'cheer');
        startAttack(0);
      }

      function finishMatch() {
        state.screen = 'gameover';
        state.phase = 'idle';
        sound.playWhistle();

        const won = state.score > state.opponentScore;
        const draw = state.score === state.opponentScore;

        if (won) {
          if (state.matchNumber === 1) {
            state.stars = 3;
            starNote.textContent = '٣ نجوم — كسبت من أول ماتش! أسطورة!';
          } else if (state.matchNumber === 2) {
            state.stars = 2;
            starNote.textContent = 'نجمتين — كسبت في تاني ماتش! عاش!';
          } else {
            state.stars = 1;
            starNote.textContent = 'نجمة — فوز مستحق بعد إصرار!';
          }
          endTitle.textContent = 'مبروك الفوز! 🏆';
          endCoachQuote.textContent = 'الكابتن محمد: ألف مبروك يا بطل! لعبتها بمزاج ورفعت راسنا!';
          sound.playVictory();
        } else if (draw) {
          state.stars = 0;
          endTitle.textContent = 'تعادل مثير! 🤝';
          starNote.textContent = 'كنت على بُعد جون واحد من الفوز!';
          endCoachQuote.textContent = 'الكابتن محمد: تعادل حلو بس إنت تقدر تكسب! يلا ماتش تاني!';
        } else {
          state.stars = 0;
          endTitle.textContent = 'هاردلك يا بطل! 💪';
          starNote.textContent = 'ركّز في التوقيت وهتكسب الماتش الجاي!';
          endCoachQuote.textContent = 'الكابتن محمد: ولا يهمك يا نجم، الكورة مكسب وخسارة.. يلا نعوّضها!';
        }

        endPlayerScore.textContent = toAr(state.score);
        endOppScore.textContent = toAr(state.opponentScore);
        statGoals.textContent = toAr(state.score);
        statPerfects.textContent = toAr(state.perfectPasses);
        statLevel.textContent = toAr(state.difficultyLevel);

        const starEls = starsRow.querySelectorAll('.star');
        starEls.forEach((el, idx) => {
          el.classList.toggle('lit', idx < state.stars);
        });

        rematchBtn.textContent = `ماتش تاني (المستوى ${toAr(state.difficultyLevel + 1)} — صعوبة أعلى)`;
        appEl.classList.add('modal-open');
        gameOverScreen.classList.remove('hidden');
        resizeCanvas();
        updateHud();
      }

      // ============================================================
      // PARTICLES & BALL FLIGHT
      // ============================================================
      function spawnBurst(nx, ny, color, count = 22) {
        for (let i = 0; i < count; i++) {
          const angle = Math.random() * Math.PI * 2;
          const speed = 0.08 + Math.random() * 0.28;
          state.particles.push({
            x: nx,
            y: ny,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            life: 0.45 + Math.random() * 0.45,
            maxLife: 0.9,
            size: 3 + Math.random() * 5,
            color
          });
        }
      }

      function launchBall(toX, toY, dur = 0.48, arc = 0.09) {
        state.ball.fromX = state.ball.x;
        state.ball.fromY = state.ball.y;
        state.ball.toX = toX;
        state.ball.toY = toY;
        state.ball.t = 0;
        state.ball.dur = dur;
        state.ball.arc = arc;
        state.ball.trail = [];
      }

      // ============================================================
      // PLAYER TAP / STOP INDICATOR
      // ============================================================
      function handleStopAction() {
        if (state.screen !== 'playing' || state.phase !== 'timing') return;
        sound.unlock();

        tapBtn.classList.add('pressed');
        setTimeout(() => tapBtn.classList.remove('pressed'), 110);

        const dist = Math.abs(state.indicatorPos - state.greenCenter);
        const halfGreen = state.greenWidth / 2;
        const isShot = state.step === PASSES_PER_ATTACK;
        const stoppedAt = state.indicatorPos;

        state.phase = 'resolving';

        if (!isShot) {
          // PASS EVALUATION
          if (dist <= halfGreen) {
            // PERFECT PASS
            showStopMarker(stoppedAt, 'perfect');
            state.perfectPasses += 1;
            state.totalPasses += 1;
            const nextSpot = ATTACKER_SPOTS[state.step + 1];
            launchBall(nextSpot.x, nextSpot.y, 0.42, 0.08);
            state.player.x = nextSpot.x;
            state.player.y = nextSpot.y;

            triggerFlash();
            sound.playPerfect();
            if (navigator.vibrate) navigator.vibrate(18);
            spawnBurst(nextSpot.x, nextSpot.y, '#ffe066', 20);
            showFeedback('مثالية! ✨', 'perfect');
            setCoachComment(pick(COMMENTS.perfect), 'cheer');

            state.resolveTimer = 0.68;
            state.pendingNextAction = () => configureStep(state.step + 1);
          } else if (dist <= halfGreen + state.acceptableMargin) {
            // ACCEPTABLE PASS
            showStopMarker(stoppedAt, 'acceptable');
            state.totalPasses += 1;
            const nextSpot = ATTACKER_SPOTS[state.step + 1];
            launchBall(nextSpot.x, nextSpot.y, 0.5, 0.11);
            state.player.x = nextSpot.x;
            state.player.y = nextSpot.y;

            sound.playAcceptable();
            spawnBurst(nextSpot.x, nextSpot.y, '#fbbf24', 10);
            showFeedback('مقبولة! 👍', 'acceptable');
            setCoachComment(pick(COMMENTS.acceptable), 'idle');

            state.resolveTimer = 0.72;
            state.pendingNextAction = () => configureStep(state.step + 1);
          } else {
            // INTERCEPTED
            showStopMarker(stoppedAt, 'fail');
            const def = state.defenders[Math.min(state.step, state.defenders.length - 1)];
            launchBall(def.x, def.y, 0.36, 0.05);
            sound.playFail();
            if (navigator.vibrate) navigator.vibrate([30, 30, 30]);
            state.shakeTime = 0.25;
            state.shakeMag = 7;
            spawnBurst(def.x, def.y, '#ef4444', 16);
            showFeedback('الكورة اتقطعت! ❌', 'fail');
            setCoachComment(pick(COMMENTS.intercept), 'oops');

            state.attackResults[state.attackIndex] = 'miss';
            updateHud();

            state.resolveTimer = 1.2;
            state.pendingNextAction = () => {
              if (state.attackIndex + 1 < ATTACKS_PER_MATCH) {
                startAttack(state.attackIndex + 1);
              } else {
                finishMatch();
              }
            };
          }
        } else {
          // FINAL SHOT EVALUATION
          if (dist <= halfGreen) {
            // GOAL!
            showStopMarker(stoppedAt, 'goal');
            state.score += 1;
            state.attackResults[state.attackIndex] = 'goal';
            const cornerX = Math.random() < 0.5 ? 0.39 : 0.61;
            launchBall(cornerX, 0.105, 0.45, 0.14);
            state.gkTargetX = cornerX < 0.5 ? 0.60 : 0.40; // Keeper dives wrong way!
            state.netRipple = 1.0;

            triggerFlash();
            sound.playGoal();
            if (navigator.vibrate) navigator.vibrate([25, 40, 45]);
            state.shakeTime = 0.32;
            state.shakeMag = 9;
            spawnBurst(cornerX, 0.11, '#fde047', 34);
            spawnBurst(0.5, 0.13, '#4ade80', 22);
            showFeedback('جوووون! ⚽🔥', 'goal');
            setCoachComment(pick(COMMENTS.goal), 'goal');
            updateHud();

            state.resolveTimer = 1.38;
            state.pendingNextAction = () => {
              if (state.attackIndex + 1 < ATTACKS_PER_MATCH) {
                startAttack(state.attackIndex + 1);
              } else {
                finishMatch();
              }
            };
          } else {
            // MISSED SHOT (acceptable or outside both miss!)
            showStopMarker(stoppedAt, 'fail');
            state.attackResults[state.attackIndex] = 'miss';
            const missSide = state.indicatorPos < state.greenCenter ? 0.24 : 0.76;
            const saved = dist <= halfGreen + 0.12;
            if (saved) {
              const saveX = state.indicatorPos < state.greenCenter ? 0.42 : 0.58;
              launchBall(saveX, 0.16, 0.42, 0.1);
              state.gkTargetX = saveX;
            } else {
              launchBall(missSide, 0.05, 0.46, 0.15);
              state.gkTargetX = 0.5;
            }

            sound.playFail();
            if (navigator.vibrate) navigator.vibrate(40);
            state.shakeTime = 0.24;
            state.shakeMag = 6;
            spawnBurst(saved ? state.gkTargetX : missSide, 0.14, '#f87171', 16);
            showFeedback('ضاعت! 😱', 'fail');
            setCoachComment(pick(COMMENTS.miss), 'oops');
            updateHud();

            state.resolveTimer = 1.25;
            state.pendingNextAction = () => {
              if (state.attackIndex + 1 < ATTACKS_PER_MATCH) {
                startAttack(state.attackIndex + 1);
              } else {
                finishMatch();
              }
            };
          }
        }
      }

      // ============================================================
      // SIMULATION STEP
      // ============================================================
      function stepSim(dt) {
        if (state.paused) return;
        state.time += dt;

        // Shake decay
        if (state.shakeTime > 0) {
          state.shakeTime = Math.max(0, state.shakeTime - dt);
        }
        if (state.netRipple > 0) {
          state.netRipple = Math.max(0, state.netRipple - dt * 1.1);
        }

        // Goalkeeper smooth movement
        if (state.phase === 'timing' && state.step === PASSES_PER_ATTACK) {
          state.gkTargetX = 0.5 + Math.sin(state.time * 3.1) * 0.11;
        }
        state.gkX += (state.gkTargetX - state.gkX) * Math.min(1, dt * 8);

        // Defenders animate with pressure around their lanes
        for (let i = 0; i < state.defenders.length; i++) {
          const base = DEFENDER_BASE[i];
          const pressureShift = Math.sin(state.time * (1.8 + i * 0.3) + i * 1.7) * (0.06 + (state.difficultyLevel - 1) * 0.015);
          state.defenders[i].x = Math.max(0.16, Math.min(0.84, base.x + pressureShift));
          state.defenders[i].y = base.y + Math.cos(state.time * 2.1 + i) * 0.015;
        }

        // Ball interpolation
        if (state.ball.t < 1) {
          state.ball.t = Math.min(1, state.ball.t + dt / state.ball.dur);
          const p = state.ball.t;
          const ease = 1 - Math.pow(1 - p, 2);
          state.ball.x = state.ball.fromX + (state.ball.toX - state.ball.fromX) * ease;
          state.ball.y = state.ball.fromY + (state.ball.toY - state.ball.fromY) * ease;
          state.ball.spin += dt * 18;
          state.ball.trail.push({ x: state.ball.x, y: state.ball.y - Math.sin(p * Math.PI) * state.ball.arc, a: 0.75 });
          if (state.ball.trail.length > 10) state.ball.trail.shift();
        }
        for (let i = state.ball.trail.length - 1; i >= 0; i--) {
          state.ball.trail[i].a -= dt * 2.6;
          if (state.ball.trail[i].a <= 0) state.ball.trail.splice(i, 1);
        }

        // Particles update
        for (let i = state.particles.length - 1; i >= 0; i--) {
          const pt = state.particles[i];
          pt.x += pt.vx * dt;
          pt.y += pt.vy * dt;
          pt.vy += 0.35 * dt;
          pt.life -= dt;
          if (pt.life <= 0) state.particles.splice(i, 1);
        }

        // Active Timing Bar movement
        if (state.screen === 'playing' && state.phase === 'timing') {
          state.indicatorPos += state.indicatorDir * state.indicatorSpeed * dt;
          if (state.indicatorPos >= 1) {
            state.indicatorPos = 1 - (state.indicatorPos - 1);
            state.indicatorDir = -1;
          } else if (state.indicatorPos <= 0) {
            state.indicatorPos = -state.indicatorPos;
            state.indicatorDir = 1;
          }

          // Subtle defender-pressure movement of green zone
          if (state.zoneDriftAmp > 0) {
            state.zoneDriftPhase += state.zoneDriftSpeed * dt;
            const rawCenter = state.greenBaseCenter + Math.sin(state.zoneDriftPhase) * state.zoneDriftAmp;
            const minC = state.greenWidth / 2 + 0.08;
            const maxC = 1 - minC;
            state.greenCenter = Math.max(minC, Math.min(maxC, rawCenter));
          }

          updateTimingBarDOM();
        } else if (state.screen === 'playing' && state.phase === 'resolving') {
          state.resolveTimer -= dt;
          if (state.resolveTimer <= 0 && state.pendingNextAction) {
            const fn = state.pendingNextAction;
            state.pendingNextAction = null;
            fn();
          }
        }
      }

      // ============================================================
      // CANVAS STADIUM RENDERER
      // ============================================================
      let canvasW = 600;
      let canvasH = 360;

      function resizeCanvas() {
        const rect = stageWrap.getBoundingClientRect();
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        canvasW = Math.max(200, Math.floor(rect.width));
        canvasH = Math.max(140, Math.floor(rect.height));
        canvas.width = Math.floor(canvasW * dpr);
        canvas.height = Math.floor(canvasH * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }

      function drawPlayer(px, py, jerseyColor, trimColor, isActive, hasBall) {
        const r = Math.max(9, Math.min(16, canvasH * 0.038));

        // Shadow
        ctx.fillStyle = 'rgba(0,0,0,0.34)';
        ctx.beginPath();
        ctx.ellipse(px, py + r * 0.95, r * 0.95, r * 0.42, 0, 0, Math.PI * 2);
        ctx.fill();

        // Active pulsing ring
        if (isActive) {
          const pulse = 1 + Math.sin(state.time * 7) * 0.16;
          ctx.strokeStyle = hasBall ? '#fde047' : 'rgba(74, 222, 128, 0.9)';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.ellipse(px, py + r * 0.92, r * 1.45 * pulse, r * 0.65 * pulse, 0, 0, Math.PI * 2);
          ctx.stroke();
        }

        // Torso / Jersey
        ctx.fillStyle = jerseyColor;
        ctx.strokeStyle = trimColor;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(px - r * 0.72, py - r * 0.3, r * 1.44, r * 1.2, r * 0.45);
        ctx.fill();
        ctx.stroke();

        // Head
        ctx.fillStyle = '#d1925c';
        ctx.beginPath();
        ctx.arc(px, py - r * 0.62, r * 0.56, 0, Math.PI * 2);
        ctx.fill();

        // Hair
        ctx.fillStyle = '#1f150e';
        ctx.beginPath();
        ctx.arc(px, py - r * 0.74, r * 0.54, Math.PI, Math.PI * 2);
        ctx.fill();
      }

      function renderPitch() {
        const w = canvasW;
        const h = canvasH;

        ctx.save();
        if (state.shakeTime > 0) {
          const sx = (Math.random() * 2 - 1) * state.shakeMag;
          const sy = (Math.random() * 2 - 1) * state.shakeMag;
          ctx.translate(sx, sy);
        }

        // 1. Mowed Grass Stripes
        const stripeCount = 10;
        const stripeH = h / stripeCount;
        for (let i = 0; i < stripeCount; i++) {
          ctx.fillStyle = i % 2 === 0 ? '#115a2e' : '#0e4c26';
          ctx.fillRect(0, i * stripeH, w, stripeH + 1);
        }

        // 2. Top Stadium Stands / Crowd Strip
        const standH = h * 0.11;
        const standGrad = ctx.createLinearGradient(0, 0, 0, standH);
        standGrad.addColorStop(0, '#041a0d');
        standGrad.addColorStop(1, '#093018');
        ctx.fillStyle = standGrad;
        ctx.fillRect(0, 0, w, standH);

        // Subtle stadium crowd dots
        const crowdCols = Math.floor(w / 14);
        for (let c = 0; c < crowdCols; c++) {
          const cx = (c + 0.5) * (w / crowdCols);
          const cy = standH * (0.35 + ((c * 37) % 10) * 0.045);
          const bob = Math.sin(state.time * 4 + c) * (state.netRipple > 0 ? 3.5 : 0.8);
          ctx.fillStyle = c % 4 === 0 ? '#f8c83c' : c % 3 === 0 ? '#ffffff' : '#4ade80';
          ctx.globalAlpha = 0.45;
          ctx.beginPath();
          ctx.arc(cx, cy + bob, 2.3, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;

        // Stadium Floodlight Glows
        const fl1 = ctx.createRadialGradient(w * 0.12, 0, 4, w * 0.12, 0, w * 0.34);
        fl1.addColorStop(0, 'rgba(255, 250, 220, 0.22)');
        fl1.addColorStop(1, 'rgba(255, 250, 220, 0)');
        ctx.fillStyle = fl1;
        ctx.fillRect(0, 0, w, h * 0.5);

        const fl2 = ctx.createRadialGradient(w * 0.88, 0, 4, w * 0.88, 0, w * 0.34);
        fl2.addColorStop(0, 'rgba(255, 250, 220, 0.22)');
        fl2.addColorStop(1, 'rgba(255, 250, 220, 0)');
        ctx.fillStyle = fl2;
        ctx.fillRect(0, 0, w, h * 0.5);

        // 3. Crisp White Pitch Markings
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
        ctx.lineWidth = 2.5;
        const pitchTop = standH + 8;
        const marginX = Math.max(18, w * 0.06);

        // Outer boundary
        ctx.strokeRect(marginX, pitchTop, w - marginX * 2, h - pitchTop - 10);

        // Penalty box
        const boxW = Math.min(w * 0.56, 360);
        const boxH = h * 0.24;
        ctx.strokeRect((w - boxW) / 2, pitchTop, boxW, boxH);

        // 6-yard box
        const smallW = boxW * 0.5;
        const smallH = boxH * 0.42;
        ctx.strokeRect((w - smallW) / 2, pitchTop, smallW, smallH);

        // Penalty arc
        ctx.beginPath();
        ctx.arc(w / 2, pitchTop + boxH * 0.74, boxW * 0.18, 0.18 * Math.PI, 0.82 * Math.PI);
        ctx.stroke();

        // Center circle bottom arc
        ctx.beginPath();
        ctx.arc(w / 2, h * 0.98, Math.min(w, h) * 0.18, Math.PI, Math.PI * 2);
        ctx.stroke();

        // 4. Goal Frame & Net
        const goalW = Math.min(w * 0.30, 190);
        const goalH = Math.max(22, h * 0.085);
        const goalX = (w - goalW) / 2;
        const goalY = pitchTop - goalH * 0.72;

        // Net fill
        ctx.fillStyle = 'rgba(255, 255, 255, 0.15)';
        ctx.fillRect(goalX, goalY, goalW, goalH * 0.75);

        // Net mesh lines (ripple on goal!)
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.38)';
        ctx.lineWidth = 1;
        const ripple = Math.sin(state.time * 28) * state.netRipple * 5;
        for (let gx = goalX; gx <= goalX + goalW; gx += 12) {
          ctx.beginPath();
          ctx.moveTo(gx, goalY);
          ctx.quadraticCurveTo(gx + ripple, goalY + goalH * 0.36, gx, pitchTop);
          ctx.stroke();
        }
        for (let gy = goalY + 6; gy < pitchTop; gy += 8) {
          ctx.beginPath();
          ctx.moveTo(goalX, gy);
          ctx.quadraticCurveTo(w / 2, gy + ripple, goalX + goalW, gy);
          ctx.stroke();
        }

        // Goal posts
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 4.5;
        ctx.beginPath();
        ctx.moveTo(goalX, pitchTop);
        ctx.lineTo(goalX, goalY);
        ctx.lineTo(goalX + goalW, goalY);
        ctx.lineTo(goalX + goalW, pitchTop);
        ctx.stroke();

        // 5. Dotted Pass Guide Line (shows next target!)
        if (state.screen === 'playing') {
          const curIdx = Math.min(state.step, ATTACKER_SPOTS.length - 1);
          const fromPt = ATTACKER_SPOTS[curIdx];
          const toPt = state.step < PASSES_PER_ATTACK
            ? ATTACKER_SPOTS[state.step + 1]
            : { x: 0.5, y: 0.12 };

          ctx.save();
          ctx.setLineDash([7, 7]);
          ctx.lineDashOffset = -state.time * 26;
          ctx.strokeStyle = state.step === PASSES_PER_ATTACK
            ? 'rgba(250, 204, 21, 0.75)'
            : 'rgba(134, 239, 172, 0.65)';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(fromPt.x * w, fromPt.y * h);
          ctx.lineTo(toPt.x * w, toPt.y * h);
          ctx.stroke();
          ctx.restore();
        }

        // 6. Goalkeeper
        drawPlayer(state.gkX * w, pitchTop + 14, '#38bdf8', '#0c4a6e', false, false);

        // 7. Opponent Defenders (Red/Navy)
        for (let i = 0; i < state.defenders.length; i++) {
          const d = state.defenders[i];
          drawPlayer(d.x * w, d.y * h, '#dc2626', '#fef2f2', false, false);
        }

        // 8. Your Team Attackers (Gold/White)
        const activeAttackerIdx = Math.min(state.step, ATTACKER_SPOTS.length - 1);
        for (let i = 0; i < ATTACKER_SPOTS.length; i++) {
          const p = ATTACKER_SPOTS[i];
          const isBallHolder = i === activeAttackerIdx;
          const isNextReceiver = state.step < PASSES_PER_ATTACK && i === state.step + 1;
          drawPlayer(p.x * w, p.y * h, '#f8c83c', '#ffffff', isBallHolder || isNextReceiver, isBallHolder);
        }

        // 9. Ball Trail
        for (let i = 0; i < state.ball.trail.length; i++) {
          const tr = state.ball.trail[i];
          ctx.fillStyle = `rgba(255, 230, 128, ${Math.max(0, tr.a * 0.55)})`;
          ctx.beginPath();
          ctx.arc(tr.x * w, tr.y * h, 5 + i * 0.4, 0, Math.PI * 2);
          ctx.fill();
        }

        // 10. Football
        const arcOffset = state.ball.t < 1 ? Math.sin(state.ball.t * Math.PI) * state.ball.arc * h : 0;
        const bx = state.ball.x * w;
        const by = state.ball.y * h - arcOffset;
        const ballR = Math.max(7, Math.min(11, h * 0.028));

        // Ball shadow on grass
        ctx.fillStyle = 'rgba(0,0,0,0.38)';
        ctx.beginPath();
        ctx.ellipse(bx, state.ball.y * h + ballR * 0.7, ballR * 0.9, ballR * 0.42, 0, 0, Math.PI * 2);
        ctx.fill();

        // Ball sphere
        ctx.save();
        ctx.translate(bx, by);
        ctx.rotate(state.ball.spin);
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = '#111827';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(0, 0, ballR, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        // Pentagon spots
        ctx.fillStyle = '#111827';
        ctx.beginPath();
        ctx.arc(0, 0, ballR * 0.34, 0, Math.PI * 2);
        ctx.fill();
        for (let k = 0; k < 5; k++) {
          const a = (k * Math.PI * 2) / 5;
          ctx.beginPath();
          ctx.arc(Math.cos(a) * ballR * 0.74, Math.sin(a) * ballR * 0.74, ballR * 0.2, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();

        // 11. Particles
        for (let i = 0; i < state.particles.length; i++) {
          const pt = state.particles[i];
          ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
          ctx.fillStyle = pt.color;
          ctx.beginPath();
          ctx.arc(pt.x * w, pt.y * h, pt.size, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;

        ctx.restore();
      }

      // ============================================================
      // MAIN LOOP
      // ============================================================
      let lastTime = performance.now();
      function frame(now) {
        const dt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
        lastTime = now;
        stepSim(dt);
        renderPitch();
        requestAnimationFrame(frame);
      }

      // ============================================================
      // INPUT HANDLERS (Touch, Mouse, Keyboard, Gamepad)
      // ============================================================
      startBtn.addEventListener('click', e => {
        e.stopPropagation();
        startMatch(false);
      });

      rematchBtn.addEventListener('click', e => {
        e.stopPropagation();
        startMatch(true);
      });

      muteBtn.addEventListener('click', e => {
        e.stopPropagation();
        sound.unlock();
        const isMuted = sound.toggleMute();
        muteBtn.textContent = isMuted ? '🔇' : '🔊';
      });

      // Prevent pointerdown/touchstart on muteBtn from bubbling
      muteBtn.addEventListener('pointerdown', e => e.stopPropagation());
      muteBtn.addEventListener('touchstart', e => e.stopPropagation(), { passive: true });

      // Unified, deduplicated stop-indicator handler for «دوس» button, pitch, and timing bar
      let lastInputTs = 0;
      function triggerStopFromEvent(e) {
        if (state.screen !== 'playing') return;
        if (e) {
          if (e.type !== 'click' && e.cancelable) e.preventDefault();
          e.stopPropagation();
        }
        if (state.phase !== 'timing') return;
        const now = performance.now();
        if (now - lastInputTs < 120) return;
        lastInputTs = now;
        handleStopAction();
      }

      function bindStopEvents(el) {
        el.addEventListener('pointerdown', triggerStopFromEvent);
        el.addEventListener('touchstart', triggerStopFromEvent, { passive: false });
        el.addEventListener('click', triggerStopFromEvent);
      }

      // Big «دوس» button (primary control), plus pitch stage & timing bar
      bindStopEvents(tapBtn);
      bindStopEvents(stageWrap);
      bindStopEvents(timingBarWrap);

      // Keyboard support (Space / Enter)
      window.addEventListener('keydown', e => {
        if (e.code === 'Space' || e.code === 'Enter') {
          if (state.screen === 'playing') {
            e.preventDefault();
            handleStopAction();
          } else if (state.screen === 'title' && e.code === 'Enter') {
            e.preventDefault();
            startMatch(false);
          } else if (state.screen === 'gameover' && e.code === 'Enter') {
            e.preventDefault();
            startMatch(true);
          }
        }
      });

      // Basic hardware gamepad support (A button / index 0)
      let prevPadA = false;
      function pollGamepad() {
        const pads = navigator.getGamepads ? navigator.getGamepads() : [];
        const pad = pads && pads[0];
        const pressedA = Boolean(pad && pad.buttons && pad.buttons[0] && pad.buttons[0].pressed);
        if (pressedA && !prevPadA) {
          if (state.screen === 'playing') handleStopAction();
          else if (state.screen === 'title') startMatch(false);
          else if (state.screen === 'gameover') startMatch(true);
        }
        prevPadA = pressedA;
      }
      setInterval(pollGamepad, 50);

      window.addEventListener('resize', resizeCanvas);
      resizeCanvas();
      updateHud();
      updateTimingBarDOM();
      requestAnimationFrame(frame);

      // ============================================================
      // DETERMINISTIC PLAYTEST & DEBUG HANDLE (window.game)
      // ============================================================
      window.game = {
        get state() {
          return {
            screen: state.screen,
            phase: state.phase,
            score: state.score,
            opponentScore: state.opponentScore,
            lives: state.lives,
            attack: state.attackIndex + 1,
            step: state.step,
            difficultyLevel: state.difficultyLevel,
            matchNumber: state.matchNumber,
            stars: state.stars,
            perfectPasses: state.perfectPasses,
            indicatorPos: state.indicatorPos,
            greenCenter: state.greenCenter,
            greenWidth: state.greenWidth,
            lastStopPos: state.lastStopPos,
            lastStopKind: state.lastStopKind,
            player: { x: state.player.x, y: state.player.y }
          };
        },
        sim(seconds) {
          const steps = Math.max(1, Math.round(seconds * 60));
          const dt = seconds / steps;
          for (let i = 0; i < steps; i++) {
            stepSim(dt);
          }
          renderPitch();
        },
        pause() {
          state.paused = true;
        },
        resume() {
          state.paused = false;
        },
        startMatch(rematch = false) {
          startMatch(rematch);
        },
        tap() {
          handleStopAction();
        }
      };
    })();
  </script>
