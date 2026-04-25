# AltrMed v2

AltrMed is a React + Vite wellness assistant focused on alternative medicine education. It combines Gemini-powered chat, optional image-based health report analysis, multilingual responses, speech playback previews, PDF consultation exports, Google sign-in, and a Firebase-backed admin panel for regional ad targeting and usage analytics.

## Functional Description

AltrMed is a bilingual and image-aware wellness consultation app built for informational alternative medicine guidance. After signing in with Google, a user selects a preferred interface language, enters a wellness question, or uploads a health-report image such as a blood test. The app sends that input to Gemini, then returns a structured response framed around alternative medicine disciplines such as Ayurveda, herbalism, aromatherapy, food-based support, and lifestyle adjustments while preserving a clear medical-safety disclaimer.

The app also supports several operational features around that core consultation flow. Users can let the browser detect their location or manually enter a PIN code so the system can personalize downloadable PDF consultation reports with region-matched ad placements. Each response can be previewed through short text-to-speech playback, and conversation history can be exported as a branded PDF summary. In parallel, the admin side of the app allows authorized users to manage ad creatives by PIN-prefix and PDF slot, monitor anonymized regional intent trends, review usage activity such as logins and PDF downloads, and manage additional admin access for the platform.

## What The App Does

- Authenticated users can ask health and wellness questions in chat.
- Users can attach an image, including a blood report or health report, for AI-assisted interpretation.
- Responses are generated in one of seven supported Indian-language UI modes:
  - `en-IN`
  - `hi-IN`
  - `bn-IN`
  - `te-IN`
  - `ta-IN`
  - `kn-IN`
  - `ml-IN`
- Model responses can be played back as short text-to-speech previews.
- Users can export the conversation as a branded PDF consultation report.
- The app tries to derive the user's PIN code from browser geolocation and uses that PIN prefix to select localized PDF ads.
- Admins can manage ad creatives and review aggregated regional engagement signals.

## Main User Flows

### User Flow

1. Sign in with Google.
2. Choose a language.
3. Enter a question or upload an image.
4. Receive a structured Gemini response with a visible medical disclaimer.
5. Optionally listen to a short audio preview of the response.
6. Download a PDF summary that includes the conversation and location-targeted ad placements.

### Admin Flow

1. Sign in with an admin account.
2. Open the admin dashboard from the top navigation.
3. Manage ads by PIN prefix and PDF region slot.
4. Review analytics such as active users, PDF downloads, and regional intent categories.
5. If signed in as the super admin, review user records and manage additional admin emails.

## Stack

- Frontend: React 19, TypeScript, Vite
- Styling: Tailwind CSS v4
- AI: `@google/genai`
- Auth and database: Firebase Auth + Firestore
- Charts: Recharts
- PDF/image rendering: `jspdf`, `html2canvas`
- Icons: `lucide-react`

## Project Structure

```text
src/
  App.tsx                     Main application shell and user flows
  firebase.ts                 Firebase bootstrapping
  components/
    AdminPanel.tsx            Ad management, analytics, users, admin access
    ChatMessage.tsx           Chat rendering and TTS playback
    Disclaimer.tsx            Safety disclaimer banner
    InputArea.tsx             Text, voice, camera, and file input
  lib/
    gemini.ts                 Gemini chat and TTS integration
    translations.ts           UI translations
```

## Local Development

### Prerequisites

- Node.js 18+
- A Gemini API key
- A Firebase project with:
  - Google authentication enabled
  - A Firestore database

### Install

```bash
npm install
```

### Configure Environment

Copy `.env.example` to `.env.local` and provide real values.

Required variables:

```env
VITE_GEMINI_API_KEY=
VITE_FIREBASE_API_KEY=
VITE_FIREBASE_AUTH_DOMAIN=
VITE_FIREBASE_PROJECT_ID=
VITE_FIREBASE_STORAGE_BUCKET=
VITE_FIREBASE_MESSAGING_SENDER_ID=
VITE_FIREBASE_APP_ID=
VITE_FIREBASE_DATABASE_ID=
VITE_APP_URL=
```

### Run

```bash
npm run dev
```

The Vite dev server is configured in [vite.config.ts](vite.config.ts) to run on `http://0.0.0.0:3000`.

### Build

```bash
npm run build
```

### Preview Production Build

```bash
npm run preview
```

## Environment Variables

| Variable | Used In | Purpose |
| --- | --- | --- |
| `VITE_GEMINI_API_KEY` | `src/lib/gemini.ts` | Gemini chat and TTS calls |
| `VITE_FIREBASE_API_KEY` | `src/firebase.ts` | Firebase app config |
| `VITE_FIREBASE_AUTH_DOMAIN` | `src/firebase.ts` | Firebase Auth domain |
| `VITE_FIREBASE_PROJECT_ID` | `src/firebase.ts` | Firebase project selection |
| `VITE_FIREBASE_STORAGE_BUCKET` | `src/firebase.ts` | Firebase storage bucket |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | `src/firebase.ts` | Firebase messaging config |
| `VITE_FIREBASE_APP_ID` | `src/firebase.ts` | Firebase app identifier |
| `VITE_FIREBASE_DATABASE_ID` | `src/firebase.ts` | Firestore database ID, defaults to `altrmed-dev-db` if omitted |
| `VITE_APP_URL` | environment only | Base app URL for deployment-specific integrations |

## Firebase Data Model

The current app code reads and writes these collections:

### `ads`

- Document ID format: `{pinCode}_{region}`
- Fields:
  - `imageBase64`
  - `pinCode`
  - `region`
  - `updatedAt`

`pinCode` is normalized to either:

- `default`
- a 4-digit prefix plus `xx`, for example `5600xx`

### `users`

- Document ID: Firebase Auth user ID
- Common fields:
  - `email`
  - `lastLogin`
  - `pinCode`
  - `lastActive`
  - `pdfDownloads`

### `regional_interests`

- Document ID: PIN prefix, for example `5600xx`
- Values are aggregated counters by category:
  - `Ayurveda`
  - `Skin Care`
  - `Mental Wellness`
  - `Digestion`
  - `Hair Care`
  - `General Health`

### `admins`

The client also attempts to use an `admins` collection for secondary admin accounts. This collection is referenced in the UI code but is not described in `firebase-blueprint.json` and is not covered by the checked-in Firestore rules.

## Admin Capabilities

The admin panel supports:

- Ad upload and replacement by PDF slot
- Filtering ad inventory by active region or custom PIN prefix
- Viewing user activity summaries
- Reviewing anonymized intent distribution charts
- Reviewing user records and managing admin emails when signed in as the super admin

Current PDF ad slots are defined in [src/components/AdminPanel.tsx](src/components/AdminPanel.tsx) as 16 regions:

- `1a` to `4d`
- Each page has header, right-top, right-bottom, and footer placements

## AI Behavior

Gemini prompting is implemented in [src/lib/gemini.ts](src/lib/gemini.ts).

Current behavior includes:

- Alternative medicine and wellness education framing
- Blood-report extraction and out-of-range warning logic
- Structured response sections such as Ayurveda, Herbalism, Aromatherapy, TCM, Food as Medicine, and Lifestyle Adjustments
- Mandatory safety framing and a doctor-consultation trigger for significantly abnormal report values
- Response localization based on the selected language
- A separate Gemini TTS call for short audio previews

## Deployment

This repository includes Firebase/App Hosting configuration:

- [apphosting.yaml](apphosting.yaml)
- [firebase-applet-config.json](firebase-applet-config.json)
- [firebase-blueprint.json](firebase-blueprint.json)

Build and run commands used by App Hosting:

- Build: `npm run build`
- Run: `npm run start`

The production server uses `sirv` to serve the built `dist` output on port `8080`.

## Firestore Rules

Checked-in Firestore rules live in [firestore.rules](firestore.rules).

Important current behavior:

- `ads` reads are public
- `users` writes are limited to the authenticated user document owner
- `users` reads are admin-only
- `regional_interests` reads are admin-only
- admin write access in rules is currently hardcoded to `jvsubhash@gmail.com`

This means the UI supports secondary admins, but the checked-in rules currently grant true admin data access only to the hardcoded super admin unless rules are updated before deployment.

## Known Implementation Notes

- `.env.example` originally referenced `GEMINI_API_KEY`, but the app actually uses `VITE_GEMINI_API_KEY`. The sample file has been aligned with the code.
- `.env.local` is ignored by Git, which is correct for local secrets.
- The `clean` script in `package.json` uses `rm -rf dist`, which is Unix-style and may not work in native Windows shells without a compatible environment.
- Browser features such as geolocation, speech recognition, and audio playback depend on user permissions and browser support.

## Recommended Next Documentation

If you want deeper internal docs later, the next useful additions would be:

- a deployment runbook for Firebase/Auth/Firestore setup
- a product spec for prompt and safety behavior
- an admin operations guide for regional ads and analytics
