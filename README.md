# Alpenglow Pass

A 3D sunset mountain car racing game built with React 19, TypeScript, Vite 8, Tailwind CSS 4, and Three.js.

## Features

- Winding alpine mountain pass circuit with elevation climbs, banked turns, apex rumble curbs, guardrails, rock archway tunnel, pine forests, alpine lake, and snow-capped sunset peaks
- Procedural GLSL sunset sky dome with drifting cloud bands and atmospheric horizon haze
- Composite multi-part GT sports coupes with clearcoat PBR finishes, spinning/steering wheels, glowing brake lights, and exhaust nitro flames
- Pure TypeScript vehicle physics engine (6-speed drivetrain, weight transfer, drifting, nitro boost, guardrail sliding, car-to-car collisions, and AI racing-line rivals)
- Synthesized Web Audio engine note, tire screech, wind rush, nitro boost, and race audio effects
- Real-time spline minimap, tachometer arc, speedometer, lap/position HUD, and mobile touch controls
- Unit tests using Node's built-in test runner

## Controls

- `W / A / S / D` or Arrow keys: Drive & steer
- `Space`: Handbrake / drift
- `Shift` or `N`: Nitro boost
- `C`: Switch camera (`chase` / `far` / `hood`)
- `M`: Mute / unmute audio
- `P` or `Esc`: Pause
- `R`: Restart race

## Local Development

Requires Node.js 22.x and npm 10+.

```bash
npm install
npm run dev
```

## Scripts

- `npm run dev` — Start Vite dev server on port 3000
- `npm run build` — Build production bundle to `dist/`
- `npm run preview` — Preview production build locally
- `npm run lint` — Type-check with TypeScript (`tsc --noEmit`)
- `npm test` — Run track and physics unit tests

## Deploying to Vercel

1. Push this repository to GitHub.
2. Import the repository in [Vercel](https://vercel.com/new).
3. Vercel automatically detects Vite and uses `vercel.json` (`npm install`, `npm run build`, output directory `dist`).
4. No environment variables are required to run the game.
