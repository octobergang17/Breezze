import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/browser",
  timeout: 45000,
  expect: {timeout: 12000},
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: [["list"],["html",{open:"never",outputFolder:"playwright-report"}]],
  use: {
    ...(process.env.BREEZZE_CHROMIUM_PATH ? {launchOptions:{executablePath:process.env.BREEZZE_CHROMIUM_PATH}} : {}),
    baseURL:"http://127.0.0.1:5173",
    screenshot:"only-on-failure",
    trace:"retain-on-failure",
    actionTimeout:10000,
  },
  webServer:{
    command:"npm run dev",
    env:{
      VITE_BREEZZE_SUPABASE_URL:"https://fixture.breezze.invalid",
      VITE_BREEZZE_SUPABASE_PUBLISHABLE_KEY:"sb_publishable_browser_contract_fixture",
    },
    url:"http://127.0.0.1:5173",
    timeout:60000,
    reuseExistingServer:!process.env.CI,
  },
});
