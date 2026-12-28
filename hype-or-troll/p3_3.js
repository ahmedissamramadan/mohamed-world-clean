function renderUI() {
    screenTitle.classList.toggle("active", engine.screen === "title");
    screenPlay.classList.toggle("active", engine.screen === "playing" || engine.screen === "round_end");
    screenFinal.classList.toggle("active", engine.screen === "final_results");
    modalPause.classList.toggle("show", engine.screen === "playing" && engine.paused);
    modalRoundEnd.classList.toggle("show", engine.screen === "round_end");
    updateMuteIcons();
    if (engine.screen === "title") {
      titleMohamedWrap.innerHTML = renderMohamedSVG("hyped", 176);
      renderTitleRounds();
      fx.setAtmosphere(60, 0, false);
      return;
    }
    if (engine.screen === "final_results") {
      renderFinalScreen();
      fx.setAtmosphere(95, 0, false);
      return;
    }
    const cfg = engine.getRoundConfig();
    hudRound.textContent = `\u062C\u0648\u0644\u0629 ${toArabicNum(cfg.round)}/\u0665`;
    hudRoundName.textContent = cfg.title;
    hudTimerText.textContent = `${toArabicNum(Math.ceil(engine.timeLeft))} \u062B`;
    const timerPct = Math.max(0, Math.min(100, engine.timeLeft / cfg.duration * 100));
    hudTimerFill.style.width = `${timerPct}%`;
    hudTimerFill.classList.toggle("urgent", engine.timeLeft <= 10);
    hudCombo.textContent = `x${toArabicNum(engine.combo)}`;
    hudCombo.classList.toggle("pop", engine.combo >= 3);
    const mood = engine.getMohamedMood();
    if (mood !== lastRenderedMood) {
      playMohamedSvg.innerHTML = renderMohamedSVG(mood, 78);
      lastRenderedMood = mood;
    }
    playMohamedWrap.classList.toggle("shielded", engine.shieldTimeLeft > 0);
    mohamedStatusLine.textContent = engine.mohamedLine;
    meterHypeFill.style.width = `${Math.round(engine.hype)}%`;
    meterHypeVal.textContent = toArabicNum(engine.hype);
    meterToxicFill.style.width = `${Math.round(engine.toxicity)}%`;
    meterToxicFill.classList.toggle("danger", engine.toxicity >= 70);
    meterToxicVal.textContent = toArabicNum(engine.toxicity);
    ruleStripText.textContent = cfg.ruleStripHint;
    ruleStrip.classList.toggle("rumor-delete", cfg.rumorAction === "delete");
    hudScoreText.textContent = `${toArabicNum(engine.score)} \u0646\u0642\u0637\u0629`;
    if (engine.ruleBannerTimer > 0 && engine.ruleBannerText) {
      ruleAlertBanner.textContent = engine.ruleBannerText;
      ruleAlertBanner.classList.add("show");
    } else {
      ruleAlertBanner.classList.remove("show");
    }
    const shieldReady = engine.shieldCharge >= 100 && engine.shieldTimeLeft <= 0;
    const shieldOn = engine.shieldTimeLeft > 0;
    btnShield.classList.toggle("ready", shieldReady);
    btnShield.classList.toggle("active-shield", shieldOn);
    if (shieldOn) {
      shieldFill.style.width = `${Math.round(engine.shieldTimeLeft / 6 * 100)}%`;
      shieldLabel.textContent = `\u{1F6E1}\uFE0F \u062F\u0631\u0639 \u0627\u0644\u062D\u0645\u0627\u0633 \u0634\u063A\u0627\u0644 (${toArabicNum(Math.ceil(engine.shieldTimeLeft))} \u062B)`;
    } else if (shieldReady) {
      shieldFill.style.width = "100%";
      shieldLabel.textContent = "\u26A1 \u0627\u0636\u063A\u0637 \u0644\u062A\u0641\u0639\u064A\u0644 \u062F\u0631\u0639 \u0627\u0644\u062D\u0645\u0627\u0633 \u0627\u0644\u0622\u0646! \u{1F6E1}\uFE0F";
    } else {
      shieldFill.style.width = `${Math.round(engine.shieldCharge)}%`;
      shieldLabel.textContent = `\u{1F6E1}\uFE0F \u062F\u0631\u0639 \u0627\u0644\u062D\u0645\u0627\u0633: ${toArabicNum(engine.shieldCharge)}\u066A`;
    }
    reactionTicker.textContent = engine.lastReaction;
    reactionTicker.className = `reaction-ticker${engine.lastReactionTone === "ok" ? " ok" : engine.lastReactionTone === "bad" ? " bad" : engine.lastReactionTone === "warn" ? " warn" : ""}`;
    pauseReasonEl.textContent = engine.pauseReason;
    const hasSelection = engine.selectedMessageId !== null;
    [actPin, actDelete, actReply, actIgnore].forEach((b) => {
      b.style.filter = hasSelection ? "none" : "brightness(0.84)";
    });
    syncChatDOM();
    fx.setAtmosphere(engine.hype, engine.toxicity, engine.shieldTimeLeft > 0);
    sound.setIntensity(1 + (cfg.round - 1) * 0.22);
    if (engine.screen === "round_end" && engine.lastResult) {
      const r = engine.lastResult;
      roundEndTitle.textContent = r.won ? `\u0639\u0627\u0634! \u062E\u0644\u0635\u062A \u0627\u0644\u062C\u0648\u0644\u0629 ${toArabicNum(r.round)}` : "\u0627\u0644\u0628\u062B \u0627\u062A\u0642\u0641\u0644 \u0645\u0646 \u0627\u0644\u0633\u0645\u0651\u064A\u0629!";
      roundEndTitle.classList.toggle("lost", !r.won);
      roundEndStars.innerHTML = [1, 2, 3].map((s) => s <= r.stars ? ICONS.starFilled : ICONS.starEmpty).join("");
      resHype.textContent = `${toArabicNum(r.hype)}\u066A`;
      resToxic.textContent = `${toArabicNum(r.toxicity)}\u066A`;
      resCorrect.textContent = toArabicNum(r.correctCount);
      resTip.textContent = r.tip;
      if (r.won && r.round < 5) {
        btnNextRound.style.display = "inline-flex";
        btnNextRound.textContent = `\u0627\u0644\u062C\u0648\u0644\u0629 ${toArabicNum(r.round + 1)} \u2190`;
      } else if (r.won && r.round === 5) {
        btnNextRound.style.display = "inline-flex";
        btnNextRound.textContent = "\u0634\u0648\u0641 \u0627\u0644\u0646\u062A\u064A\u062C\u0629 \u0627\u0644\u0646\u0647\u0627\u0626\u064A\u0629 \u{1F3C6}";
      } else {
        btnNextRound.style.display = "none";
      }
    }
  }
;
btnStartGame.addEventListener("click", () => {
    sound.unlock();
    sound.playSelect();
    renderedMessageNodes.clear();
    chatQueueEl.innerHTML = "";
    engine.startRound(engine.selectedTitleRound);
    sound.startBgm();
  });
;
var handleMuteToggle = () => {
    sound.unlock();
    sound.toggleMute();
    updateMuteIcons();
  };
;
btnTitleMute.addEventListener("click", handleMuteToggle);
;
btnPlayMute.addEventListener("click", handleMuteToggle);
;
btnPlayPause.addEventListener("click", () => {
    sound.unlock();
    sound.playSelect();
    engine.pause("\u0627\u0644\u0628\u062B \u0648\u0627\u0642\u0641 \u0645\u0624\u0642\u062A\u0627. \u062C\u0627\u0647\u0632 \u062A\u0631\u062C\u0639 \u0644\u0644\u0634\u0627\u062A\u061F");
    sound.stopBgm();
  });
;
btnResume.addEventListener("click", () => {
    sound.unlock();
    sound.playSelect();
    engine.resume();
    sound.startBgm();
  });
;
btnPauseRestart.addEventListener("click", () => {
    sound.unlock();
    sound.playSelect();
    renderedMessageNodes.clear();
    chatQueueEl.innerHTML = "";
    engine.startRound(engine.currentRound);
    sound.startBgm();
  });
;
btnPauseHome.addEventListener("click", () => {
    sound.unlock();
    sound.playSelect();
    sound.stopBgm();
    engine.goToTitle();
  });
;
btnNextRound.addEventListener("click", () => {
    sound.unlock();
    sound.playSelect();
    if (engine.currentRound >= 5) {
      engine.goToFinalResults();
    } else {
      renderedMessageNodes.clear();
      chatQueueEl.innerHTML = "";
      engine.startRound(engine.currentRound + 1);
      sound.startBgm();
    }
  });
;
btnRetryRound.addEventListener("click", () => {
    sound.unlock();
    sound.playSelect();
    renderedMessageNodes.clear();
    chatQueueEl.innerHTML = "";
    engine.startRound(engine.currentRound);
    sound.startBgm();
  });
;
btnRoundHome.addEventListener("click", () => {
    sound.unlock();
    sound.playSelect();
    sound.stopBgm();
    engine.goToTitle();
  });
;
btnFinalReplay.addEventListener("click", () => {
    sound.unlock();
    sound.playSelect();
    renderedMessageNodes.clear();
    chatQueueEl.innerHTML = "";
    engine.startRound(1);
    sound.startBgm();
  });
;
btnFinalHome.addEventListener("click", () => {
    sound.unlock();
    sound.playSelect();
    sound.stopBgm();
    engine.goToTitle();
  });
;
btnShield.addEventListener("click", () => {
    sound.unlock();
    engine.activateShield();
  });
;
var actionButtons = [
    [actPin, "pin"],
    [actDelete, "delete"],
    [actReply, "reply"],
    [actIgnore, "ignore"]
  ];
;
for (const [btn, action] of actionButtons) {
    btn.addEventListener("click", () => {
      sound.unlock();
      engine.applyAction(action);
    });
  }
;
window.addEventListener("keydown", (e) => {
    if (engine.screen === "title" && (e.key === "Enter" || e.key === " ")) {
      e.preventDefault();
      sound.unlock();
      sound.playSelect();
      renderedMessageNodes.clear();
      chatQueueEl.innerHTML = "";
      engine.startRound(engine.selectedTitleRound);
      sound.startBgm();
      return;
    }
    if (engine.screen !== "playing") return;
    if (e.key === "Escape" || e.key === "p" || e.key === "P") {
      if (engine.paused) {
        engine.resume();
        sound.startBgm();
      } else {
        engine.pause("\u0627\u0644\u0628\u062B \u0648\u0627\u0642\u0641 \u0645\u0624\u0642\u062A\u0627.");
        sound.stopBgm();
      }
      return;
    }
    if (engine.paused) return;
    if (e.key === "ArrowDown" || e.key === "s") {
      e.preventDefault();
      engine.cycleSelection(1);
    } else if (e.key === "ArrowUp" || e.key === "w") {
      e.preventDefault();
      engine.cycleSelection(-1);
    } else if (e.key === "1") {
      engine.applyAction("pin");
    } else if (e.key === "2") {
      engine.applyAction("delete");
    } else if (e.key === "3") {
      engine.applyAction("reply");
    } else if (e.key === "4") {
      engine.applyAction("ignore");
    } else if (e.key === " ") {
      e.preventDefault();
      engine.activateShield();
    }
  });
;
var rafId = null;
;
var lastFrameTime = performance.now();
;
function loop(now) {
    rafId = window.requestAnimationFrame(loop);
    const rawDt = (now - lastFrameTime) / 1e3;
    lastFrameTime = now;
    const dt = Number.isFinite(rawDt) ? Math.min(0.1, Math.max(0, rawDt)) : 0;
    engine.step(dt);
    fx.update(dt);
    fx.render();
  }
;
function restartLoop() {
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
    lastFrameTime = performance.now();
    rafId = window.requestAnimationFrame(loop);
  }
;
function handleBackgroundPause() {
    if (engine.screen === "playing" && !engine.backgroundPaused) {
      engine.setBackgroundPaused(true);
      sound.stopBgm();
    }
  }
;
function handleBackgroundResume() {
    if (document.hidden) return;
    restartLoop();
    if (engine.backgroundPaused) {
      engine.setBackgroundPaused(false);
      if (engine.screen === "playing" && !engine.paused) {
        sound.unlock();
        sound.startBgm();
      }
    }
  }
;
document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      handleBackgroundPause();
    } else {
      handleBackgroundResume();
    }
  });
;
window.addEventListener("blur", () => {
    handleBackgroundPause();
  });
;
window.addEventListener("focus", () => {
    handleBackgroundResume();
  });
;
window.addEventListener("pagehide", () => {
    handleBackgroundPause();
  });
;
window.addEventListener("pageshow", () => {
    handleBackgroundResume();
  });
;
window.addEventListener("pointerdown", () => {
    if (engine.backgroundPaused && !document.hidden) {
      handleBackgroundResume();
    }
  });
;
window.addEventListener("resize", () => fx.resize());
;
window.game = {
    get state() {
      return engine.getSnapshot();
    },
    sim(seconds) {
      const stepSize = 1 / 30;
      let remaining = Math.max(0, seconds);
      while (remaining > 0) {
        const dt = Math.min(stepSize, remaining);
        engine.step(dt);
        fx.update(dt);
        remaining -= dt;
      }
      fx.render();
      renderUI();
    },
    pause(reason) {
      engine.pause(reason);
      sound.stopBgm();
    },
    resume() {
      engine.resume();
      restartLoop();
      sound.startBgm();
    },
    startRound(roundNum) {
      renderedMessageNodes.clear();
      chatQueueEl.innerHTML = "";
      engine.startRound(roundNum);
      restartLoop();
    },
    selectMessage(id) {
      engine.selectMessage(id);
    },
    applyAction(action) {
      return engine.applyAction(action);
    },
    activateShield() {
      return engine.activateShield();
    }
  };
;
void engine.initStorage().then(() => {
    renderUI();
    restartLoop();
  });
;
