# Mafia Implementation Plan

**Goal:** self-running Mafia web game (laptop host screen + phone players) per `docs/design.md`.
**Architecture:** static ESM site; Firebase RTDB `/rooms/{CODE}`; pure rules in `js/engine.js`; every client ticks once a second and advances phases via `runTransaction` on `/rooms/{CODE}/game`.
**Tech:** HTML/CSS/JS modules, Firebase JS SDK 10.x from gstatic, qrcode-generator from cdnjs, node:test.
**Spec:** docs/design.md

## Data
`/rooms/{CODE}`:
- `meta`: `{created, settings:{nightMin:25, nightMax:60, discuss:150, vote:45, tie:'revote'|'none'}, counts: null|{mafia,doctor,detective}}`
- `players/{pid}`: `{name, g:'m'|'f', on:bool, at:ms}`
- `game` (absent = lobby): `{phase, ph, round, startedAt, endsAt, lastActAt, names{pid:{name,g}}, roles{pid:role}, alive{pid:bool}, acts{pid:{ph,t,s}}, votes{pid:{ph,t}}, ready{pid:{ph}}, docLast, cand{pid:true}|null, revoted:bool, last:{...}, winner}`
- Actions carry `ph`; engine ignores ones whose `ph !== game.ph`.

## engine.js (pure, Node-importable)
- `suggestRoles(n) -> {mafia,doctor,detective}`; `validRoles(n,c) -> bool` (mafia>=1, mafia*2<n, sum<=n)
- `newGame(players, counts, settings, now, rng) -> game` (phase 'reveal')
- `legalTargets(game, pid) -> pid[]`; `isDone(game, pid) -> bool`
- `shouldAdvance(game, online, now) -> bool`
- `advance(game, now, rng) -> game` — reveal→night→morning→(end|discuss)→vote→result→(vote if revote|end|night)
- `checkWinner(game) -> 'mafia'|'town'|null`
- Durations: reveal 60s, morning 14s, result 14s.

## Tasks
1. engine.js + tests/engine.test.mjs (role table, mafia majority/tie/none, doctor save, doctor no-repeat, vote plurality, 'none' wins, tie revote then none, win checks, 2000 random full games terminate).
2. net.js (auth, room create/join/rejoin, presence, subscribe, tick+transaction), stories.js, sound.js, ui.js.
3. host.js, player.js, index.html, style.css.
4. tests/bots.mjs: N bots join a room, play random legal actions until `end`.
5. Deploy: git, `gh repo create itsak7m/mafia --public`, Pages from main, DB rules via console.
