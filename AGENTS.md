# Zerops Mate

The Mate server and the web client. Read the shared [engineering rules](docs/engineering-rules.md)
before the first edit: they bind every change. Claude Code loads them through `CLAUDE.md`.

## Commands

- **Dev server:** `vp i`, then `vp run dev` for the web and the server. Before starting, seeding
  or stopping one by hand, read [Dev server](docs/internals/dev-server.md). Stop only a server
  you started, by its PID.
- **While building:** run only the cases your change reaches, one file at a time from its package:
  `cd apps/server && npx vp test run src/engine/domain/decide.askedBy.unit.test.ts`. The whole changed gate runs
  once, at the landing, and names every red. The commit hook formats the staged files.
- **The gate:** `node scripts/gate-changed.ts` runs the cheap checks scoped to the diff and
  typecheck of the touched packages. CI runs its stages, the runtime cycle ratchet, the data-path
  ledger, T1, typecheck and the builds on every pull request and every push to `main`;
  running it locally before pushing a pull request's branch is optional. Other suites and test machinery run only at
  a maintainer's request (`--tests`). Before test work, read the
  [shared testing rules](docs/testing-rules.md) and the [repository testing guide](docs/internals/testing.md).
- **Main:** a change reaches `main` green and as a working whole: every move of `main` runs the
  hosted web's release, and one that changes what the web is built from deploys it and rebuilds
  every Mate's web stage. A pull request's CI runs the gate; a direct push to `main` goes through
  the repository's landing, `node scripts/land.ts`, which checks the mate-hq pin and runs the gate
  ([Release and deploy](docs/operations/release-and-deploy.md)). Without permission to push to
  `main`, open a pull request following [CONTRIBUTING.md](CONTRIBUTING.md).
- **Release:** [Release and deploy](docs/operations/release-and-deploy.md).

## Rules that hold everywhere

- Use the [client data layer](docs/internals/zerops/data-layer.md) for all data access. Read its
  rules before touching data flow, the menu, the HQ client, operations or Zerops reads.
- Keep code, provider credentials, zcp MCP tools, the server and durable work in the container.
  Build the primary path on the container.
- Use Zerops account sign-in as the only entry point. Keep internal identity grants internal.
  Run server integration in a disposable Zerops container.
- `mate serve` accepts only the launch arguments in `zeropsio/zcp:docs/mate-contract.md` (The launch).
  Add settings through the launch environment.
- Before a UI edit read the [design guide](docs/internals/zerops/design-system.md)'s §1 whole
  (its five tests head it; before adding a tooltip, its "A tooltip is a help on top"),
  §7's "A look is a kit piece" and "What a thing is decides how it opens" and §9, and name
  the sibling a change follows in its commit message:
  `Pattern: as <existing surface>; differs: <what, why>`.
- Draw UI flows from the product's components and the kit. Give each key state a name and render
  it with fixtures ([design system §7](docs/internals/zerops/design-system.md#7-building-with-the-kit),
  R25–R28).
- Read the [fork rules](docs/internals/zerops/fork.md) before importing, porting or editing its
  zones (§3 lists owned product code and path zones). Never merge from the upstream project.
- Put complexity at the adapter boundary; keep orchestration pure and UI dumb. RPC handlers
  (`register*Rpc.ts`), HTTP routes and CLI commands decode input, call one service method and map
  errors.
- Bound waits across HQ, containers, Zerops and providers: show the real state and recover when
  the dependency returns. Watch WebSocket payload size, list rerenders and continuous repaints on
  high-refresh displays.
- A check with an exception ledger is allowed only as a dated migration with its end named in each
  row's `expires` (`oxlint-plugin-t3code/migrations.ts` holds each migration's day and end). Only a revert a maintainer decided may grow its ledger: its commit carries
  `Ratchet-grows: <ledger path> - <reason>` per ledger, or the check's path for a check that counts
  the tree itself (`scripts/check-owner-map.ts`, `scripts/check-runtime-cycles.ts`,
  `scripts/check-css-tokens.ts`).
- Prefer inferred types and avoid `any`.
  Apply security rules to dev and maintainer features as well.
- Carry a change to every surface it has: Settings, the command palette and keybindings for chat
  changes; hosted web and HQ (the Mac app is a window over the web); each provider adapter in `apps/server/src/provider/**`, including
  ones hidden in the catalog; wire data typed in `packages/contracts` and schema changes followed
  through server and web; a way in, a way out and a visible state; multiple
  devices and projects per account.
- Before changing `zerops.yml` or the web build (`apps/web/vite.config.ts`, `apps/web/scripts/`),
  read the [pipeline rules](docs/pipeline-rules.md) and prove the change by a real Zerops build in
  a test project of your own: every Mate stage building this repo rebuilds from main on each push,
  so one broken build breaks all of them at once.

## Comments and texts

Follow this list for every comment, error, log line, command output, changelog entry and PR text you write or change, and read each one against it again before you finish. Do not copy the style of the lines around it, because much of the older text breaks these rules. Correct the text you touch and leave the rest.

- Write no comment by default. Add one when the code cannot show why (a constraint, a workaround, a surprising invariant) or when what it does is hard to read from the code.
- Keep a comment on a field, a constant or a line to two sentences. A comment on a function or a type may be longer when the reason needs it.
- Keep a sentence to about 20 words and say each fact once. Leave out what the name, the signature or the code already says.
- Use the name the code has: `StateDeleting`, not "a container on its way out".
- Use a verb that the subject can literally do. A container is removed, stopped or released; it does not land, settle or stand. An address returns a response; it does not name a release.
- Do not stack clauses, and keep the word "that": "a busy container that a rollout wants to replace", not "a container a rollout wants replaced but found busy".
- Put a condition first: "If the platform refuses the removal, …", not "A removal the platform refuses …".
- Describe the code as it is now, in the present tense and active voice. The reason for a change and what was there before belong in the commit message.
- An error says what failed, on which value, and what the person can do if there is something: `no release tag in the response from <url> (status 503)`.

Words on Mate's screens also follow the [design guide](docs/internals/zerops/design-system.md).

## Verification

Check the finished change once, by its kind, on your dev server against your own test environment,
and record what you saw:

- **Logic**: a T1 case that turns red when the change is undone.
- **Screen**: the states people meet, at 1440 and 390 wide: entered by switching from the page
  before (frames right after the switch show what arrives late), an empty and a full project, and
  each key state (`/design-<flow>.html?state=<state>`). A surface keeps them beside it as
  `<surface>.look.jsonl` (`board.look.jsonl`, `project-page.look.jsonl`): one browser shot per
  line, its rows named by fixture (`{checks.appId}`), never by id. Add the state you changed,
  view every shot, judge each by design-system §1's five tests, and delete tests pinning the old
  class, pixel or colour.
- **Data**: the rows before and after.
- **A seam between services**: a recording.

Get consent before using the person's desktop.

## Where knowledge lives

- Conceptual architecture → `zeropsio/mate-hq:docs/architecture/README.md`; client and server
  seams → "Seams" in its `client-data.md` and `agent-runtime.md`. HQ wire contract →
  `zeropsio/mate-hq:spec/`. The zcp↔mate seam → `zeropsio/zcp:docs/mate-contract.md`.
- Behaviour invariants → each unit's case titles; `node scripts/check-sentences.ts list [<unit>]`
  prints the units' sentence lists, `… units` the units. Concept owners and the raw inputs only each concept's
  reader reads → `oxlint-plugin-t3code/ownerMap.ts`.
- Domain terms (Mate, HQ, application, environments, release, crew) →
  `docs/internals/zerops/primer.md`. Product foundation (users, journeys, surfaces; onboarding: first run, New project, arrival) →
  `docs/internals/zerops/product.md`, read whole for a UI design. Conversation engine terms and
  rules → `docs/internals/zerops/engine.md`. How a conversation reads, the chat's behaviour
  contract → `docs/internals/zerops/conversation.md`. Usage terms →
  `docs/internals/zerops/usage-ledger.md`. Workspace history rules →
  `docs/internals/zerops/workspace-history.md`. Platform editing rules and the Zerops status states →
  `docs/internals/zerops/platform-data-architecture.md`. Upstream intake →
  `docs/internals/zerops/intake.md`. Provider SPI boundary → `docs/internals/zerops/spi.md`.
  Platform assumptions our code relies on → `docs/internals/zerops/verified.md` or a comment
  beside the code.
- Runtime terms (thread, turn, decider) → `docs/internals/glossary.md`. Server services
  and thin transports → `docs/internals/effect-services.md`; read before adding server code. For
  Effect read `.repos/effect-smol/LLMS.md`: `.repos/` holds read-only Effect and Alchemy
  references, fetched at the pinned versions with `vp run sync:repos` (again after bumping their dependencies).
- What reaches an agent run from the composer, and the context meter →
  `docs/architecture/agent-run-options.md`. Terminal renderers → `docs/architecture/terminal-renderers.md`. What the web says about a change's GitHub side → `docs/architecture/github-surface.md`. Who may call the server, before adding an RPC or HTTP route → `docs/architecture/server-doors.md`. Instrumentation rules →
  `docs/operations/observability.md`. Runbooks → `docs/operations/`.
- `apps/web/src/styles/` holds foundation styles and `motion-*.css` keyframes; draw surfaces with
  the kit and utilities in the component (design system R13). Levels, lowest first:
  `packages/contracts` (schemas only), `packages/shared` (exports by subpath),
  `packages/client-runtime`, the apps (`apps/server` above `apps/web`, whose build it serves);
  the `packages/effect-*` libraries import none of ours.
- Scratch files → the gitignored `.plans/`. Write paragraph-sized doc entries as list items.
