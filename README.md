# PopCulture 2027

Predict. Compete. Keep the receipt.

A mobile-first 2027 pop culture prediction league app built with React, Vite, Tailwind CSS, and Firebase (Anonymous Auth + Cloud Firestore, with automatic local-mode fallback when Firebase env vars aren't configured).

## Features
- **12-credit slip builder:** Balance `Safe` (`1cr` / `+1 pt`), `Bold` (`2cr` / `+3 pts`), and `Punt` (`3cr` / `+5 pts`) calls before the `1 Jan 2027` lock-in.
- **Leagues & invite links:** Create or join private leagues via `?join=CODE`, veto obvious picks through `5 Jan 2027` (credits refunded), self-score hits/misses on an honour system, and award `+1 pt` Lone Wolf bonuses for completely unique picks.
- **Recovery codes:** Restore your account, leagues, and picks on another phone or browser without Google sign-in.
- **Shareable receipt cards:** Export themed prediction slips as images via `html2canvas`.

## Local development

```bash
npm install
npm run dev
```

### Scripts
- `npm run dev`: start Vite dev server
- `npm run build`: build production bundle to `dist/`
- `npm run lint`: run ESLint
- `npm test`: run scoring & highlights unit tests (`src/lib/highlights.test.mjs`)
- `npm run preview`: preview the production build locally

## Firebase configuration

Copy `.env.example` to `.env.local` and fill in your Firebase project values:

- `VITE_FIREBASE_API_KEY`
- `VITE_FIREBASE_AUTH_DOMAIN`
- `VITE_FIREBASE_PROJECT_ID`
- `VITE_FIREBASE_STORAGE_BUCKET`
- `VITE_FIREBASE_MESSAGING_SENDER_ID`
- `VITE_FIREBASE_APP_ID`

Pushes to `main` build and deploy automatically to GitHub Pages via `.github/workflows/`.
