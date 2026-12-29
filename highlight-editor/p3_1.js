var HighlightEditorGame = class {
    backdrop;
    audio;
    // Game state
    screen = "title";
    roundIndex = 0;
    // 0..2
    attemptsLeft = MAX_ATTEMPTS_PER_ROUND;
    roundStars = [0, 0, 0];
    savedProgress = { bestStars: 0, gamesCompleted: 0 };
    // Round card placements
    slots = [];
    tray = [];
    wrongSlotIndices = /* @__PURE__ */ new Set();
    correctFlash = false;
    selectedClipId = null;
    wrongLineCounter = 0;
    placeLineCounter = 0;
    // Loop & drag
    paused = false;
    rafId = 0;
    lastTs = 0;
    drag = null;
    pendingTimers = [];
    // DOM references
    titleOverlay;
    titleBestEl;
    gameStage;
    hudRoundEl;
    hudHeartsEl;
    hudStarsEl;
    muteBtn;
    captainAvatarEl;
    captainSpeechEl;
    timelineGridEl;
    trayGridEl;
    trayEmptyHintEl;
    confirmBtn;
    clearBtn;
    modalOverlay;
    modalCard;
    constructor() {
      const canvas = document.getElementById("bg-canvas");
      if (!canvas) throw new Error("Missing #bg-canvas");
      this.backdrop = new StudioBackdrop(canvas);
      this.audio = new StudioAudio();
      this.titleOverlay = this.mustEl("title-overlay");
      this.titleBestEl = this.mustEl("title-best");
      this.gameStage = this.mustEl("game-stage");
      this.hudRoundEl = this.mustEl("hud-round");
      this.hudHeartsEl = this.mustEl("hud-hearts");
      this.hudStarsEl = this.mustEl("hud-stars");
      this.muteBtn = this.mustEl("btn-mute");
      this.captainAvatarEl = this.mustEl("captain-avatar");
      this.captainSpeechEl = this.mustEl("captain-speech");
      this.timelineGridEl = this.mustEl("timeline-grid");
      this.trayGridEl = this.mustEl("tray-grid");
      this.trayEmptyHintEl = this.mustEl("tray-empty-hint");
      this.confirmBtn = this.mustEl("btn-confirm");
      this.clearBtn = this.mustEl("btn-clear");
      this.modalOverlay = this.mustEl("modal-overlay");
      this.modalCard = this.mustEl("modal-card");
      this.bindEvents();
      this.updateMuteButton();
      this.setCaptain("welcome", CAPTAIN_LINES.welcome);
      this.loadSavedProgress();
      this.registerWindowHandle();
      this.startLoop();
    }
    mustEl(id) {
      const el = document.getElementById(id);
      if (!el) throw new Error(`Missing #${id}`);
      return el;
    }
    async loadSavedProgress() {
      try {
        const data = await loadState(STORAGE_KEY, {
          bestStars: 0,
          gamesCompleted: 0
        });
        if (data && typeof data.bestStars === "number") {
          this.savedProgress = data;
          this.updateTitleBest();
        }
      } catch {
      }
    }
    updateTitleBest() {
      if (this.savedProgress.bestStars > 0) {
        this.titleBestEl.textContent = `\u0623\u0639\u0644\u0649 \u062A\u0642\u064A\u064A\u0645 \u0633\u0627\u0628\u0642: ${toArabicDigits(this.savedProgress.bestStars)} / \u0669 \u0646\u062C\u0648\u0645`;
        this.titleBestEl.classList.remove("hidden");
      } else {
        this.titleBestEl.classList.add("hidden");
      }
    }
    bindEvents() {
      const startBtn = this.mustEl("btn-start");
      startBtn.addEventListener("click", () => {
        void this.audio.initAndUnlock();
        this.audio.play("button");
        this.startNewGame();
      });
      window.addEventListener("keydown", (e) => {
        if (this.screen === "title" && (e.key === "Enter" || e.key === " ")) {
          e.preventDefault();
          void this.audio.initAndUnlock();
          this.audio.play("button");
          this.startNewGame();
        }
      });
      this.muteBtn.addEventListener("click", () => {
        void this.audio.initAndUnlock();
        this.audio.toggleMute();
        this.updateMuteButton();
        this.syncWindowState();
      });
      this.confirmBtn.addEventListener("click", () => {
        void this.audio.initAndUnlock();
        this.audio.play("button");
        this.confirmOrder();
      });
      this.clearBtn.addEventListener("click", () => {
        void this.audio.initAndUnlock();
        this.audio.play("pickup");
        this.returnAllToTray();
      });
      window.addEventListener("pointermove", (e) => this.onPointerMove(e));
      window.addEventListener("pointerup", (e) => this.onPointerUp(e));
      window.addEventListener("pointercancel", (e) => this.onPointerCancel(e));
    }
    updateMuteButton() {
      const muted = this.audio.isMuted();
      this.muteBtn.innerHTML = muted ? SOUND_OFF_SVG : SOUND_ON_SVG;
      this.muteBtn.setAttribute("aria-label", muted ? "\u062A\u0634\u063A\u064A\u0644 \u0627\u0644\u0635\u0648\u062A" : "\u0643\u062A\u0645 \u0627\u0644\u0635\u0648\u062A");
      this.muteBtn.setAttribute("title", muted ? "\u062A\u0634\u063A\u064A\u0644 \u0627\u0644\u0635\u0648\u062A" : "\u0643\u062A\u0645 \u0627\u0644\u0635\u0648\u062A");
      this.muteBtn.classList.toggle("is-muted", muted);
    }
    clearPendingTimers() {
      for (const id of this.pendingTimers) {
        window.clearTimeout(id);
      }
      this.pendingTimers = [];
    }
    schedule(fn, ms) {
      const id = window.setTimeout(() => {
        this.pendingTimers = this.pendingTimers.filter((t) => t !== id);
        fn();
      }, ms);
      this.pendingTimers.push(id);
    }
    startNewGame() {
      this.clearPendingTimers();
      this.cancelActiveDrag();
      this.roundIndex = 0;
      this.roundStars = [0, 0, 0];
      this.titleOverlay.classList.add("hidden");
      this.modalOverlay.classList.add("hidden");
      this.gameStage.classList.remove("hidden");
      this.loadRound(0);
    }
    loadRound(index) {
      this.clearPendingTimers();
      this.cancelActiveDrag();
      this.roundIndex = index;
      this.screen = "playing";
      this.attemptsLeft = MAX_ATTEMPTS_PER_ROUND;
      this.wrongSlotIndices.clear();
      this.correctFlash = false;
      this.selectedClipId = null;
      const round = ROUNDS[this.roundIndex];
      this.slots = new Array(round.clips.length).fill(null);
      this.tray = shuffleClips(round.clips);
      this.modalOverlay.classList.add("hidden");
      this.setCaptain("welcome", round.introLine);
      this.renderAll();
      this.syncWindowState();
    }
    setCaptain(mood, line) {
      const idx = MOOD_FRAME_INDEX[mood];
      const pct = idx / 3 * 100;
      this.captainAvatarEl.style.backgroundPosition = `${pct}% 0%`;
      this.captainAvatarEl.classList.remove("captain-pop");
      void this.captainAvatarEl.offsetWidth;
      this.captainAvatarEl.classList.add("captain-pop");
      this.captainSpeechEl.textContent = line;
      this.captainSpeechEl.classList.remove("speech-pop");
      void this.captainSpeechEl.offsetWidth;
      this.captainSpeechEl.classList.add("speech-pop");
    }
    renderAll() {
      this.renderHud();
      this.renderTimeline();
      this.renderTray();
      this.updateActionButtons();
    }
    renderHud() {
      const round = ROUNDS[this.roundIndex];
      this.hudRoundEl.textContent = `${round.title} (${toArabicDigits(round.roundNumber)} / ${toArabicDigits(ROUNDS.length)})`;
      let heartsHtml = "";
      for (let i = 0; i < MAX_ATTEMPTS_PER_ROUND; i++) {
        const alive = i < this.attemptsLeft;
        heartsHtml += `<span class="heart-pill ${alive ? "is-alive" : "is-lost"}">${HEART_SVG}</span>`;
      }
      this.hudHeartsEl.innerHTML = heartsHtml;
      const totalStars = this.getTotalStars();
      this.hudStarsEl.innerHTML = `<span class="hud-star-icon">${STAR_SVG}</span><span>${toArabicDigits(totalStars)} / \u0669</span>`;
    }
    renderTimeline() {
      const count = this.slots.length;
      this.timelineGridEl.dataset.count = String(count);
      this.timelineGridEl.innerHTML = "";
      for (let i = 0; i < count; i++) {
        const clip = this.slots[i];
        const slotEl = document.createElement("div");
        slotEl.className = "timeline-slot";
        slotEl.dataset.slotIndex = String(i);
        if (clip) slotEl.classList.add("has-card");
        if (this.wrongSlotIndices.has(i)) slotEl.classList.add("is-wrong");
        if (this.correctFlash) slotEl.classList.add("is-correct");
        const badge = document.createElement("div");
        badge.className = "slot-badge";
        badge.textContent = toArabicDigits(i + 1);
        slotEl.appendChild(badge);
        if (clip) {
          const cardEl = this.createCardElement(clip, { type: "slot", index: i });
          if (this.wrongSlotIndices.has(i)) cardEl.classList.add("is-wrong");
          if (this.correctFlash) cardEl.classList.add("is-correct");
          if (this.selectedClipId === clip.id) cardEl.classList.add("is-selected");
          slotEl.appendChild(cardEl);
        } else {
          const placeholder = document.createElement("div");
          placeholder.className = "slot-placeholder";
          placeholder.textContent = "\u0627\u0633\u062D\u0628 \u0627\u0644\u0643\u0644\u064A\u0628 \u0647\u0646\u0627";
          slotEl.appendChild(placeholder);
          slotEl.addEventListener("click", () => {
            if (this.screen !== "playing" || !this.selectedClipId) return;
            this.placeSelectedIntoSlot(i);
          });
        }
        this.timelineGridEl.appendChild(slotEl);
      }
    }
    renderTray() {
      this.trayGridEl.innerHTML = "";
      if (this.tray.length === 0) {
        this.trayEmptyHintEl.classList.remove("hidden");
      } else {
        this.trayEmptyHintEl.classList.add("hidden");
      }
      for (const clip of this.tray) {
        const cardEl = this.createCardElement(clip, { type: "tray" });
        if (this.selectedClipId === clip.id) cardEl.classList.add("is-selected");
        this.trayGridEl.appendChild(cardEl);
      }
    }
    createCardElement(clip, source) {
      const card = document.createElement("div");
      card.className = "clip-card";
      card.dataset.clipId = clip.id;
      card.dataset.sourceType = source.type;
      if (source.type === "slot") {
        card.dataset.slotIndex = String(source.index);
      }
      const iconWrap = document.createElement("div");
      iconWrap.className = "clip-icon";
      iconWrap.textContent = clip.icon;
      const textEl = document.createElement("div");
      textEl.className = "clip-text";
      textEl.textContent = clip.text;
      card.appendChild(iconWrap);
      card.appendChild(textEl);
      card.addEventListener("pointerdown", (e) => this.onCardPointerDown(e, clip, source, card));
      return card;
    }
    updateActionButtons() {
      const filled = this.slots.filter((s) => s !== null).length;
      const allFilled = filled === this.slots.length;
      this.confirmBtn.classList.toggle("is-ready", allFilled);
      this.clearBtn.disabled = filled === 0 || this.screen !== "playing";
    }
    onCardPointerDown(e, clip, source, cardEl) {
      if (this.screen !== "playing") return;
      if (e.button !== 0 && e.pointerType === "mouse") return;
      e.preventDefault();
      void this.audio.initAndUnlock();
      const rect = cardEl.getBoundingClientRect();
      this.drag = {
        pointerId: e.pointerId,
        clipId: clip.id,
        source,
        originEl: cardEl,
        ghostEl: null,
        startX: e.clientX,
        startY: e.clientY,
        offsetX: e.clientX - rect.left,
        offsetY: e.clientY - rect.top,
        moved: false,
        hoveredTarget: null
      };
      try {
        cardEl.setPointerCapture(e.pointerId);
      } catch {
      }
    }
    onPointerMove(e) {
      if (!this.drag || e.pointerId !== this.drag.pointerId) return;
      const dx = e.clientX - this.drag.startX;
      const dy = e.clientY - this.drag.startY;
      if (!this.drag.moved && Math.hypot(dx, dy) > 8) {
        this.drag.moved = true;
        this.selectedClipId = null;
        this.audio.play("pickup");
        this.createDragGhost(this.drag);
      }
      if (this.drag.moved && this.drag.ghostEl) {
        this.drag.ghostEl.style.left = `${e.clientX - this.drag.offsetX}px`;
        this.drag.ghostEl.style.top = `${e.clientY - this.drag.offsetY}px`;
        this.updateHoverDropTarget(e.clientX, e.clientY);
      }
    }
    createDragGhost(session) {
      const rect = session.originEl.getBoundingClientRect();
      const ghost = session.originEl.cloneNode(true);
      ghost.classList.add("clip-card-ghost");
      ghost.classList.remove("is-selected");
      ghost.style.width = `${rect.width}px`;
      ghost.style.height = `${rect.height}px`;
      ghost.style.left = `${rect.left}px`;
      ghost.style.top = `${rect.top}px`;
      document.body.appendChild(ghost);
      session.ghostEl = ghost;
      session.originEl.classList.add("is-dragging-origin");
    }
    updateHoverDropTarget(x, y) {
      if (!this.drag) return;
      const target = this.findDropTargetAt(x, y);
      if (this.drag.hoveredTarget && this.drag.hoveredTarget !== target) {
        this.drag.hoveredTarget.classList.remove("is-drop-hover");
      }
      this.drag.hoveredTarget = target;
      if (target) {
        target.classList.add("is-drop-hover");
      }
    }
    findDropTargetAt(x, y) {
      const elements = document.elementsFromPoint(x, y);
      for (const el of elements) {
        if (!(el instanceof HTMLElement)) continue;
        if (el.classList.contains("timeline-slot")) return el;
        const slotParent = el.closest(".timeline-slot");
        if (slotParent) return slotParent;
        if (el.id === "tray-panel" || el.closest("#tray-panel")) {
          return document.getElementById("tray-panel");
        }
      }
      return null;
    }
    onPointerUp(e) {
      if (!this.drag || e.pointerId !== this.drag.pointerId) return;
      const session = this.drag;
      this.drag = null;
      if (session.hoveredTarget) {
        session.hoveredTarget.classList.remove("is-drop-hover");
      }
      if (session.ghostEl) {
        session.ghostEl.remove();
      }
      session.originEl.classList.remove("is-dragging-origin");
      if (!session.moved) {
        this.handleCardTap(session.clipId, session.source);
        return;
      }
      const dropTarget = this.findDropTargetAt(e.clientX, e.clientY);
      if (!dropTarget) return;
      if (dropTarget.classList.contains("timeline-slot")) {
        const targetIndex = Number(dropTarget.dataset.slotIndex);
        if (!Number.isNaN(targetIndex)) {
          this.moveClipToSlot(session.clipId, session.source, targetIndex);
        }
      } else if (dropTarget.id === "tray-panel") {
        if (session.source.type === "slot") {
          this.moveSlotToTray(session.source.index);
        }
      }
    }
    onPointerCancel(e) {
      if (!this.drag || e.pointerId !== this.drag.pointerId) return;
      this.cancelActiveDrag();
    }
    cancelActiveDrag() {
      if (!this.drag) return;
      if (this.drag.hoveredTarget) {
        this.drag.hoveredTarget.classList.remove("is-drop-hover");
      }
      if (this.drag.ghostEl) {
        this.drag.ghostEl.remove();
      }
      this.drag.originEl.classList.remove("is-dragging-origin");
      this.drag = null;
    }
    handleCardTap(clipId, source) {
      if (this.screen !== "playing") return;
      if (!this.selectedClipId) {
        if (source.type === "tray") {
          const firstEmpty = this.slots.findIndex((s) => s === null);
          if (firstEmpty !== -1) {
            this.moveClipToSlot(clipId, source, firstEmpty);
            return;
          }
          this.selectedClipId = clipId;
          this.audio.play("pickup");
          this.renderAll();
          return;
        }
        this.selectedClipId = clipId;
        this.audio.play("pickup");
        this.renderAll();
        return;
      }
      if (this.selectedClipId === clipId) {
        this.selectedClipId = null;
        if (source.type === "slot") {
          this.moveSlotToTray(source.index);
        } else {
          this.audio.play("drop");
          this.renderAll();
        }
        return;
      }
      if (source.type === "slot") {
        this.placeSelectedIntoSlot(source.index);
      } else {
        this.selectedClipId = clipId;
        this.audio.play("pickup");
        this.renderAll();
      }
    }
    placeSelectedIntoSlot(targetIndex) {
      if (!this.selectedClipId) return;
      const clipId = this.selectedClipId;
      this.selectedClipId = null;
      const slotIdx = this.slots.findIndex((c) => c?.id === clipId);
      if (slotIdx !== -1) {
        this.moveClipToSlot(clipId, { type: "slot", index: slotIdx }, targetIndex);
        return;
      }
      const inTray = this.tray.some((c) => c.id === clipId);
      if (inTray) {
        this.moveClipToSlot(clipId, { type: "tray" }, targetIndex);
      }
    }
    moveClipToSlot(clipId, source, targetIndex) {
      if (source.type === "slot" && source.index === targetIndex) return;
      this.wrongSlotIndices.delete(targetIndex);
      if (source.type === "slot") {
        this.wrongSlotIndices.delete(source.index);
        const moving = this.slots[source.index];
        const displaced = this.slots[targetIndex];
        this.slots[targetIndex] = moving;
        this.slots[source.index] = displaced;
      } else {
        const trayIdx = this.tray.findIndex((c) => c.id === clipId);
        if (trayIdx === -1) return;
        const [moving] = this.tray.splice(trayIdx, 1);
        const displaced = this.slots[targetIndex];
        this.slots[targetIndex] = moving;
        if (displaced) {
          this.tray.push(displaced);
        }
      }
      this.audio.play("drop");
      if (navigator.vibrate) {
        try {
          navigator.vibrate(12);
        } catch {
        }
      }
      const filled = this.slots.filter((s) => s !== null).length;
      if (filled === this.slots.length) {
        this.setCaptain("welcome", "\u0643\u0644 \u0627\u0644\u0643\u0644\u064A\u0628\u0627\u062A \u0641\u064A \u0627\u0644\u0634\u0631\u064A\u0637! \u062F\u0648\u0633 \xAB\u062A\u0623\u0643\u064A\u062F \u0627\u0644\u062A\u0631\u062A\u064A\u0628\xBB \u0639\u0634\u0627\u0646 \u0646\u0634\u0648\u0641!");
      } else if (filled > 0 && filled % 2 === 0) {
        const line = CAPTAIN_LINES.placeGood[this.placeLineCounter % CAPTAIN_LINES.placeGood.length];
        this.placeLineCounter++;
        this.setCaptain("welcome", line);
      }
      this.renderAll();
      this.syncWindowState();
    }
    moveSlotToTray(slotIndex) {
      const clip = this.slots[slotIndex];
      if (!clip) return;
      this.slots[slotIndex] = null;
      this.wrongSlotIndices.delete(slotIndex);
      this.tray.push(clip);
      this.audio.play("drop");
      this.renderAll();
      this.syncWindowState();
    }
    returnAllToTray() {
      if (this.screen !== "playing") return;
      for (let i = 0; i < this.slots.length; i++) {
        const clip = this.slots[i];
        if (clip) {
          this.tray.push(clip);
          this.slots[i] = null;
        }
      }
      this.wrongSlotIndices.clear();
      this.selectedClipId = null;
      this.renderAll();
      this.syncWindowState();
    }
    confirmOrder() {
      if (this.screen !== "playing") return;
      const hasEmpty = this.slots.some((s) => s === null);
      if (hasEmpty) {
        this.audio.play("wrong");
        this.setCaptain("tease", CAPTAIN_LINES.incomplete);
        this.timelineGridEl.classList.remove("shake-soft");
        void this.timelineGridEl.offsetWidth;
        this.timelineGridEl.classList.add("shake-soft");
        return;
      }
      const wrongIndices = [];
      for (let i = 0; i < this.slots.length; i++) {
        const clip = this.slots[i];
        if (!clip || clip.order !== i) {
          wrongIndices.push(i);
        }
      }
      if (wrongIndices.length === 0) {
        this.wrongSlotIndices.clear();
        this.correctFlash = true;
        const earnedStars = Math.max(1, Math.min(3, this.attemptsLeft));
        this.roundStars[this.roundIndex] = earnedStars;
        this.screen = "round_win";
        this.audio.play("correct");
        for (let s = 0; s < earnedStars; s++) {
          this.schedule(() => this.audio.play("star", { rate: 0.95 + s * 0.1 }), 260 + s * 170);
        }
        const cheerLine = CAPTAIN_LINES.correct[this.roundIndex % CAPTAIN_LINES.correct.length];
        this.setCaptain("cheer", cheerLine);
        this.backdrop.burstConfetti(85);
        this.renderAll();
        this.syncWindowState();
        this.schedule(() => {
          if (this.roundIndex < ROUNDS.length - 1) {
            this.showRoundWinModal(earnedStars, cheerLine);
          } else {
            this.showFinalVictoryModal();
          }
        }, 850);
      } else {
        this.attemptsLeft = Math.max(0, this.attemptsLeft - 1);
        this.wrongSlotIndices = new Set(wrongIndices);
        this.audio.play("wrong");
        if (navigator.vibrate) {
          try {
            navigator.vibrate([25, 40, 25]);
          } catch {
          }
        }
        if (this.attemptsLeft <= 0) {
          this.screen = "round_fail";
          this.setCaptain("tease", CAPTAIN_LINES.fail);
          this.renderAll();
          this.syncWindowState();
          this.schedule(() => this.showRoundFailModal(), 550);
        } else {
          const teaseLine = CAPTAIN_LINES.wrong[this.wrongLineCounter % CAPTAIN_LINES.wrong.length];
          this.wrongLineCounter++;
          this.setCaptain("tease", teaseLine);
          this.renderAll();
          this.syncWindowState();
        }
      }
    }
    renderStarsRow(earned, max = 3) {
      let html = '<div class="modal-stars">';
      for (let i = 0; i < max; i++) {
        html += `<span class="modal-star ${i < earned ? "is-earned" : "is-empty"}">${STAR_SVG}</span>`;
      }
      html += "</div>";
      return html;
    }
    showRoundWinModal(earnedStars, quote) {
      const round = ROUNDS[this.roundIndex];
      this.modalCard.innerHTML = `
      <div class="modal-badge">\u062A\u0645 \u0645\u0648\u0646\u062A\u0627\u062C ${round.title}</div>
      <h2 class="modal-title">\u0628\u0631\u0627\u0641\u0648 \u0639\u0644\u064A\u0643 \u064A\u0627 \u0645\u0648\u0646\u062A\u064A\u0631!</h2>
      ${this.renderStarsRow(earnedStars, 3)}
      <p class="modal-quote">\xAB${quote}\xBB</p>
      <button id="btn-next-round" class="btn-gold btn-gold-lg" type="button">\u0627\u0644\u062C\u0648\u0644\u0629 \u0627\u0644\u0644\u064A \u0628\u0639\u062F\u0647\u0627</button>
    `;
      this.modalOverlay.classList.remove("hidden");
      const nextBtn = document.getElementById("btn-next-round");
      nextBtn?.addEventListener("click", () => {
        this.audio.play("button");
        this.loadRound(this.roundIndex + 1);
      });
    }
    showRoundFailModal() {
      const round = ROUNDS[this.roundIndex];
      this.modalCard.innerHTML = `
      <div class="modal-badge is-warn">${round.title}</div>
      <h2 class="modal-title">\u0645\u062D\u0627\u0648\u0644\u0627\u062A\u0643 \u062E\u0644\u0635\u062A.. \u0648\u0644\u0627 \u064A\u0647\u0645\u0643!</h2>
      <p class="modal-quote">\xAB${CAPTAIN_LINES.fail}\xBB</p>
      <button id="btn-retry-round" class="btn-gold btn-gold-lg" type="button">\u062C\u0631\u0651\u0628 \u0627\u0644\u062C\u0648\u0644\u0629 \u062A\u0627\u0646\u064A</button>
    `;
      this.modalOverlay.classList.remove("hidden");
      const retryBtn = document.getElementById("btn-retry-round");
      retryBtn?.addEventListener("click", () => {
        this.audio.play("button");
        this.loadRound(this.roundIndex);
      });
    }
    showFinalVictoryModal() {
      this.screen = "gameover";
      const totalStars = this.getTotalStars();
      const isHigh = totalStars >= 7;
      const praise = isHigh ? CAPTAIN_LINES.finalHigh : CAPTAIN_LINES.finalMid;
      this.setCaptain("proud", praise);
      this.audio.play("victory");
      this.backdrop.burstConfetti(120);
      const nextBest = Math.max(this.savedProgress.bestStars, totalStars);
      this.savedProgress = {
        bestStars: nextBest,
        gamesCompleted: this.savedProgress.gamesCompleted + 1
      };
      this.updateTitleBest();
      void saveState(STORAGE_KEY, this.savedProgress).catch(() => {
      });
      const breakdown = ROUNDS.map((r, idx) => {
        const st = this.roundStars[idx] || 0;
        return `<div class="summary-row"><span>${r.title}</span><span class="summary-stars">${this.renderStarsRow(st, 3)}</span></div>`;
      }).join("");
      this.modalCard.innerHTML = `
      <div class="modal-badge">\u0646\u0647\u0627\u064A\u0629 \u0627\u0644\u062D\u0644\u0642\u0629 \u0627\u0644\u0631\u064A\u0627\u0636\u064A\u0629</div>
      <h2 class="modal-title">\u0639\u0627\u0634 \u064A\u0627 \u0628\u0637\u0644 \u0627\u0644\u0645\u0648\u0646\u062A\u0627\u062C!</h2>
      <div class="final-score-pill">${toArabicDigits(totalStars)} / \u0669 \u0646\u062C\u0648\u0645</div>
      <div class="summary-list">${breakdown}</div>
      <p class="modal-quote">\xAB${praise}\xBB</p>
      <button id="btn-play-again" class="btn-gold btn-gold-lg" type="button">\u0627\u0644\u0639\u0628 \u0645\u0646 \u062C\u062F\u064A\u062F</button>
    `;
      this.modalOverlay.classList.remove("hidden");
      this.syncWindowState();
      const againBtn = document.getElementById("btn-play-again");
      againBtn?.addEventListener("click", () => {
        this.audio.play("button");
        this.startNewGame();
      });
    }
    getTotalStars() {
      return this.roundStars.reduce((acc, v) => acc + v, 0);
    }
    getStateSnapshot() {
      const totalStars = this.getTotalStars();
      return {
        screen: this.screen,
        score: totalStars,
        lives: this.attemptsLeft,
        round: this.roundIndex + 1,
        totalRounds: ROUNDS.length,
        filledSlots: this.slots.filter((s) => s !== null).length,
        totalSlots: this.slots.length,
        roundStars: [...this.roundStars],
        muted: this.audio.isMuted(),
        player: {
          attemptsLeft: this.attemptsLeft,
          round: this.roundIndex + 1,
          stars: totalStars
        }
      };
    }
    syncWindowState() {
      if (window.game) {
        window.game.state = this.getStateSnapshot();
      }
    }
    registerWindowHandle() {
      window.game = {
        state: this.getStateSnapshot(),
        sim: (seconds) => {
          const steps = Math.max(1, Math.round(seconds * 60));
          const dt = seconds / steps;
          for (let i = 0; i < steps; i++) {
            this.backdrop.step(dt);
          }
          this.syncWindowState();
        },
        pause: () => {
          this.paused = true;
        },
        resume: () => {
          this.paused = false;
          this.lastTs = performance.now();
        },
        startGame: () => this.startNewGame(),
        confirmOrder: () => this.confirmOrder(),
        autoPlaceCorrect: () => {
          if (this.screen !== "playing") return;
          const round = ROUNDS[this.roundIndex];
          this.slots = [...round.clips];
          this.tray = [];
          this.wrongSlotIndices.clear();
          this.renderAll();
          this.syncWindowState();
        },
        autoPlaceWrong: () => {
          if (this.screen !== "playing") return;
          const round = ROUNDS[this.roundIndex];
          const reversed = [...round.clips].reverse();
          this.slots = reversed;
          this.tray = [];
          this.wrongSlotIndices.clear();
          this.renderAll();
          this.syncWindowState();
        }
      };
    }
    startLoop() {
      this.lastTs = performance.now();
      const tick = (now) => {
        const dt = Math.min(0.05, Math.max(0, (now - this.lastTs) / 1e3));
        this.lastTs = now;
        if (!this.paused) {
          this.backdrop.step(dt);
        }
        this.rafId = window.requestAnimationFrame(tick);
      };
      this.rafId = window.requestAnimationFrame(tick);
    }
    dispose() {
      window.cancelAnimationFrame(this.rafId);
      this.clearPendingTimers();
      this.backdrop.dispose();
      this.audio.dispose();
    }
  };
;
window.addEventListener("DOMContentLoaded", () => {
    new HighlightEditorGame();
  });
;
