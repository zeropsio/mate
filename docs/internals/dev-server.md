# Dev server

Read this file before starting, seeding or stopping a dev server by hand.

- **Start.** Install dependencies with Vite Plus (`vp i`) and run `vp run dev` for the web and the
  server, then sign in with your Zerops account at the printed localhost web origin. Read the
  assigned ports from `[dev-runner]`. Leave `VITE_HTTP_URL` and `VITE_WS_URL` unset: Vite proxies
  `/api`, `/ws`, `/oauth` and `/.well-known` on the same origin.
- **One answer.** A page gets every module it imports at once from `/@page-modules`
  (`apps/web/scripts/pageModules.ts`), so Chrome's network list shows them as `blob:` addresses, not
  as `/src` files. Sources, breakpoints and hot updates keep their own addresses.
- **Live checks** use your own test environment through Mate.
  [Delivering a dev build](../../README.md#delivering-a-dev-build) installs an unreleased server
  build there.
- **State** resolves from `--home-dir`, then the worktree's gitignored `.t3`, then `T3CODE_HOME`.
  Treat the live `~/.t3/userdata` as read-only and point dev servers at isolated state.
- **Seed** `<worktree>/.t3/userdata` with a copy from `~/.t3/userdata` or `~/.t3/dev`. Snapshot a
  live SQLite database with `VACUUM INTO`, or copy it with its WAL and SHM files while its server
  is stopped. Copy `secrets` and `settings.json` only if the flow needs them.
- **Stop** a server by the PID captured at spawn, or by its port after checking that its cwd is
  this worktree. On Linux use `ss -H -ltnp` and `/proc/<pid>/cwd`. On macOS use
  `lsof -nP -iTCP:<port> -sTCP:LISTEN` and `lsof -a -p <pid> -d cwd`.
