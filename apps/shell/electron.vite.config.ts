import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'electron-vite'

const localAlias = {
  '@genoffice/mail-engine/eml': resolve(__dirname, '../../packages/mail-engine/src/eml/index.ts'),
  '@genoffice/mail-engine/pst': resolve(__dirname, '../../packages/mail-engine/src/pst/index.ts'),
  '@genoffice/mail-engine/mbox': resolve(__dirname, '../../packages/mail-engine/src/mbox/index.ts'),
  '@genoffice/mail-engine/threading': resolve(__dirname, '../../packages/mail-engine/src/threading/index.ts'),
  '@genoffice/mail-engine/rules': resolve(__dirname, '../../packages/mail-engine/src/rules/index.ts'),
  '@genoffice/mail-engine': resolve(__dirname, '../../packages/mail-engine/src/index.ts'),
}

export default defineConfig({
  // Bundle everything into the shell main (same policy as apps/docs): the
  // imported docs/sheets main modules are TS source with no build artifacts,
  // so externalizing them would break Node ESM resolution at runtime.
  main: {
    resolve: { alias: localAlias },
    // node:sqlite is a Node 22+ builtin the bundler's builtin list may predate
    build: { rollupOptions: { external: ['node:sqlite'] } },

  },
  preload: {
    resolve: { alias: localAlias },
    build: {
      rollupOptions: {
        input: {
          index: resolve(__dirname, 'src/preload/index.ts'),
          // dedicated preload for the auto-update window
          update: resolve(__dirname, 'src/preload/update.ts'),
          // dedicated preload for the PDF password prompt window
          'pdf-password': resolve(__dirname, 'src/preload/pdf-password.ts'),
          // 360: Screenshots tab (module source in 360/screenshots)
          screenshots: resolve(__dirname, '../../360/screenshots/src/preload/index.ts'),
        },
      },
    },
  },
  renderer: {
    plugins: [react()],
    resolve: { alias: localAlias },
    build: {
      rollupOptions: {
        input: {
          index: resolve(__dirname, 'src/renderer/index.html'),
          // strong-guidance update window (see src/main/update-window.ts)
          update: resolve(__dirname, 'src/renderer/update.html'),
          // PDF password prompt window (see src/main/pdf-password-dialog.ts)
          'pdf-password': resolve(__dirname, 'src/renderer/pdf-password.html'),
          // 360: Screenshots tab (see src/main/tab-manager.ts openScreenshotsTab)
          screenshots: resolve(__dirname, 'src/renderer/screenshots.html'),
        },
      },
    },
    server: {
      port: Number(process.env.SHELL_DEV_PORT) || 5199,
      strictPort: Boolean(process.env.SHELL_DEV_PORT),
    },
  },
})
