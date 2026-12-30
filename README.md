# Peloton Career

Singleplayer 3D cycling career mode built with Three.js, React, TypeScript, and Web Bluetooth FTMS smart trainer support.

## Features
- **Three levels, five races a season:** Continental, ProTeam and WorldTour calendars with bunch sprints, hills, crosswind, cobbles, white roads, breakaway days, late climbs and summit finishes. WorldTour seasons end with a Tour of three stages. The calendar changes every year. Time trials are in Quick Race only.
- **Racing with tactics:** teams attack in turn until a break is let go, teams without a rider in front chase, and you can follow, start or work in a break.
- **Team radio (`Q` Sit in, `W` Chase, `E` Move up or lead-out, `R` Attack, or `1` to `4`):** every teammate has limited energy, and spending it early costs you later.
- **Coaching on screen:** one clear cue at a time, pacing for climbs, and a sprint coach.
- **Career:** contracts, season goals, two-season aims and long goals, a rival, turning points, days off the bike, equipment, skills and a rider type, helpers you teach a job, a young teammate, winter camps, a club with your name, news and season reviews. It has no last season.
- **Free rides:** 26 routes on a map of Europe, with timed sections, for money and form. They never cost a day of preparation.
- **Balanced around you:** your FTP, entered by hand or measured in an 11-minute test, and a sprint level learned from your real sprints.
- **Smart trainers over Web Bluetooth:** FTMS (`0x1826`) with grade simulation and fixed power, cycling power (`0x1818`) and heart rate (`0x180D`). Lost connections pause the race and reconnect.
- **Keyboard simulator:** `↑/↓` watts, `Space` sprint, `A/D` steer, `C` camera, `P` pause.
- **Four save slots in the browser,** with export and import to a file. Two open tabs stay in step.

## Run Locally
```bash
npm install
npm run build
npm start
```
Open `http://localhost:8080` in Chrome or Edge for full 3D assets and Web Bluetooth support.

## Develop
```bash
npm run dev         # with hot reload
npm run typecheck
npm test
```
The rules of the career are in `src/engine`, without any drawing, and are what most tests cover. The bunch is in `src/engine/peloton`, the 3D world in `src/renderer` and the screens in `src/components`. Structured workouts are still in the code, but no menu leads to them.
