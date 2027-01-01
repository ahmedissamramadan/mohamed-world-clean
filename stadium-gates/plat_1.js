function renderMohamedSvg(mood) {
    let brows = "";
    let eyes = "";
    let mouth = "";
    let sweat = "";
    if (mood === "happy" || mood === "proud") {
      brows = `
      <path d="M27 33 Q33 29 39 32" fill="none" stroke="#060914" stroke-width="2.8" stroke-linecap="round"/>
      <path d="M51 32 Q57 29 63 33" fill="none" stroke="#060914" stroke-width="2.8" stroke-linecap="round"/>
    `;
      eyes = `
      <circle cx="34" cy="40" r="3.4" fill="#060914"/>
      <circle cx="35.2" cy="38.8" r="1.1" fill="#ffffff"/>
      <circle cx="56" cy="40" r="3.4" fill="#060914"/>
      <circle cx="57.2" cy="38.8" r="1.1" fill="#ffffff"/>
    `;
      mouth = mood === "proud" ? `<path d="M35 51 Q45 61 55 51 Z" fill="#ffffff" stroke="#060914" stroke-width="2.4" stroke-linejoin="round"/>` : `<path d="M36 51 Q45 58 54 51" fill="none" stroke="#060914" stroke-width="2.8" stroke-linecap="round"/>`;
    } else if (mood === "excited") {
      brows = `
      <path d="M27 31 Q33 26 39 30" fill="none" stroke="#060914" stroke-width="2.8" stroke-linecap="round"/>
      <path d="M51 30 Q57 26 63 31" fill="none" stroke="#060914" stroke-width="2.8" stroke-linecap="round"/>
    `;
      eyes = `
      <circle cx="34" cy="39" r="3.8" fill="#060914"/>
      <circle cx="35.3" cy="37.7" r="1.3" fill="#ffffff"/>
      <circle cx="56" cy="39" r="3.8" fill="#060914"/>
      <circle cx="57.3" cy="37.7" r="1.3" fill="#ffffff"/>
    `;
      mouth = `<path d="M34 50 Q45 62 56 50 Q45 48 34 50 Z" fill="#b91c1c" stroke="#060914" stroke-width="2.4" stroke-linejoin="round"/>
             <path d="M38 50.5 L52 50.5" stroke="#ffffff" stroke-width="2.4" stroke-linecap="round"/>`;
    } else if (mood === "worried") {
      brows = `
      <path d="M27 34 Q33 32 39 29" fill="none" stroke="#060914" stroke-width="2.8" stroke-linecap="round"/>
      <path d="M51 29 Q57 32 63 34" fill="none" stroke="#060914" stroke-width="2.8" stroke-linecap="round"/>
    `;
      eyes = `
      <circle cx="34" cy="40" r="3.5" fill="#060914"/>
      <circle cx="35" cy="39" r="1" fill="#ffffff"/>
      <circle cx="56" cy="40" r="3.5" fill="#060914"/>
      <circle cx="57" cy="39" r="1" fill="#ffffff"/>
    `;
      mouth = `<path d="M37 55 Q45 50 53 55" fill="none" stroke="#060914" stroke-width="2.8" stroke-linecap="round"/>`;
      sweat = `<path d="M68 30 Q72 36 68 39 Q64 36 68 30 Z" fill="#38bdf8" stroke="#060914" stroke-width="1.6"/>`;
    } else {
      brows = `
      <path d="M26 29 L39 34" fill="none" stroke="#060914" stroke-width="3" stroke-linecap="round"/>
      <path d="M64 29 L51 34" fill="none" stroke="#060914" stroke-width="3" stroke-linecap="round"/>
    `;
      eyes = `
      <circle cx="34" cy="40" r="5" fill="#ffffff" stroke="#060914" stroke-width="2.2"/>
      <circle cx="34" cy="40" r="2.2" fill="#060914"/>
      <circle cx="56" cy="40" r="5" fill="#ffffff" stroke="#060914" stroke-width="2.2"/>
      <circle cx="56" cy="40" r="2.2" fill="#060914"/>
    `;
      mouth = `<ellipse cx="45" cy="54" rx="8.5" ry="6.2" fill="#b91c1c" stroke="#060914" stroke-width="2.5"/>`;
      sweat = `
      <path d="M69 27 Q73 33 69 36 Q65 33 69 27 Z" fill="#38bdf8" stroke="#060914" stroke-width="1.6"/>
      <path d="M20 28 Q23 33 20 35 Q17 33 20 28 Z" fill="#38bdf8" stroke="#060914" stroke-width="1.6"/>
    `;
    }
    return `
    <svg viewBox="0 0 90 90" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <!-- Shoulders / Navy Broadcast Blazer -->
      <path d="M12 90 C14 70 26 65 45 65 C64 65 76 70 78 90 Z" fill="#1c2541" stroke="#060914" stroke-width="3.2"/>
      <!-- Gold Collar / Tie -->
      <polygon points="36,66 45,79 54,66" fill="#fff9eb" stroke="#060914" stroke-width="2.4" stroke-linejoin="round"/>
      <polygon points="42,72 45,86 48,72 45,69" fill="#ffd166" stroke="#060914" stroke-width="2"/>

      <!-- Headset Band -->
      <path d="M18 42 C18 14 72 14 72 42" fill="none" stroke="#0b132b" stroke-width="6.5" stroke-linecap="round"/>
      <path d="M18 42 C18 14 72 14 72 42" fill="none" stroke="#ffd166" stroke-width="2.5" stroke-linecap="round"/>

      <!-- Ears & Ear Cups -->
      <rect x="13" y="34" width="9" height="17" rx="4.5" fill="#1c2541" stroke="#060914" stroke-width="2.6"/>
      <rect x="68" y="34" width="9" height="17" rx="4.5" fill="#1c2541" stroke="#060914" stroke-width="2.6"/>
      <circle cx="17.5" cy="42.5" r="2.2" fill="#ffd166"/>
      <circle cx="72.5" cy="42.5" r="2.2" fill="#ffd166"/>

      <!-- Face -->
      <rect x="22" y="21" width="46" height="45" rx="20" fill="#e6a976" stroke="#060914" stroke-width="3"/>

      <!-- Short Curly Hair -->
      <path d="M22 33 C21 19 31 14 45 14 C59 14 69 19 68 33 C63 26 57 25 51 26 C46 24 41 24 36 26 C30 25 25 27 22 33 Z" fill="#1b1b26" stroke="#060914" stroke-width="2.8" stroke-linejoin="round"/>

      <!-- Light Stubble / Mustache Accent -->
      <path d="M36 47 Q45 45 54 47" fill="none" stroke="#1b1b26" stroke-width="2.4" stroke-linecap="round"/>

      <!-- Nose -->
      <path d="M45 41 Q47 45 44 46" fill="none" stroke="#060914" stroke-width="2.2" stroke-linecap="round"/>

      ${brows}
      ${eyes}
      ${mouth}
      ${sweat}

      <!-- Headset Boom Mic -->
      <path d="M19 48 Q23 59 37 59" fill="none" stroke="#060914" stroke-width="3.2" stroke-linecap="round"/>
      <ellipse cx="38" cy="59" rx="4.5" ry="3.2" fill="#ffd166" stroke="#060914" stroke-width="2.2"/>
    </svg>
  `;
  }
;
var TOTAL_STEWARDS = 20;
;
var GATE_COUNT = 6;
;
var CRUSH_MIN_PENALTY = 6;
;
var CRUSH_MAX_PENALTY = 12;
;
var MAX_WAVE_SAFETY_LOSS = 22;
;
var StadiumSimulation = class {
    screen = "title";
    phase = "prep";
    safety = 100;
    waveIndex = 0;
    // 0..4
    countdown = WAVES[0].prepTime;
    waveElapsed = 0;
    crushes = 0;
    waveCrushes = 0;
    waveSafetyLoss = 0;
    emergencyAvailable = true;
    emergencyArmed = false;
    selectedGate = 0;
    paused = false;
    mohamedMood = "happy";
    mohamedText = MOHAMED_LINES.welcome;
    mohamedFlashTimer = 0;
    gates = [];
    gateWaveCrushes = [];
    waveFansDelivered = [];
    waveFansTargets = [];
    eventQueue = [];
    constructor() {
      this.resetToTitle();
    }
    resetToTitle() {
      this.initRoundState();
      this.screen = "title";
    }
    startGame() {
      this.initRoundState();
      this.screen = "playing";
    }
    initRoundState() {
      this.phase = "prep";
      this.safety = 100;
      this.waveIndex = 0;
      this.countdown = WAVES[0].prepTime;
      this.waveElapsed = 0;
      this.crushes = 0;
      this.waveCrushes = 0;
      this.waveSafetyLoss = 0;
      this.emergencyAvailable = true;
      this.emergencyArmed = false;
      this.selectedGate = 0;
      this.paused = false;
      this.mohamedMood = "happy";
      this.mohamedText = MOHAMED_LINES.welcome;
      this.mohamedFlashTimer = 0;
      this.eventQueue = [];
      this.gates = Array.from({ length: GATE_COUNT }, (_, id) => ({
        id,
        name: GATE_NAMES[id],
        queue: 0,
        stewards: 0,
        pressure: 0,
        isOpen: true,
        crushCooldown: 0,
        crushFlashTimer: 0,
        warningEmitted: false
      }));
      this.gateWaveCrushes = new Array(GATE_COUNT).fill(0);
      this.waveFansDelivered = new Array(GATE_COUNT).fill(0);
      this.waveFansTargets = this.computeNextWaveDistribution();
    }
    get stewardsUsed() {
      return this.gates.reduce((sum, g) => sum + g.stewards, 0);
    }
    get stewardsFree() {
      return TOTAL_STEWARDS - this.stewardsUsed;
    }
    get currentWaveNumber() {
      return Math.min(this.waveIndex + 1, WAVES.length);
    }
    get stars() {
      if (this.safety >= 80) return 3;
      if (this.safety >= 45) return 2;
      return 1;
    }
    drainEvents() {
      if (this.eventQueue.length === 0) return [];
      const copy = this.eventQueue;
      this.eventQueue = [];
      return copy;
    }
    /**
     * Compute expected incoming fans per gate for the upcoming wave,
     * accounting for closed gates redirecting 65% of their incoming share
     * to their nearest open neighboring gates in the stadium ring.
     */
    computeNextWaveDistribution() {
      const wave = WAVES[Math.min(this.waveIndex, WAVES.length - 1)];
      const result = [...wave.baseFans];
      for (let i = 0; i < GATE_COUNT; i++) {
        if (!this.gates[i]?.isOpen) {
          const redirected = Math.round(result[i] * 0.65);
          result[i] = result[i] - redirected;
          const neighbors = this.findOpenNeighbors(i);
          if (neighbors.length === 2) {
            const half = Math.floor(redirected / 2);
            result[neighbors[0]] += half;
            result[neighbors[1]] += redirected - half;
          } else if (neighbors.length === 1) {
            result[neighbors[0]] += redirected;
          } else {
            result[i] += redirected;
          }
        }
      }
      return result;
    }
    /**
     * Return the 1 or 2 gate indices (0..5) expected to receive the heaviest
     * crowd in the incoming wave, accounting for any closed-gate redirects.
     */
    getHardestIncomingGates(dist) {
      const incoming = dist ?? this.computeNextWaveDistribution();
      const ranked = incoming.map((fans, id) => ({ id, fans })).sort((a, b) => b.fans - a.fans || a.id - b.id);
      if (ranked.length === 0 || ranked[0].fans <= 0) return [];
      const top = [ranked[0].id];
      if (ranked.length > 1 && ranked[1].fans >= ranked[0].fans * 0.72 && ranked[1].fans > 0) {
        top.push(ranked[1].id);
      }
      return top;
    }
    findOpenNeighbors(gateId) {
      const found = [];
      for (let offset = 1; offset < GATE_COUNT; offset++) {
        const right = (gateId + offset) % GATE_COUNT;
        if (this.gates[right]?.isOpen) {
          found.push(right);
          break;
        }
      }
      for (let offset = 1; offset < GATE_COUNT; offset++) {
        const left = (gateId - offset + GATE_COUNT) % GATE_COUNT;
        if (this.gates[left]?.isOpen && !found.includes(left)) {
          found.push(left);
          break;
        }
      }
      return found;
    }
    assignSteward(gateId, delta) {
      if (this.screen !== "playing") return false;
      const gate = this.gates[gateId];
      if (!gate) return false;
      this.selectedGate = gateId;
      if (delta > 0) {
        if (this.stewardsFree <= 0) return false;
        gate.stewards += 1;
        this.eventQueue.push({ type: "steward_change", gateId });
        return true;
      }
      if (delta < 0) {
        if (gate.stewards <= 0) return false;
        gate.stewards -= 1;
        this.eventQueue.push({ type: "steward_change", gateId });
        return true;
      }
      return false;
    }
    toggleGate(gateId) {
      if (this.screen !== "playing") return false;
      const gate = this.gates[gateId];
      if (!gate) return false;
      this.selectedGate = gateId;
      if (gate.isOpen) {
        const openCount = this.gates.filter((g) => g.isOpen).length;
        if (openCount <= 1) {
          this.mohamedMood = "worried";
          this.mohamedText = MOHAMED_LINES.cannotCloseLast;
          return false;
        }
        gate.isOpen = false;
        this.mohamedMood = "happy";
        this.mohamedText = MOHAMED_LINES.gateClosed;
      } else {
        gate.isOpen = true;
        this.mohamedMood = "happy";
        this.mohamedText = MOHAMED_LINES.gateOpened;
      }
      if (this.phase === "prep") {
        this.waveFansTargets = this.computeNextWaveDistribution();
      }
      this.eventQueue.push({ type: "gate_toggle", gateId });
      return true;
    }
    armOrTriggerEmergency(targetGateId) {
      if (this.screen !== "playing" || !this.emergencyAvailable) return false;
      if (typeof targetGateId === "number" && this.gates[targetGateId]) {
        return this.executeEmergencyOnGate(targetGateId);
      }
      if (this.emergencyArmed) {
        let bestId = this.selectedGate;
        let bestScore = -1;
        for (const g of this.gates) {
          const s = g.pressure * 2 + g.queue;
          if (s > bestScore) {
            bestScore = s;
            bestId = g.id;
          }
        }
        return this.executeEmergencyOnGate(bestId);
      }
      this.emergencyArmed = true;
      this.mohamedMood = "excited";
      this.mohamedText = MOHAMED_LINES.emergencyArmed;
      return true;
    }
    executeEmergencyOnGate(gateId) {
      if (this.screen !== "playing" || !this.emergencyAvailable) return false;
      const gate = this.gates[gateId];
      if (!gate) return false;
      this.emergencyAvailable = false;
      this.emergencyArmed = false;
      this.selectedGate = gateId;
      gate.queue = 0;
      gate.pressure = 0;
      gate.warningEmitted = false;
      gate.crushFlashTimer = 0;
      this.mohamedMood = "proud";
      this.mohamedText = MOHAMED_LINES.emergencyUsed;
      this.eventQueue.push({ type: "emergency", gateId });
      return true;
    }
    startWaveNow() {
      if (this.screen !== "playing" || this.phase !== "prep") return false;
      this.beginCurrentWave();
      return true;
    }
    beginCurrentWave() {
      this.phase = "wave";
      this.waveElapsed = 0;
      this.waveCrushes = 0;
      this.waveSafetyLoss = 0;
      this.gateWaveCrushes = new Array(GATE_COUNT).fill(0);
      this.waveFansTargets = this.computeNextWaveDistribution();
      this.waveFansDelivered = new Array(GATE_COUNT).fill(0);
      this.mohamedMood = "excited";
      this.mohamedText = MOHAMED_LINES.waveStart[this.waveIndex] ?? MOHAMED_LINES.waveStart[0];
      this.eventQueue.push({ type: "wave_start" });
    }
    step(dt) {
      if (this.screen !== "playing" || this.paused) return;
      const clampedDt = Math.min(Math.max(dt, 0), 0.1);
      if (this.mohamedFlashTimer > 0) {
        this.mohamedFlashTimer = Math.max(0, this.mohamedFlashTimer - clampedDt);
      }
      for (const g of this.gates) {
        if (g.crushCooldown > 0) g.crushCooldown = Math.max(0, g.crushCooldown - clampedDt);
        if (g.crushFlashTimer > 0) g.crushFlashTimer = Math.max(0, g.crushFlashTimer - clampedDt);
      }
      const wave = WAVES[Math.min(this.waveIndex, WAVES.length - 1)];
      if (this.phase === "prep") {
        this.updateGateQueuesAndPressure(clampedDt, false);
        this.countdown -= clampedDt;
        if (this.countdown <= 0) {
          this.countdown = 0;
          this.beginCurrentWave();
        }
        return;
      }
      this.waveElapsed += clampedDt;
      const progress = Math.min(1, this.waveElapsed / wave.duration);
      for (let i = 0; i < GATE_COUNT; i++) {
        const targetSoFar = this.waveFansTargets[i] * progress;
        const deltaFans = Math.max(0, targetSoFar - this.waveFansDelivered[i]);
        this.waveFansDelivered[i] = targetSoFar;
        this.gates[i].queue += deltaFans;
      }
      this.updateGateQueuesAndPressure(clampedDt, true);
      if (this.safety <= 0) {
        this.finishRound();
        return;
      }
      const totalRemainingQueue = this.gates.reduce((sum, g) => sum + g.queue, 0);
      if (this.waveElapsed >= wave.duration && (totalRemainingQueue < 3 || this.waveElapsed >= wave.duration + 2.8)) {
        if (this.waveIndex + 1 >= WAVES.length) {
          this.finishRound();
        } else {
          this.waveIndex += 1;
          this.phase = "prep";
          this.countdown = WAVES[this.waveIndex].prepTime;
          this.waveFansTargets = this.computeNextWaveDistribution();
          if (this.waveCrushes === 0) {
            this.mohamedMood = "proud";
            this.mohamedText = MOHAMED_LINES.cleanWave[(this.waveIndex - 1) % MOHAMED_LINES.cleanWave.length];
          } else {
            this.mohamedMood = "worried";
            this.mohamedText = MOHAMED_LINES.prepNext[(this.waveIndex - 1) % MOHAMED_LINES.prepNext.length];
          }
          this.eventQueue.push({ type: "wave_clear" });
        }
      }
    }
    getGateComfortCap(gate) {
      return gate.stewards * 3.4 + (gate.isOpen ? 2.2 : 1);
    }
    computeCrushPenalty(gate) {
      const comfortCap = this.getGateComfortCap(gate);
      const overload = Math.max(0, gate.queue - comfortCap);
      const priorGateCrushes = this.gateWaveCrushes[gate.id] ?? 0;
      const raw = Math.round(5.5 + overload * 0.22 + Math.min(4, priorGateCrushes * 2));
      return Math.max(CRUSH_MIN_PENALTY, Math.min(CRUSH_MAX_PENALTY, raw));
    }
    updateGateQueuesAndPressure(dt, allowWarnings) {
      for (const g of this.gates) {
        const baseFlow = g.isOpen ? 0.55 : 0.12;
        const stewardFlow = g.stewards * (g.isOpen ? 1.05 : 0.65);
        const drain = (baseFlow + stewardFlow) * dt;
        g.queue = Math.max(0, g.queue - drain);
        const comfortCap = this.getGateComfortCap(g);
        if (g.queue > comfortCap) {
          const overload = g.queue - comfortCap;
          const riseRate = (5.5 + overload * 1.45) * dt;
          g.pressure = Math.min(100, g.pressure + riseRate);
        } else {
          const coolRate = (g.queue < 1 ? 18 : 9 + g.stewards * 1.5) * dt;
          g.pressure = Math.max(0, g.pressure - coolRate);
        }
        if (allowWarnings && g.pressure >= 72 && !g.warningEmitted) {
          g.warningEmitted = true;
          if (this.mohamedMood !== "panic") {
            this.mohamedMood = "worried";
            const prefix = MOHAMED_LINES.highPressure[g.id % MOHAMED_LINES.highPressure.length];
            this.mohamedText = `${prefix}${g.name}!`;
          }
          this.eventQueue.push({ type: "high_pressure", gateId: g.id });
        } else if (g.pressure < 50) {
          g.warningEmitted = false;
        }
        if (g.pressure >= 100 && g.crushCooldown <= 0) {
          this.triggerCrush(g);
        }
      }
    }
    triggerCrush(gate) {
      this.crushes += 1;
      this.waveCrushes += 1;
      const rawPenalty = this.computeCrushPenalty(gate);
      const remainingWaveCap = Math.max(0, MAX_WAVE_SAFETY_LOSS - this.waveSafetyLoss);
      const appliedPenalty = Math.min(rawPenalty, remainingWaveCap);
      this.waveSafetyLoss += appliedPenalty;
      this.gateWaveCrushes[gate.id] = (this.gateWaveCrushes[gate.id] ?? 0) + 1;
      this.safety = Math.max(0, this.safety - appliedPenalty);
      gate.pressure = 56;
      gate.queue = Math.max(0, gate.queue * 0.72);
      gate.crushCooldown = 2.4;
      gate.crushFlashTimer = 0.75;
      gate.warningEmitted = false;
      this.mohamedMood = "panic";
      this.mohamedFlashTimer = 0.9;
      const prefix = MOHAMED_LINES.crush[this.crushes % MOHAMED_LINES.crush.length];
      this.mohamedText = `${prefix}${gate.name}! \u0627\u0644\u0623\u0645\u0627\u0646 \u0646\u0632\u0644!`;
      this.eventQueue.push({ type: "crush", gateId: gate.id });
    }
    finishRound() {
      this.screen = "gameover";
      this.emergencyArmed = false;
      this.mohamedMood = this.safety >= 45 ? "proud" : "worried";
      this.eventQueue.push({ type: "gameover" });
    }
  };
;
function renderStarSvg(filled) {
    const fill = filled ? "#ffd166" : "#1e293b";
    return `
    <svg class="star-svg" viewBox="0 0 24 24" aria-hidden="true">
      <polygon
        points="12,2 15.1,8.3 22,9.3 17,14.2 18.2,21 12,17.7 5.8,21 7,14.2 2,9.3 8.9,8.3"
        fill="${fill}"
        stroke="#060914"
        stroke-width="2"
        stroke-linejoin="round"
      />
    </svg>
  `;
  }
;
function bootstrap() {
    const canvas = document.getElementById("bg-canvas");
    const gatesGrid = document.getElementById("gates-grid");
    const safetyText = document.getElementById("safety-text");
    const safetyFill = document.getElementById("safety-fill");
    const waveText = document.getElementById("wave-text");
    const poolText = document.getElementById("pool-text");
    const muteBtn = document.getElementById("mute-btn");
    const muteIconOn = document.getElementById("mute-icon-on");
    const muteIconOff = document.getElementById("mute-icon-off");
    const mohamedBar = document.getElementById("mohamed-bar");
    const mohamedAvatar = document.getElementById("mohamed-avatar");
    const mohamedLine = document.getElementById("mohamed-line");
    const emergencyBanner = document.getElementById("emergency-banner");
    const waveWarningBanner = document.getElementById("wave-warning-banner");
    const waveWarningText = document.getElementById("wave-warning-text");
    const emergencyBtn = document.getElementById("emergency-btn");
    const emergencyLabel = document.getElementById("emergency-label");
    const waveBtn = document.getElementById("wave-btn");
    const waveBtnLabel = document.getElementById("wave-btn-label");
    const appRoot = document.getElementById("app");
    const titleModal = document.getElementById("title-modal");
    const titleMohamedSvg = document.getElementById("title-mohamed-svg");
    const startBtn = document.getElementById("start-btn");
    const finalModal = document.getElementById("final-modal");
    const finalBadge = document.getElementById("final-badge");
    const finalMohamedSvg = document.getElementById("final-mohamed-svg");
    const finalStars = document.getElementById("final-stars");
    const finalSafety = document.getElementById("final-safety");
    const finalWaves = document.getElementById("final-waves");
    const finalCrushes = document.getElementById("final-crushes");
    const finalAdvice = document.getElementById("final-advice");
    const restartBtn = document.getElementById("restart-btn");
    const sim = new StadiumSimulation();
    const audio = new StadiumAudio();
    const backdrop = new StadiumBackdrop(canvas);
    titleMohamedSvg.innerHTML = renderMohamedSvg("excited");
    let lastRenderedMood = null;
    let lastScreen = "";
    gatesGrid.innerHTML = ""; /* clear any static placeholder cards before building the six gates */
    const gateDoms = [];
    for (let i = 0; i < GATE_COUNT; i++) {
      const card = document.createElement("article");
      card.className = "gate-card";
      card.dataset.gateId = String(i);
      card.innerHTML = `
      <div class="gate-head">
        <div class="gate-title-wrap">
          <span class="gate-badge-num">${toArabicDigits(i + 1)}</span>
          <span class="gate-title">\u0628\u0648\u0627\u0628\u0629 ${toArabicDigits(i + 1)}</span>
        </div>
        <button type="button" class="toggle-gate-btn open" aria-label="\u0641\u062A\u062D \u0623\u0648 \u0642\u0641\u0644 \u0628\u0648\u0627\u0628\u0629 ${toArabicDigits(i + 1)}">\u0645\u0641\u062A\u0648\u062D\u0629</button>
      </div>
      <div class="gate-stats-row">
        <div class="queue-info">
          <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="9" cy="8" r="3.5" fill="#ffd166" stroke="#060914" stroke-width="2"/>
            <path d="M3 20c0-3.5 2.7-6 6-6s6 2.5 6 6z" fill="#38bdf8" stroke="#060914" stroke-width="2"/>
            <circle cx="17" cy="9" r="3" fill="#ffd166" stroke="#060914" stroke-width="1.8"/>
            <path d="M13 20c0-2.6 1.8-4.5 4.2-4.5 2.3 0 3.8 1.9 3.8 4.5z" fill="#f4a261" stroke="#060914" stroke-width="1.8"/>
          </svg>
          <span>\u0637\u0627\u0628\u0648\u0631:</span>
          <span class="queue-num">\u0660</span>
        </div>
        <span class="next-wave-tag normal">\u062C\u0627\u064A +\u0660</span>
      </div>
      <div class="pressure-wrap">
        <div class="pressure-meta">
          <span>\u0627\u0644\u0636\u063A\u0637</span>
          <span class="pressure-pct">\u0660\u066A</span>
        </div>
        <div class="pressure-track">
          <div class="pressure-fill"></div>
        </div>
      </div>
      <div class="steward-controls">
        <button type="button" class="step-btn plus" aria-label="\u0625\u0636\u0627\u0641\u0629 \u0645\u0646\u0638\u0645 \u0644\u0628\u0648\u0627\u0628\u0629 ${toArabicDigits(i + 1)}">+</button>
        <div class="steward-readout">
          <span class="steward-count">\u0660</span>
          <span class="steward-lbl">\u0645\u0646\u0638\u0645\u064A\u0646</span>
        </div>
        <button type="button" class="step-btn minus" aria-label="\u0633\u062D\u0628 \u0645\u0646\u0638\u0645 \u0645\u0646 \u0628\u0648\u0627\u0628\u0629 ${toArabicDigits(i + 1)}">-</button>
      </div>
    `;
      const toggleBtn = card.querySelector(".toggle-gate-btn");
      const queueNum = card.querySelector(".queue-num");
      const nextTag = card.querySelector(".next-wave-tag");
      const pressurePct = card.querySelector(".pressure-pct");
      const pressureFill = card.querySelector(".pressure-fill");
      const stewardCount = card.querySelector(".steward-count");
      const plusBtn = card.querySelector(".step-btn.plus");
      const minusBtn = card.querySelector(".step-btn.minus");
      card.addEventListener("click", (e) => {
        const target = e.target;
        if (target.closest("button")) return;
        audio.unlock();
        if (sim.emergencyArmed) {
          if (sim.executeEmergencyOnGate(i)) {
            processEvents();
            renderUI();
          }
          return;
        }
        sim.selectedGate = i;
        audio.playTap(true);
        renderUI();
      });
      plusBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        audio.unlock();
        if (sim.assignSteward(i, 1)) {
          audio.playTap(true);
          navigator.vibrate?.(12);
          processEvents();
          renderUI();
        }
      });
      minusBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        audio.unlock();
        if (sim.assignSteward(i, -1)) {
          audio.playTap(false);
          navigator.vibrate?.(10);
          processEvents();
          renderUI();
        }
      });
      toggleBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        audio.unlock();
        if (sim.toggleGate(i)) {
          audio.playToggle(sim.gates[i].isOpen);
          navigator.vibrate?.(15);
        } else {
          audio.playWarning();
        }
        processEvents();
        renderUI();
      });
      gatesGrid.appendChild(card);
      gateDoms.push({
        card,
        toggleBtn,
        queueNum,
        nextTag,
        pressurePct,
        pressureFill,
        stewardCount,
        plusBtn,
        minusBtn
      });
    }
    function updateMuteIcon() {
      const muted = audio.isMuted();
      muteIconOn.style.display = muted ? "none" : "block";
      muteIconOff.style.display = muted ? "block" : "none";
    }
    updateMuteIcon();
    muteBtn.addEventListener("click", () => {
      audio.toggleMute();
      updateMuteIcon();
    });
    emergencyBtn.addEventListener("click", () => {
      audio.unlock();
      if (sim.armOrTriggerEmergency()) {
        audio.playTap(true);
        processEvents();
        renderUI();
      }
    });
    waveBtn.addEventListener("click", () => {
      audio.unlock();
      if (sim.startWaveNow()) {
        processEvents();
        renderUI();
      }
    });
    function handleStartOrRestart() {
      audio.unlock();
      audio.startBgm();
      audio.playWhistle();
      sim.startGame();
      processEvents();
      renderUI();
    }
    startBtn.addEventListener("click", handleStartOrRestart);
    restartBtn.addEventListener("click", handleStartOrRestart);
    window.addEventListener("keydown", (e) => {
      if (sim.screen !== "playing") {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          handleStartOrRestart();
        }
        return;
      }
      if (e.key >= "1" && e.key <= "6") {
        sim.selectedGate = Number(e.key) - 1;
        audio.playTap(true);
        renderUI();
      } else if (e.key === "+" || e.key === "=" || e.key === "ArrowUp") {
        if (sim.assignSteward(sim.selectedGate, 1)) {
          audio.playTap(true);
          processEvents();
          renderUI();
        }
      } else if (e.key === "-" || e.key === "_" || e.key === "ArrowDown") {
        if (sim.assignSteward(sim.selectedGate, -1)) {
          audio.playTap(false);
          processEvents();
          renderUI();
        }
      } else if (e.key === "c" || e.key === "C") {
        if (sim.toggleGate(sim.selectedGate)) {
          audio.playToggle(sim.gates[sim.selectedGate].isOpen);
          processEvents();
          renderUI();
        }
      } else if (e.key === "e" || e.key === "E") {
        if (sim.armOrTriggerEmergency()) {
          processEvents();
          renderUI();
        }
      } else if (e.key === " " || e.key === "Enter") {
        if (sim.startWaveNow()) {
          processEvents();
          renderUI();
        }
      }
    });
    function processEvents() {
      const events = sim.drainEvents();
      for (const ev of events) {
        if (ev.type === "wave_start") {
          audio.playWhistle();
        } else if (ev.type === "high_pressure") {
          audio.playWarning();
        } else if (ev.type === "crush") {
          audio.playCrush();
          backdrop.triggerCrushFlash();
          navigator.vibrate?.([60, 30, 60]);
        } else if (ev.type === "emergency") {
          audio.playEmergency();
          backdrop.triggerEmergencyFlash();
          navigator.vibrate?.(35);
        } else if (ev.type === "wave_clear") {
          audio.playWaveClear();
        } else if (ev.type === "gameover") {
          audio.playGameOver(sim.safety > 0);
        }
      }
    }
    function renderUI() {
      if (lastScreen !== sim.screen) {
        lastScreen = sim.screen;
        appRoot.classList.toggle("hidden", sim.screen !== "playing");
        titleModal.classList.toggle("hidden", sim.screen !== "title");
        finalModal.classList.toggle("hidden", sim.screen !== "gameover");
        if (sim.screen === "gameover") {
          finalBadge.textContent = pickFinalBadge(sim.safety);
          finalMohamedSvg.innerHTML = renderMohamedSvg(sim.safety >= 45 ? "proud" : "worried");
          finalStars.innerHTML = [1, 2, 3].map((s) => renderStarSvg(s <= sim.stars)).join("");
          finalSafety.textContent = `${toArabicDigits(Math.round(sim.safety))}\u066A`;
          finalWaves.textContent = `${toArabicDigits(sim.currentWaveNumber)} \u0645\u0646 ${toArabicDigits(WAVES.length)}`;
          finalCrushes.textContent = toArabicDigits(sim.crushes);
          finalAdvice.textContent = pickAdvice(sim.safety, sim.crushes);
        }
      }
      const safeRounded = Math.round(sim.safety);
      safetyText.textContent = `${toArabicDigits(safeRounded)}\u066A`;
      safetyFill.style.width = `${safeRounded}%`;
      safetyFill.classList.toggle("warn", safeRounded < 70 && safeRounded >= 35);
      safetyFill.classList.toggle("danger", safeRounded < 35);
      waveText.textContent = `${toArabicDigits(sim.currentWaveNumber)} \u0645\u0646 ${toArabicDigits(WAVES.length)}`;
      poolText.textContent = toArabicDigits(sim.stewardsFree);
      if (lastRenderedMood !== sim.mohamedMood) {
        lastRenderedMood = sim.mohamedMood;
        mohamedAvatar.innerHTML = renderMohamedSvg(sim.mohamedMood);
      }
      mohamedLine.textContent = sim.mohamedText;
      mohamedBar.classList.toggle("panic-flash", sim.mohamedFlashTimer > 0);
      emergencyBanner.classList.toggle("active", sim.emergencyArmed);
      emergencyBtn.disabled = !sim.emergencyAvailable || sim.screen !== "playing";
      emergencyBtn.classList.toggle("armed", sim.emergencyArmed);
      if (!sim.emergencyAvailable) {
        emergencyLabel.textContent = "\u062A\u0645 \u0627\u0644\u0625\u062E\u0644\u0627\u0621 (\u0660)";
      } else if (sim.emergencyArmed) {
        emergencyLabel.textContent = "\u0625\u062E\u0644\u0627\u0621 \u0627\u0644\u0623\u062E\u0637\u0631 \u0641\u0648\u0631\u0627!";
      } else {
        emergencyLabel.textContent = "\u0625\u062E\u0644\u0627\u0621 \u0637\u0648\u0627\u0631\u0626 (\u0661)";
      }
      if (sim.phase === "prep") {
        const secs = Math.max(1, Math.ceil(sim.countdown));
        waveBtn.disabled = false;
        waveBtn.classList.remove("active-wave");
        waveBtnLabel.textContent = `\u0627\u0628\u062F\u0623 \u0627\u0644\u0645\u0648\u062C\u0629 (${toArabicDigits(secs)}\u062B)`;
      } else {
        waveBtn.disabled = true;
        waveBtn.classList.add("active-wave");
        waveBtnLabel.textContent = `\u0627\u0644\u0645\u0648\u062C\u0629 \u0634\u063A\u0627\u0644\u0629...`;
      }
      const nextDist = sim.computeNextWaveDistribution();
      const maxNext = Math.max(...nextDist);
      const heavyThreshold = Math.max(18, Math.round(maxNext * 0.78));
      const hardestGates = sim.getHardestIncomingGates(nextDist);
      const preWaveWarning = formatPreWaveWarning(hardestGates);
      const showPreWaveWarning = sim.screen === "playing" && sim.phase === "prep" && !sim.emergencyArmed && preWaveWarning.length > 0;
      waveWarningBanner.classList.toggle("active", showPreWaveWarning);
      if (showPreWaveWarning) {
        waveWarningText.textContent = preWaveWarning;
      }
      for (let i = 0; i < GATE_COUNT; i++) {
        const g = sim.gates[i];
        const dom = gateDoms[i];
        const p = Math.round(g.pressure);
        const q = Math.ceil(g.queue);
        const incoming = nextDist[i];
        dom.card.classList.toggle("selected", sim.selectedGate === i);
        dom.card.classList.toggle("closed", !g.isOpen);
        dom.card.classList.toggle("crush-shake", g.crushFlashTimer > 0);
        dom.card.classList.toggle("emergency-target", sim.emergencyArmed);
        dom.toggleBtn.textContent = g.isOpen ? "\u0645\u0641\u062A\u0648\u062D\u0629" : "\u0645\u0642\u0641\u0648\u0644\u0629";
        dom.toggleBtn.classList.toggle("open", g.isOpen);
        dom.toggleBtn.classList.toggle("closed", !g.isOpen);
        dom.queueNum.textContent = toArabicDigits(q);
        if (!g.isOpen) {
          dom.nextTag.textContent = `\u062A\u062D\u0648\u064A\u0644 \u21C4`;
          dom.nextTag.className = "next-wave-tag redirected";
        } else if (incoming >= heavyThreshold) {
          dom.nextTag.textContent = `\u0632\u062D\u0645\u0629 +${toArabicDigits(incoming)}`;
          dom.nextTag.className = "next-wave-tag heavy";
        } else {
          dom.nextTag.textContent = `\u062C\u0627\u064A +${toArabicDigits(incoming)}`;
          dom.nextTag.className = "next-wave-tag normal";
        }
        dom.pressurePct.textContent = `${toArabicDigits(p)}\u066A`;
        dom.pressureFill.style.width = `${p}%`;
        dom.pressureFill.classList.toggle("amber", p >= 50 && p < 80);
        dom.pressureFill.classList.toggle("red", p >= 80);
        dom.stewardCount.textContent = toArabicDigits(g.stewards);
        dom.plusBtn.disabled = sim.stewardsFree <= 0 || sim.screen !== "playing";
        dom.minusBtn.disabled = g.stewards <= 0 || sim.screen !== "playing";
      }
    }
    const gameHandle = {
      get state() {
        const nextDist = sim.computeNextWaveDistribution();
        const hardestGates = sim.getHardestIncomingGates(nextDist);
        return {
          screen: sim.screen,
          phase: sim.phase,
          score: Math.round(sim.safety),
          lives: sim.safety > 0 ? Math.max(1, Math.ceil(sim.safety / 20)) : 0,
          safety: Math.round(sim.safety),
          wave: sim.currentWaveNumber,
          totalWaves: WAVES.length,
          stewardsFree: sim.stewardsFree,
          stewardsTotal: TOTAL_STEWARDS,
          emergencyAvailable: sim.emergencyAvailable,
          emergencyArmed: sim.emergencyArmed,
          crushes: sim.crushes,
          waveSafetyLoss: sim.waveSafetyLoss,
          hardestGates,
          preWaveWarning: sim.phase === "prep" ? formatPreWaveWarning(hardestGates) : "",
          stars: sim.stars,
          countdown: Number(sim.countdown.toFixed(2)),
          selectedGate: sim.selectedGate,
          player: { x: sim.selectedGate, y: sim.currentWaveNumber },
          gates: sim.gates.map((g, idx) => ({
            id: g.id,
            queue: Math.ceil(g.queue),
            stewards: g.stewards,
            pressure: Math.round(g.pressure),
            isOpen: g.isOpen,
            nextWaveFans: nextDist[idx]
          }))
        };
      },
      sim(seconds) {
        const stepSize = 1 / 60;
        const steps = Math.max(1, Math.round(seconds / stepSize));
        for (let i = 0; i < steps; i++) {
          sim.step(stepSize);
        }
        processEvents();
        renderUI();
      },
      pause() {
        sim.paused = true;
      },
      resume() {
        sim.paused = false;
      },
      start() {
        handleStartOrRestart();
      },
      restart() {
        handleStartOrRestart();
      },
      assignSteward(gateId, delta) {
        const ok = sim.assignSteward(gateId, delta);
        processEvents();
        renderUI();
        return ok;
      },
      toggleGate(gateId) {
        const ok = sim.toggleGate(gateId);
        processEvents();
        renderUI();
        return ok;
      },
      triggerEmergency(gateId) {
        const ok = sim.armOrTriggerEmergency(gateId);
        processEvents();
        renderUI();
        return ok;
      },
      startWaveNow() {
        const ok = sim.startWaveNow();
        processEvents();
        renderUI();
        return ok;
      }
    };
    window.game = gameHandle;
    let lastTs = performance.now();
    function frame(ts) {
      const dt = Math.min((ts - lastTs) / 1e3, 0.1);
      lastTs = ts;
      sim.step(dt);
      processEvents();
      const maxPressure = sim.gates.reduce((m, g) => Math.max(m, g.pressure), 0) / 100;
      audio.setIntensity(Math.max(maxPressure, sim.waveIndex / WAVES.length));
      backdrop.update(dt, maxPressure);
      renderUI();
      window.requestAnimationFrame(frame);
    }
    renderUI();
    window.requestAnimationFrame(frame);
  }
;
if (window.__sgBooted) {
    /* already booted: skip duplicate init (was building two gate grids) */
  } else if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function () {
      if (window.__sgBooted) return;
      window.__sgBooted = true;
      bootstrap();
    });
  } else {
    window.__sgBooted = true;
    bootstrap();
  }
;
