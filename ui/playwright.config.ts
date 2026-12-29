import { defineConfig } from "@playwright/test";
export default defineConfig({
  use: {
    baseURL: process.env.TEST_URL || "http://127.0.0.1:18082",
    channel: process.env.BROWSER,
    viewport: { width: 1024, height: 768 },
    screenshot: "only-on-failure",
  },
  timeout: 45000,
  expect: { timeout: 5000 },
});
