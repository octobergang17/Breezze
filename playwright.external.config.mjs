import {defineConfig} from "@playwright/test";
import base from "./playwright.config.mjs";
export default defineConfig({
  ...base,
  testDir:"./tests/browser-external",
  workers:1,
  outputDir:"test-results/external-catalog",
  reporter:[["list"]],
  webServer:{
    ...base.webServer,
    reuseExistingServer:false,
    env:{...base.webServer.env,VITE_BREEZZE_ENABLE_PUBLIC_EXTERNAL_CATALOG:"1"},
  },
});
