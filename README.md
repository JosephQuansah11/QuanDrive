# Apex Drive 3D

A realistic 3D manual-transmission driving simulator built with **React**, **TypeScript**, **Three.js**, and **Tailwind CSS**.

## Features

- **Manual Transmission & Clutch Physics**: 6-speed + Reverse gearbox, half-clutch bite creep, engine stall/over-rev shudder, and duration-based ±540° steering lock.
- **First-Person Cockpit & Live Mirrors**: Interactive 3D interior, rotating steering wheel, windshield wipers, 3-mode headlights/fog lights, blinkers, and live rearview/side mirrors.
- **Dynamic Worlds & Challenges**: Practice proving grounds, city 25 km/h & highway speed zones, intercity Port–Oakridge route, 4-way traffic-light intersections, unpredictable diversions, and roadside fuel, bus stop, rest, and parking bays.
- **Safety Marks & Visible Accident Outcomes**: Sculpted pedestrians and cyclists with physical collision trajectories, ground trauma/beacon indicators for minor knockdowns, serious injuries, and fatalities, plus live Safety Marks deductions.
- **Keyboard, Touch & Plug-and-Play Gamepad Support**: Analog steering, triggers, clutch modulation, gear shifting, and impact rumble for Xbox & PlayStation controllers.

## Local Development

```bash
npm install
npm run dev
```

Open `http://localhost:3000` in your browser.

## Typecheck & Production Build

```bash
npm run lint
npm run build
npm run preview
```

## Deploying from GitHub to Render

This repository includes `render.yaml` for automatic Render Blueprint deployment:

1. Push this repository to GitHub.
2. In Render, choose **New + -> Blueprint** (or **New + -> Static Site**) and connect your GitHub repository.
3. Build Command: `npm install && npm run build`
4. Publish Directory: `dist` (or if using a Render Node Web Service, Start Command: `npm start`).
