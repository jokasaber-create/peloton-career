# Peloton Career

Singleplayer 3D cycling career mode built with Three.js, React, TypeScript, and Web Bluetooth FTMS smart trainer support.

## Features
- **Three tiers, five different races each:** Continental, ProTeam and WorldTour calendars with bunch sprints, hills, time trials, crosswind, cobbles, breakaway days, late climbs and summit finishes, plus a 3-stage Tour.
- **Racing with tactics:** teams attack in turn until a break is let go, teams without a rider in front chase, and you can follow, start or work in a break.
- **Team radio (`1` Sit In, `2` Chase, `3` Leadout, `4` Attack):** every teammate has limited energy, and spending it early costs you later.
- **Coaching on screen:** one clear cue at a time, pacing targets for climbs and time trials, and a sprint coach.
- **Career:** contracts, season goals, a rival, training days, equipment, skills, personal bests, milestones and season reviews.
- **Balanced around you:** your FTP, entered by hand or measured in an 11-minute test, and a sprint level learned from your real sprints.
- **Smart trainers over Web Bluetooth:** FTMS (`0x1826`) with grade simulation and ERG workouts, cycling power (`0x1818`) and heart rate (`0x180D`). Lost connections pause the race and reconnect.
- **Keyboard simulator:** `↑/↓` watts, `Space` sprint, `A/D` steer, `C` camera, `P` pause.

## Run Locally
```bash
npm install
npm run build
npm start
```
Open `http://localhost:8080` in Chrome or Edge for full 3D assets and Web Bluetooth support.
