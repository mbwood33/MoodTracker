# Mood Tracker

A private, local-first mood-tracking PWA. Phase 1 provides account access,
five-point mood entries, optional plain-text notes and energy, past-entry
creation, soft deletion, a reverse-chronological timeline, durable IndexedDB
storage, and Firebase synchronization.

## Prerequisites

- Node.js 22 or newer
- npm 10 or newer
- Java 21 or newer for the Firebase Local Emulator Suite

## Start locally with Firebase emulators

```powershell
npm install
npm --prefix functions install
Copy-Item .env.development.example .env.development
npm run firebase:emulators
```

In a second terminal:

```powershell
npm run dev
```

The emulator command explicitly uses the safe `demo-mood-tracker` project ID.
A `demo-` project cannot reach live Firebase resources if an emulator is
missing. The default deployment target is `moodtracker-c90e3`, and the Emulator
Suite UI is at `http://127.0.0.1:4000`.

The development environment deliberately uses the `demo-mood-tracker` project
and localhost emulator ports, so it does not use Firebase production resources
or Netlify. Java 21 is required by the current Firestore emulator; verify it
with `java -version` before starting the suite.

To run the deterministic local Firebase checks (they start and stop isolated
Auth and Firestore emulators automatically):

```powershell
npm run test:rules
npm run test:emulators
```

The unconfigured shell can also be explored without Firebase. Accounts and
cross-device synchronization require either the emulators or a configured live
Firebase web app.

## Start locally with the live Firebase account

To use the same account and data as the live site while running the UI locally,
put the live web-app configuration in `.env.development.local` and keep
`VITE_USE_FIREBASE_EMULATORS=false`. If `.env.production` is already configured,
PowerShell can create the local override with:

```powershell
Copy-Item .env.production .env.development.local
npm run dev
```

Restart Vite after changing an environment file. The mode-specific local file
takes precedence over the emulator defaults in `.env.development` and remains
ignored by Git.

## Connect a live Firebase project

1. Create or select a Firebase project and register a Web app.
2. Enable Email/Password in Authentication.
3. Create a Cloud Firestore database and a Cloud Storage bucket.
4. Copy `.env.production.example` to `.env.local` and fill in the public Web app
   configuration, including the public Web Push VAPID key when reminders are
   enabled. Keep `VITE_USE_FIREBASE_EMULATORS=false`.
5. Confirm `moodtracker-c90e3` is the intended default project in `.firebaserc`.
6. Deploy rules and Hosting with `npm run firebase:deploy`.

Firebase web app configuration is public by design; access control is enforced
by `firestore.rules` and `storage.rules`. Never put service-account credentials
or other secrets in a `VITE_` variable.

## Commands

| Command                             | Purpose                                           |
| ----------------------------------- | ------------------------------------------------- |
| `npm run dev`                       | Start Vite at `http://127.0.0.1:5173`             |
| `npm run build`                     | Type-check and create the production PWA bundle   |
| `npm run preview`                   | Serve the built bundle at port 4173               |
| `npm run lint`                      | Run ESLint, including accessibility rules         |
| `npm run format`                    | Format supported files with Prettier              |
| `npm run typecheck`                 | Run strict TypeScript project checks              |
| `npm run test:run`                  | Run Vitest once                                   |
| `npm run test:rules`                | Run Firestore Security Rules tests in an emulator |
| `npm run test:emulators`            | Run local Auth + Firestore integration checks     |
| `npm run test:e2e`                  | Run desktop and mobile Playwright projects        |
| `npm run functions:build`           | Compile the Firebase reminder functions           |
| `npm run functions:test`            | Test timezone-aware reminder scheduling           |
| `npm run check`                     | Run the local CI-equivalent checks except E2E     |
| `npm run firebase:emulators`        | Start Auth, Firestore, Storage, and Hosting       |
| `npm run firebase:deploy:rules`     | Deploy Firestore and Storage rules                |
| `npm run firebase:deploy:hosting`   | Build and deploy Hosting only                     |
| `npm run firebase:deploy:reminders` | Deploy reminder rules, indexes, and functions     |
| `npm run firebase:deploy`           | Build and deploy all configured Firebase targets  |

Install Playwright's Chromium browser once with
`npx playwright install chromium` before running E2E tests locally.

## Environment modes

Vite loads mode-specific environment files. Tracked examples document the
contract:

- `.env.development.example` targets the Local Emulator Suite.
- `.env.production.example` documents live deployment values.
- `.env.development.local` overrides development mode on one machine and is
  ignored by Git.

All six core `VITE_FIREBASE_*` browser configuration values must either be
present together or omitted together. `VITE_FIREBASE_VAPID_KEY` is additionally
required for push notifications. `VITE_USE_FIREBASE_EMULATORS=true` redirects
Auth, Firestore, Functions, and Storage to localhost.

## Print and export mood graphs

In **Stats**, click the daily mood graph to explore the selected date range.
Switch between bars and a smooth line, then choose **Print** for a chart-only
print layout or **Export PNG** to save a 2400 × 940 image of the full chart.
The image includes the date range, axis labels, and daily averages.
Mood notes and other entry details are excluded from the image.

The weekday averages and stability score follow the selected 30-, 60-, or
90-day window. Each logged day carries equal weight. Stability compares
consecutive logged dates and needs five comparisons before showing a score.

Choose **Yearly report** to review a calendar year with entries. Yearly
averages give each logged date equal weight. The positive-day streak counts
consecutive dates with a daily average of at least 4. The report counts both
unique activity tags and their uses across entries. Note words are counted
from plain text, excluding links and separate activity tags.

Use **Print** or **Download report** for a copy of the selected year. The
download is a standalone HTML file that opens in a browser without signing in.

## Installed app updates

Mood Tracker checks for updates at launch, on return to the app, on reconnect,
and periodically while open. When an update has downloaded, save any entry
you're editing and choose **Reload now**. Closing all open copies also allows
the downloaded version to take over on the next launch.

## Firebase data layout

```text
users/{uid}                              account profile
users/{uid}/moodEntries/{entryId}        private synchronized entries
users/{uid}/media/...                    private photos and voice memos
users/{uid}/reminders/{reminderId}       private recurring reminders
users/{uid}/pushSubscriptions/{deviceId} private per-device FCM tokens
```

Dexie remains the immediate persistence boundary. Creating an entry never waits
for Firebase: the app writes to IndexedDB and its mutation outbox first, then a
Firestore transaction synchronizes it when online. Revision checks prevent a
newer remote edit from being overwritten silently.

## Project map

```text
src/
  app/              composition, providers, and routes
  components/       shared presentation and shadcn/ui components
  config/           validated public environment configuration
  data/local/       versioned Dexie stores and local entry repository
  data/remote/      Firebase boundary
  domain/           framework-independent types and calculations
  features/         feature-owned UI and orchestration
  hooks/            shared presentation hooks
  pages/            route entry points
  sync/             offline mutation queue and synchronization boundary
  styles/           global design tokens and theme styles
  test/             Vitest setup
e2e/                Playwright browser tests
firebase.json       Hosting and emulator configuration
firestore.rules     private document access and schema validation
storage.rules       private user-media access and validation
docs/architecture/  architecture decision record
```

See [Architecture decisions](docs/architecture/decisions.md) for the rationale
and dependency rules behind this structure. See [Push reminders](docs/reminders.md)
for billing, VAPID, deployment, privacy, and delivery details.
