const { defineConfig } = require('@playwright/test');
module.exports = defineConfig({
  testDir: './tests/browser', timeout: 90000, workers: 1,
  outputDir: '../../work/browser-results',
  use: { baseURL: 'http://127.0.0.1:8082', viewport: { width: 1000, height: 700 },
    launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } },
  webServer: { command: process.env.HOLLVED_STATIC ? 'node tests/serve-build.cjs' : 'npm start', url: 'http://127.0.0.1:8082', reuseExistingServer: false, timeout: 120000 }
});
