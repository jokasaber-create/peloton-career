# Peloton Career

Singleplayer 3D cycling career mode built with Three.js, React, TypeScript, and Web Bluetooth FTMS smart trainer support.

## Features
- **Real 2026 UCI Peloton:** 20 teams (6 Continental, 6 ProTeams, 8 WorldTour) × 6 riders = 120 riders with PCM-inspired stats.
- **5 Signature Stages & 4 Biomes:** *Nordic Coastal Classic*, *Ardennes & Vejle Hills*, *Chrono de la Côte (TT)*, *Grand Boulevard Sprint*, and *Queen Stage: Alpe d'Huez*, plus a 3-stage **Tour de France Mini-Tour**.
- **20-Min & 6-Sec Power Calibration:** Manual entry or guided 3D CP test scaling peloton difficulty to your fitness.
- **Career Progression:** Contract negotiation, DS pre-race objectives, 5 structured 3D ERG workouts, Rest Days/Freshness, equipment shop (with interactive 3D bike turntable), and 5 rider ability tracks.
- **Smart Trainer & Simulator:** Web Bluetooth (`FTMS 0x1826`, `CPS 0x1818`, `HRS 0x180D`) plus keyboard/slider Virtual Trainer Simulator (`W/S` watts, `Space` 6s sprint, `A/D` steer, `C` camera).

## Run Locally
```bash
npm install
npm run build
npm start
```
Open `http://localhost:8080` in Chrome or Edge for full 3D assets and Web Bluetooth support.
