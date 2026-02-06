const GAME_WIDTH = 432;
const GAME_HEIGHT = 768;
const HOLE_RADIUS = 49;
const PROFILE_KEY = "hamsterdamm_profile_v1";

const canvas = document.getElementById("game-canvas");
const ctx = canvas.getContext("2d", { alpha: false });
ctx.imageSmoothingEnabled = false;

const state = {
  mode: "menu",
  returnMode: "menu",
  message: "Tap START and chase the chaos.",
  muted: false,
  uiRegions: [],
  stars: [],
  holes: [],
  run: null,
  selectedTool: null,
  keyboardHoleIndex: 4,
  floatTexts: [],
  profile: {
    coins: 0,
    cage: 0,
    cageUpgrade: 0,
    repellentUpgrade: 0,
    sellerUpgrade: 0,
    highScore: 0,
    bestLevel: 1,
    inventory: {
      timeCandy: 1,
      freeze: 1,
      microwave: 1
    }
  },
  lastTimestamp: 0
};

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function rand(min, max) {
  return min + Math.random() * (max - min);
}

function int(value) {
  return Math.round(value);
}

function calcCageCapacity() {
  return 18 + state.profile.cageUpgrade * 6;
}

function calcTimeCandyCost() {
  return 28;
}

function calcFreezeCost() {
  return 36;
}

function calcMicrowaveCost() {
  return 48;
}

function calcCageUpgradeCost() {
  return 90 + state.profile.cageUpgrade * 75;
}

function calcRepellentCost() {
  return 120 + state.profile.repellentUpgrade * 100;
}

function calcSellerCost() {
  return 85 + state.profile.sellerUpgrade * 80;
}

function loadProfile() {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return;
    state.profile.coins = parsed.coins ?? 0;
    state.profile.cage = parsed.cage ?? 0;
    state.profile.cageUpgrade = parsed.cageUpgrade ?? 0;
    state.profile.repellentUpgrade = parsed.repellentUpgrade ?? 0;
    state.profile.sellerUpgrade = parsed.sellerUpgrade ?? 0;
    state.profile.highScore = parsed.highScore ?? 0;
    state.profile.bestLevel = parsed.bestLevel ?? 1;
    state.profile.inventory.timeCandy = parsed.inventory?.timeCandy ?? 1;
    state.profile.inventory.freeze = parsed.inventory?.freeze ?? 1;
    state.profile.inventory.microwave = parsed.inventory?.microwave ?? 1;
  } catch {
    // Ignore corrupted local profile and continue with defaults.
  }
}

function saveProfile() {
  localStorage.setItem(PROFILE_KEY, JSON.stringify(state.profile));
}

function buildHoles() {
  const gridX = [86, 216, 346];
  const gridY = [252, 402, 552];
  const holes = [];
  let id = 0;
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      holes.push({
        id,
        col,
        row,
        x: gridX[col],
        y: gridY[row],
        r: HOLE_RADIUS,
        occupant: null,
        microwaveTimer: 0
      });
      id += 1;
    }
  }
  state.holes = holes;
}

function clearRunVisuals() {
  state.floatTexts.length = 0;
  for (const hole of state.holes) {
    hole.occupant = null;
    hole.microwaveTimer = 0;
  }
}

function createRunState() {
  return {
    level: 1,
    score: 0,
    capturedThisLevel: 0,
    targetThisLevel: 8,
    timeLeft: 22,
    spawnTimer: 0.8,
    slowTimer: 0,
    streak: 0,
    streakTimer: 0,
    reason: ""
  };
}

function beginRun() {
  if (state.profile.cage >= calcCageCapacity()) {
    state.mode = "cage_full";
    state.message = "Cage maxed out. Sell in market!";
    return;
  }
  state.run = createRunState();
  state.mode = "playing";
  state.selectedTool = null;
  state.keyboardHoleIndex = 4;
  clearRunVisuals();
  playSfx("start");
}

function levelGoal(level) {
  return 8 + (level - 1) * 4;
}

function catChance() {
  if (!state.run) return 0.1;
  const raw = 0.12 + state.run.level * 0.012 - state.profile.repellentUpgrade * 0.03;
  return clamp(raw, 0.07, 0.38);
}

function spawnInterval() {
  if (!state.run) return 1;
  const base = clamp(1.1 - (state.run.level - 1) * 0.06, 0.34, 1.1);
  return base * (state.run.slowTimer > 0 ? 1.7 : 1);
}

function popupLifetime(type) {
  const base = clamp(1.35 - (state.run.level - 1) * 0.05, 0.44, 1.35);
  return type === "cat" ? base + 0.18 : base;
}

function addFloatText(text, x, y, color = "#ffe28b") {
  state.floatTexts.push({ text, x, y, vy: -18, ttl: 0.9, color });
}

function updateFloatTexts(dt) {
  for (const item of state.floatTexts) {
    item.ttl -= dt;
    item.y += item.vy * dt;
  }
  state.floatTexts = state.floatTexts.filter((item) => item.ttl > 0);
}

function findHoleAt(x, y) {
  for (const hole of state.holes) {
    const dx = x - hole.x;
    const dy = y - hole.y;
    if (dx * dx + dy * dy <= (hole.r + 10) * (hole.r + 6)) {
      return hole;
    }
  }
  return null;
}

function captureHamster(hole, source = "tap") {
  if (!state.run) return;
  if (hole.occupant && hole.occupant.type !== "hamster") return;

  hole.occupant = null;
  state.run.streak = state.run.streakTimer > 0 ? state.run.streak + 1 : 1;
  state.run.streakTimer = 1.25;

  const streakBonus = Math.min(9, state.run.streak - 1);
  const points = 10 + state.run.level * 3 + streakBonus;
  state.run.score += points;
  state.run.capturedThisLevel += 1;
  state.profile.cage += 1;

  const timeBoost = source === "microwave" ? 0.24 : 0.35;
  state.run.timeLeft = Math.min(48, state.run.timeLeft + timeBoost);

  addFloatText(source === "microwave" ? "AUTO +1" : `+${points}`, hole.x, hole.y - 56, source === "microwave" ? "#90f7ff" : "#ffe28b");

  playSfx(source === "microwave" ? "autoCapture" : "hamster");

  if (state.profile.cage >= calcCageCapacity()) {
    state.mode = "cage_full";
    state.message = "Cage is full! Cash out in market.";
    saveProfile();
    return;
  }

  if (state.run.capturedThisLevel >= state.run.targetThisLevel) {
    state.run.level += 1;
    state.run.capturedThisLevel = 0;
    state.run.targetThisLevel = levelGoal(state.run.level);
    state.run.timeLeft = Math.min(48, state.run.timeLeft + 8.5);
    state.message = `LEVEL ${state.run.level}! Speed up!`;
    playSfx("level");
  }

  saveProfile();
}

function triggerGameOver(reason) {
  if (!state.run) return;
  state.run.reason = reason;
  state.mode = "gameover";
  state.selectedTool = null;
  state.profile.highScore = Math.max(state.profile.highScore, state.run.score);
  state.profile.bestLevel = Math.max(state.profile.bestLevel, state.run.level);
  saveProfile();
  playSfx("gameover");
}

function placeMicrowave(hole) {
  if (state.profile.inventory.microwave <= 0) {
    state.message = "No microwaves in inventory.";
    state.selectedTool = null;
    return;
  }
  if (hole.microwaveTimer > 0) {
    state.message = "That hole already has a microwave.";
    return;
  }

  state.profile.inventory.microwave -= 1;
  hole.microwaveTimer = 10;
  state.selectedTool = null;

  if (hole.occupant?.type === "hamster") {
    captureHamster(hole, "microwave");
  }

  state.message = "Microwave live. Hamsters auto-capture there.";
  saveProfile();
  playSfx("microwaveOn");
}

function openMarket() {
  state.returnMode = state.mode;
  state.mode = "market";
  state.selectedTool = null;
}

function backFromMarket() {
  if (state.returnMode === "playing" && state.profile.cage < calcCageCapacity() && state.run) {
    state.mode = "playing";
    return;
  }
  if (state.returnMode === "gameover") {
    state.mode = "gameover";
    return;
  }
  state.mode = state.profile.cage >= calcCageCapacity() ? "cage_full" : "menu";
}

function sellCage() {
  if (state.profile.cage <= 0) {
    state.message = "No hamsters to sell yet.";
    return;
  }

  const liveLevel = state.run?.level ?? 1;
  const pricePer = 3 + Math.floor(liveLevel / 3) + state.profile.sellerUpgrade;
  const payout = state.profile.cage * pricePer;
  state.profile.cage = 0;
  state.profile.coins += payout;
  addFloatText(`+${payout}c`, 216, 170, "#a8ff9c");
  state.message = `Sold the cage for ${payout} coins.`;
  saveProfile();
  playSfx("sell");
}

function buyItem(cost, applyFn, okMessage) {
  if (state.profile.coins < cost) {
    state.message = "Not enough coins.";
    playSfx("bad");
    return;
  }
  state.profile.coins -= cost;
  applyFn();
  state.message = okMessage;
  saveProfile();
  playSfx("buy");
}

function activateTimeCandy() {
  if (!state.run || state.mode !== "playing") return;
  if (state.profile.inventory.timeCandy <= 0) {
    state.message = "Out of Time Candy.";
    playSfx("bad");
    return;
  }
  state.profile.inventory.timeCandy -= 1;
  state.run.timeLeft = Math.min(50, state.run.timeLeft + 12);
  state.message = "+12 sec from Time Candy.";
  addFloatText("+12 SEC", 68, 148, "#89ffce");
  saveProfile();
  playSfx("power");
}

function activateFreeze() {
  if (!state.run || state.mode !== "playing") return;
  if (state.profile.inventory.freeze <= 0) {
    state.message = "Out of Freeze Spray.";
    playSfx("bad");
    return;
  }
  state.profile.inventory.freeze -= 1;
  state.run.slowTimer = Math.max(state.run.slowTimer, 9.5);
  state.message = "Slow field active.";
  addFloatText("SLOW", 216, 148, "#93e6ff");
  saveProfile();
  playSfx("power");
}

function armMicrowave() {
  if (!state.run || state.mode !== "playing") return;
  if (state.profile.inventory.microwave <= 0) {
    state.message = "No microwaves in inventory.";
    playSfx("bad");
    return;
  }
  state.selectedTool = state.selectedTool === "microwave" ? null : "microwave";
  state.message = state.selectedTool === "microwave" ? "Tap a hole to deploy microwave." : "Microwave placement canceled.";
  playSfx("menu");
}

function spawnPopup() {
  if (!state.run || state.mode !== "playing") return;
  const freeHoles = state.holes.filter((hole) => !hole.occupant);
  if (freeHoles.length === 0) return;

  const hole = freeHoles[Math.floor(Math.random() * freeHoles.length)];
  const type = Math.random() < catChance() ? "cat" : "hamster";

  if (hole.microwaveTimer > 0 && type === "hamster") {
    addFloatText("ZAP", hole.x, hole.y - 28, "#8cf5ff");
    captureHamster(hole, "microwave");
    return;
  }

  const ttl = popupLifetime(type);
  hole.occupant = {
    type,
    ttl,
    maxTtl: ttl,
    wobble: rand(0, Math.PI * 2)
  };
}

function updateRun(dt) {
  if (!state.run || state.mode !== "playing") return;

  state.run.timeLeft -= dt;
  if (state.run.timeLeft <= 0) {
    state.run.timeLeft = 0;
    triggerGameOver("Out of time.");
    return;
  }

  state.run.spawnTimer -= dt;
  while (state.run.spawnTimer <= 0) {
    spawnPopup();
    state.run.spawnTimer += spawnInterval() * rand(0.84, 1.2);
  }

  if (state.run.slowTimer > 0) {
    state.run.slowTimer = Math.max(0, state.run.slowTimer - dt);
  }

  if (state.run.streakTimer > 0) {
    state.run.streakTimer = Math.max(0, state.run.streakTimer - dt);
    if (state.run.streakTimer === 0) state.run.streak = 0;
  }

  for (const hole of state.holes) {
    if (hole.microwaveTimer > 0) {
      hole.microwaveTimer = Math.max(0, hole.microwaveTimer - dt);
    }
    if (hole.occupant) {
      hole.occupant.ttl -= dt;
      if (hole.microwaveTimer > 0 && hole.occupant.type === "hamster") {
        captureHamster(hole, "microwave");
      } else if (hole.occupant.ttl <= 0) {
        hole.occupant = null;
      }
    }
  }

  updateFloatTexts(dt);
}

function resizeCanvas() {
  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  const targetWidth = Math.max(1, Math.floor(rect.width * dpr));
  const targetHeight = Math.max(1, Math.floor(rect.height * dpr));
  if (canvas.width !== targetWidth || canvas.height !== targetHeight) {
    canvas.width = targetWidth;
    canvas.height = targetHeight;
  }
  ctx.setTransform(canvas.width / GAME_WIDTH, 0, 0, canvas.height / GAME_HEIGHT, 0, 0);
  ctx.imageSmoothingEnabled = false;
}

function toGameCoords(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  const x = ((clientX - rect.left) / rect.width) * GAME_WIDTH;
  const y = ((clientY - rect.top) / rect.height) * GAME_HEIGHT;
  return { x, y };
}

function pointerHandler(event) {
  event.preventDefault();
  unlockAudio();

  const point = event.touches?.[0] ?? event;
  const { x, y } = toGameCoords(point.clientX, point.clientY);
  handleTap(x, y);
}

function runUiAction(action) {
  if (!action) return;
  if (action === "start") {
    beginRun();
    return;
  }
  if (action === "open_market") {
    openMarket();
    return;
  }
  if (action === "back") {
    backFromMarket();
    return;
  }
  if (action === "restart") {
    beginRun();
    return;
  }
  if (action === "sell") {
    sellCage();
    return;
  }
  if (action === "buy_time") {
    buyItem(calcTimeCandyCost(), () => {
      state.profile.inventory.timeCandy += 1;
    }, "Bought Time Candy.");
    return;
  }
  if (action === "buy_freeze") {
    buyItem(calcFreezeCost(), () => {
      state.profile.inventory.freeze += 1;
    }, "Bought Freeze Spray.");
    return;
  }
  if (action === "buy_microwave") {
    buyItem(calcMicrowaveCost(), () => {
      state.profile.inventory.microwave += 1;
    }, "Bought Microwave Trap.");
    return;
  }
  if (action === "upgrade_cage") {
    buyItem(calcCageUpgradeCost(), () => {
      state.profile.cageUpgrade += 1;
    }, "Cage size upgraded.");
    return;
  }
  if (action === "upgrade_repellent") {
    buyItem(calcRepellentCost(), () => {
      state.profile.repellentUpgrade += 1;
    }, "Cat repellent upgraded.");
    return;
  }
  if (action === "upgrade_seller") {
    buyItem(calcSellerCost(), () => {
      state.profile.sellerUpgrade += 1;
    }, "Market broker upgraded.");
    return;
  }
  if (action === "use_time") {
    activateTimeCandy();
    return;
  }
  if (action === "use_freeze") {
    activateFreeze();
    return;
  }
  if (action === "use_microwave") {
    armMicrowave();
    return;
  }
  if (action === "toggle_sound") {
    state.muted = !state.muted;
    state.message = state.muted ? "Sound muted." : "Sound enabled.";
    if (!state.muted) playSfx("menu");
    return;
  }
  if (action === "continue_from_full") {
    openMarket();
  }
}

function findRegion(x, y) {
  for (let i = state.uiRegions.length - 1; i >= 0; i--) {
    const r = state.uiRegions[i];
    if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) {
      return r;
    }
  }
  return null;
}

function handleTap(x, y) {
  const region = findRegion(x, y);
  if (region) {
    runUiAction(region.action);
    return;
  }

  if (state.mode !== "playing") return;

  const hole = findHoleAt(x, y);
  if (!hole) return;

  state.keyboardHoleIndex = hole.id;

  if (state.selectedTool === "microwave") {
    placeMicrowave(hole);
    return;
  }

  if (!hole.occupant) {
    state.run.timeLeft = Math.max(0, state.run.timeLeft - 0.1);
    return;
  }

  if (hole.occupant.type === "cat") {
    hole.occupant = null;
    triggerGameOver("You tapped a cat.");
    return;
  }

  captureHamster(hole, "tap");
}

function keyHandler(event) {
  const key = event.code;
  if (key === "KeyF") {
    toggleFullscreen();
    return;
  }

  if (key === "Escape" && document.fullscreenElement) {
    document.exitFullscreen().catch(() => {});
    return;
  }

  unlockAudio();

  if (state.mode === "menu") {
    if (key === "Space" || key === "Enter") {
      event.preventDefault();
      beginRun();
    }
    if (key === "KeyM") {
      event.preventDefault();
      openMarket();
    }
    return;
  }

  if (state.mode === "gameover") {
    if (key === "KeyR" || key === "Space" || key === "Enter") {
      event.preventDefault();
      beginRun();
    }
    if (key === "KeyM") {
      event.preventDefault();
      openMarket();
    }
    return;
  }

  if (state.mode === "market") {
    if (key === "Escape" || key === "KeyB") {
      event.preventDefault();
      backFromMarket();
    }
    return;
  }

  if (state.mode === "cage_full") {
    if (key === "Space" || key === "Enter" || key === "KeyM") {
      event.preventDefault();
      openMarket();
    }
    return;
  }

  if (state.mode !== "playing") return;

  if (key === "ArrowLeft") {
    event.preventDefault();
    state.keyboardHoleIndex = clamp(state.keyboardHoleIndex - 1, 0, 8);
  }
  if (key === "ArrowRight") {
    event.preventDefault();
    state.keyboardHoleIndex = clamp(state.keyboardHoleIndex + 1, 0, 8);
  }
  if (key === "ArrowUp") {
    event.preventDefault();
    state.keyboardHoleIndex = clamp(state.keyboardHoleIndex - 3, 0, 8);
  }
  if (key === "ArrowDown") {
    event.preventDefault();
    state.keyboardHoleIndex = clamp(state.keyboardHoleIndex + 3, 0, 8);
  }
  if (key === "Space") {
    event.preventDefault();
    const hole = state.holes[state.keyboardHoleIndex];
    if (hole) handleTap(hole.x, hole.y);
  }
  if (key === "Digit1") {
    event.preventDefault();
    activateTimeCandy();
  }
  if (key === "Digit2") {
    event.preventDefault();
    activateFreeze();
  }
  if (key === "Digit3") {
    event.preventDefault();
    armMicrowave();
  }
  if (key === "KeyM") {
    event.preventDefault();
    openMarket();
  }
}

function drawText(text, x, y, size = 12, color = "#fff", align = "left") {
  ctx.fillStyle = color;
  ctx.font = `${size}px "Courier New", monospace`;
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  ctx.fillText(text, x, y);
}

function drawBackground() {
  const sky = ctx.createLinearGradient(0, 0, 0, GAME_HEIGHT);
  sky.addColorStop(0, "#1c2e4e");
  sky.addColorStop(0.55, "#32517d");
  sky.addColorStop(1, "#567347");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

  for (const star of state.stars) {
    ctx.fillStyle = star.color;
    ctx.fillRect(star.x, star.y, star.size, star.size);
  }

  for (let i = 0; i < 18; i++) {
    const x = 12 + i * 24;
    const color = i % 2 === 0 ? "#ffd15e" : "#7bf0ff";
    ctx.fillStyle = color;
    ctx.fillRect(x, 122, 10, 10);
    ctx.fillStyle = "rgba(255,255,255,0.2)";
    ctx.fillRect(x + 2, 124, 6, 6);
  }

  ctx.fillStyle = "#3b5932";
  ctx.fillRect(0, 632, GAME_WIDTH, 136);

  for (let y = 632; y < GAME_HEIGHT; y += 12) {
    for (let x = ((y / 12) % 2) * 12; x < GAME_WIDTH; x += 24) {
      ctx.fillStyle = "rgba(0,0,0,0.08)";
      ctx.fillRect(x, y, 12, 12);
    }
  }
}

function drawHudButton(x, y, w, h, label, action, count, highlighted = false) {
  const enabled = count === undefined || count > 0;
  const base = highlighted ? "#7f5bff" : enabled ? "#2d4f80" : "#4f5b6f";

  ctx.fillStyle = base;
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = highlighted ? "#ffe28b" : "#99c5ff";
  ctx.lineWidth = 2;
  ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);

  drawText(label, x + 8, y + h / 2 - 6, 11, "#e8f5ff");
  if (count !== undefined) {
    drawText(`x${count}`, x + w - 8, y + h / 2 + 7, 11, enabled ? "#ffe08a" : "#b7c3d8", "right");
  }

  if (state.mode === "playing") {
    state.uiRegions.push({ x, y, w, h, action });
  }
}

function drawButton(x, y, w, h, label, action, options = {}) {
  const enabled = options.enabled ?? true;
  const fill = options.fill ?? (enabled ? "#3e5f95" : "#566276");
  const border = options.border ?? (enabled ? "#a9d0ff" : "#8f96a3");
  const textColor = options.text ?? (enabled ? "#ffffff" : "#ced4dd");

  ctx.fillStyle = fill;
  ctx.fillRect(x, y, w, h);
  ctx.lineWidth = 2;
  ctx.strokeStyle = border;
  ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);

  drawText(label, x + w / 2, y + h / 2, options.size ?? 13, textColor, "center");

  if (enabled) {
    state.uiRegions.push({ x, y, w, h, action });
  }
}

function drawHud() {
  ctx.fillStyle = "rgba(8,16,30,0.86)";
  ctx.fillRect(0, 0, GAME_WIDTH, 124);
  ctx.strokeStyle = "#8ab7ff";
  ctx.lineWidth = 2;
  ctx.strokeRect(0, 0, GAME_WIDTH, 124);

  const run = state.run;
  const timeColor = run && run.timeLeft < 8 ? "#ff8f8f" : "#f2f6ff";
  drawText(`LV ${run?.level ?? 1}`, 12, 18, 14, "#ffe79a");
  drawText(`TIME ${run ? run.timeLeft.toFixed(1) : "--"}`, 124, 18, 14, timeColor);
  drawText(`SCORE ${run?.score ?? 0}`, 258, 18, 14, "#ffd9a0");
  drawText(`COINS ${state.profile.coins}`, 420, 18, 14, "#b5ff95", "right");

  drawText(`CAGE ${state.profile.cage}/${calcCageCapacity()}`, 12, 42, 12, "#caf2ff");
  if (run) {
    drawText(`GOAL ${run.capturedThisLevel}/${run.targetThisLevel}`, 176, 42, 12, "#fce6a2");
    const pace = run.slowTimer > 0 ? `SLOW ${run.slowTimer.toFixed(1)}s` : "PACE NORMAL";
    drawText(pace, 420, 42, 12, run.slowTimer > 0 ? "#9ce8ff" : "#d6e7ff", "right");
  }

  drawHudButton(10, 58, 130, 50, "TIME", "use_time", state.profile.inventory.timeCandy);
  drawHudButton(151, 58, 130, 50, "SLOW", "use_freeze", state.profile.inventory.freeze);
  drawHudButton(
    292,
    58,
    130,
    50,
    "MICRO",
    "use_microwave",
    state.profile.inventory.microwave,
    state.selectedTool === "microwave"
  );

  drawButton(10, 716, 132, 40, "MARKET", "open_market", { size: 12 });
  drawButton(290, 716, 132, 40, state.muted ? "SFX OFF" : "SFX ON", "toggle_sound", {
    size: 12,
    fill: state.muted ? "#5f5169" : "#3a6c53",
    border: "#b8f6d4"
  });
}

function drawHamster(x, y, scale = 1) {
  const s = scale;

  ctx.fillStyle = "#7d5540";
  ctx.fillRect(x - 15 * s, y - 22 * s, 10 * s, 10 * s);
  ctx.fillRect(x + 5 * s, y - 22 * s, 10 * s, 10 * s);

  ctx.fillStyle = "#93664d";
  ctx.fillRect(x - 20 * s, y - 16 * s, 40 * s, 34 * s);

  ctx.fillStyle = "#2a1f1e";
  ctx.fillRect(x - 9 * s, y - 6 * s, 6 * s, 6 * s);
  ctx.fillRect(x + 3 * s, y - 6 * s, 6 * s, 6 * s);

  ctx.fillStyle = "#d4af8e";
  ctx.fillRect(x - 8 * s, y + 6 * s, 16 * s, 10 * s);

  ctx.fillStyle = "#ff9ab0";
  ctx.fillRect(x - 2 * s, y + 2 * s, 4 * s, 4 * s);
}

function drawCat(x, y, scale = 1) {
  const s = scale;

  ctx.fillStyle = "#2f3f50";
  ctx.fillRect(x - 18 * s, y - 14 * s, 8 * s, 10 * s);
  ctx.fillRect(x + 10 * s, y - 14 * s, 8 * s, 10 * s);

  ctx.fillStyle = "#384a5f";
  ctx.fillRect(x - 20 * s, y - 8 * s, 40 * s, 28 * s);

  ctx.fillStyle = "#111a24";
  ctx.fillRect(x - 10 * s, y + 0 * s, 7 * s, 7 * s);
  ctx.fillRect(x + 3 * s, y + 0 * s, 7 * s, 7 * s);

  ctx.fillStyle = "#8be1ff";
  ctx.fillRect(x - 8 * s, y + 2 * s, 3 * s, 3 * s);
  ctx.fillRect(x + 6 * s, y + 2 * s, 3 * s, 3 * s);

  ctx.fillStyle = "#f58979";
  ctx.fillRect(x - 2 * s, y + 8 * s, 4 * s, 5 * s);
}

function drawMicrowave(hole) {
  const x = hole.x - 20;
  const y = hole.y - 12;
  const timerText = hole.microwaveTimer > 9.9 ? "9.9" : hole.microwaveTimer.toFixed(1);

  ctx.fillStyle = "#8798aa";
  ctx.fillRect(x, y, 40, 28);
  ctx.strokeStyle = "#c9d3de";
  ctx.lineWidth = 2;
  ctx.strokeRect(x + 1, y + 1, 38, 26);

  ctx.fillStyle = "#1a2738";
  ctx.fillRect(x + 4, y + 4, 22, 20);

  ctx.fillStyle = "#fa6d6d";
  ctx.fillRect(x + 28, y + 6, 8, 16);
  drawText(timerText, x + 32, y + 14, 8, "#fff7f7", "center");
}

function drawHole(hole) {
  const selected = state.mode === "playing" && state.selectedTool === "microwave" && state.keyboardHoleIndex === hole.id;

  ctx.fillStyle = "#5a473d";
  ctx.beginPath();
  ctx.ellipse(hole.x, hole.y + 8, hole.r + 14, hole.r * 0.62, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#121319";
  ctx.beginPath();
  ctx.ellipse(hole.x, hole.y + 10, hole.r, hole.r * 0.44, 0, 0, Math.PI * 2);
  ctx.fill();

  if (hole.microwaveTimer > 0) {
    drawMicrowave(hole);
  }

  if (hole.occupant) {
    const pop = clamp(1 - hole.occupant.ttl / hole.occupant.maxTtl, 0, 1);
    const appear = Math.sin(pop * Math.PI);
    const oy = hole.y - 18 - appear * 32;
    const wobble = Math.sin(performance.now() * 0.004 + hole.occupant.wobble) * 2;

    if (hole.occupant.type === "hamster") {
      drawHamster(hole.x + wobble, oy, 1);
    } else {
      drawCat(hole.x + wobble, oy, 1);
    }
  }

  if (selected) {
    ctx.strokeStyle = "#ffe28b";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(hole.x, hole.y + 9, hole.r + 18, hole.r * 0.72, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  if (state.mode === "playing" && state.keyboardHoleIndex === hole.id) {
    ctx.strokeStyle = "rgba(149, 255, 249, 0.8)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(hole.x, hole.y + 9, hole.r + 8, hole.r * 0.56, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
}

function drawFloatTexts() {
  for (const item of state.floatTexts) {
    const alpha = clamp(item.ttl * 1.2, 0, 1);
    ctx.globalAlpha = alpha;
    drawText(item.text, item.x, item.y, 12, item.color, "center");
    ctx.globalAlpha = 1;
  }
}

function drawStatusStrip() {
  ctx.fillStyle = "rgba(10, 14, 25, 0.85)";
  ctx.fillRect(10, 126, GAME_WIDTH - 20, 28);
  ctx.strokeStyle = "#92bcf0";
  ctx.lineWidth = 2;
  ctx.strokeRect(11, 127, GAME_WIDTH - 22, 26);
  drawText(state.message, GAME_WIDTH / 2, 141, 11, "#ebf6ff", "center");
}

function drawMenuOverlay() {
  ctx.fillStyle = "rgba(8, 15, 28, 0.72)";
  ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

  ctx.fillStyle = "#10243f";
  ctx.fillRect(28, 176, GAME_WIDTH - 56, 420);
  ctx.strokeStyle = "#b3d7ff";
  ctx.lineWidth = 3;
  ctx.strokeRect(30, 178, GAME_WIDTH - 60, 416);

  drawText("HAMSTERDAMM", GAME_WIDTH / 2, 236, 28, "#ffe68d", "center");
  drawText("8-BIT CARNIVAL CHAOS", GAME_WIDTH / 2, 266, 13, "#98e7ff", "center");

  drawText("Catch hamsters. Avoid cats.", GAME_WIDTH / 2, 312, 14, "#e8efff", "center");
  drawText("Level up before timer hits zero.", GAME_WIDTH / 2, 336, 14, "#e8efff", "center");
  drawText("If cage fills, sell in market.", GAME_WIDTH / 2, 360, 14, "#e8efff", "center");

  drawButton(78, 404, 276, 64, "START RUN", "start", { fill: "#3f7a56", border: "#b2ffc7", size: 18 });
  drawButton(78, 482, 276, 54, "MARKET", "open_market", { fill: "#3d5f8f", border: "#b6dcff", size: 16 });

  drawText("Tap powerups: TIME / SLOW / MICRO", GAME_WIDTH / 2, 558, 11, "#cde6ff", "center");
  drawText("Desktop keys: 1 2 3, Space, M, F", GAME_WIDTH / 2, 576, 11, "#cde6ff", "center");
}

function drawCageFullOverlay() {
  ctx.fillStyle = "rgba(8, 15, 28, 0.72)";
  ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

  ctx.fillStyle = "#2f2532";
  ctx.fillRect(52, 250, GAME_WIDTH - 104, 254);
  ctx.strokeStyle = "#ffd5a0";
  ctx.lineWidth = 3;
  ctx.strokeRect(54, 252, GAME_WIDTH - 108, 250);

  drawText("CAGE FULL", GAME_WIDTH / 2, 300, 30, "#ffcf86", "center");
  drawText(`CAGE ${state.profile.cage}/${calcCageCapacity()}`, GAME_WIDTH / 2, 346, 16, "#ecf4ff", "center");
  drawText("Sell now to keep hunting.", GAME_WIDTH / 2, 374, 14, "#cce6ff", "center");

  drawButton(102, 414, 228, 60, "GO TO MARKET", "continue_from_full", {
    fill: "#4d7b4e",
    border: "#cdffd0",
    size: 16
  });
}

function drawGameOverOverlay() {
  if (!state.run) return;

  ctx.fillStyle = "rgba(5, 8, 14, 0.75)";
  ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

  ctx.fillStyle = "#30222a";
  ctx.fillRect(34, 218, GAME_WIDTH - 68, 320);
  ctx.strokeStyle = "#ffc2c2";
  ctx.lineWidth = 3;
  ctx.strokeRect(36, 220, GAME_WIDTH - 72, 316);

  drawText("GAME OVER", GAME_WIDTH / 2, 268, 30, "#ff9b9b", "center");
  drawText(state.run.reason, GAME_WIDTH / 2, 302, 14, "#f1e9ff", "center");

  drawText(`Score ${state.run.score}`, GAME_WIDTH / 2, 340, 16, "#ffe6a2", "center");
  drawText(`Level ${state.run.level}`, GAME_WIDTH / 2, 366, 16, "#d0ecff", "center");
  drawText(`Best ${state.profile.highScore}`, GAME_WIDTH / 2, 392, 16, "#a6f7b6", "center");

  drawButton(88, 430, 256, 54, "RESTART", "restart", {
    fill: "#597f4d",
    border: "#d2ffbf",
    size: 18
  });
  drawButton(88, 494, 256, 44, "MARKET", "open_market", {
    fill: "#4a6392",
    border: "#bed8ff",
    size: 14
  });
}

function drawMarketCard(y, title, subtitle, priceText, action, affordable) {
  ctx.fillStyle = affordable ? "#2f4f76" : "#4c5363";
  ctx.fillRect(28, y, 376, 62);
  ctx.strokeStyle = affordable ? "#acd4ff" : "#a8b0be";
  ctx.lineWidth = 2;
  ctx.strokeRect(30, y + 2, 372, 58);

  drawText(title, 42, y + 19, 13, "#f1f8ff");
  drawText(subtitle, 42, y + 39, 11, "#d4e6ff");
  drawButton(292, y + 12, 98, 38, priceText, action, {
    enabled: affordable,
    fill: affordable ? "#456f46" : "#6d737f",
    border: affordable ? "#c6ffd2" : "#afb7c3",
    size: 12
  });
}

function drawMarketOverlay() {
  ctx.fillStyle = "rgba(8, 15, 28, 0.84)";
  ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

  ctx.fillStyle = "#1a2f4e";
  ctx.fillRect(14, 78, GAME_WIDTH - 28, 616);
  ctx.strokeStyle = "#acd5ff";
  ctx.lineWidth = 3;
  ctx.strokeRect(16, 80, GAME_WIDTH - 32, 612);

  drawText("HAMSTER MARKET", GAME_WIDTH / 2, 114, 24, "#ffe7a8", "center");
  drawText(`Coins ${state.profile.coins}`, 30, 146, 14, "#aeff9d");
  drawText(`Cage ${state.profile.cage}/${calcCageCapacity()}`, 238, 146, 14, "#d1edff");

  drawButton(30, 162, 372, 48, `SELL CAGE (${state.profile.cage})`, "sell", {
    enabled: state.profile.cage > 0,
    fill: "#55804a",
    border: "#d7ffcf",
    size: 14
  });

  const timeCost = calcTimeCandyCost();
  const freezeCost = calcFreezeCost();
  const microwaveCost = calcMicrowaveCost();
  const cageUpgradeCost = calcCageUpgradeCost();
  const repellentCost = calcRepellentCost();
  const sellerCost = calcSellerCost();

  drawMarketCard(
    230,
    `Time Candy x${state.profile.inventory.timeCandy}`,
    "+12 sec in run",
    `${timeCost}C`,
    "buy_time",
    state.profile.coins >= timeCost
  );
  drawMarketCard(
    302,
    `Freeze Spray x${state.profile.inventory.freeze}`,
    "Slow pop speed for 9.5s",
    `${freezeCost}C`,
    "buy_freeze",
    state.profile.coins >= freezeCost
  );
  drawMarketCard(
    374,
    `Microwave Trap x${state.profile.inventory.microwave}`,
    "Auto-captures hamsters in one hole",
    `${microwaveCost}C`,
    "buy_microwave",
    state.profile.coins >= microwaveCost
  );
  drawMarketCard(
    446,
    `Cage Upgrade Lv ${state.profile.cageUpgrade}`,
    "+6 cage capacity",
    `${cageUpgradeCost}C`,
    "upgrade_cage",
    state.profile.coins >= cageUpgradeCost
  );
  drawMarketCard(
    518,
    `Cat Repellent Lv ${state.profile.repellentUpgrade}`,
    "Lower cat spawn chance",
    `${repellentCost}C`,
    "upgrade_repellent",
    state.profile.coins >= repellentCost
  );
  drawMarketCard(
    590,
    `Broker Lv ${state.profile.sellerUpgrade}`,
    "+1 coin per hamster sold",
    `${sellerCost}C`,
    "upgrade_seller",
    state.profile.coins >= sellerCost
  );

  drawButton(128, 670, 176, 42, "BACK", "back", {
    fill: "#48638e",
    border: "#bfd8ff",
    size: 14
  });
}

function drawScene() {
  state.uiRegions = [];

  drawBackground();

  if (state.mode === "playing" || state.mode === "gameover" || state.mode === "cage_full") {
    drawHud();
  }

  for (const hole of state.holes) {
    drawHole(hole);
  }

  drawFloatTexts();
  drawStatusStrip();

  if (state.mode === "menu") {
    drawMenuOverlay();
    return;
  }

  if (state.mode === "market") {
    drawMarketOverlay();
    return;
  }

  if (state.mode === "cage_full") {
    drawCageFullOverlay();
    return;
  }

  if (state.mode === "gameover") {
    drawGameOverOverlay();
  }
}

function loop(timestamp) {
  if (!state.lastTimestamp) state.lastTimestamp = timestamp;
  const dt = clamp((timestamp - state.lastTimestamp) / 1000, 0, 0.05);
  state.lastTimestamp = timestamp;

  updateRun(dt);
  drawScene();

  requestAnimationFrame(loop);
}

function bootstrapStars() {
  for (let i = 0; i < 42; i++) {
    state.stars.push({
      x: int(rand(4, GAME_WIDTH - 8)),
      y: int(rand(6, 118)),
      size: Math.random() > 0.5 ? 2 : 3,
      color: Math.random() > 0.5 ? "#86d8ff" : "#ffd67d"
    });
  }
}

let audioCtx = null;

function unlockAudio() {
  if (state.muted) return;
  if (!audioCtx) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    audioCtx = new AudioCtx();
  }
  if (audioCtx.state === "suspended") {
    audioCtx.resume().catch(() => {});
  }
}

function chiptone(start, duration, frequency, type = "square", gain = 0.08) {
  if (!audioCtx || state.muted) return;

  const osc = audioCtx.createOscillator();
  const envelope = audioCtx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(frequency, start);
  envelope.gain.setValueAtTime(0.0001, start);
  envelope.gain.exponentialRampToValueAtTime(gain, start + 0.01);
  envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration);

  osc.connect(envelope);
  envelope.connect(audioCtx.destination);

  osc.start(start);
  osc.stop(start + duration + 0.02);
}

function playSfx(kind) {
  if (state.muted) return;
  unlockAudio();
  if (!audioCtx) return;

  const t = audioCtx.currentTime + 0.01;

  if (kind === "hamster") {
    chiptone(t, 0.07, 660, "square", 0.09);
    chiptone(t + 0.05, 0.07, 830, "square", 0.08);
  } else if (kind === "autoCapture") {
    chiptone(t, 0.05, 520, "triangle", 0.08);
    chiptone(t + 0.04, 0.05, 700, "triangle", 0.08);
  } else if (kind === "gameover") {
    chiptone(t, 0.12, 300, "sawtooth", 0.09);
    chiptone(t + 0.1, 0.18, 170, "sawtooth", 0.09);
  } else if (kind === "level") {
    chiptone(t, 0.06, 520, "square", 0.08);
    chiptone(t + 0.06, 0.06, 700, "square", 0.08);
    chiptone(t + 0.12, 0.09, 930, "square", 0.08);
  } else if (kind === "power") {
    chiptone(t, 0.06, 450, "triangle", 0.07);
    chiptone(t + 0.04, 0.1, 740, "triangle", 0.07);
  } else if (kind === "microwaveOn") {
    chiptone(t, 0.08, 310, "square", 0.07);
    chiptone(t + 0.08, 0.08, 620, "square", 0.07);
  } else if (kind === "buy") {
    chiptone(t, 0.05, 510, "square", 0.06);
    chiptone(t + 0.06, 0.05, 680, "square", 0.06);
  } else if (kind === "sell") {
    chiptone(t, 0.06, 390, "triangle", 0.06);
    chiptone(t + 0.06, 0.06, 520, "triangle", 0.07);
    chiptone(t + 0.12, 0.09, 790, "triangle", 0.08);
  } else if (kind === "bad") {
    chiptone(t, 0.08, 220, "sawtooth", 0.06);
  } else if (kind === "start") {
    chiptone(t, 0.05, 480, "square", 0.07);
    chiptone(t + 0.05, 0.05, 720, "square", 0.07);
  } else {
    chiptone(t, 0.05, 440, "square", 0.05);
  }
}

function toggleFullscreen() {
  if (!document.fullscreenElement) {
    canvas.requestFullscreen?.().catch(() => {});
  } else {
    document.exitFullscreen?.().catch(() => {});
  }
}

function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) return;
  navigator.serviceWorker.register("/sw.js").catch(() => {});
}

function init() {
  loadProfile();
  buildHoles();
  bootstrapStars();
  resizeCanvas();
  registerServiceWorker();

  canvas.addEventListener("mousedown", pointerHandler, { passive: false });
  canvas.addEventListener("touchstart", pointerHandler, { passive: false });
  window.addEventListener("keydown", keyHandler);
  window.addEventListener("resize", resizeCanvas);

  window.render_game_to_text = renderGameToText;
  window.advanceTime = advanceTime;

  requestAnimationFrame(loop);
}

function renderGameToText() {
  const payload = {
    coordinate_system: "origin is top-left, x grows right, y grows down, canvas is 432x768",
    mode: state.mode,
    message: state.message,
    selected_tool: state.selectedTool,
    run: state.run
      ? {
          level: state.run.level,
          score: state.run.score,
          time_left: Number(state.run.timeLeft.toFixed(2)),
          captured_this_level: state.run.capturedThisLevel,
          target_this_level: state.run.targetThisLevel,
          slow_seconds_left: Number(state.run.slowTimer.toFixed(2)),
          spawn_seconds_to_next: Number(state.run.spawnTimer.toFixed(2))
        }
      : null,
    economy: {
      coins: state.profile.coins,
      cage: state.profile.cage,
      cage_capacity: calcCageCapacity(),
      inventory: {
        time_candy: state.profile.inventory.timeCandy,
        freeze: state.profile.inventory.freeze,
        microwave: state.profile.inventory.microwave
      },
      upgrades: {
        cage: state.profile.cageUpgrade,
        repellent: state.profile.repellentUpgrade,
        seller: state.profile.sellerUpgrade
      },
      high_score: state.profile.highScore,
      best_level: state.profile.bestLevel
    },
    holes: state.holes.map((hole) => ({
      id: hole.id,
      x: hole.x,
      y: hole.y,
      microwave_seconds_left: Number(hole.microwaveTimer.toFixed(2)),
      occupant: hole.occupant
        ? {
            type: hole.occupant.type,
            ttl: Number(hole.occupant.ttl.toFixed(2))
          }
        : null
    })),
    keyboard_cursor_hole: state.keyboardHoleIndex
  };

  return JSON.stringify(payload);
}

function advanceTime(ms) {
  const step = 1000 / 60;
  const steps = Math.max(1, Math.round(ms / step));
  for (let i = 0; i < steps; i++) {
    updateRun(step / 1000);
  }
  drawScene();
}

init();
