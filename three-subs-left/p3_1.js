var MatchEngine = class {
    state;
    callbacks;
    lastShoutMinute = 0;
    rngSeed = 1337;
    constructor(callbacks) {
      this.callbacks = callbacks;
      this.state = this.createFreshState("title", false);
    }
    nextRand() {
      this.rngSeed = this.rngSeed * 1664525 + 1013904223 >>> 0;
      return this.rngSeed / 4294967296;
    }
    createFreshState(screen, muted) {
      return {
        screen,
        minute: 0,
        ourScore: 0,
        oppScore: 0,
        subsRemaining: 3,
        subsUsed: 0,
        injuries: 0,
        morale: 62,
        shape: 64,
        rightFlankPressureMinutes: 0,
        tempoDrainMultiplier: 1,
        tempoTimerMinutes: 0,
        benchBoostActive: false,
        selectedPitchId: null,
        selectedBenchId: null,
        pitch: createInitialPitch(),
        bench: createInitialBench(),
        subHistory: [],
        activeEvent: null,
        triggeredEvents: [],
        tickerText: "\u0635\u0641\u0627\u0631\u0629 \u0627\u0644\u0628\u062F\u0627\u064A\u0629! \u0631\u0643\u0651\u0632 \u0639\u0644\u0649 \u0627\u0644\u0644\u064A \u0646\u0641\u0633\u0647\u0645 \u0642\u0635\u064A\u0631 \u064A\u0627 \u0643\u0627\u0628\u062A\u0646.",
        paused: false,
        muted,
        momentumOur: 20,
        momentumOpp: 34
      };
    }
    startNewMatch() {
      const wasMuted = this.state.muted;
      this.rngSeed = Date.now() & 16777215 || 4242;
      this.lastShoutMinute = 0;
      this.state = this.createFreshState("playing", wasMuted);
      this.callbacks.onWhistle("kickoff");
    }
    selectPitchPlayer(pitchId) {
      if (this.state.screen !== "playing" || this.state.activeEvent) return;
      if (this.state.selectedPitchId === pitchId) {
        this.state.selectedPitchId = null;
      } else {
        this.state.selectedPitchId = pitchId;
      }
    }
    selectBenchPlayer(benchId) {
      if (this.state.screen !== "playing" || this.state.activeEvent) return;
      const bench = this.state.bench.find((b) => b.id === benchId);
      if (!bench || bench.used) return;
      if (this.state.selectedBenchId === benchId) {
        this.state.selectedBenchId = null;
      } else {
        this.state.selectedBenchId = benchId;
      }
    }
    performSubstitution(pitchId, benchId) {
      if (this.state.screen !== "playing" || this.state.activeEvent) return false;
      if (this.state.subsRemaining <= 0) {
        this.callbacks.onToast("\u062A\u0628\u062F\u064A\u0644\u0627\u062A\u0643 \u062E\u0644\u0635\u062A \u064A\u0627 \u0643\u0627\u0628\u062A\u0646!", "danger");
        return false;
      }
      const pId = pitchId ?? this.state.selectedPitchId;
      const bId = benchId ?? this.state.selectedBenchId;
      if (!pId || !bId) return false;
      const pitchIdx = this.state.pitch.findIndex((p) => p.id === pId);
      const benchPlayer = this.state.bench.find((b) => b.id === bId && !b.used);
      if (pitchIdx === -1 || !benchPlayer) return false;
      const outPlayer = this.state.pitch[pitchIdx];
      const outStamina = Math.round(outPlayer.stamina);
      const positionMatched = outPlayer.group === benchPlayer.group;
      benchPlayer.used = true;
      this.state.subsRemaining -= 1;
      this.state.subsUsed += 1;
      const boostBonus = this.state.benchBoostActive ? 8 : 0;
      this.state.benchBoostActive = false;
      this.state.pitch[pitchIdx] = {
        id: outPlayer.id,
        name: benchPlayer.name,
        positionLabel: benchPlayer.positionLabel,
        group: benchPlayer.group,
        flank: outPlayer.flank,
        stamina: 100,
        baseDrain: benchPlayer.baseDrain,
        lowStaminaMinutes: 0,
        injured: false,
        isSubbedIn: true,
        subbedInMinute: Math.floor(this.state.minute),
        drainModifier: positionMatched ? 0.9 : 1.05,
        boostMinutes: 16 + boostBonus
      };
      const staminaGain = Math.max(0, 100 - outStamina);
      const impactScore = Math.round(staminaGain * 0.45) + (positionMatched ? 16 : 6) + (outPlayer.injured ? 14 : 0) + (boostBonus > 0 ? 10 : 0);
      this.state.subHistory.push({
        minute: Math.floor(this.state.minute),
        outName: outPlayer.name,
        inName: benchPlayer.name,
        outStamina,
        positionMatched,
        impactScore,
        goalsAfter: 0
      });
      this.state.morale = Math.min(100, this.state.morale + (positionMatched ? 10 : 5));
      this.state.shape = Math.min(100, this.state.shape + (positionMatched ? 8 : 2));
      this.state.momentumOur += positionMatched ? 22 + boostBonus : 12 + boostBonus;
      this.state.selectedPitchId = null;
      this.state.selectedBenchId = null;
      const msg = positionMatched ? `\u062A\u0628\u062F\u064A\u0644 \u0645\u0639\u0644\u0651\u0645! ${benchPlayer.name} \u0646\u0632\u0644 \u0645\u0643\u0627\u0646 ${outPlayer.name} \u0648\u0647\u0648 \u0637\u0627\u0632\u0629 \u0661\u0660\u0660\u066A!` : `${benchPlayer.name} \u0646\u0632\u0644 \u0645\u0643\u0627\u0646 ${outPlayer.name}.. \u0645\u0634 \u0645\u0643\u0627\u0646\u0647 \u0628\u0633 \u0634\u063A\u0627\u0644 \u064A\u0627 \u0643\u0627\u0628\u062A\u0646!`;
      this.state.tickerText = msg;
      this.callbacks.onToast(msg, "good");
      return true;
    }
    resolveActiveEvent(choiceId) {
      const evt = this.state.activeEvent;
      if (!evt) return;
      const choice = evt.choices.find((c) => c.id === choiceId);
      if (!choice) return;
      const targetPlayer = evt.targetPlayerId ? this.state.pitch.find((p) => p.id === evt.targetPlayerId) : void 0;
      const feedback = choice.apply({ state: this.state, targetPlayer });
      this.state.activeEvent = null;
      this.state.tickerText = feedback;
      this.callbacks.onToast(feedback, "neutral");
    }
    step(dtSeconds) {
      if (this.state.screen !== "playing" || this.state.paused || this.state.activeEvent) {
        return;
      }
      const dtMin = Math.min(dtSeconds, 0.25);
      this.state.minute = Math.min(90, this.state.minute + dtMin);
      if (this.state.tempoTimerMinutes > 0) {
        this.state.tempoTimerMinutes = Math.max(0, this.state.tempoTimerMinutes - dtMin);
        if (this.state.tempoTimerMinutes === 0) {
          this.state.tempoDrainMultiplier = 1;
        }
      }
      const scoreMultiplier = this.state.ourScore < this.state.oppScore ? 1.28 : this.state.ourScore > this.state.oppScore ? 0.94 : 1.04;
      let totalStamina = 0;
      let redZoneCount = 0;
      let freshBoostCount = 0;
      for (const player of this.state.pitch) {
        if (player.boostMinutes > 0) {
          player.boostMinutes = Math.max(0, player.boostMinutes - dtMin);
          freshBoostCount += 1;
        }
        const drainPerMin = player.baseDrain * scoreMultiplier * this.state.tempoDrainMultiplier * player.drainModifier * (player.injured ? 0.5 : 1);
        player.stamina = Math.max(0, player.stamina - drainPerMin * dtMin);
        totalStamina += player.stamina;
        if (player.stamina < 30) {
          redZoneCount += 1;
        }
        if (!player.injured && player.stamina < 15) {
          player.lowStaminaMinutes += dtMin;
          if (player.lowStaminaMinutes >= 6.5) {
            player.injured = true;
            player.lowStaminaMinutes = 0;
            this.state.injuries += 1;
            const lostSub = this.state.subsRemaining > 0;
            if (lostSub) {
              this.state.subsRemaining -= 1;
            }
            this.state.morale = Math.max(15, this.state.morale - 12);
            this.state.shape = Math.max(20, this.state.shape - 10);
            this.state.momentumOpp += 24;
            const injuryMsg = lostSub ? `\u0625\u0635\u0627\u0628\u0629! ${player.name} \u0648\u0642\u0639 \u0648\u062E\u0633\u0631\u062A \u062A\u0628\u062F\u064A\u0644!` : `\u0625\u0635\u0627\u0628\u0629! ${player.name} \u0627\u062A\u0635\u0627\u0628 \u0648\u0645\u0641\u064A\u0634 \u062A\u0628\u062F\u064A\u0644\u0627\u062A!`;
            this.state.tickerText = injuryMsg;
            this.callbacks.onWhistle("short");
            this.callbacks.onCrowd("groan");
            this.callbacks.onToast(injuryMsg, "danger");
          }
        } else if (player.stamina >= 15) {
          player.lowStaminaMinutes = Math.max(0, player.lowStaminaMinutes - dtMin * 0.5);
        }
      }
      const avgStamina = totalStamina / this.state.pitch.length;
      const ourGain = (avgStamina * 0.014 + this.state.morale * 0.011 + freshBoostCount * 0.72 - redZoneCount * 0.22) * dtMin;
      const oppGain = (0.88 + redZoneCount * 0.34 + this.state.injuries * 0.35 + (100 - this.state.shape) * 0.014 + (this.state.minute > 10 && this.state.oppScore === 0 ? 0.32 : 0)) * dtMin;
      this.state.momentumOur += Math.max(0.12, ourGain) * (0.85 + this.nextRand() * 0.3);
      this.state.momentumOpp += Math.max(0.12, oppGain) * (0.85 + this.nextRand() * 0.3);
      if (this.state.momentumOur >= 100) {
        this.state.momentumOur = 10;
        this.state.ourScore += 1;
        this.state.morale = Math.min(100, this.state.morale + 10);
        const latestSub = this.state.subHistory[this.state.subHistory.length - 1];
        if (latestSub && this.state.minute - latestSub.minute <= 24) {
          latestSub.goalsAfter += 1;
          latestSub.impactScore += 24;
        }
        const scorer = this.pickScorerName();
        const goalMsg = `\u062C\u0648\u0648\u0648\u0648\u0644! ${scorer} \u062D\u0637\u0647\u0627 \u0641\u064A \u0627\u0644\u0645\u0642\u0635! (${toArabicDigits(this.state.ourScore)} - ${toArabicDigits(this.state.oppScore)})`;
        this.state.tickerText = goalMsg;
        this.callbacks.onCrowd("cheer");
        this.callbacks.onToast(goalMsg, "good");
      } else if (this.state.momentumOpp >= 100) {
        this.state.momentumOpp = 14;
        this.state.oppScore += 1;
        this.state.morale = Math.max(20, this.state.morale - 10);
        const oppMsg = `\u0627\u0644\u062E\u0635\u0645 \u062C\u0627\u0628 \u062C\u0648\u0644! \u0627\u0644\u0646\u062A\u064A\u062C\u0629 \u0628\u0642\u062A ${toArabicDigits(this.state.ourScore)} - ${toArabicDigits(this.state.oppScore)} \u0648\u0627\u0644\u0637\u0627\u0642\u0629 \u0647\u062A\u0646\u0632\u0644 \u0623\u0633\u0631\u0639!`;
        this.state.tickerText = oppMsg;
        this.callbacks.onCrowd("groan");
        this.callbacks.onToast(oppMsg, "danger");
      }
      if (this.state.minute - this.lastShoutMinute >= 11) {
        this.lastShoutMinute = this.state.minute;
        const shoutIdx = Math.floor(this.nextRand() * TOUCHLINE_SHOUTS.length);
        this.state.tickerText = TOUCHLINE_SHOUTS[shoutIdx] ?? TOUCHLINE_SHOUTS[0];
      }
      this.checkMatchEvents();
      if (this.state.minute >= 90) {
        this.state.minute = 90;
        this.state.screen = "gameover";
        this.state.activeEvent = null;
        this.callbacks.onWhistle("fulltime");
        this.callbacks.onMatchEnd();
      }
    }
    pickScorerName() {
      const attackers = this.state.pitch.filter((p) => p.group === "fwd" || p.group === "mid");
      const best = [...attackers].sort((a, b) => b.stamina - a.stamina)[0];
      return best ? best.name : "\u0627\u0644\u0645\u0647\u0627\u062C\u0645";
    }
    checkMatchEvents() {
      const m = this.state.minute;
      const triggered = this.state.triggeredEvents;
      if (m >= 24 && !triggered.includes("evt_right_flank")) {
        triggered.push("evt_right_flank");
        this.state.activeEvent = buildRightFlankEvent(this.state);
        this.callbacks.onEventOpen();
        return;
      }
      if (m >= 18 && !triggered.includes("evt_limping")) {
        const tired = this.state.pitch.find(
          (p) => p.group !== "gk" && !p.injured && p.stamina < 30 && p.stamina > 8
        );
        if (tired) {
          triggered.push("evt_limping");
          this.state.activeEvent = buildLimpingEvent(this.state, tired);
          this.callbacks.onEventOpen();
          return;
        }
      }
      if (m >= 56 && !triggered.includes("evt_crowd_sub")) {
        triggered.push("evt_crowd_sub");
        this.state.activeEvent = buildCrowdSubEvent(this.state);
        this.callbacks.onEventOpen();
      }
    }
  };
;
function goldShieldSvg(idPrefix) {
    return `
    <svg viewBox="0 0 64 72" width="100%" height="100%" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <defs>
        <linearGradient id="${idPrefix}-shieldGold" x1="8" y1="6" x2="56" y2="66" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#fef08a"/>
          <stop offset="48%" stop-color="#eab308"/>
          <stop offset="100%" stop-color="#a16207"/>
        </linearGradient>
        <linearGradient id="${idPrefix}-shieldInner" x1="32" y1="12" x2="32" y2="62" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#991b1b"/>
          <stop offset="100%" stop-color="#18181b"/>
        </linearGradient>
      </defs>
      <path d="M32 3L57 12V34C57 50.5 46.2 63.2 32 69C17.8 63.2 7 50.5 7 34V12L32 3Z" fill="url(#${idPrefix}-shieldGold)"/>
      <path d="M32 8.5L51.8 15.6V33.6C51.8 47.4 43.1 58 32 63.1C20.9 58 12.2 47.4 12.2 33.6V15.6L32 8.5Z" fill="url(#${idPrefix}-shieldInner)"/>
      <path d="M32 16L35.4 25.5L45.5 25.8L37.5 32L40.4 41.6L32 35.9L23.6 41.6L26.5 32L18.5 25.8L28.6 25.5L32 16Z" fill="#facc15"/>
    </svg>
  `;
  }
;
function speakerSvg(muted) {
    if (muted) {
      return `
      <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
        <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/>
        <line x1="22" y1="9" x2="16" y2="15"/>
        <line x1="16" y1="9" x2="22" y2="15"/>
      </svg>
    `;
    }
    return `
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
      <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/>
      <path d="M15.54 8.46a5 5 0 0 1 0 7.07"/>
      <path d="M19.07 4.93a10 10 0 0 1 0 14.14"/>
    </svg>
  `;
  }
;
function staminaTier(val) {
    if (val >= 60) return "high";
    if (val >= 30) return "mid";
    return "low";
  }
;
var MatchUI = class {
    screenStart = document.getElementById("screen-start");
    screenMatch = document.getElementById("screen-match");
    screenEnd = document.getElementById("screen-end");
    startCrest = document.getElementById("start-crest");
    headerCrest = document.getElementById("header-crest");
    scoreDisplay = document.getElementById("score-display");
    clockDisplay = document.getElementById("clock-display");
    subsDisplay = document.getElementById("subs-display");
    coachTicker = document.getElementById("coach-ticker");
    btnMute = document.getElementById("btn-mute");
    pitchList = document.getElementById("pitch-list");
    benchStrip = document.getElementById("bench-strip");
    btnSub = document.getElementById("btn-sub");
    btnSubLabel = document.getElementById("btn-sub-label");
    btnSubDetail = document.getElementById("btn-sub-detail");
    eventModal = document.getElementById("event-modal");
    eventMinuteBadge = document.getElementById("event-minute-badge");
    eventTitle = document.getElementById("event-title");
    eventDesc = document.getElementById("event-desc");
    eventChoices = document.getElementById("event-choices");
    toastBanner = document.getElementById("toast-banner");
    endResultLabel = document.getElementById("end-result-label");
    endScore = document.getElementById("end-score");
    endRatingTitle = document.getElementById("end-rating-title");
    endRatingQuote = document.getElementById("end-rating-quote");
    endMvpSub = document.getElementById("end-mvp-sub");
    endStatsGrid = document.getElementById("end-stats-grid");
    pitchRowNodes = /* @__PURE__ */ new Map();
    benchCardNodes = /* @__PURE__ */ new Map();
    lastEventId = null;
    toastTimeout = null;
    handlers;
    constructor(handlers) {
      this.handlers = handlers;
      this.startCrest.innerHTML = goldShieldSvg("start");
      this.headerCrest.innerHTML = goldShieldSvg("header");
      const btnStart = document.getElementById("btn-start");
      const btnReplay = document.getElementById("btn-replay");
      btnStart?.addEventListener("click", () => this.handlers.onStart());
      btnReplay?.addEventListener("click", () => this.handlers.onReplay());
      this.btnSub.addEventListener("click", () => this.handlers.onConfirmSub());
      this.btnMute.addEventListener("click", () => this.handlers.onToggleMute());
    }
    showToast(message, tone) {
      this.toastBanner.textContent = message;
      this.toastBanner.className = `toast-banner ${tone === "neutral" ? "" : tone}`;
      if (this.toastTimeout !== null) {
        window.clearTimeout(this.toastTimeout);
      }
      this.toastTimeout = window.setTimeout(() => {
        this.toastBanner.classList.add("hidden");
        this.toastTimeout = null;
      }, 2600);
    }
    render(state) {
      this.screenStart.classList.toggle("active", state.screen === "title");
      this.screenMatch.classList.toggle("active", state.screen === "playing");
      this.screenEnd.classList.toggle("active", state.screen === "gameover");
      this.btnMute.innerHTML = speakerSvg(state.muted);
      this.btnMute.classList.toggle("muted", state.muted);
      this.btnMute.setAttribute("aria-label", state.muted ? "\u062A\u0634\u063A\u064A\u0644 \u0627\u0644\u0635\u0648\u062A" : "\u0643\u062A\u0645 \u0627\u0644\u0635\u0648\u062A");
      if (state.screen === "playing") {
        this.renderMatch(state);
      } else if (state.screen === "gameover") {
        this.renderEnd(state);
      }
    }
    ensureMatchNodes(state) {
      if (this.pitchRowNodes.size === 0) {
        this.pitchList.innerHTML = "";
        for (const player of state.pitch) {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "player-row";
          btn.dataset.pitchId = player.id;
          btn.innerHTML = `
          <span class="pos-badge"></span>
          <span class="player-name-wrap">
            <span class="player-name"></span>
            <span class="status-chip"></span>
          </span>
          <span class="stamina-track">
            <span class="stamina-fill high" style="width:100%"></span>
          </span>
          <span class="stamina-pct high">\u0661\u0660\u0660\u066A</span>
        `;
          btn.addEventListener("click", () => this.handlers.onSelectPitch(player.id));
          this.pitchList.appendChild(btn);
          this.pitchRowNodes.set(player.id, btn);
        }
      }
      if (this.benchCardNodes.size === 0) {
        this.benchStrip.innerHTML = "";
        for (const bench of state.bench) {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "bench-card";
          btn.dataset.benchId = bench.id;
          btn.innerHTML = `
          <span class="bench-pos pos-${bench.group}">${bench.positionLabel}</span>
          <span class="bench-name">${bench.name}</span>
          <span class="bench-state">\u0661\u0660\u0660\u066A</span>
        `;
          btn.addEventListener("click", () => this.handlers.onSelectBench(bench.id));
          this.benchStrip.appendChild(btn);
          this.benchCardNodes.set(bench.id, btn);
        }
      }
    }
    renderMatch(state) {
      this.ensureMatchNodes(state);
      this.scoreDisplay.textContent = `\u0625\u0646\u062A ${toArabicDigits(state.ourScore)} - ${toArabicDigits(state.oppScore)} \u0627\u0644\u062E\u0635\u0645`;
      this.clockDisplay.textContent = `\u0627\u0644\u062F\u0642\u064A\u0642\u0629 ${toArabicDigits(Math.floor(state.minute))}`;
      this.coachTicker.textContent = state.tickerText;
      let pipsHtml = `<span>\u062A\u0628\u062F\u064A\u0644\u0627\u062A</span>`;
      for (let i = 0; i < 3; i++) {
        const active = i < state.subsRemaining;
        pipsHtml += `<span class="sub-pip${active ? "" : " used"}"></span>`;
      }
      this.subsDisplay.innerHTML = pipsHtml;
      for (const p of state.pitch) {
        const btn = this.pitchRowNodes.get(p.id);
        if (!btn) continue;
        this.updatePitchRow(btn, p, state.selectedPitchId === p.id);
      }
      for (const b of state.bench) {
        const btn = this.benchCardNodes.get(b.id);
        if (!btn) continue;
        const isSelected = state.selectedBenchId === b.id;
        btn.classList.toggle("selected", isSelected);
        btn.classList.toggle("used", b.used);
        btn.disabled = b.used || state.subsRemaining <= 0;
        const stateEl = btn.querySelector(".bench-state");
        stateEl.textContent = b.used ? "\u0646\u0632\u0644" : isSelected ? "\u062F\u0627\u062E\u0644" : "\u0661\u0660\u0660\u066A";
      }
      const selPitch = state.pitch.find((p) => p.id === state.selectedPitchId);
      const selBench = state.bench.find((b) => b.id === state.selectedBenchId && !b.used);
      const ready = Boolean(selPitch && selBench && state.subsRemaining > 0);
      this.btnSub.disabled = !ready;
      this.btnSub.classList.toggle("ready", ready);
      this.btnSubLabel.textContent = "\u0628\u062F\u0651\u0644";
      if (state.subsRemaining <= 0) {
        this.btnSubDetail.textContent = "\u062A\u0628\u062F\u064A\u0644\u0627\u062A\u0643 \u062E\u0644\u0635\u062A.. \u0643\u0645\u0651\u0644 \u0628\u0627\u0644\u0644\u064A \u0641\u064A \u0627\u0644\u0645\u0644\u0639\u0628!";
      } else if (selPitch && selBench) {
        this.btnSubDetail.textContent = `${selBench.name} \u0645\u0643\u0627\u0646 ${selPitch.name}`;
      } else if (selPitch) {
        this.btnSubDetail.textContent = `\u0627\u062E\u062A\u0631\u062A ${selPitch.name}.. \u0627\u062E\u062A\u0627\u0631 \u0628\u062F\u064A\u0644 \u0645\u0646 \u0627\u0644\u062F\u0643\u0629`;
      } else if (selBench) {
        this.btnSubDetail.textContent = `\u0627\u062E\u062A\u0631\u062A ${selBench.name}.. \u0627\u062E\u062A\u0627\u0631 \u0644\u0627\u0639\u0628 \u062A\u0639\u0628\u0627\u0646`;
      } else {
        this.btnSubDetail.textContent = "\u0627\u062E\u062A\u0627\u0631 \u0644\u0627\u0639\u0628 \u062A\u0639\u0628\u0627\u0646 \u0648\u0628\u062F\u064A\u0644 \u0645\u0646 \u0627\u0644\u062F\u0643\u0629";
      }
      if (state.activeEvent) {
        this.eventModal.classList.remove("hidden");
        if (this.lastEventId !== state.activeEvent.id) {
          this.lastEventId = state.activeEvent.id;
          this.eventMinuteBadge.textContent = `\u0627\u0644\u062F\u0642\u064A\u0642\u0629 ${toArabicDigits(state.activeEvent.minute)}`;
          this.eventTitle.textContent = state.activeEvent.title;
          this.eventDesc.textContent = state.activeEvent.description;
          this.eventChoices.innerHTML = "";
          for (const choice of state.activeEvent.choices) {
            const cBtn = document.createElement("button");
            cBtn.type = "button";
            cBtn.className = "choice-btn";
            cBtn.innerHTML = `
            <span class="choice-title">${choice.label}</span>
            <span class="choice-effect">${choice.effectHint}</span>
          `;
            cBtn.addEventListener("click", () => this.handlers.onChooseEvent(choice.id));
            this.eventChoices.appendChild(cBtn);
          }
        }
      } else {
        this.eventModal.classList.add("hidden");
        this.lastEventId = null;
      }
    }
    updatePitchRow(btn, p, isSelected) {
      const pct = Math.max(0, Math.min(100, Math.round(p.stamina)));
      const tier = staminaTier(pct);
      btn.classList.toggle("selected", isSelected);
      btn.classList.toggle("danger", !p.injured && pct < 15);
      btn.classList.toggle("injured", p.injured);
      btn.classList.toggle("fresh-sub", p.isSubbedIn && p.boostMinutes > 0);
      const posEl = btn.querySelector(".pos-badge");
      posEl.className = `pos-badge pos-${p.group}`;
      posEl.textContent = p.positionLabel;
      const nameEl = btn.querySelector(".player-name");
      nameEl.textContent = p.name;
      const chipEl = btn.querySelector(".status-chip");
      if (isSelected) {
        chipEl.className = "status-chip chip-out";
        chipEl.textContent = "\u062E\u0627\u0631\u062C";
        chipEl.style.display = "inline-block";
      } else if (p.injured) {
        chipEl.className = "status-chip chip-injured";
        chipEl.textContent = "\u0645\u0635\u0627\u0628";
        chipEl.style.display = "inline-block";
      } else if (p.isSubbedIn && p.boostMinutes > 0) {
        chipEl.className = "status-chip chip-sub";
        chipEl.textContent = "\u0628\u062F\u064A\u0644";
        chipEl.style.display = "inline-block";
      } else {
        chipEl.style.display = "none";
      }
      const fillEl = btn.querySelector(".stamina-fill");
      fillEl.className = `stamina-fill ${tier}`;
      fillEl.style.width = `${pct}%`;
      const pctEl = btn.querySelector(".stamina-pct");
      pctEl.className = `stamina-pct ${tier}`;
      pctEl.textContent = `${toArabicDigits(pct)}\u066A`;
    }
    renderEnd(state) {
      const diff = state.ourScore - state.oppScore;
      if (diff > 0) {
        this.endResultLabel.textContent = "\u0645\u0628\u0631\u0648\u0643 \u064A\u0627 \u0643\u0648\u062A\u0634! \u0641\u0648\u0632 \u0645\u0633\u062A\u062D\u0642";
        this.endResultLabel.style.color = "#4ade80";
      } else if (diff === 0) {
        this.endResultLabel.textContent = "\u062A\u0639\u0627\u062F\u0644 \u0628\u0634\u0642 \u0627\u0644\u0623\u0646\u0641\u0633!";
        this.endResultLabel.style.color = "#facc15";
      } else {
        this.endResultLabel.textContent = "\u0647\u0627\u0631\u062F\u0644\u0643.. \u0627\u0644\u0645\u0627\u062A\u0634 \u0631\u0627\u062D \u0645\u0646\u0646\u0627";
        this.endResultLabel.style.color = "#f87171";
      }
      this.endScore.textContent = `\u0625\u0646\u062A ${toArabicDigits(state.ourScore)} - ${toArabicDigits(state.oppScore)} \u0627\u0644\u062E\u0635\u0645`;
      const rating = computeCoachRating(state);
      this.endRatingTitle.textContent = rating.title;
      this.endRatingQuote.textContent = rating.quote;
      if (state.subHistory.length === 0) {
        this.endMvpSub.textContent = "\u0645\u0639\u0645\u0644\u062A\u0634 \u0648\u0644\u0627 \u062A\u0628\u062F\u064A\u0644 \u0637\u0648\u0644 \u0627\u0644\u0669\u0660 \u062F\u0642\u064A\u0642\u0629! \u0627\u0644\u0644\u0639\u064A\u0628\u0629 \u0647\u062A\u0631\u0641\u0639 \u0639\u0644\u064A\u0643 \u0642\u0636\u064A\u0629.";
      } else {
        const bestSub = [...state.subHistory].sort((a, b) => b.impactScore - a.impactScore)[0];
        const goalNote = bestSub.goalsAfter > 0 ? ` \u0648\u062C\u0627\u0628 \u0628\u0639\u062F\u0647 ${toArabicDigits(bestSub.goalsAfter)} \u062C\u0648\u0644 \u0644\u0644\u0641\u0631\u064A\u0642!` : " \u0648\u0623\u0646\u0642\u0630 \u0627\u0644\u0641\u0631\u064A\u0642 \u0645\u0646 \u0627\u0644\u0627\u0646\u0647\u064A\u0627\u0631!";
        this.endMvpSub.textContent = `\u0627\u0644\u062F\u0642\u064A\u0642\u0629 ${toArabicDigits(bestSub.minute)}: \u0646\u0632\u0648\u0644 ${bestSub.inName} \u0645\u0643\u0627\u0646 ${bestSub.outName} (\u0637\u0627\u0642\u062A\u0647 \u0643\u0627\u0646\u062A ${toArabicDigits(bestSub.outStamina)}\u066A)${goalNote}`;
      }
      const avgStamina = Math.round(
        state.pitch.reduce((sum, p) => sum + p.stamina, 0) / state.pitch.length
      );
      this.endStatsGrid.innerHTML = `
      <div class="stat-box">
        <span class="stat-val">${toArabicDigits(state.subsUsed)} / \u0663</span>
        <span class="stat-lbl">\u062A\u0628\u062F\u064A\u0644\u0627\u062A</span>
      </div>
      <div class="stat-box">
        <span class="stat-val">${toArabicDigits(state.injuries)}</span>
        <span class="stat-lbl">\u0625\u0635\u0627\u0628\u0627\u062A</span>
      </div>
      <div class="stat-box">
        <span class="stat-val">${toArabicDigits(avgStamina)}\u066A</span>
        <span class="stat-lbl">\u0645\u062A\u0648\u0633\u0637 \u0627\u0644\u0637\u0627\u0642\u0629</span>
      </div>
    `;
    }
  };
;
function bootstrap() {
    const audio = new MatchAudio();
    let ui;
    const engine = new MatchEngine({
      onToast: (message, tone) => {
        ui.showToast(message, tone);
      },
      onWhistle: (kind) => {
        audio.playWhistle(kind);
      },
      onCrowd: (kind) => {
        audio.playCrowdReaction(kind);
      },
      onEventOpen: () => {
        audio.playEventAlert();
        ui.render(engine.state);
      },
      onMatchEnd: () => {
        audio.stopCrowdBed();
        ui.render(engine.state);
      }
    });
    const startOrRestart = () => {
      audio.unlock();
      engine.state.muted = audio.isMuted();
      engine.startNewMatch();
      audio.startCrowdBed();
      ui.render(engine.state);
    };
    ui = new MatchUI({
      onStart: startOrRestart,
      onReplay: startOrRestart,
      onSelectPitch: (pitchId) => {
        audio.unlock();
        audio.playTap(false);
        engine.selectPitchPlayer(pitchId);
        ui.render(engine.state);
      },
      onSelectBench: (benchId) => {
        audio.unlock();
        audio.playTap(true);
        engine.selectBenchPlayer(benchId);
        ui.render(engine.state);
      },
      onConfirmSub: () => {
        audio.unlock();
        const ok = engine.performSubstitution();
        if (ok) {
          audio.playSubConfirm();
        }
        ui.render(engine.state);
      },
      onToggleMute: () => {
        const muted = audio.toggleMute();
        engine.state.muted = muted;
        ui.render(engine.state);
      },
      onChooseEvent: (choiceId) => {
        audio.unlock();
        audio.playTap(true);
        engine.resolveActiveEvent(choiceId);
        ui.render(engine.state);
      }
    });
    engine.state.muted = audio.isMuted();
    ui.render(engine.state);
    window.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        if (engine.state.screen === "title" || engine.state.screen === "gameover") {
          e.preventDefault();
          startOrRestart();
        }
      }
    });
    let lastTime = performance.now();
    const loop = (now) => {
      const dt = Math.max(0, (now - lastTime) / 1e3);
      lastTime = now;
      if (engine.state.screen === "playing") {
        engine.step(dt);
        ui.render(engine.state);
      }
      window.requestAnimationFrame(loop);
    };
    window.requestAnimationFrame(loop);
    const handle = {
      get state() {
        const s = engine.state;
        const avgStamina = Math.round(
          s.pitch.reduce((sum, p) => sum + p.stamina, 0) / s.pitch.length
        );
        return {
          screen: s.screen,
          score: s.ourScore,
          lives: s.subsRemaining,
          minute: Math.floor(s.minute),
          ourScore: s.ourScore,
          oppScore: s.oppScore,
          subsRemaining: s.subsRemaining,
          injuries: s.injuries,
          muted: s.muted,
          activeEventId: s.activeEvent ? s.activeEvent.id : null,
          player: {
            selectedPitchId: s.selectedPitchId,
            selectedBenchId: s.selectedBenchId,
            avgStamina
          }
        };
      },
      sim(seconds) {
        const steps = Math.max(1, Math.ceil(seconds / 0.1));
        const dt = seconds / steps;
        for (let i = 0; i < steps; i++) {
          if (engine.state.activeEvent) {
            const firstChoice = engine.state.activeEvent.choices[0];
            if (firstChoice) {
              engine.resolveActiveEvent(firstChoice.id);
            }
          }
          engine.step(dt);
        }
        ui.render(engine.state);
      },
      pause() {
        engine.state.paused = true;
      },
      resume() {
        engine.state.paused = false;
      },
      startMatch: startOrRestart,
      makeSub(pitchId, benchId) {
        const ok = engine.performSubstitution(pitchId, benchId);
        ui.render(engine.state);
        return ok;
      }
    };
    window.game = handle;
  }
;
if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bootstrap);
  } else {
    bootstrap();
  }
;
