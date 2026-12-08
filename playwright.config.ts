import { defineConfig } from "@playwright/test";
const port = Number(process.env.PLAYWRIGHT_PORT ?? 4173);
const origin = `http://127.0.0.1:${port}`;
export default defineConfig({
  testDir: "./tests/browser",
  workers: 1,
  timeout: 90000,
  use: {
    baseURL: origin,
    screenshot: "on",
    ...(process.env.PLAYWRIGHT_CHANNEL
      ? { channel: process.env.PLAYWRIGHT_CHANNEL }
      : {}),
  },
  webServer: {
    command: "node --env-file-if-exists=.env dist-api/index.js",
    url: origin + "/api/health",
    env: {
      PORT: String(port),
      NODE_ENV: "test",
      LOCAL_DATABASE: `.data/e2e-${port}.json`,
      SESSION_SECRET: "playwright-isolated-local-testing-secret",
      GEMINI_API_KEY: "",
      FIREBASE_SERVICE_ACCOUNT: "",
      FIREBASE_WEB_CONFIG: "",
    },
    reuseExistingServer: false,
  },
});
