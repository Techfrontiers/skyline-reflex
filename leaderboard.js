// Offline-first booth leaderboard using localStorage + live BroadcastChannel sync.
// Open ?mode=leaderboard on a second monitor for live spectator updates with zero Wi-Fi.
const STORAGE_KEY = "skyline-reflex-leaderboard-v1";
const CHANNEL_NAME = "skyline-reflex-booth-sync";
const MAX_ENTRIES = 50;

export function sanitizeTag(raw) {
  const clean = String(raw || "ACE").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 5);
  return clean || "ACE";
}

export function loadScores() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((r) => r && typeof r.score === "number")
      .sort((a, b) => b.score - a.score || (a.avgMs || 9999) - (b.avgMs || 9999));
  } catch {
    return [];
  }
}

export function saveScore(entry) {
  const record = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    tag: sanitizeTag(entry.tag),
    score: Math.max(0, Math.round(entry.score)),
    accuracy: Math.max(0, Math.min(100, Math.round(entry.accuracy))),
    avgMs: Math.max(0, Math.round(entry.avgMs || 0)),
    maxCombo: Math.max(0, Math.round(entry.maxCombo || 0)),
    rank: String(entry.rank || "C"),
    ts: new Date().toISOString(),
  };
  const next = [...loadScores(), record]
    .sort((a, b) => b.score - a.score || (a.avgMs || 9999) - (b.avgMs || 9999))
    .slice(0, MAX_ENTRIES);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors in restricted kiosk browsers.
  }
  broadcast({ type: "updated", latest: record });
  return { record, scores: next, position: next.findIndex((r) => r.id === record.id) + 1 };
}

export function clearScores() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
  broadcast({ type: "cleared" });
}

export function exportScoresJson() {
  return JSON.stringify({ game: "SKYLINE REFLEX", exportedAt: new Date().toISOString(), scores: loadScores() }, null, 2);
}

let channel = null;
function getChannel() {
  if (!("BroadcastChannel" in window)) return null;
  if (!channel) channel = new BroadcastChannel(CHANNEL_NAME);
  return channel;
}

function broadcast(msg) {
  const ch = getChannel();
  if (ch) ch.postMessage(msg);
}

export function subscribeLeaderboard(cb) {
  const ch = getChannel();
  if (ch) {
    ch.addEventListener("message", (ev) => cb(ev.data || {}));
  }
  window.addEventListener("storage", (ev) => {
    if (ev.key === STORAGE_KEY) cb({ type: "storage" });
  });
}
