# SKYLINE REFLEX

Fast-paced, booth-ready **45-second flick-shot, reaction, and trigger-discipline mini-game** built for **Cloud9 x JetBrains: Sky's The Limit Hackathon 2026** (Category 3: Event Mini Game).

All artwork, audio synthesis, names, and presentation are **100% original** (zero Riot assets, zero external dependencies, zero Wi-Fi required).

## Why It Fits a Live Esports Booth

- **Under 1 minute per turn:** 45-second rounds with 3-second countdown and instant `PLAY AGAIN` (`Space`) reset keep the booth line moving.
- **Zero-tutorial controls:** Mouse or touch only.
  - **Cyan Target:** `+100` (`+50 PERFECT` bonus if clicked in `< 460 ms`)
  - **Gold 2X Target:** `+200` (`+75` fast bonus)
  - **Red Decoy:** `-75` and breaks combo (trains real trigger discipline!)
- **Dual-monitor offline leaderboard:** Scores save to `localStorage` (works with zero Wi-Fi). Open `?mode=leaderboard` on a second monitor for a full-screen spectator leaderboard synced live via `BroadcastChannel` — complete with `Export JSON` and `Reset Day` booth controls.
- **Procedural Web Audio SFX:** Original synthesized hit ticks, combo pitch climb, gold chime, and decoy buzzer (mute toggle included).

## Run Locally

Serve the folder over HTTP (required for ES modules):

```bash
python3 -m http.server 8080
```

- Player station: `http://localhost:8080/`
- Second-monitor TV leaderboard: `http://localhost:8080/?mode=leaderboard`

## Methodology

Designed around three measurable skills relevant to competitive FPS fans:
1. **Flick speed** (reaction time in `ms` from spawn to click)
2. **Precision** (hit accuracy `%` and combo multipliers up to `4x`)
3. **Trigger discipline** (avoiding red decoys during escalating spawn pacing)

## Files

- `index.html` — player station & `?mode=leaderboard` TV spectator screen
- `game.css` — dark esports booth UI, responsive layout, rank badges
- `game.js` — 60fps HTML5 Canvas game loop, spawning ramp, hit/particle FX, instant reset
- `leaderboard.js` — offline `localStorage` persistence, `BroadcastChannel` dual-screen sync, JSON export
- `audio.js` — procedural Web Audio API sound synthesizer
- `LICENSE` — MIT License
