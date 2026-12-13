import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: './tests',
  use: {
    launchOptions: {
      executablePath: process.env.CHROME,
      args: process.env.TEST_GPU ? ['--enable-gpu', '--use-angle=vulkan'] : [],
    },
  },
})
