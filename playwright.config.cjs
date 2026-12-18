const { defineConfig } = require('@playwright/test');
const port = Number(process.env.HOLLVED_TEST_PORT) || 8092;
const url = `http://127.0.0.1:${port}`;
module.exports = defineConfig({
  testDir: './tests/browser', timeout: 90000, workers: 1,
  outputDir: `../../work/browser-results-${port}`,
  use: { baseURL: url, viewport: { width: 1000, height: 700 },
    launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } },
  webServer: { command: process.env.HOLLVED_STATIC ? 'node tests/serve-build.cjs' : 'npm start', url: url, env: { PORT: String(port) }, reuseExistingServer: false, timeout: 120000 }
});
