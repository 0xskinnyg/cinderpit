# @cinderpit/desktop

Electron shell around `apps/web/dist/index.html`, with Steam lobbies and achievements through `steamworks.js`.

## Packaging

1. `pnpm --filter @cinderpit/web build` to produce `apps/web/dist`.
2. `pnpm --filter @cinderpit/desktop package` builds `dist/main.cjs` and `dist/preload.cjs`, then runs electron-builder (`electron-builder.json`). Output goes to `apps/desktop/release`.

The web bundle is copied to `resources/web/dist`. `steamworks.js` is unpacked from the asar so its native binary can load. `electron`, `electron-builder` and `steamworks.js` are pinned exactly. The root `pnpm build` runs `apps/desktop`'s `build` only (Vite bundling), never electron-builder. Packaging is not part of the tests or CI.

If pnpm prints `ERR_PNPM_IGNORED_BUILDS`, keep `electron` in `onlyBuiltDependencies` in `pnpm-workspace.yaml`.
