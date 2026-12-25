import { SoundFX } from "./audio.js";
import {
  clearScores,
  exportScoresJson,
  loadScores,
  sanitizeTag,
  saveScore,
  subscribeLeaderboard,
} from "./leaderboard.js";

const ROUND_SECONDS = 45; // Snappy 45s booth round keeps event lines moving fast.
const sfx = new SoundFX();

const $ = (id) => document.getElementById(id);

const isLeaderboardMode = new URLSearchParams(location.search).get("mode") === "leaderboard";

if (isLeaderboardMode) {
  document.body.classList.add("tv-mode");
  renderTvBoard();
  subscribeLeaderboard(() => renderTvBoard());
  $("tv-reset").addEventListener("click", () => {
    if (confirm("Clear all local booth scores for today?")) {
      clearScores();
      renderTvBoard();
    }
  });
  $("tv-export").addEventListener("click", () => {
    const blob = new Blob([exportScoresJson()], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `skyline-reflex-scores-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  });
} else {
  initGame();
}

function renderTvBoard() {
  const list = $("tv-list");
  const scores = loadScores().slice(0, 12);
  $("tv-count").textContent = `${loadScores().length} RUNS TODAY`;
  if (!scores.length) {
    list.innerHTML = `<div class="tv-empty">WAITING FOR FIRST CHALLENGER...</div>`;
    return;
  }
  list.innerHTML = scores
    .map(
      (s, i) => `
      <div class="tv-row ${i === 0 ? "top1" : i < 3 ? "podium" : ""}">
        <span class="tv-pos">#${i + 1}</span>
        <span class="tv-tag">${s.tag}</span>
        <span class="tv-rank rank-${s.rank.replace("+", "p")}">${s.rank}</span>
        <span class="tv-stat">${s.accuracy}% ACC</span>
        <span class="tv-stat">${s.avgMs ? s.avgMs + " ms" : "—"}</span>
        <span class="tv-stat">${s.maxCombo}x</span>
        <span class="tv-score">${s.score.toLocaleString()}</span>
      </div>`
    )
    .join("");
}

function initGame() {
  const canvas = $("arena");
  const ctx = canvas.getContext("2d");

  let W = 960;
  let H = 540;
  let dpr = Math.min(window.devicePixelRatio || 1, 2);

  function resize() {
    const rect = canvas.parentElement.getBoundingClientRect();
    W = Math.max(320, Math.floor(rect.width));
    H = Math.max(260, Math.floor(rect.height));
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(W * dpr);
    canvas.height = Math.floor(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  window.addEventListener("resize", resize);
  resize();

  // Game state
  let phase = "idle"; // idle | countdown | playing | done
  let rafId = null;
  let lastTs = 0;
  let countdown = 3;
  let countdownTimer = 0;
  let timeLeft = ROUND_SECONDS;
  let score = 0;
  let combo = 0;
  let maxCombo = 0;
  let shots = 0;
  let hits = 0;
  let decoysHit = 0;
  let reactions = [];
  let bestFlick = Infinity;
  let spawnTimer = 0;
  let shake = 0;
  let flashRed = 0;
  let targets = [];
  let particles = [];
  let popups = [];
  let lastRun = null;

  function computeRank(sc, acc) {
    if (sc >= 3400 && acc >= 88) return "S+";
    if (sc >= 2400 && acc >= 80) return "S";
    if (sc >= 1600) return "A";
    if (sc >= 900) return "B";
    return "C";
  }

  function updateHud() {
    $("hud-score").textContent = score.toLocaleString();
    $("hud-combo").textContent = `${combo}x`;
    $("hud-time").textContent = Math.max(0, timeLeft).toFixed(1);
    const acc = shots > 0 ? Math.round((hits / shots) * 100) : 100;
    $("hud-acc").textContent = `${acc}%`;
    $("hud-timer-bar").style.transform = `scaleX(${Math.max(0, Math.min(1, timeLeft / ROUND_SECONDS))})`;
  }

  function renderMiniBoard(highlightId = null) {
    const scores = loadScores().slice(0, 6);
    const el = $("mini-board");
    if (!scores.length) {
      el.innerHTML = `<div class="mini-empty">No scores yet — be the first!</div>`;
      return;
    }
    el.innerHTML = scores
      .map(
        (s, i) => `
      <div class="mini-row ${s.id === highlightId ? "is-new" : ""}">
        <span class="mini-pos">${i + 1}</span>
        <span class="mini-tag">${s.tag}</span>
        <span class="mini-meta">${s.avgMs ? s.avgMs + "ms" : "—"}</span>
        <span class="mini-score">${s.score.toLocaleString()}</span>
      </div>`
      )
      .join("");
  }

  function startCountdown() {
    sfx.unlock();
    phase = "countdown";
    countdown = 3;
    countdownTimer = 0.72;
    timeLeft = ROUND_SECONDS;
    score = 0;
    combo = 0;
    maxCombo = 0;
    shots = 0;
    hits = 0;
    decoysHit = 0;
    reactions = [];
    bestFlick = Infinity;
    spawnTimer = 0.1;
    targets = [];
    particles = [];
    popups = [];
    shake = 0;
    flashRed = 0;
    lastRun = null;

    $("overlay-start").hidden = true;
    $("overlay-result").hidden = true;
    $("save-status").textContent = "";
    $("player-tag").value = "";
    updateHud();
    sfx.tick(false);
    ensureLoop();
  }

  function endRound() {
    phase = "done";
    targets = [];
    const acc = shots > 0 ? Math.round((hits / shots) * 100) : 0;
    const avgMs = reactions.length
      ? Math.round(reactions.reduce((a, b) => a + b, 0) / reactions.length)
      : 0;
    const rank = computeRank(score, acc);
    lastRun = { score, accuracy: acc, avgMs, maxCombo, rank };

    $("res-score").textContent = score.toLocaleString();
    $("res-rank").textContent = rank;
    $("res-rank").className = `res-rank rank-${rank.replace("+", "p")}`;
    $("res-acc").textContent = `${acc}%`;
    $("res-avg").textContent = avgMs ? `${avgMs} ms` : "—";
    $("res-best").textContent = bestFlick < Infinity ? `${Math.round(bestFlick)} ms` : "—";
    $("res-combo").textContent = `${maxCombo}x`;
    $("res-decoys").textContent = `${decoysHit}`;
    $("overlay-result").hidden = false;
    $("save-score-btn").disabled = false;
    $("player-tag").focus();
    sfx.finish();
  }

  function spawnTarget() {
    const progress = 1 - timeLeft / ROUND_SECONDS; // 0 -> 1
    const padX = Math.max(54, W * 0.08);
    const padY = Math.max(58, H * 0.12);
    const roll = Math.random();
    let kind = "core";
    if (roll < 0.18 + progress * 0.07) kind = "decoy";
    else if (roll < 0.36) kind = "gold";

    const radius = kind === "gold" ? 30 : kind === "decoy" ? 26 : Math.max(24, 34 - progress * 7);
    const life = kind === "gold" ? 1.85 : kind === "decoy" ? 1.65 : Math.max(1.25, 2.2 - progress * 0.65);

    let x = W / 2;
    let y = H / 2;
    for (let attempt = 0; attempt < 20; attempt++) {
      const cx = padX + Math.random() * (W - padX * 2);
      const cy = padY + Math.random() * (H - padY * 2);
      const overlaps = targets.some((t) => Math.hypot(t.x - cx, t.y - cy) < t.r + radius + 24);
      if (!overlaps) {
        x = cx;
        y = cy;
        break;
      }
    }

    targets.push({
      id: Math.random(),
      kind,
      x,
      y,
      r: radius,
      age: 0,
      life,
      bornMs: performance.now(),
    });
  }

  function burst(x, y, color, count = 14) {
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.35;
      const spd = 90 + Math.random() * 210;
      particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        life: 0.35 + Math.random() * 0.25,
        age: 0,
        size: 2.5 + Math.random() * 3.5,
        color,
      });
    }
  }

  function addPopup(x, y, text, color) {
    popups.push({ x, y, text, color, age: 0, life: 0.68 });
  }

  function handlePointer(clientX, clientY) {
    if (phase !== "playing") return;
    sfx.unlock();
    const rect = canvas.getBoundingClientRect();
    const px = clientX - rect.left;
    const py = clientY - rect.top;

    // Prioritize smallest/front-most hit target
    for (let i = targets.length - 1; i >= 0; i--) {
      const t = targets[i];
      const dist = Math.hypot(px - t.x, py - t.y);
      if (dist <= t.r + 8) {
        const reactMs = Math.max(40, performance.now() - t.bornMs);
        targets.splice(i, 1);

        if (t.kind === "decoy") {
          shots++;
          decoysHit++;
          combo = 0;
          score = Math.max(0, score - 75);
          shake = 9;
          flashRed = 0.45;
          sfx.decoyPenalty();
          burst(t.x, t.y, "#ff5c72", 18);
          addPopup(t.x, t.y - 10, "DECOY -75", "#ff6e82");
          updateHud();
          return;
        }

        shots++;
        hits++;
        combo++;
        maxCombo = Math.max(maxCombo, combo);
        reactions.push(reactMs);
        bestFlick = Math.min(bestFlick, reactMs);

        const mult = Math.min(4, 1 + Math.floor(combo / 5) * 0.5);
        const isPerfect = reactMs < 460;
        if (t.kind === "gold") {
          const pts = Math.round((200 + (isPerfect ? 75 : 0)) * mult);
          score += pts;
          shake = 4;
          sfx.goldHit();
          burst(t.x, t.y, "#ffd85d", 22);
          addPopup(t.x, t.y - 12, `+${pts} GOLD ${Math.round(reactMs)}ms`, "#ffe07d");
        } else {
          const pts = Math.round((100 + (isPerfect ? 50 : 0)) * mult);
          score += pts;
          shake = isPerfect ? 3.5 : 1.8;
          sfx.hit(combo, isPerfect);
          burst(t.x, t.y, "#38d6ff", isPerfect ? 18 : 12);
          addPopup(
            t.x,
            t.y - 12,
            isPerfect ? `+${pts} PERFECT` : `+${pts}`,
            isPerfect ? "#ddfa79" : "#7ee6ff"
          );
        }
        updateHud();
        return;
      }
    }

    // Empty miss click
    shots++;
    combo = 0;
    sfx.miss();
    addPopup(px, py - 8, "MISS", "#9aa6be");
    updateHud();
  }

  canvas.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    handlePointer(e.clientX, e.clientY);
  });

  function step(dt) {
    if (phase === "countdown") {
      countdownTimer -= dt;
      if (countdownTimer <= 0) {
        countdown--;
        if (countdown <= 0) {
          phase = "playing";
          sfx.tick(true);
          spawnTarget();
          spawnTarget();
        } else {
          countdownTimer = 0.72;
          sfx.tick(false);
        }
      }
    } else if (phase === "playing") {
      timeLeft -= dt;
      if (timeLeft <= 0) {
        timeLeft = 0;
        updateHud();
        endRound();
      } else {
        const progress = 1 - timeLeft / ROUND_SECONDS;
        const maxActive = Math.min(5, 3 + Math.floor(progress * 2.5));
        spawnTimer -= dt;
        if (spawnTimer <= 0 && targets.length < maxActive) {
          spawnTarget();
          spawnTimer = Math.max(0.32, 0.78 - progress * 0.34);
        }
        for (let i = targets.length - 1; i >= 0; i--) {
          const t = targets[i];
          t.age += dt;
          if (t.age >= t.life) {
            if (t.kind !== "decoy") {
              combo = 0;
              addPopup(t.x, t.y, "MISSED", "#7c88a3");
            }
            targets.splice(i, 1);
          }
        }
        updateHud();
      }
    }

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.age += dt;
      if (p.age >= p.life) {
        particles.splice(i, 1);
      } else {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= 0.94;
        p.vy *= 0.94;
      }
    }

    for (let i = popups.length - 1; i >= 0; i--) {
      const pp = popups[i];
      pp.age += dt;
      pp.y -= 42 * dt;
      if (pp.age >= pp.life) popups.splice(i, 1);
    }

    shake = Math.max(0, shake - dt * 28);
    flashRed = Math.max(0, flashRed - dt * 1.4);
  }

  function drawBackground() {
    const grad = ctx.createRadialGradient(W * 0.5, H * 0.35, 30, W * 0.5, H * 0.5, Math.max(W, H) * 0.75);
    grad.addColorStop(0, "#12213d");
    grad.addColorStop(1, "#080d1a");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Subtle tactical grid
    ctx.strokeStyle = "rgba(56, 214, 255, 0.065)";
    ctx.lineWidth = 1;
    const stepPx = 48;
    ctx.beginPath();
    for (let x = stepPx; x < W; x += stepPx) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, H);
    }
    for (let y = stepPx; y < H; y += stepPx) {
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
    }
    ctx.stroke();

    if (flashRed > 0.01) {
      ctx.fillStyle = `rgba(255, 65, 92, ${flashRed * 0.25})`;
      ctx.fillRect(0, 0, W, H);
    }
  }

  function drawTargets() {
    for (const t of targets) {
      const lifeRatio = Math.max(0, 1 - t.age / t.life);
      const popScale = Math.min(1, t.age / 0.09);
      const r = t.r * (0.65 + 0.35 * popScale);

      ctx.save();
      ctx.translate(t.x, t.y);

      if (t.kind === "core") {
        // Outer shrinking timing ring
        ctx.beginPath();
        ctx.arc(0, 0, r + 6 + lifeRatio * 14, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(56, 214, 255, ${0.22 + lifeRatio * 0.5})`;
        ctx.lineWidth = 2.5;
        ctx.stroke();

        // Main glowing disc
        const g = ctx.createRadialGradient(0, 0, 2, 0, 0, r);
        g.addColorStop(0, "#ffffff");
        g.addColorStop(0.32, "#7ee8ff");
        g.addColorStop(0.72, "#19a9e5");
        g.addColorStop(1, "rgba(25, 169, 229, 0.2)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fill();

        // Crosshair ticks
        ctx.strokeStyle = "#081224";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-6, 0);
        ctx.lineTo(6, 0);
        ctx.moveTo(0, -6);
        ctx.lineTo(0, 6);
        ctx.stroke();
      } else if (t.kind === "gold") {
        ctx.beginPath();
        ctx.arc(0, 0, r + 8 + lifeRatio * 16, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(255, 216, 93, ${0.3 + lifeRatio * 0.6})`;
        ctx.lineWidth = 3;
        ctx.stroke();

        const g = ctx.createRadialGradient(0, 0, 2, 0, 0, r);
        g.addColorStop(0, "#fffdf0");
        g.addColorStop(0.4, "#ffe07d");
        g.addColorStop(0.85, "#f59e0b");
        g.addColorStop(1, "rgba(245, 158, 11, 0.25)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = "#141006";
        ctx.font = "800 11px ui-monospace, monospace";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("2X", 0, 1);
      } else {
        // Decoy: jagged red warning diamond/X
        ctx.fillStyle = "rgba(255, 65, 92, 0.22)";
        ctx.strokeStyle = "#ff4d67";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(-r * 0.42, -r * 0.42);
        ctx.lineTo(r * 0.42, r * 0.42);
        ctx.moveTo(r * 0.42, -r * 0.42);
        ctx.lineTo(-r * 0.42, r * 0.42);
        ctx.strokeStyle = "#ff8093";
        ctx.lineWidth = 4;
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  function drawFx() {
    for (const p of particles) {
      const a = Math.max(0, 1 - p.age / p.life);
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * a, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    ctx.textAlign = "center";
    ctx.font = "800 15px ui-monospace, SFMono-Regular, monospace";
    for (const pp of popups) {
      const a = Math.max(0, 1 - pp.age / pp.life);
      ctx.globalAlpha = a;
      ctx.fillStyle = pp.color;
      ctx.fillText(pp.text, pp.x, pp.y);
    }
    ctx.globalAlpha = 1;

    if (phase === "countdown") {
      ctx.fillStyle = "rgba(8, 13, 26, 0.45)";
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = "#38d6ff";
      ctx.font = "900 96px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(countdown), W / 2, H / 2);
      ctx.textBaseline = "alphabetic";
    }
  }

  function loop(ts) {
    const dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0.016;
    lastTs = ts;
    step(dt);

    ctx.save();
    if (shake > 0.2) {
      ctx.translate((Math.random() - 0.5) * shake * 2, (Math.random() - 0.5) * shake * 2);
    }
    drawBackground();
    drawTargets();
    drawFx();
    ctx.restore();

    rafId = requestAnimationFrame(loop);
  }

  function ensureLoop() {
    if (rafId === null) {
      lastTs = 0;
      rafId = requestAnimationFrame(loop);
    }
  }

  // Controls
  $("start-btn").addEventListener("click", startCountdown);
  $("play-again-btn").addEventListener("click", startCountdown);
  $("mute-btn").addEventListener("click", () => {
    sfx.setMuted(!sfx.muted);
    $("mute-btn").textContent = sfx.muted ? "🔇 Muted" : "🔊 Audio";
    $("mute-btn").setAttribute("aria-pressed", String(sfx.muted));
  });
  $("tv-open-btn").addEventListener("click", () => {
    window.open("?mode=leaderboard", "skyline_tv_leaderboard", "width=1100,height=720");
  });
  $("save-form").addEventListener("submit", (e) => {
    e.preventDefault();
    if (!lastRun) return;
    const tag = sanitizeTag($("player-tag").value);
    const saved = saveScore({ ...lastRun, tag });
    $("save-score-btn").disabled = true;
    $("save-status").textContent = `SAVED #${saved.position} AS ${saved.record.tag} (synced to TV board)`;
    renderMiniBoard(saved.record.id);
  });
  window.addEventListener("keydown", (e) => {
    if (e.code === "Space" && (phase === "idle" || (phase === "done" && document.activeElement !== $("player-tag")))) {
      e.preventDefault();
      startCountdown();
    }
  });

  subscribeLeaderboard(() => renderMiniBoard());
  renderMiniBoard();
  updateHud();
  ensureLoop();
}
