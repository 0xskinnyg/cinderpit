# Working on Cinderpit

Read `SPEC.md` first; it is the source of truth. Milestone order is in section 12.

- TypeScript strict, pnpm workspaces. `pnpm typecheck && pnpm test` must pass before every commit.
- `packages/sim`, `packages/render` (core) and `packages/protocol` do no I/O (no fs, no network, no clock, no `Math.random`; pass `now` and seeds in).
- Every guard has a test. No guard without a test.
- Tests never touch the internet or a browser. Loopback sockets (127.0.0.1) are allowed in `apps/server` only.
- One concern per commit, conventional messages (`feat(sim): ...`). No force-push to `main`.
- Never add Co-Authored-By or Claude-Session lines to commits. Commits are authored by r1ck12.
- Do not change `SPEC.md` or `docs/DECISIONS.md` unless the task says so.
- The web bundle must run alone: `pnpm build` then open `apps/web/dist/index.html`.
- The backlog is `backlog.md`. Roboto reads it in order; the first open task is the priority.
