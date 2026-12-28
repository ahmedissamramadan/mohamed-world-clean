var GameEngine = class {
    screen = "title";
    selectedTitleRound = 1;
    currentRound = 1;
    timeLeft = 45;
    hype = 35;
    toxicity = 10;
    score = 0;
    combo = 0;
    maxCombo = 0;
    correctCount = 0;
    wrongCount = 0;
    shieldCharge = 0;
    shieldTimeLeft = 0;
    paused = false;
    backgroundPaused = false;
    pauseReason = "\u062E\u062F \u0646\u0641\u0633\u0643 \u064A\u0627 \u0645\u0648\u062F \u0648\u0627\u0631\u062C\u0639 \u0643\u0645\u0644 \u0625\u062F\u0627\u0631\u0629 \u0627\u0644\u0634\u0627\u062A!";
    messages = [];
    selectedMessageId = null;
    selectionTimeLeft = 0;
    expiredShakeMessageId = null;
    expiredShakeTimer = 0;
    lastReaction = "\u0627\u0644\u062C\u0645\u0647\u0648\u0631 \u0645\u0633\u062A\u0646\u064A \u0634\u063A\u0644\u0643 \u064A\u0627 \u0645\u0648\u062F!";
    lastReactionTone = "neutral";
    mohamedLine = "\u0627\u0644\u0643\u0627\u0628\u062A\u0646 \u0645\u062D\u0645\u062F: \u0645\u0646\u0648\u0631\u064A\u0646 \u064A\u0627 \u0623\u062D\u0644\u0649 \u062C\u0645\u0647\u0648\u0631!";
    ruleBannerText = "";
    ruleBannerTimer = 0;
    lastResult = null;
    save = structuredClone(DEFAULT_SAVE);
    nextMsgId = 1;
    spawnTimer = 0.6;
    lastLegendRoundSpawned = 0;
    callbacks;
    unsubscribeAutoSave = null;
    constructor(callbacks) {
      this.callbacks = callbacks;
    }
    async initStorage() {
      try {
        const loaded = await loadState("hype_troll_save_v1", DEFAULT_SAVE);
        const stars = Array.isArray(loaded?.bestStars) ? [0, 1, 2, 3, 4].map((i) => {
          const v = Number(loaded.bestStars?.[i]);
          return Number.isFinite(v) ? Math.max(0, Math.min(3, Math.round(v))) : 0;
        }) : [...DEFAULT_SAVE.bestStars];
        const unlocked = Number.isFinite(Number(loaded?.unlockedRound)) ? Math.max(1, Math.min(5, Math.round(Number(loaded.unlockedRound)))) : 1;
        const highScore = Number.isFinite(Number(loaded?.highScore)) ? Math.max(0, Math.round(Number(loaded.highScore))) : 0;
        this.save = {
          schemaVersion: 1,
          bestStars: stars,
          unlockedRound: unlocked,
          highScore
        };
        this.selectedTitleRound = Math.min(unlocked, 5);
      } catch {
        this.save = structuredClone(DEFAULT_SAVE);
      }
      this.unsubscribeAutoSave = registerAutoSave(
        () => ({ hype_troll_save_v1: this.save }),
        { intervalMs: 12e3 }
      );
      this.callbacks.onStateChange();
    }
    dispose() {
      this.unsubscribeAutoSave?.();
      this.unsubscribeAutoSave = null;
    }
    getRoundConfig(roundNum = this.currentRound) {
      return ROUNDS[Math.max(0, Math.min(ROUNDS.length - 1, roundNum - 1))];
    }
    getTotalStars() {
      return this.save.bestStars.reduce((sum, s) => sum + s, 0);
    }
    getMohamedMood() {
      if (this.screen === "final_results") return "celebrating";
      if (this.screen === "round_end") {
        return this.lastResult?.won ? "celebrating" : "defeated";
      }
      if (this.shieldTimeLeft > 0) return "shielded";
      if (this.toxicity >= 75) return "panicked";
      if (this.toxicity >= 48) return "stressed";
      if (this.hype >= 72 || this.combo >= 5) return "hyped";
      return "happy";
    }
    goToTitle() {
      this.screen = "title";
      this.paused = false;
      this.backgroundPaused = false;
      this.selectedMessageId = null;
      this.selectionTimeLeft = 0;
      this.expiredShakeMessageId = null;
      this.expiredShakeTimer = 0;
      this.messages = [];
      this.ruleBannerTimer = 0;
      this.callbacks.onStateChange();
    }
    goToFinalResults() {
      this.screen = "final_results";
      this.paused = false;
      this.backgroundPaused = false;
      this.selectedMessageId = null;
      this.selectionTimeLeft = 0;
      this.expiredShakeMessageId = null;
      this.expiredShakeTimer = 0;
      this.callbacks.onStateChange();
    }
    startRound(roundNum) {
      const cfg = this.getRoundConfig(roundNum);
      this.currentRound = cfg.round;
      this.selectedTitleRound = cfg.round;
      this.screen = "playing";
      this.paused = false;
      this.backgroundPaused = false;
      this.timeLeft = cfg.duration;
      this.hype = 35;
      this.toxicity = 10;
      this.score = 0;
      this.combo = 0;
      this.maxCombo = 0;
      this.correctCount = 0;
      this.wrongCount = 0;
      this.shieldCharge = 0;
      this.shieldTimeLeft = 0;
      this.messages = [];
      this.selectedMessageId = null;
      this.selectionTimeLeft = 0;
      this.expiredShakeMessageId = null;
      this.expiredShakeTimer = 0;
      this.spawnTimer = 0.35;
      this.lastLegendRoundSpawned = 0;
      this.lastReaction = "\u0627\u0644\u0628\u062B \u0628\u062F\u0623! \u0627\u0636\u063A\u0637 \u0639\u0644\u0649 \u0631\u0633\u0627\u0644\u0629 \u0648\u0627\u062E\u062A\u0627\u0631 \u0627\u0644\u0642\u0631\u0627\u0631 \u0627\u0644\u0635\u062D!";
      this.lastReactionTone = "neutral";
      this.mohamedLine = `\u0627\u0644\u0643\u0627\u0628\u062A\u0646 \u0645\u062D\u0645\u062F: \u0623\u0647\u0644\u0627 \u0628\u064A\u0643\u0645 \u0641\u064A ${cfg.title}!`;
      if (cfg.ruleAlert) {
        this.ruleBannerText = cfg.ruleAlert;
        this.ruleBannerTimer = 4.6;
        this.callbacks.onRuleAlert(cfg.ruleAlert);
      } else {
        this.ruleBannerText = "";
        this.ruleBannerTimer = 0;
      }
      this.spawnMessage(true);
      this.spawnMessage(false);
      this.callbacks.onStateChange();
    }
    isSimulationPaused() {
      return this.paused || this.backgroundPaused;
    }
    setBackgroundPaused(paused) {
      if (paused) {
        if (this.screen !== "playing" || this.backgroundPaused) return;
        this.backgroundPaused = true;
        this.callbacks.onStateChange();
      } else {
        if (!this.backgroundPaused) return;
        this.backgroundPaused = false;
        this.callbacks.onStateChange();
      }
    }
    pause(reason = "\u062E\u062F \u0646\u0641\u0633\u0643 \u064A\u0627 \u0645\u0648\u062F \u0648\u0627\u0631\u062C\u0639 \u0643\u0645\u0644 \u0625\u062F\u0627\u0631\u0629 \u0627\u0644\u0634\u0627\u062A!") {
      if (this.screen !== "playing" || this.paused) return;
      this.paused = true;
      this.pauseReason = reason;
      this.callbacks.onStateChange();
    }
    resume() {
      if (this.screen !== "playing" || !this.paused) return;
      this.paused = false;
      this.backgroundPaused = false;
      this.callbacks.onStateChange();
    }
    selectMessage(id) {
      if (this.screen !== "playing" || this.isSimulationPaused()) return;
      const msg = this.messages.find((m) => m.id === id && m.state === "active");
      if (!msg) return;
      this.selectedMessageId = msg.id;
      this.selectionTimeLeft = SELECTION_DURATION;
      if (this.expiredShakeMessageId === msg.id) {
        this.expiredShakeMessageId = null;
        this.expiredShakeTimer = 0;
      }
      this.callbacks.onStateChange();
    }
    cycleSelection(dir) {
      if (this.screen !== "playing" || this.isSimulationPaused()) return;
      const active = this.messages.filter((m) => m.state === "active");
      if (active.length === 0) return;
      const idx = active.findIndex((m) => m.id === this.selectedMessageId);
      if (idx === -1) {
        this.selectedMessageId = active[0].id;
      } else {
        const nextIdx = (idx + dir + active.length) % active.length;
        this.selectedMessageId = active[nextIdx].id;
      }
      this.selectionTimeLeft = SELECTION_DURATION;
      if (this.expiredShakeMessageId === this.selectedMessageId) {
        this.expiredShakeMessageId = null;
        this.expiredShakeTimer = 0;
      }
      this.callbacks.onStateChange();
    }
    activateShield() {
      if (this.screen !== "playing" || this.isSimulationPaused()) return false;
      if (this.shieldCharge < 100 || this.shieldTimeLeft > 0) return false;
      this.shieldCharge = 0;
      this.shieldTimeLeft = 6;
      this.toxicity = Math.max(0, this.toxicity - 22);
      this.hype = Math.min(100, this.hype + 8);
      this.lastReaction = "\u062F\u0631\u0639 \u0627\u0644\u062D\u0645\u0627\u0633 \u0634\u063A\u0627\u0644! \u0627\u0644\u0634\u0627\u062A \u0647\u0627\u062F\u064A \u0648\u0627\u0644\u0633\u0645\u0651\u064A\u0629 \u0628\u062A\u0646\u0632\u0644! \u{1F6E1}\uFE0F\u2728";
      this.lastReactionTone = "ok";
      this.mohamedLine = "\u0627\u0644\u0643\u0627\u0628\u062A\u0646 \u0645\u062D\u0645\u062F: \u062F\u0631\u0639 \u0627\u0644\u062D\u0645\u0627\u0633 \u064A\u0627 \u0639\u0627\u0644\u0645\u064A! \u062E\u062F \u0646\u0641\u0633\u0643!";
      this.callbacks.onShieldActivate();
      this.callbacks.onStateChange();
      return true;
    }
    getExpectedAction(type) {
      const cfg = this.getRoundConfig();
      switch (type) {
        case "HYPE":
        case "LEGEND":
          return "pin";
        case "TROLL":
        case "SPAM":
          return "delete";
        case "QUESTION":
          return "reply";
        case "RUMOR":
          return cfg.rumorAction;
      }
    }
    applyAction(action) {
      if (this.screen !== "playing" || this.isSimulationPaused()) return false;
      if (this.selectedMessageId === null) {
        this.lastReaction = "\u0627\u0636\u063A\u0637 \u0639\u0644\u0649 \u0631\u0633\u0627\u0644\u0629 \u0645\u0646 \u0627\u0644\u0634\u0627\u062A \u0627\u0644\u0623\u0648\u0644 \u0639\u0634\u0627\u0646 \u062A\u062E\u062A\u0627\u0631 \u0644\u0647\u0627 \u0642\u0631\u0627\u0631!";
        this.lastReactionTone = "neutral";
        this.callbacks.onStateChange();
        return false;
      }
      const msg = this.messages.find((m) => m.id === this.selectedMessageId && m.state === "active");
      if (!msg) {
        this.selectedMessageId = null;
        this.selectionTimeLeft = 0;
        this.callbacks.onStateChange();
        return false;
      }
      const expected = this.getExpectedAction(msg.type);
      const isCorrect = action === expected;
      const cfg = this.getRoundConfig();
      if (isCorrect) {
        msg.state = "resolved_ok";
        msg.resolveTimer = 0.45;
        this.correctCount += 1;
        this.combo += 1;
        this.maxCombo = Math.max(this.maxCombo, this.combo);
        const comboBonus = Math.min(this.combo, 10) * 10;
        if (msg.isLegend) {
          this.hype = Math.min(100, this.hype + 18);
          this.toxicity = Math.max(0, this.toxicity - 10);
          this.shieldCharge = Math.min(100, this.shieldCharge + 30);
          this.score += 250 + comboBonus;
          this.lastReaction = REACTIONS_LEGEND_PIN[Math.floor(Math.random() * REACTIONS_LEGEND_PIN.length)];
          this.mohamedLine = "\u0627\u0644\u0643\u0627\u0628\u062A\u0646 \u0645\u062D\u0645\u062F: \u064A\u0627 \u0633\u0644\u0627\u0645! \u0646\u0648\u0631\u062A\u0646\u0627 \u064A\u0627 \u0636\u064A\u0641\u0646\u0627 \u0627\u0644\u0623\u0633\u0637\u0648\u0631\u064A!";
          this.callbacks.onDecision(true, true, this.combo, this.lastReaction, "\u0636\u064A\u0641 \u0623\u0633\u0637\u0648\u0631\u064A! +\u0661\u0668 \u062D\u0645\u0627\u0633");
        } else {
          const hypeGain = msg.type === "HYPE" ? 9 : msg.type === "QUESTION" ? 7 : 5;
          const toxicDrop = msg.type === "TROLL" || msg.type === "SPAM" ? 5 : msg.type === "RUMOR" && cfg.rumorAction === "delete" ? 5 : 2;
          this.hype = Math.min(100, this.hype + hypeGain);
          this.toxicity = Math.max(0, this.toxicity - toxicDrop);
          this.shieldCharge = Math.min(100, this.shieldCharge + (this.shieldTimeLeft > 0 ? 0 : 15));
          this.score += 100 + comboBonus;
          this.lastReaction = REACTIONS_OK[Math.floor(Math.random() * REACTIONS_OK.length)];
          this.mohamedLine = this.combo >= 4 ? `\u0627\u0644\u0643\u0627\u0628\u062A\u0646 \u0645\u062D\u0645\u062F: \u0643\u0648\u0645\u0628\u0648 x${this.combo}! \u0625\u0646\u062A \u0646\u0627\u0631 \u064A\u0627 \u0645\u0648\u062F!` : "\u0627\u0644\u0643\u0627\u0628\u062A\u0646 \u0645\u062D\u0645\u062F: \u0639\u0627\u0634 \u064A\u0627 \u0628\u0637\u0644\u060C \u0625\u062F\u0627\u0631\u0629 \u0634\u0627\u062A \u0639\u0644\u0649 \u0623\u0639\u0644\u0649 \u0645\u0633\u062A\u0648\u0649!";
          this.callbacks.onDecision(true, false, this.combo, this.lastReaction, `+${hypeGain} \u062D\u0645\u0627\u0633`);
        }
        this.lastReactionTone = "ok";
      } else {
        msg.state = "resolved_bad";
        msg.resolveTimer = 0.55;
        this.wrongCount += 1;
        this.combo = 0;
        let hypePenalty = 4;
        let toxicPenalty = 9;
        let reaction = REACTIONS_WRONG.wrongQuestion;
        if (msg.isLegend) {
          hypePenalty = 10;
          toxicPenalty = 4;
          reaction = REACTIONS_WRONG.legendMissed;
        } else if (msg.type === "HYPE" && action === "delete") {
          hypePenalty = 14;
          toxicPenalty = 8;
          reaction = REACTIONS_WRONG.deletedHype;
        } else if (msg.type === "TROLL" && action === "pin") {
          hypePenalty = 10;
          toxicPenalty = 22;
          reaction = REACTIONS_WRONG.pinnedTroll;
        } else if (msg.type === "TROLL" && action === "ignore") {
          hypePenalty = 5;
          toxicPenalty = 15;
          reaction = REACTIONS_WRONG.ignoredTroll;
        } else if (msg.type === "TROLL" && action === "reply") {
          hypePenalty = 6;
          toxicPenalty = 14;
          reaction = REACTIONS_WRONG.repliedTroll;
        } else if (msg.type === "SPAM" && action === "pin") {
          hypePenalty = 8;
          toxicPenalty = 16;
          reaction = REACTIONS_WRONG.pinnedSpam;
        } else if (msg.type === "SPAM" && action === "reply") {
          hypePenalty = 6;
          toxicPenalty = 10;
          this.timeLeft = Math.max(0.5, this.timeLeft - 1.5);
          reaction = REACTIONS_WRONG.repliedSpam;
        } else if (msg.type === "SPAM" && action === "ignore") {
          hypePenalty = 4;
          toxicPenalty = 12;
          reaction = REACTIONS_WRONG.ignoredTroll;
        } else if (msg.type === "RUMOR") {
          if (cfg.rumorAction === "ignore") {
            hypePenalty = 6;
            toxicPenalty = 11;
            reaction = REACTIONS_WRONG.rumorShouldIgnore;
          } else {
            hypePenalty = 7;
            toxicPenalty = 16;
            reaction = REACTIONS_WRONG.rumorShouldDelete;
          }
        } else if (msg.type === "QUESTION") {
          hypePenalty = 8;
          toxicPenalty = 6;
          reaction = REACTIONS_WRONG.wrongQuestion;
        } else if (msg.type === "HYPE") {
          hypePenalty = 8;
          toxicPenalty = 4;
          reaction = REACTIONS_WRONG.deletedHype;
        }
        if (this.shieldTimeLeft > 0) {
          toxicPenalty = Math.round(toxicPenalty * 0.4);
        }
        this.hype = Math.max(0, this.hype - hypePenalty);
        this.toxicity = Math.min(100, this.toxicity + toxicPenalty);
        this.lastReaction = reaction;
        this.lastReactionTone = "bad";
        this.mohamedLine = this.toxicity >= 70 ? "\u0627\u0644\u0643\u0627\u0628\u062A\u0646 \u0645\u062D\u0645\u062F: \u0625\u0644\u062D\u0642 \u0627\u0644\u0634\u0627\u062A \u064A\u0627 \u0645\u0648\u062F! \u0627\u0644\u0628\u062B \u0647\u064A\u062A\u0642\u0641\u0644!" : "\u0627\u0644\u0643\u0627\u0628\u062A\u0646 \u0645\u062D\u0645\u062F: \u0631\u0643\u0651\u0632 \u0634\u0648\u064A\u0629 \u064A\u0627 \u0645\u0648\u062F\u060C \u0627\u0644\u062C\u0645\u0647\u0648\u0631 \u0632\u0639\u0644!";
        this.callbacks.onDecision(false, msg.isLegend, 0, reaction, `+${toxicPenalty} \u0633\u0645\u0651\u064A\u0629!`);
      }
      this.selectedMessageId = null;
      this.selectionTimeLeft = 0;
      if (this.toxicity >= 100) {
        this.finishRound("toxic_shutdown");
      } else {
        this.callbacks.onStateChange();
      }
      return isCorrect;
    }
    step(dt) {
      if (this.screen !== "playing" || this.isSimulationPaused() || !Number.isFinite(dt) || dt <= 0) {
        return;
      }
      const clampedDt = Math.min(0.1, Math.max(0, dt));
      const cfg = this.getRoundConfig();
      if (this.ruleBannerTimer > 0) {
        this.ruleBannerTimer = Math.max(0, this.ruleBannerTimer - clampedDt);
      }
      if (this.expiredShakeTimer > 0) {
        this.expiredShakeTimer = Math.max(0, this.expiredShakeTimer - clampedDt);
        if (this.expiredShakeTimer === 0) {
          this.expiredShakeMessageId = null;
        }
      }
      if (this.shieldTimeLeft > 0) {
        this.shieldTimeLeft = Math.max(0, this.shieldTimeLeft - clampedDt);
        this.toxicity = Math.max(0, this.toxicity - 2.6 * clampedDt);
      }
      this.timeLeft = Math.max(0, this.timeLeft - clampedDt);
      if (this.selectedMessageId !== null) {
        const selectedMsg = this.messages.find(
          (m) => m.id === this.selectedMessageId && m.state === "active"
        );
        if (!selectedMsg) {
          this.selectedMessageId = null;
          this.selectionTimeLeft = 0;
        } else {
          this.selectionTimeLeft = Math.max(0, this.selectionTimeLeft - clampedDt);
          if (this.selectionTimeLeft <= 0) {
            this.selectedMessageId = null;
            this.selectionTimeLeft = 0;
            this.expiredShakeMessageId = selectedMsg.id;
            this.expiredShakeTimer = 1.2;
            this.lastReaction = "\u0627\u0644\u0627\u062E\u062A\u064A\u0627\u0631 \u062E\u0644\u0635\u060C \u0627\u062E\u062A\u0627\u0631 \u062A\u0627\u0646\u064A!";
            this.lastReactionTone = "warn";
            this.callbacks.onSelectionExpire(selectedMsg);
          }
        }
      }
      let toxicExpired = false;
      for (let i = this.messages.length - 1; i >= 0; i--) {
        const m = this.messages[i];
        if (m.state !== "active") {
          m.resolveTimer -= clampedDt;
          if (m.resolveTimer <= 0) {
            this.messages.splice(i, 1);
          }
          continue;
        }
        if (m.id !== this.selectedMessageId) {
          const ageSpeed = this.shieldTimeLeft > 0 ? 0.35 : 1;
          m.age += clampedDt * ageSpeed;
        }
        if (this.shieldTimeLeft <= 0) {
          if (m.type === "TROLL") {
            this.toxicity = Math.min(100, this.toxicity + (cfg.toxicityDrift + 0.55) * clampedDt);
          } else if (m.type === "SPAM") {
            this.toxicity = Math.min(100, this.toxicity + (cfg.toxicityDrift + 0.35) * clampedDt);
          } else if (m.type === "RUMOR" && cfg.rumorAction === "delete") {
            this.toxicity = Math.min(100, this.toxicity + (cfg.toxicityDrift + 0.4) * clampedDt);
          }
        }
        if (m.age >= m.maxAge) {
          if (m.id === this.selectedMessageId) {
            this.selectedMessageId = null;
            this.selectionTimeLeft = 0;
          }
          const isDanger = m.type === "TROLL" || m.type === "SPAM" || m.type === "RUMOR" && cfg.rumorAction === "delete";
          if (isDanger && this.shieldTimeLeft <= 0) {
            this.toxicity = Math.min(100, this.toxicity + 9);
            this.combo = 0;
            toxicExpired = true;
          }
          this.messages.splice(i, 1);
        }
      }
      if (toxicExpired) {
        this.lastReaction = REACTIONS_WRONG.expiredToxic;
        this.lastReactionTone = "bad";
      }
      if (this.shieldTimeLeft <= 0) {
        this.spawnTimer -= clampedDt;
        if (this.spawnTimer <= 0) {
          const progress = 1 - this.timeLeft / cfg.duration;
          const interval = cfg.spawnIntervalStart + (cfg.spawnIntervalEnd - cfg.spawnIntervalStart) * progress;
          this.spawnTimer = interval;
          const activeCount = this.messages.filter((m) => m.state === "active").length;
          if (activeCount < cfg.maxActiveMessages) {
            this.spawnMessage(false);
          }
        }
      }
      if (this.toxicity >= 100) {
        this.finishRound("toxic_shutdown");
        return;
      }
      if (this.timeLeft <= 0) {
        this.finishRound("time_up");
        return;
      }
      this.callbacks.onStateChange();
    }
    spawnMessage(safeIntro) {
      const cfg = this.getRoundConfig();
      let type = "HYPE";
      let isLegend = false;
      const canSpawnLegend = !safeIntro && this.timeLeft < cfg.duration - 6 && this.lastLegendRoundSpawned < 2 && Math.random() < cfg.legendChance;
      if (canSpawnLegend) {
        type = "LEGEND";
        isLegend = true;
        this.lastLegendRoundSpawned += 1;
      } else if (safeIntro) {
        type = "HYPE";
      } else {
        type = this.pickWeightedType(cfg.weights);
      }
      let author;
      let text;
      let avatarColor;
      if (isLegend) {
        const pick = LEGEND_MESSAGES[Math.floor(Math.random() * LEGEND_MESSAGES.length)];
        author = pick.author;
        text = pick.text;
        avatarColor = "#f8c630";
      } else {
        author = FAN_NAMES[Math.floor(Math.random() * FAN_NAMES.length)];
        const pool = MESSAGE_POOLS[type];
        text = pool[Math.floor(Math.random() * pool.length)];
        avatarColor = AVATAR_COLORS[Math.floor(Math.random() * AVATAR_COLORS.length)];
      }
      const msg = {
        id: this.nextMsgId++,
        author,
        avatarColor,
        avatarInitial: isLegend ? "\u{1F451}" : author.trim().charAt(0),
        text,
        type,
        isLegend,
        age: 0,
        maxAge: isLegend ? cfg.messageLifetime + 2.5 : cfg.messageLifetime,
        state: "active",
        resolveTimer: 0
      };
      this.messages.push(msg);
      this.callbacks.onMessageSpawn(msg);
    }
    pickWeightedType(weights) {
      const entries = Object.entries(weights);
      const total = entries.reduce((sum, [, w]) => sum + w, 0);
      let r = Math.random() * total;
      for (const [key, w] of entries) {
        r -= w;
        if (r <= 0) return key;
      }
      return "HYPE";
    }
    finishRound(reason) {
      const won = reason === "time_up" && this.toxicity < 100;
      let stars = 0;
      if (won) {
        if (this.hype >= 75 && this.toxicity <= 40) {
          stars = 3;
        } else if (this.hype >= 48 && this.toxicity <= 70) {
          stars = 2;
        } else {
          stars = 1;
        }
      }
      const tip = getRoundTip(won, stars, this.currentRound, reason === "toxic_shutdown");
      this.lastResult = {
        round: this.currentRound,
        won,
        hype: Math.round(this.hype),
        toxicity: Math.round(this.toxicity),
        correctCount: this.correctCount,
        wrongCount: this.wrongCount,
        maxCombo: this.maxCombo,
        stars,
        tip,
        reason
      };
      if (won) {
        const idx = this.currentRound - 1;
        if (stars > this.save.bestStars[idx]) {
          this.save.bestStars[idx] = stars;
        }
        if (this.currentRound < 5 && this.save.unlockedRound <= this.currentRound) {
          this.save.unlockedRound = this.currentRound + 1;
        }
        if (this.score > this.save.highScore) {
          this.save.highScore = this.score;
        }
        void saveState("hype_troll_save_v1", this.save);
      }
      this.screen = "round_end";
      this.paused = false;
      this.backgroundPaused = false;
      this.selectedMessageId = null;
      this.selectionTimeLeft = 0;
      this.expiredShakeMessageId = null;
      this.expiredShakeTimer = 0;
      this.callbacks.onRoundEnd(this.lastResult);
      this.callbacks.onStateChange();
    }
    getSnapshot() {
      const mappedScreen = this.screen === "title" ? "title" : this.screen === "playing" ? "playing" : "gameover";
      return {
        screen: mappedScreen,
        uiScreen: this.screen,
        score: this.score,
        lives: Math.max(0, Math.round(100 - this.toxicity)),
        player: {
          mood: this.getMohamedMood(),
          combo: this.combo,
          shieldCharge: Math.round(this.shieldCharge),
          shieldActive: this.shieldTimeLeft > 0
        },
        round: this.currentRound,
        hype: Math.round(this.hype),
        toxicity: Math.round(this.toxicity),
        timeLeft: Number(this.timeLeft.toFixed(1)),
        paused: this.isSimulationPaused(),
        backgroundPaused: this.backgroundPaused,
        activeMessages: this.messages.filter((m) => m.state === "active").length,
        selectedMessageId: this.selectedMessageId,
        selectionTimeLeft: Number(this.selectionTimeLeft.toFixed(2)),
        totalStars: this.getTotalStars()
      };
    }
  };
;
function getEl(id) {
    const el = document.getElementById(id);
    if (!el) throw new Error(`Missing element #${id}`);
    return el;
  }
;
var fxCanvas = getEl("fx-canvas");
;
var fx = new CanvasFX(fxCanvas);
;
var sound = new SoundEngine();
;
var screenTitle = getEl("screen-title");
;
var screenPlay = getEl("screen-play");
;
var screenFinal = getEl("screen-final");
;
var modalPause = getEl("modal-pause");
;
var modalRoundEnd = getEl("modal-round-end");
;
var titleMohamedWrap = getEl("title-mohamed-wrap");
;
var titleRoundRow = getEl("title-round-row");
;
var titleTotalStars = getEl("title-total-stars");
;
var btnStartGame = getEl("btn-start-game");
;
var btnTitleMute = getEl("btn-title-mute");
;
var hudRound = getEl("hud-round");
;
var hudRoundName = getEl("hud-round-name");
;
var hudTimerText = getEl("hud-timer-text");
;
var hudTimerFill = getEl("hud-timer-fill");
;
var hudCombo = getEl("hud-combo");
;
var btnPlayMute = getEl("btn-play-mute");
;
var btnPlayPause = getEl("btn-play-pause");
;
var playMohamedWrap = getEl("play-mohamed-wrap");
;
var playMohamedSvg = getEl("play-mohamed-svg");
;
var mohamedStatusLine = getEl("mohamed-status-line");
;
var meterHypeFill = getEl("meter-hype-fill");
;
var meterHypeVal = getEl("meter-hype-val");
;
var meterToxicFill = getEl("meter-toxic-fill");
;
var meterToxicVal = getEl("meter-toxic-val");
;
var ruleStrip = getEl("rule-strip");
;
var ruleStripText = getEl("rule-strip-text");
;
var hudScoreText = getEl("hud-score-text");
;
var ruleAlertBanner = getEl("rule-alert-banner");
;
var chatQueueEl = getEl("chat-queue");
;
var reactionTicker = getEl("reaction-ticker");
;
var btnShield = getEl("btn-shield");
;
var shieldFill = getEl("shield-fill");
;
var shieldLabel = getEl("shield-label");
;
var actPin = getEl("act-pin");
;
var actDelete = getEl("act-delete");
;
var actReply = getEl("act-reply");
;
var actIgnore = getEl("act-ignore");
;
var pauseReasonEl = getEl("pause-reason");
;
var btnResume = getEl("btn-resume");
;
var btnPauseRestart = getEl("btn-pause-restart");
;
var btnPauseHome = getEl("btn-pause-home");
;
var roundEndTitle = getEl("round-end-title");
;
var roundEndStars = getEl("round-end-stars");
;
var resHype = getEl("res-hype");
;
var resToxic = getEl("res-toxic");
;
var resCorrect = getEl("res-correct");
;
var resTip = getEl("res-tip");
;
var btnNextRound = getEl("btn-next-round");
;
var btnRetryRound = getEl("btn-retry-round");
;
var btnRoundHome = getEl("btn-round-home");
;
var finalMohamedWrap = getEl("final-mohamed-wrap");
;
var finalHeadline = getEl("final-headline");
;
var finalStarsTotal = getEl("final-stars-total");
;
var finalRankText = getEl("final-rank-text");
;
var finalRoundsRow = getEl("final-rounds-row");
;
var btnFinalReplay = getEl("btn-final-replay");
;
var btnFinalHome = getEl("btn-final-home");
;
actPin.innerHTML = `${ICONS.pin}<span>\u062B\u0628\u0651\u062A</span>`;
;
actDelete.innerHTML = `${ICONS.delete}<span>\u0627\u0645\u0633\u062D</span>`;
;
actReply.innerHTML = `${ICONS.reply}<span>\u0631\u062F\u0651</span>`;
;
actIgnore.innerHTML = `${ICONS.ignore}<span>\u062A\u062C\u0627\u0647\u0644</span>`;
;
btnPlayPause.innerHTML = ICONS.pause;
;
var lastRenderedMood = null;
;
var renderedMessageNodes = /* @__PURE__ */ new Map();
;
function updateMuteIcons() {
    const icon = sound.isMuted() ? ICONS.soundOff : ICONS.soundOn;
    btnTitleMute.innerHTML = icon;
    btnPlayMute.innerHTML = icon;
  }
;
var engine = new GameEngine({
    onStateChange: () => renderUI(),
    onMessageSpawn: (msg) => {
      if (msg.isLegend) {
        sound.playLegend();
        fx.burst("legend");
        fx.spawnLabel("\u0636\u064A\u0641 \u0623\u0633\u0637\u0648\u0631\u064A! \u{1F451}", "#f8c630");
      } else {
        sound.playPop();
      }
    },
    onDecision: (ok, isLegend, combo, _reaction, popText) => {
      if (ok) {
        if (isLegend) {
          sound.playComboMilestone();
          fx.burst("legend");
        } else if (combo > 0 && combo % 5 === 0) {
          sound.playComboMilestone();
          fx.burst("correct");
        } else {
          sound.playCorrect(combo);
          fx.burst("correct");
        }
        fx.spawnLabel(popText, isLegend ? "#f8c630" : "#26d97f");
        navigator.vibrate?.(12);
      } else {
        sound.playWrong();
        fx.burst("wrong");
        fx.spawnLabel(popText, "#ff4757");
        navigator.vibrate?.([25, 30, 25]);
      }
    },
    onSelectionExpire: () => {
      sound.playExpireNudge();
      navigator.vibrate?.(18);
    },
    onShieldActivate: () => {
      sound.playShield();
      fx.burst("shield");
      fx.spawnLabel("\u062F\u0631\u0639 \u0627\u0644\u062D\u0645\u0627\u0633! \u{1F6E1}\uFE0F", "#38f2ff");
      navigator.vibrate?.(20);
    },
    onRuleAlert: () => {
      sound.playRuleAlert();
    },
    onRoundEnd: (res) => {
      sound.stopBgm();
      if (res.won) {
        sound.playRoundWin();
        fx.burst("win");
      } else {
        sound.playRoundLose();
        fx.burst("wrong");
      }
    }
  });
;
function renderTitleRounds() {
    titleTotalStars.textContent = `${toArabicNum(engine.getTotalStars())} / \u0661\u0665 \u2B50`;
    titleRoundRow.innerHTML = "";
    for (const cfg of ROUNDS) {
      const locked = cfg.round > engine.save.unlockedRound;
      const stars = engine.save.bestStars[cfg.round - 1] || 0;
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = `round-chip${engine.selectedTitleRound === cfg.round ? " selected" : ""}${locked ? " locked" : ""}`;
      chip.disabled = locked;
      const starsStr = locked ? "\u{1F512}" : "\u2605".repeat(stars) + "\u2606".repeat(3 - stars);
      chip.innerHTML = `<span class="round-chip-num">\u062C${toArabicNum(cfg.round)}</span><span class="round-chip-stars">${starsStr}</span>`;
      chip.addEventListener("click", () => {
        sound.unlock();
        sound.playSelect();
        engine.selectedTitleRound = cfg.round;
        renderTitleRounds();
      });
      titleRoundRow.appendChild(chip);
    }
  }
;
function renderFinalScreen() {
    finalMohamedWrap.innerHTML = renderMohamedSVG("celebrating", 152);
    const total = engine.getTotalStars();
    finalStarsTotal.textContent = `${toArabicNum(total)} / \u0661\u0665 \u2B50`;
    if (total >= 13) {
      finalHeadline.textContent = "\u0623\u0633\u0637\u0648\u0631\u0629 \u0625\u062F\u0627\u0631\u0629 \u0627\u0644\u0628\u062B!";
      finalRankText.textContent = "\u064A\u0627 \u0639\u0645 \u0625\u0646\u062A \u0639\u0627\u0644\u0645\u064A! \u0627\u0644\u062C\u0645\u0647\u0648\u0631 \u0643\u0644\u0647 \u0628\u064A\u062D\u0628\u0643 \u0648\u0628\u062B \u0627\u0644\u0643\u0627\u0628\u062A\u0646 \u0645\u062D\u0645\u062F \u0628\u0642\u0649 \u0631\u0642\u0645 \u0648\u0627\u062D\u062F!";
    } else if (total >= 9) {
      finalHeadline.textContent = "\u0645\u0648\u062F \u0645\u062D\u062A\u0631\u0641 \u062C\u062F\u0627!";
      finalRankText.textContent = "\u0634\u063A\u0644 \u062C\u0627\u0645\u062F \u0623\u0648\u064A! \u062C\u0631\u0628 \u062A\u0639\u064A\u062F \u0627\u0644\u062C\u0648\u0644\u0627\u062A \u0627\u0644\u0646\u0627\u0642\u0635\u0629 \u0639\u0634\u0627\u0646 \u062A\u0642\u0641\u0644 \u0627\u0644 \u0661\u0665 \u0646\u062C\u0645\u0629!";
    } else {
      finalHeadline.textContent = "\u0639\u0627\u0634 \u0643\u0645\u0644\u062A \u0627\u0644 \u0665 \u062C\u0648\u0644\u0627\u062A!";
      finalRankText.textContent = "\u0628\u062F\u0627\u064A\u0629 \u062D\u0644\u0648\u0629! \u0631\u0643\u0651\u0632 \u0639\u0644\u0649 \u0627\u0644\u0643\u0648\u0645\u0628\u0648 \u0648\u062F\u0631\u0639 \u0627\u0644\u062D\u0645\u0627\u0633 \u0648\u0647\u062A\u062C\u0645\u0639 \u0646\u062C\u0648\u0645 \u0623\u0643\u062A\u0631 \u0627\u0644\u0645\u0631\u0629 \u0627\u0644\u062C\u0627\u064A\u0629!";
    }
    finalRoundsRow.innerHTML = "";
    for (const cfg of ROUNDS) {
      const stars = engine.save.bestStars[cfg.round - 1] || 0;
      const box = document.createElement("div");
      box.className = "round-chip";
      box.style.cursor = "default";
      box.innerHTML = `<span class="round-chip-num">\u062C${toArabicNum(cfg.round)}</span><span class="round-chip-stars" style="color:var(--gold)">${"\u2605".repeat(stars)}${"\u2606".repeat(3 - stars)}</span>`;
      finalRoundsRow.appendChild(box);
    }
  }
;
var SEL_RING_CIRCUMFERENCE = 2 * Math.PI * 6.5;
;
function syncChatDOM() {
    const existingIds = new Set(engine.messages.map((m) => m.id));
    const prevSelectedId = engine.selectedMessageId;
    const prevSelectedNode = prevSelectedId !== null ? renderedMessageNodes.get(prevSelectedId) ?? null : null;
    const prevSelectedTop = prevSelectedNode && prevSelectedNode.isConnected ? prevSelectedNode.getBoundingClientRect().top : null;
    for (const [id, node] of renderedMessageNodes.entries()) {
      if (!existingIds.has(id)) {
        node.remove();
        renderedMessageNodes.delete(id);
      }
    }
    if (engine.messages.length === 0) {
      if (!chatQueueEl.querySelector(".chat-empty-hint")) {
        chatQueueEl.innerHTML = '<div class="chat-empty-hint">\u0627\u0644\u0634\u0627\u062A \u0647\u0627\u062F\u064A \u0644\u062D\u0638\u0629... \u0627\u0633\u062A\u0639\u062F \u0644\u0644\u0631\u0633\u0627\u0626\u0644 \u0627\u0644\u062C\u0627\u064A\u0629!</div>';
      }
      return;
    } else {
      chatQueueEl.querySelector(".chat-empty-hint")?.remove();
    }
    let addedNew = false;
    let activeSelectedNode = null;
    const selRatio = Math.max(0, Math.min(1, engine.selectionTimeLeft / SELECTION_DURATION));
    const selUrgent = engine.selectionTimeLeft > 0 && engine.selectionTimeLeft <= 1;
    const selSecondsLabel = `${toArabicNum(Math.max(1, Math.ceil(engine.selectionTimeLeft)))} \u062B`;
    const selDashOffset = SEL_RING_CIRCUMFERENCE * (1 - selRatio);
    for (const msg of engine.messages) {
      let node = renderedMessageNodes.get(msg.id);
      if (!node) {
        node = createMessageNode(msg);
        chatQueueEl.appendChild(node);
        renderedMessageNodes.set(msg.id, node);
        addedNew = true;
      }
      const isSelected = engine.selectedMessageId === msg.id && msg.state === "active";
      const isExpiredShake = !isSelected && msg.state === "active" && engine.expiredShakeMessageId === msg.id && engine.expiredShakeTimer > 0;
      if (isSelected) {
        activeSelectedNode = node;
      }
      node.className = "chat-msg" + (msg.isLegend ? " legend" : "") + (isSelected ? " selected" : "") + (isSelected && selUrgent ? " selection-urgent" : "") + (isExpiredShake ? " selection-expired" : "") + (msg.state === "resolved_ok" ? " resolved-ok" : "") + (msg.state === "resolved_bad" ? " resolved-bad" : "");
      if (isSelected) {
        const countdownEl = node.querySelector(".sel-countdown-text");
        if (countdownEl) {
          countdownEl.textContent = selSecondsLabel;
        }
        const ringEl = node.querySelector(".sel-ring-progress");
        if (ringEl) {
          ringEl.style.strokeDashoffset = selDashOffset.toFixed(2);
        }
      }
      const lifeFill = node.querySelector(".chat-life-fill");
      if (lifeFill) {
        const remain = Math.max(0, 1 - msg.age / msg.maxAge);
        lifeFill.style.width = `${Math.round(remain * 100)}%`;
        lifeFill.classList.toggle("low", remain < 0.32);
      }
    }
    if (activeSelectedNode) {
      if (prevSelectedNode === activeSelectedNode && prevSelectedTop !== null) {
        const nextTop = activeSelectedNode.getBoundingClientRect().top;
        const delta = nextTop - prevSelectedTop;
        if (Math.abs(delta) > 0.5) {
          chatQueueEl.scrollTop += delta;
        }
      }
    } else if (addedNew) {
      chatQueueEl.scrollTop = chatQueueEl.scrollHeight;
    }
  }
;
function createMessageNode(msg) {
    const el = document.createElement("div");
    el.setAttribute("role", "listitem");
    el.dataset.msgId = String(msg.id);
    const circ = SEL_RING_CIRCUMFERENCE.toFixed(2);
    el.innerHTML = `
    <div class="chat-avatar" style="background:${msg.avatarColor}">${msg.avatarInitial}</div>
    <div class="chat-body">
      <div class="chat-header">
        <span class="chat-author"></span>
        <span class="chat-selected-pill">
          <svg class="sel-ring-svg" viewBox="0 0 18 18" aria-hidden="true">
            <circle class="sel-ring-track" cx="9" cy="9" r="6.5"></circle>
            <circle class="sel-ring-progress" cx="9" cy="9" r="6.5" stroke-dasharray="${circ}" stroke-dashoffset="0"></circle>
          </svg>
          <span class="sel-countdown-text">\u0663 \u062B</span>
        </span>
        <span class="chat-expired-pill">\u0627\u0644\u0627\u062E\u062A\u064A\u0627\u0631 \u062E\u0644\u0635\u060C \u0627\u062E\u062A\u0627\u0631 \u062A\u0627\u0646\u064A</span>
      </div>
      <div class="chat-text"></div>
    </div>
    <div class="chat-life-bar"><div class="chat-life-fill"></div></div>
  `;
    const authorEl = el.querySelector(".chat-author");
    const textEl = el.querySelector(".chat-text");
    if (authorEl) authorEl.textContent = msg.author;
    if (textEl) textEl.textContent = msg.text;
    el.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      sound.unlock();
      sound.playSelect();
      engine.selectMessage(msg.id);
    });
    return el;
  }
;
