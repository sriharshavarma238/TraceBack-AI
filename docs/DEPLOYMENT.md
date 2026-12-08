# Deployment and submission

No accounts or remote resources are created by the local setup. Complete the stages in order and enter secrets directly in your environment or hosting dashboard.

## 1. Firebase Spark

1. Create a Firebase project in the [Firebase console](https://console.firebase.google.com/) and verify it is on Spark. Keep Cloud Billing disconnected.
2. Open **Authentication → Sign-in method**, enable **Email/Password**, and add your deployment hostname to authorized domains once available. Register a web app in **Project settings → Your apps**. Copy the web configuration fields `apiKey`, `projectId`, `appId` and `authDomain` into the single-line JSON value of `FIREBASE_WEB_CONFIG`.
3. Create the default Firestore database in production mode. Apply the deny-all rules in `firestore.rules` and optional single-field exemptions in `firestore.indexes.json`. With a locally authenticated Firebase CLI, run `firebase deploy --only firestore --project YOUR_PROJECT_ID` after authorizing that external action.
4. In **Project settings → Service accounts**, generate a private key and put the single-line service account JSON in `FIREBASE_SERVICE_ACCOUNT`. Treat it as a server-only secret. Never include it in source control or chat. If your organization prevents key creation, use a permitted project or an approved credential strategy before deployment.

Spark permits one free database with 1 GiB storage, 50,000 reads/day, 20,000 writes/day, 20,000 deletes/day and 10 GiB egress/month. The application avoids Firebase Storage, phone sign-in and paid TTL deletes. [Firestore quotas](https://firebase.google.com/docs/firestore/quotas) · [Firebase plans](https://firebase.google.com/docs/projects/billing/firebase-pricing-plans) · [Auth limits](https://firebase.google.com/docs/auth/limits)

For Google sign-in, enable the Google provider under Firebase Authentication → Sign-in method. Keep the deployed hostname under Authorized domains and use the default Firebase `authDomain` for the registered project. The sign-in dialog uses a popup, and both providers require a verified email.

## 2. Gemini API

1. Sign in to [Google AI Studio](https://aistudio.google.com/) and create a key for an eligible free-tier project. Leave billing disabled and verify regional and account availability.
2. Set `GEMINI_API_KEY` locally or in Render’s environment settings. The default image model is `gemini-3.1-flash-lite` and text embeddings use `gemini-embedding-001`. The application budget defaults to 12 provider calls/day across all report jobs. Provider quotas may differ by project.
3. Start with `DEMO_AI=false`. Temporarily enable it for a synthetic live smoke test. The app continues using deterministic matching after quota exhaustion or provider errors. [Gemini pricing](https://ai.google.dev/gemini-api/docs/pricing) · [Gemini rate limits](https://ai.google.dev/gemini-api/docs/rate-limits)

## 3. GitHub

The release origin is `https://github.com/sriharshavarma238/TraceBack-AI.git`. Confirm the only local branch is `main`. After publication is authorized, push it with:

```sh
git push -u origin main
```

Use the URL ending in `.git` for submission. Check the hosted repository size after the push.

## 4. Free deployment

After the authorized push, create a Render **Free** Node web service from the GitHub repository using `render.yaml` or these dashboard settings. Leave the payment method unset.

| Setting                   | Value                                                                                                                      |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Branch and root directory | `main`, repository root                                                                                                    |
| Runtime                   | Node, `NODE_VERSION=">=22.15.0 <23"`                                                                                       |
| Build command             | `npm ci --include=dev && npm run build`                                                                                    |
| Start command             | `npm start`                                                                                                                |
| Health check              | `/api/health`                                                                                                              |
| Runtime environment       | `NODE_ENV=production`, Render-provided `PORT`                                                                              |
| Server secrets            | Stable `SESSION_SECRET` of at least 32 characters, one-line `FIREBASE_SERVICE_ACCOUNT` JSON and free-tier `GEMINI_API_KEY` |
| Firebase web settings     | One-line `FIREBASE_WEB_CONFIG` JSON for project `traceback-ai-d3cf4`                                                       |
| AI defaults               | `GEMINI_MODEL=gemini-3.1-flash-lite`, `GEMINI_DAILY_LIMIT=12`, `DEMO_AI=false`                                             |

Paste JSON values directly into Render's environment editor without the outer dotenv quotes. Use the generated `.onrender.com` hostname and add it to Firebase Authentication's authorized domains for the deployed web app.

A unified service keeps the browser and API same-origin and gives report jobs a process to resume in while the service is active. Free instances sleep after 15 minutes without traffic and may take around a minute to wake. Firestore preserves state across restarts. Render allocates 750 free service hours per workspace monthly and suspends services or blocks new builds when included quotas are exceeded without a payment method. [Render Free limits](https://render.com/docs/free)

Before submission, check public landing page access, `/api/health`, both demo roles, code confirmation, email verification, persistence across a restart and Gemini mode with the optional smoke test.

## Vercel evaluator frontend

In a Vercel Hobby workspace, import `sriharshavarma238/TraceBack-AI` from GitHub with production branch `main` and project root `.`. The checked-in `vercel.json` selects Vite, installs with `npm ci --include=dev`, builds with `npm run build:frontend`, and publishes `dist`. Leave environment variables empty and make the production deployment publicly accessible. Render remains the backend and fallback deployment.

Add the exact generated production hostname to Firebase Authentication → Settings → Authorized domains for Google sign-in. Browser API requests use same-origin `/api` rewrites to Render. The backend validates bearer tokens and keeps Firebase Admin, Gemini and signing secrets server-side. There are no application session cookies to forward. Unknown API routes reach Express rather than the SPA.

## LinkedIn draft

At PromptWars × NIAT_KKH, I chose PS 01, The Lost & Found Detective. Campus lost-and-found desks often have two reports about the same item, but the details arrive at different times and in different words.

I built TraceBack AI to connect those reports and show which evidence supports a lead. Its workflow compares descriptions, locations, timestamps and available photo attributes. A private question checks ownership, and a single-use handover code records the return.

The app combines React and Express with Firebase Authentication, Firestore and optional Gemini image analysis and text embeddings.

The evaluator demo includes a successful handover, ambiguous evidence and an incorrect claim. You can switch between owner and finder to see both sides.

Live demo [add verified public URL]

Source [add public GitHub URL]

## Final checklist

- Confirm one public Git branch named `main` and repository size under 10 MB.
- Confirm the public live URL works for a signed-out evaluator.
- Verify synthetic demo recovery and the ambiguous and incorrect-claim paths.
- Publish the reviewed LinkedIn post and capture its public URL.
- Verify the latest organizer instructions. Provide the Git URL ending in `.git`, live URL and LinkedIn URL.
- Sign in to the Innovator Dashboard with the registration email and submit during the build window. Keep the live link accessible through winner announcements.
- Review before using a scored attempt. The supplied mission specifies two attempts and the latest score counts.
