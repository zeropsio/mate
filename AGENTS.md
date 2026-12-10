# Zerops Mate

## Start here

Read the shared [engineering rules](docs/engineering-rules.md) before the first edit. They bind
every change. Claude Code loads them through `CLAUDE.md`.

Read `CLAUDE.local.md` when present. In a linked worktree, use the main checkout's copy
(`git worktree list`).

1. In a Mate container with this repository open as the main folder, start in its root. Use the
   change's worktree, or run `node scripts/prepare-worktree.ts <name>` and enter the printed path.
2. Install dependencies with Vite Plus (`vp i`). Run `vp run dev` for the web and server, then sign
   in with your Zerops account at the printed localhost web origin. Use your own test environment
   through Mate for live checks. See [Delivering a dev build](README.md#delivering-a-dev-build) to
   install an unreleased server build there.
3. Before test work, read the [shared testing rules](docs/testing-rules.md) and the
   [repository testing guide](docs/internals/testing.md). T1 runs at every landing. Run other
   suites and test machinery only at a maintainer's request (`--tests`). Exercise the change once
   and record what you saw. For UI, use the [looks below](#verification).
4. Update the [owning docs](docs/engineering-rules.md#6-knowledge-and-secrets) with the change.
   Format Markdown tables with `vp fmt <file>` before committing.
5. Run `node scripts/gate-changed.ts --no-build` to completion for the changed
   packages, then commit. A part built to land with others as one whole runs `--item` instead:
   its sentences, touched files, owner map, typecheck and the units it reaches. The whole's
   landing gate checks the rest.
6. Land on `main` through `MATE_HQ_CHECKOUT=/path/to/mate-hq node scripts/land.ts` from the
   committed worktree. If you lack access to mate-hq or permission to land, submit a pull
   request following [CONTRIBUTING.md](CONTRIBUTING.md).

For release commands, see [Release and deploy](docs/operations/release-and-deploy.md).

## Rules that hold everywhere

- Use the [client data layer](docs/internals/zerops/data-layer.md) for all data access. Read its
  rules before touching data flow, the menu, the HQ client, operations or Zerops reads.
- Keep code, provider credentials, zcp MCP tools, the server and durable work in the container.
  Build the primary path on the container.
- Use Zerops account sign-in as the only entry point. Keep internal identity grants internal.
  Run server integration in a disposable Zerops container.
- Watch WebSocket payload size, list rerenders and continuous repaints on high-refresh displays.
- `mate serve` accepts only the launch arguments in `zeropsio/zcp:docs/spec-mate.md` §2.2.
  Add settings through the launch environment.
- Draw UI flows from the product's components and the kit. Give each key state a name and render
  it with fixtures (design system §7, R25–R28).
- Read the [fork rules](docs/internals/zerops/fork.md) before importing, porting or editing those
  zones. Avoid merges from upstream and rebase onto `origin/main`.

## Verification

Check the finished change once, by its kind, on your dev server against your test environment:

- **Logic**: a T1 case that turns red when the change is undone (`docs/testing-rules.md`).
- **Screen**: the states people meet, at 1440 and 390 wide: entered by switching from the page
  before (frames right after the switch show what arrives late), an empty and a full project, and
  each key state (`/design-<flow>.html?state=<state>`). A surface keeps them as
  `<surface>.look.jsonl` beside it (`board.look.jsonl`, `project-page.look.jsonl`): one browser
  shot per line, its rows named by fixture (`{checks.appId}`), never by id. Maintainers run it with
  their `look --batch`; others take the same states in their own browser. View every shot, and add
  the state you changed. Delete tests pinning the old class, pixel or colour.
- **Data**: the rows before and after.
- **A seam between services**: a recording.

Get consent before using the person's desktop.

## The four ways to hurt yourself

1. Stop a server by the PID captured at spawn, or by its port after checking that its cwd is this
   worktree. On Linux use `ss -H -ltnp` and `/proc/<pid>/cwd`. On macOS use
   `lsof -nP -iTCP:<port> -sTCP:LISTEN` and `lsof -a -p <pid> -d cwd`.
2. Treat the live `~/.t3/userdata` as read-only. Point dev servers at isolated state.
3. Leave `VITE_HTTP_URL` and `VITE_WS_URL` unset for dev. Vite proxies `/api`, `/ws`, `/oauth` and
   `/.well-known` on the same origin.
4. Prove a change to `zerops.yml` or the web build (`apps/web/vite.config.ts`, `apps/web/scripts/`)
   by a real Zerops build in a test project of your own before it lands: every Mate stage building this repo
   rebuilds from main on each push, so one broken build breaks all of them at once.

## Dev servers and test data

- State resolves from `--home-dir`, then the worktree's gitignored `.t3`, then `T3CODE_HOME`.
  Read the assigned ports from `[dev-runner]`.
- Seed `<worktree>/.t3/userdata` with a copy from `~/.t3/userdata` or `~/.t3/dev`. Snapshot a live
  SQLite database with `VACUUM INTO`, or copy it with WAL/SHM files while its server is stopped.
  Copy `secrets` and `settings.json` only if the flow needs them.

## Hit every surface

- **Entry points.** Check Settings, the command palette and keybindings for chat changes.
- **Clients.** Design for hosted web and HQ. Keep desktop and mobile compiling. A maintainer
  reopens per-client behaviour work.
- **Providers.** Decide how the change applies to each adapter in `apps/server/src/provider/**`,
  including ones hidden in the catalog.
- **Contracts.** Type wire data in `packages/contracts` and follow schema changes through server,
  web, mobile and desktop.
- **Reverse states.** Provide a way in, a way out and a visible state.
- **Accounts.** Cover multiple devices and projects.

## Where knowledge lives

- Conceptual architecture → `zeropsio/mate-hq:docs/architecture/README.md`.
- Client and server seams → "Seams" in `zeropsio/mate-hq:docs/architecture/client-data.md` and
  `zeropsio/mate-hq:docs/architecture/agent-runtime.md`. List the derived units with
  `node scripts/check-sentences.ts units`.
- Concept owners and the raw inputs only each concept's reader reads → `oxlint-plugin-t3code/ownerMap.ts`.
- The zcp↔mate seam → `zeropsio/zcp:docs/spec-mate.md` §2.8.
- Domain terms (Mate, HQ, application, environments, release, crew) → `docs/internals/zerops/primer.md`.
- Runtime terms (thread, turn, decider, projector) → `docs/internals/glossary.md`.
- Conversation engine terms and rules → `docs/internals/zerops/engine.md`.
- Fork rules (zones, freeze, product constraints, upstream) → `docs/internals/zerops/fork.md`.
- Upstream intake → `docs/internals/zerops/intake.md`.
- Provider SPI boundary → `docs/internals/zerops/spi.md`.
- Usage terms → `docs/internals/zerops/usage-ledger.md`.
- Workspace history rules → `docs/internals/zerops/workspace-history.md`.
- Terminal renderers → `docs/architecture/terminal-renderers.md`.
- Server services and thin transports → `docs/internals/effect-services.md`; read before adding server code.
- Platform assumptions our code relies on → `docs/internals/zerops/verified.md` or a comment beside the code.
- Product foundation (users, journeys, surfaces) → `docs/internals/zerops/product.md`; UI designs read it whole.
- UI and kit flows → [design system §7](docs/internals/zerops/design-system.md#7-building-with-the-kit).
- Platform editing rules → `docs/internals/zerops/platform-data-architecture.md`.
- Instrumentation rules → `docs/operations/observability.md`.
- Runbooks → `docs/operations/`.
- Behaviour invariants → each unit's `SENTENCES.md`.
- HQ wire contract → `zeropsio/mate-hq:spec/`.

Use list items for paragraph-sized doc entries and the gitignored `.plans/` for scratch files.

## Where code lives

- `apps/server` — read `.repos/effect-smol/LLMS.md` for Effect.
- `apps/web/src/styles/` — foundation styles and `motion-*.css` keyframes. Draw surfaces with
  the kit and utilities in the component (design system R13).
- `packages/contracts` — schemas only.
- `packages/shared` — subpath exports.
- `.repos/` — read-only Effect and Alchemy references. Fetch the pinned versions with
  `vp run sync:repos` before using them or after bumping their dependencies.
- Owned product code and path zones: `fork.md` §3.

## Taste

- Complexity at the adapter boundary; pure orchestration, dumb UI.
- RPC handlers (`register*Rpc.ts`), HTTP routes and CLI commands decode input, call one service
  method and map errors.
- Important invariants get deterministic checks with an exception ledger that may only shrink.
  Only a revert Karel decided may grow one: its commit carries `Ratchet-grows: <ledger path> - <reason>`
  per ledger, and the owner map and guard ledgers compare that ledger with that commit.
- Bound waits across HQ, containers, Zerops and providers. Show the real state and recover when
  the dependency returns.
- Prefer inferred types and avoid `any`. Keep comments about use with the code they describe.
- Apply security rules to dev and maintainer features as well.

## Context and pull requests

- In large files, search for the symbol and read that range.
- Keep command output to failures and crop screenshots to the surface under review.
