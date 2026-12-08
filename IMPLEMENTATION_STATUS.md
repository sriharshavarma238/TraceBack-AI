# Implementation status

The repository contains the React workspace, Express API, five agents, persistent local and Firestore adapters, isolated synthetic scenarios and free-tier deployment preparation.

## Verification

- Strict TypeScript and ESLint pass.
- Vitest and Supertest pass 12 checks covering scoring, validation, quotas, verification, handover, both arrival orders, access control and demo isolation.
- The production build generates the Vite browser bundle and compiled Express server.
- Both Playwright tests pass in Microsoft Edge. The mobile test verifies keyboard focus, no horizontal overflow at 390 pixels, and a complete handover. The desktop test verifies finder review and rejection of a false claim. Axe reported zero violations on the landing page and completed case in the tested states.
- The December 8 dependency audit reports zero known vulnerabilities after upgrading Sharp, Firebase Admin and Vitest and overriding the Firebase client's gRPC dependency.
- The staging scan found no private key markers, Google API keys or tracked credential files. The access checks cover outsider case access, private photo access and code replay.
- The compiled application served the landing page at `http://127.0.0.1:3001`, and the dedicated smoke script completed a full synthetic handover using deterministic fallback.
- The two supplied competition PDFs were inspected. The deployment guide follows the organizer clarification supplied with the mission on acceptable hosting platforms.

## Scope limits

Image and text intelligence use independent opt-in and deterministic fallback. Browser forms accept optional coordinates for Haversine distance. Large-scale query pagination, integrated map tiles, user-managed profile editing, case retention and a separate moderator console remain outside this hackathon implementation. Human review is performed by the finder. Live Firebase, Gemini and deployment require account access and explicit authorization for external publishing.
