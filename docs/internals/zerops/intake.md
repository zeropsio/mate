# Upstream intake

Last-reviewed upstream SHA, the decisions taken since, and open security candidates. Ritual:
`fork.md` §6. No per-commit skip bookkeeping — everything not listed below was implicitly skipped
by moving the SHA.

Rows 4 and 5 are the exceptions that prove the rule: the owner asked for **everything** applicable
(row 5: "as much as possible, but only what makes sense given how Zerops works"), so zone slices gave
every commit a verdict. The per-commit verdict lists live with the slices' reports, not here; this
table keeps the decisions.

- `f94a0d646ed78a4788e4af6417f74202a628a5e9` (tag `upstream-base-2026-08-28`)
  - _Date:_ 2026-08-28
  - _Decisions:_ freeze; import list = `packages/effect-codex-app-server`, `packages/effect-acp`
    (both standalone; `imported.lock` landed 2026-08-29); no cherry-picks; no ideas
  - _Open security candidates:_ none
- `827345a07a3d2348abc63e5215e57184024078d8` (`upstream/main`, 2026-09-02)
  - _Date:_ 2026-09-02
  - _Decisions:_ first real intake. 180 upstream commits triaged; 27 planned picks + 1 prerequisite
    found mid-slice (`cb49e5d72`, the sole introducer of the OpenCode
    idle-reconciliation/cancellation API `62d39bf00` calls) = **28 ports** in 5 slices. Imported
    zone re-imported from this SHA. Taken: Claude model catalog moves into the remote manifest
    (`035428368`) + Fable 5.1 (`c17d02cff`); 10 orchestration/streaming perf commits;
    provider-runtime idle-CPU/event-leak, Grok and OpenCode ports; usage/pricing/git/contracts
    fixes; `41adccc83` (long thread IDs in HTTP routes). **Rejected: `c78ae50a5`** (remote web
    session cookies) — our cookies are host-only and every container has its own hostname, so the
    isolation it adds is already ours; its `environment-id` half self-heals here
    (`readPersistedEnvironmentId` already treats an empty file as absent) and is not separable from
    the `ServerEnvironmentIdentity` extraction the cookie rename needs. Skipped by moving the SHA:
    all `apps/web` UI (137 of 180 commits are client-surface-only and collide with the in-flight UI
    programme), mobile/desktop, pull-requests (deleted at the freeze), Electron 43 / Expo SDK 57
    bumps
  - _Open security candidates:_ none
- `c8f77e0d441264efb0acfac312e852c81ae3da83` (`upstream/main`, 2026-09-04)
  - _Date:_ 2026-09-05
  - _Decisions:_ 250 upstream commits triaged. **Prerequisite in the import commit: vite-plus 0.2.2
    → 0.3.0** — upstream's wire packages are formatted with 0.3.0's oxfmt, a byte-identical import
    fails `vp check` under 0.2.2, and the 0.3.0 reformat of the old import breaks the lock; neither
    half is green alone. Imported zone re-imported. **Ported: 47 + 8 recovered** in three slices —
    C1 owned core (15: ws slow-client budget, replay only the selected thread, pairing credentials
    out of read models, desktop-session replacement, authorization refresh without disconnect,
    static-asset caching under the base path, checkpoint summaries via numstat,
    projector/terminal/thread-summary perf, git patch prefixes, worktree removal timeout, SQLite
    error conditions); P1 provider (18 + 5) incl. **Google Antigravity** (`06336460c` + 10
    follow-ups; offered like Claude and Codex; upstream's sign-in flow — the Google URL surfaces in
    the settings provider setup, the pasted callback is forwarded from inside the container to the
    ACP loopback listener; own synthetic SPI golden; the `mcpServers: []` matches Cursor/Grok); P2
    provider (19 + 2) incl. **`/compact`** (`c5ba51d62`: Codex and OpenCode native, every other
    adapter via its slash command with a 10-minute settle), **Usage Limits tab** (`19d8ab2ae`,
    `1641b4aba`, `b34ff8f56`, `f1e90e388`; new typed capability `spi/usageLimitsSupport.ts`), Codex
    async questions, Claude Agent SDK 0.3.260, OpenCode approvals/stop/skills/perf. **Row 2 had
    moved the SHA past eight ported-zone or client-runtime commits it never ported** — `08aad594f`,
    `ea71a19d4`, `d0b19b32e`, `db4bf9497`, `80a14b658`, `9e646ad84`, `b883fc066`, `0e1570bde` —
    every one surfaced as a missing symbol under a later port and was recovered as its own `port:`
    commit (the two chores as ported-zone hunks only; `c37fd136edf` partially, its 24-line SQL
    statement counter only). `fork.md` §6 step 1 now names every ported-zone commit. SPI 2.2 → 2.3
    (`account.rate-limits.updated` payload). **Rejected:** `1587f248d` turn token usage (PostHog
    sink unwired here, no UI consumer yet), `5b7d72aad` continue threads across self-update (mate's
    restart is zcp's unit restart; needs its own design over the seam), `ba3cb0773` auto-pull clean
    default branches (spec §6 does not say who owns the default branch in the container),
    `535557b3f`+`63f334baf` (attempt + revert), `a81a52afb`, `ca63d42d6`, `617edab65`. Named after
    landing, because the ported Antigravity picker tests asserted them: `acb599d2d` (mobile
    sub-provider subtitles — UI programme) and **`5392c9bb9` restore sticky new-thread selections
    (server migration 044 + decider + web + mobile + `shared/model` explicit option selections) — a
    fix candidate for the next slice**, the tests were pinned to the fork's semantics instead
    (`test(mobile): pin the ported Antigravity picker cases…`). **Skipped by moving the SHA:** ~150
    web/mobile/desktop/marketing-only commits (the UI programme owns the client; the 8-commit web
    perf batch `19c1710a8` `887ece307` `5eab021a5` `b3e1d8859` `c7c1dfe4d` `dab5f6e6e` `cccd7e3c8`
    `da7e46d08` handed to it), pull-request commits (feature deleted), `cloud/*` relay-endpoint
    commits (`b90898077`, `99e3b721c`; S5-5 deletes that code), relay-credential commits
    (`246064993`, `088cc3f95`, `c75299ee2`; S5), Electron/Expo bumps.
  - _Open security candidates:_ none — Antigravity sign-in through `zcp agent mark-oauth` (spec §8)
    is a product slice, not a security gap
- `9ea9c3d5d2c444133e3ddff40eecf38737951589` (`upstream/main`, 2026-09-18)
  - _Date:_ 2026-09-18
  - _Decisions:_ **Owner instruction: port everything that lands on kept code.** 873 upstream
    commits triaged in five zone slices (provider, owned core, web, mobile, desktop+deps+CI) run as
    parallel worktrees; 531 `port:` + 1 `import:` commits landed. **Security first:** `95834d68a` —
    Claude title/commit-message generation ran `claude -p --dangerously-skip-permissions` in the
    project folder with the checkout's hooks and MCP config, on prompts carrying diffs and user text
    (prompt-injection reach into a container holding Zerops tokens); landed `1d0d876d3` with
    `52b2bf77a` + `5c6c1d67d`. Also `ac4f1a2b6` (redacted saves dropped inline provider secrets),
    `b6f72681d` (every linked host, internal ones included, was sent to Google's favicon service),
    `363cde411`, `793122797`, `ce4712d5b` (a push could serve a stale `index.html` via 304/etag),
    `8ef478eb0`, and `52e4b4429` redone by hand against our lock — `pnpm audit` 85 (1 critical, 54
    high) → 4 (the rest need major Expo bumps). **Toolchain, one commit because neither half is
    green alone (`2a26e8e76`):** Effect beta.103 → rc.115, TypeScript 6 → 7.0.2 (native-preview
    dropped, `tsc` replaces `tsgo` in every package script), `@effect/tsgo` 0.41, the
    effect/@effect-vitest patches moved to upstream's rc.115 versions, wire packages re-imported at
    `9ea9c3d5d`; ~330 owned files migrated mechanically (`Schema.TaggedErrorClass` → `TaggedError`
    ×616, capitalised `Config.*`, `Flag.*`, `ByteSize`, `NetAddress`), JSON Schema kept closed with
    `onExcessProperty: "error"` since rc.113 opens objects by default. Electron 41 → 44.4.2, Expo
    SDK 56 → 57 + RN 0.86. **Own bugs found by ported tooling:** upstream's Hermes lint rule
    (`37a8ab2b2`) caught 14 `toSorted`/`toReversed` calls in `zerops/**` client-runtime + the mobile
    keyboard dispatcher that would throw on mobile; the ported review-diff preview (`26894dda7`)
    dropped same-size edits written in the same second as the index copy. **Ports of note:**
    provider — thinking traces (`052c7ae53`, no SPI bump, Claude goldens unmoved because no recorded
    turn thinks), the rewind chain (`fd5553f1a` → `efccda9ac` → `eed974c12`; before it every Mate
    revert was refused), usage-limit/expired-login naming, `1abc717f0`+`95139254b` (Codex threads
    that would not resume), model manifest (`bc03c3640`, `bfef973d9`, `1f73a89fc`, `315b72371` —
    live for every Mate on merge); core — paragraph streaming (`c07575f57`+`1bbca0e78` as an
    environment-wide setting, the fork has no per-project settings), background clone with progress,
    request-shaped titles, Forgejo/Gitea source control (`6fd68f5c3`, source-control half),
    notifications/badges, composer shortcuts, OTLP protocol+headers; web — queue-while-working
    integrated with the fork's stash (`cc839c42b`), per-thread reading position, grouped thought
    rows (`22539f2a4` chain, no shimmer per R6), incremental markdown/highlighting, `03c6cd8ba`
    (copy over plain HTTP), `e62868393`; mobile — Expo 57, `36c48a6b7` (a transport-failed send
    dropped the message), the legendapp iOS scroll patch rebuilt, Material You. **Migrations:**
    upstream 044/049/052 → the fork's 049/050/051 (the fork's 044–048 are its own; registry keys on
    `id_name`, live DBs already ran 048); next free 052. **SPI stays 2.3**; `spi.md` §6 updated for
    the `cliproxyUsageLimits` removal (`0a89364f1`), compat row 3 added. **Rejected:** `b4620d595`
    (refuses every file restore with worktrees off), `3b75e607e` (never-expiring dev token),
    `a01b227d6`/`32e8b2584` (signed URLs for arbitrary absolute paths; a server-side GitHub media
    proxy), `b906ce2d7`/`5b7d72aad` (self-update continuation), `c7f23c466`/`8f90b380f`
    (single-executable installs — zcp owns the binary), Knip (`126ea5c3b`, `d2c3e2e5d`: 199 unused
    files on this tree), upstream's release pipeline/nightlies, Macroscope+CodeRabbit bot config
    (`.macroscope` is a stale upstream copy; no bot reviews this fork), upstream user guides (ours
    are the Mate's). **Skipped by moving the SHA:** deleted-feature commits (upstream's pullRequest
    service ×24, preview browser + MCP + devices, Tailscale, T3 cloud reach/Clerk, local spawn,
    upstream's `ssh` package, worktree setup ×11, marketing), Windows-only fixes. **Deferred with a reason,
    not skipped:** upstream UI on surfaces the fork redesigned — project icons, sidebar drag, inline
    file previews (`4fed6cfb3`), the Tiptap composer (`d359e94ca`), the Android Material redesign
    (`e106fe95c` + 12 dependents), Android push (`6c583620f`, needs the S5 relay + Firebase), and
    the open-source license notices screen (`4a4c6dd2a`, with `f8500f112`) — it is mobile's settings
    and mobile was a stub (since deleted, `fork.md` §4), so the fork's attributions stay in
    `apps/web/THIRD_PARTY_NOTICES.md`; its web follow-up `e47a11e1e` needs nothing, the fork's follow-up control is
    already the `Select` it moved to and there is no license control here to align.
  - _Open security candidates:_ none
- `7a12aff471ffe2b22b9fee495b04b32c43f45a37` (`upstream/main`, 2026-09-25)
  - _Date:_ 2026-09-25
  - _Decisions:_ **Owner instruction: adopt as much as possible, but only what makes sense given how
    Zerops works.** 272 upstream commits since row 4. 63 set aside mechanically — deleted features
    (devices ×12, preview browser + its MCP ×4, T3 Connect/tunnels ×2, 30 that touch only files the
    fork deleted), Windows-only ×2, upstream CI/release/bot config ×12, marketing, and `f25a8e4b7`
    already ported — and the other 208 given a verdict in four zone slices run as parallel worktrees
    (provider, core, web, mobile): **157 `port:` + 1 `import:`** landed, with three fixes where
    slices met (a migration test on a removed helper, three vendor colours for the theme ledger, a
    sidebar export the merge dropped). **The hard fork stays hard:** no upstream remote; each commit
    was built as a patch in a scratch clone and 3-way applied with only its preimage blobs written
    (`fork.md` §6); `imported-lock --write` cannot resolve upstream refs here, so the lock was
    written from the scratch clone's tree OIDs and verified with `--check`. **Codex:** `d5d48742c`
    "requires Codex 0.156" only in its manifest range — the regenerated protocol was measured
    against the image's codex-cli 0.155.1 (the only removal is `thread/rollback`; real 0.155.1
    messages decode), so the wire packages import at `7a12aff47` and the manifest floor is
    `>=0.155.1`; Claude's floor is 2.1.278, what the image ships (upstream 2.1.280).
    **Security/robustness:** `c03b24026` (fetch failures diagnosed without remote output — the
    fork's remote git paths already kept fixed text), `6d68677ff` (secrets restored when settings
    persistence fails), `80d9c181d` (legacy message-sent events without `turnId` no longer stop
    startup; upstream's `context` field stays out), `d06f0ff10` (SQLite prepare retry, hand-ported
    to `apps/server/src/persistence/NodeSqliteClient.ts`), `e4eb9977f`, `869347bc2`, `b2b43bef7`
    (upstream's review-diff race fix replaces the fork's row-4 one). **Ports of note:** provider —
    compatibility advisories from the fork's own manifest on `zeropsio/mate` (`t3CodeRange` means
    Mate versions; no pinned-install button, the image owns the CLIs), Claude banked resets
    (api.anthropic.com only), shared provider sign-in flows (they serve Antigravity; the Zerops
    agent sign-in is untouched), usage history for Cursor/OpenCode/Antigravity (`e5a46d6c5`; the
    Keychain path left out — the server never runs on macOS; new SPI capability
    `driverHomes.antigravityProfileDirectory`; usage contract 5 → 6, still merging from 4), Grok
    joins the existing one-click CLI updates, Codex runtime instructions through `additionalContext`
    (0.155.1 supports it); SPI stays 2.3, compat row 4 added. Core — per-thread auto-settle
    (**upstream 054 → fork migration 052**; next free 053), undo for settle/snooze/archive/unpin,
    `mod+[`/`mod+]` history and `mod+u` usage, OTLP logs + kill switch + malformed-attributes
    tolerance, desktop OTLP + compile cache + background sync of running threads, worktree submodule
    mode environment-wide (`worktreeSubmodules`), GPT-6 Luna text generation, relay delegated thread
    ids. Web — upstream's ui-kit pass (component variants/sizes and the call sites that restyled
    them) with its guards as rules R9–R11 (`design-system.md`): `t3code/no-restyle` over
    @shadcn/lint, `no-unknown-classes` + `require-static-classes`, `no-arbitrary-values`, each an
    error with an F6 baseline (329 / 3 / 4 / 265 entries; 75 restyles and 141 arbitrary values are
    Zerops); theme tokens at call sites (34 R3 entries retired); vite-plus 0.3.0 → 0.3.3; a one-line
    shell block in a reply runs in the thread terminal on click (closed fence, one line, no control
    characters, not while streaming). Mobile — native patches rebuilt for expo-modules-core 57.0.18
    and expo-notifications 57.0.19 (stock 57.0.19 still drops notification taps), platform
    header/menu splits, Home on the recycling list, render-error recovery. **Integration with the
    fork's own work in flight:** the 12 usage commits that landed meanwhile (usage by person,
    project and Mate) keep their scope filter and per-environment totals beside the new readers.
    **Rejected/skipped:**
    `dcdf5e6a0` (single-executable ESM scan), `742173a13` (per-project settings resolver — the
    fork's `t3.json` default already has its precedence), upstream pull-request-service commits ×6,
    `d4a33457c`/`a107f8a07` (the desktop's own backend and relay discovery), `68fb7f4b8` (upstream's
    environment/provider updaters — `zerops.mate.update` and image-owned CLIs), `7a326c244` (dev
    client on upstream's EAS project), app version bumps, `6cc7f7006`/`c0912debc`,
    `da6a85b13`/`7c2702d68` (no panel-animation setting), `b3de243d5` (Windows setup action),
    `b9199617d` (Tailwind 4.3.0 emits one block per class — take it with `1f7a3c11c` in any 4.3.3+
    bump), `82cd1d1aa` (model favourites the fork never took), `11e91f126`/`9c524d577` (store
    screenshot capture, deleted in the fork). **Deferred with a reason:**
    `9a609a4e4` (the undo notice moves into the sidebar, the fork's redesigned surface — the toast
    stays), `dca84efb5`/`9030a60ea`/`266d70cc4` (Tiptap composer), `0f1b572b9` (mobile theme on the
    Material redesign), the Material-redesign dependents (`dec073228`, `7230f6b1b`, `4fb9dfc8b`'s
    ScreenHeader with `989bde889`/`54bbed660`/`7ee60f4bc`/`aba1c6352`/`88b9226d2`, `21be723ad`),
    `1c1270663` (project icons).
    **Partial:** `568c9bc4d` (Effect language-service suggestions: 94 files take the rewrite, 48
    hunks on fork-diverged code keep the fork's version; `schemaNumber` off as upstream). **Open for
    the owner:** the in-app CLI updaters still exist although the image owns the CLIs (decided 2026-12-15: the
    image only gives a Mate its first CLIs; the release names Claude's and Codex's versions and the
    server installs them, `apps/server/src/spi/agentCliRelease.ts`);
    a visual pass over the ui-kit
    changes (disabled controls at 64 % opacity, provider badges 7 → 10 px, right-panel count 9 → 10
    px) was not done. **Decided after the row (2026-09-26):** "T3 Code" leaves agent instructions
    and messages (`fork.md` §4.1, guarded by `t3code/no-old-product-name`).
  - _Open security candidates:_ none
- `10f39eb9ac80c9a4b7f5097575dd2addc3b6f631` (nightly `v0.0.46-nightly.20261007.2761`, 2026-10-07)
  - _Date:_ 2026-10-07
  - _Decisions:_ 500 upstream commits since row 5, every one given a verdict in eight triage slices
    (take 106, adapt 74, blocked 84, deleted 108, irrelevant 61, superseded 35, idea 22, skip 9,
    security 1); five port lanes landed **90 `port:` + 1 `import:` + 16 fork fixes**, merged in
    one branch with three integration fixes. **Declined: upstream's V2 orchestrator** (`de3439142`
    deletes V1 and the V1 adapters behind a protocol-2 wire cut): Mate is building its own engine,
    so the fork stays on V1, and V2-only driver fixes arrive as hand translations into the V1
    adapters. Effect stays at `4.0.0-rc.115` (4.0.1 waits for a codemod over the tree). **Now
    lane (1 port + 6 fixes):** upstream's PostHog telemetry is deleted outright (on by default,
    keyed by a hash of the agent account id; the service, its heartbeat, the ws client properties
    and all 13 provider call sites go, with `product-analytics.md`); **security:** workspace HTML
    is served under `Content-Security-Policy: sandbox …`, and git can no longer read a ref or a
    remote as an option — `e65063ccf` (`--` before a clone URL), `--end-of-options` on fetch,
    branch and worktree add (not on checkout: git before 2.43.1 mis-parses it), a dash-led name
    refused before git runs, and `GitRefName` on the switch/create/worktree/review contracts.
    **Provider lane (19 ports + import + 2 fixes):** wire packages re-imported at `422248515`
    (not the range end — at the target effect-acp is rewritten for V2 and Effect 4.0.1); Claude
    in long conversations, ws defects no longer fatal, an interim guard so a dying ACP
    session-update handler can't silence the agent, process lifecycle (shutdown leaves settled
    session rows alone, the reaper asks only for live bindings), Grok crash wording, Antigravity
    1.3.0 (manifest stays `=1.1.1` until a live turn), OpenCode `>=2.0.0` and Grok `<1.0.13`
    marked broken. **Server lane (33 ports + 2 fixes):** observability (subprocess span names,
    SIGUSR2 heap snapshot, event-loop stalls, fewer empty spans, a failing trace disk no longer
    stalls), SQLite (WAL shrinks back, `BEGIN IMMEDIATE`), git (fewer processes on idle polls,
    `GIT_OPTIONAL_LOCKS=0`, no failed repacks, a named failure `reason` decoded forward-compatibly),
    pricing and usage, editors; repository identity keeps main's cache lifetimes. **Runtime lane
    (16 ports + 3 fixes):** the connection ladder (2 s doubling to 30 s, jittered; an explicit
    retry probes before replacing; a credential rotation still replaces the socket), RPC
    resubscribe back-off, forward-compatible V1 thread and shell streams (an unknown event is
    skipped and its sequence passed), markdown file links keep their prose label, settings writes
    follow symlinks. **Web lane (21 ports + 3 fixes):** badges and type scale, a11y landmarks,
    usage shares follow the metric, model picker, tooltips close on a person's scroll (not on a
    box following its end), titlebar zoom, monospace fonts, pictures off the main thread, bare
    `<a>` in replies; a project-script binding needs a modifier. **Integration:** the telemetry
    deletion wins over the provider lane's analytics rename; the git option guard and the
    failure-reason classifier sit side by side. **Not taken, with the lanes' reasons:** the mobile
    halves of the file-link label and the usage share, preview mute/Woke/project order,
    `3a7058da5` (its runtime half is V2) and `295d7cba0` (the fork's queue and stash diverged) wait
    for their own change. **Open for the owner:** one live Antigravity 1.3.0 turn, a live
    decode of Codex 0.155.1 against the new import, `git --version` ≥ 2.24 in the zcp image, and
    the `/ws` URL still carries the client-device parameters only the session list reads.
  - _6b (2026-10-07):_ the same range's adapt verdicts, three lanes plus a dev-server fix.
    **Clients (15 ports + 2 fixes):** mobile Home rows lighter and drawn further ahead, running
    threads open at the latest message, the folded-screen composer, nitro-markdown autolinks
    (ports, single-label hosts, a trailing `_`/`~`), dictation behind an edge pill with a lazy
    recorder and a steady timer, a rejected follow-up says why above its thread's composer
    (a rejected new task keeps the connection-wide error: no creation-outcome card here), By model
    follows the metric on mobile; desktop Linux URL handler icon (not the pre-ready portal, which
    needs upstream's window capture) and the AppImage static runtime; the release's catalog
    overrides; a cloned project's favicon, server half only (the refetch waits for the entity
    store). The mobile client still opened on its browser placeholder, so the voice provider and pill
    have no mount yet; a source test makes whatever mounts the Stack wrap it. **Server (17 ports +
    2 fixes):** Codex Fast/Ultrafast pricing, oversized transcript records streamed (new server
    dependencies `stream-json` + `stream-chain`, bundled), commit-message staging kept, home-relative
    media paths, triage names the `zerops@mate` journal, worktree submodules, DPoP replay markers
    pruned, atomic cache writes, Antigravity reads an unsupported file by path, usage version
    mismatches named per Mate, a subagent's own model, Claude commands per workspace (retry backing
    off 10 s → 5 min), "Restart the coding agent" in ⌘K (only while the agent is idle), two lint
    rules. **Conv (3 ports + 10 V1 re-implementations of V2 fixes + 4 fixes):** queued messages
    leave while their conversation is not open (a root sender, one in-flight record per thread,
    Stop per thread), skill calls name the skill, MCP calls carry their tool's own title and server
    (SPI 2.7) and a cancelled call ends `stopped` (SPI 2.8), a model change that would end
    background work is refused with its reason, an archived Codex session resumes, a local branch
    named `t3code`, settling closes idle shells, passive rows stop retaining pollers (the web row
    flags wait for the entity store's key), stale action shortcuts, file preview read errors,
    composer suggestions for screen readers. **Dev fix:** the dev server loads jsonc-parser by name
    again; only the bundle aliases its ES build. **Sweep (3 ports, hand-ported):** a link to the
    project root opens the Files explorer; the `mate` CLI refuses an accidental launch (a bare word
    that is no directory, `mate`/`mate start` over a live server; `serve`, zcp's supervised launch,
    has no preflight) and gains `mate help`; `mate trace summary` (200,224 spans of a 100 MB trace
    set in 724 ms). Skipped with measurements: `fffe6e6c8` (⌘K at 20–100 rows re-renders in
    3.5–8.4 ms; virtualizing pays only near 1,000 rows), `f21d6da51` (the fork's diff arrives as
    one patch, so per-patch header re-renders never happen), `3a7058da5` (draft and thread are
    separate routes here, so `ChatView` remounts whatever the effect's deps). **Integration:** main's usage-coverage rewrite
    keeps its layout and shows the contract-mismatch lines; both queue senders record a send in
    the account's turn receipts through one helper. **Declined:** the two OTEL ports (`fd996d15e`,
    `74ee5153e`) — Zerops project variables reach the zcp service, so a person's
    `OTEL_EXPORTER_OTLP_ENDPOINT` for their own apps would make the Mate export to their collector;
    a Mate-specific variable if ever wanted. The Codex API-key warning fixes (`bf7121d7a`,
    `a8927712f`) — their code is the deleted telemetry. Legacy-sidebar items — that tree renders
    only for environments that are not Zerops. The visible adoptions (mermaid, shell
    highlighting, usage anatomy) wait for the owner.
  - _Open security candidates:_ `rev-parse --verify <rev>` sites take no `--end-of-options` (git
    learned it there in 2.30); `28ce9d1c1`'s split of `settings:write`/`providers:manage` out of
    `orchestration:operate`; undici 6.28.1 unaudited (`pnpm audit`); upstream's mermaid SVG
    hardening if `5e35272fd` is ever ported
- `e2a781477afd2aea1741f720afa9067294e7a1b7` (`upstream/main`, 2026-11-11)
  - _Date:_ 2026-11-11
  - _Decisions:_ 5,145 upstream commits since row 6 (upstream v0.1.0–v0.1.9: V2 stable, providers
    moved into upstream's `provider-*` packages, source-control and secret-provider packages). Triage by zone
    scouts kept only fixes on code the fork still runs; four lanes landed **72 `port:` +
    1 `import:` + 12 fork fixes**.
    - **Security and dependencies.**
      - The undici 8 catalog pin is now 8.12.4 with an override. The old version had four high
        advisories, including TLS validation.
      - dompurify is now 3.4.17 and stream-json 3.7.0, and audit-flagged transitive packages were
        re-resolved within their ranges. `pnpm audit --prod` went from 36 high and 4 critical to
        5 high and 0 critical; all five left are desktop/mobile major bumps.
      - Socket tickets and signed asset/upload tokens are redacted from span URL attributes and
        span events. Spans are kept; upstream's `UrlParams.CurrentRedactedNames` is not in
        Effect 4.0.1.
      - Antigravity's ACP file read/write canonicalizes the deepest existing ancestor and refuses
        dangling links.
      - ACP stderr redacts `sk-` keys that contain `_`.
    - **Server.**
      - SQLite: `synchronous = NORMAL` and `temp_store = MEMORY`.
      - `forceKillAfter` on helpers.
      - A per-repository lock serializes git's shared-config writes. It covers only the config
        writes, never a checkout, clone or push.
      - Settings refuse to write over an undecodable `settings.json`, and what it said last holds until it is repaired, the Mate moves to another organization, or HQ takes back or replaces a key held in it.
      - Config and keybinding subscriptions no longer miss changes made during the snapshot.
      - Git status runs in parallel.
      - The review diff stops indexing untracked files at 5,000.
      - A 503 before the HTTP handler attaches.
      - Workspace short reads.
      - Keybindings keep entries the build cannot decode.
      - `packages/shared`: cliArgs, Net, truncate, semver, symlink hops, JSONC, login-shell probe
        timeouts.
    - **Terminal.**
      - Server: an idle terminal stops polling `ps`, terminal streams get an 8 MiB byte budget
        with a fresh-snapshot resync, history writes batch at 250 ms, and history keeps output
        after cut escape sequences and C1.
      - Client: output no longer re-renders the drawer; paste fires once; mode-2026 synchronized
        updates; the theme's ANSI palette; powerline glyphs; selection survives redraws; refit
        after a reconnect; Option-layer, touch-scroll and Android Backspace input.
    - **Providers.**
      - `effect-codex-app-server` is re-imported at this SHA. `imported.lock` can keep one
        transform record per package.
      - Codex: shadow-home locks, per-instance `CODEX_HOME`, 20 s probes.
      - Claude: plugin and `--add-dir` skills, skill dispatch, the child environment scrub, a
        logged-out CLI reported as unauthenticated, `managed-mcp.json`.
      - Grok probes run without the autoupdater.
      - The Antigravity IPv6 message.
      - Manifest: Haiku 5.5 and Ultracode; the bare aliases moved to 5.5. Floors are unchanged.
    - **Web.**
      - The timeline row key is bucketed by length, ending the nested-update loop.
      - Settings readers select their own fields.
      - Corrupt stored settings no longer block writes.
      - Stale `@` suggestions are refused.
      - Popover exit and dialog content retention.
      - IME guards.
      - A bounded cache of rendered markdown.
      - The tool-row keyboard guard.
      - Question auto-advance is cancelled on navigation.
      - The run shimmer is stepped (`steps(30)`).
  - _Declined:_
    - **Upstream migrations.**
    - **The V2 orchestrator and its features** (queue, `delegate_task`, forks, side chats, thread
      links, the agent MCP).
    - **Source-control forges and 1Password secret providers.** HQ owns git hosting.
    - **Mobile/desktop features.**
    - **Upstream's drain on a terminal history flush.** The fork settles only the work queued
      before a clear or close (`settleKey`). At the new 250 ms debounce, a drain lets a busy shell
      hold Clear and the thread lock forever.
    - **Resource-monitor sidecar polling.** The release does not build the sidecar.
  - _7b (2026-11-11):_ the owner allowed breaking changes while Mate is not in production, so the
    two things row 7 held back landed the same day, with the review leftovers.
    - **`effect-acp` re-imported at this SHA** (ACP schema v2 with its v1/v2 compat client).
      - Both wire packages are now upstream's trees byte for byte, and `imported.lock` carries no
        transform.
      - Cursor, Grok and Antigravity run on the compat client. It offers version 2 and takes the
        v1 path unless the answer has v2's shape. Antigravity answers 2 in the v1 shape, so the
        install check accepts 1 or 2.
      - A v2 session reads its model and modes from config options; Grok sets its model through
        the config-option request there.
      - A prompt answer without a stop reason fails the turn, as does an idle agent's error.
      - Cancelled tool calls end as failed; cancelled plan steps are dropped.
      - The mock agent stays a v1 agent, because the CLIs it stands in for speak v1. Its
        Antigravity profile answers 2 as the real one does.
    - **Toolchain at upstream's versions.** Effect and every `@effect/*` at 4.1.2, typecheck
      through `effect-tsgo tsrs` (`@effect/tsgo` 0.67.1), Vite+ 1.4 with vitest 5.0.5.
      - `effect/Crypto` became `SecureRandom` and `Digest`, with a crypto layer beside every
        platform layer.
      - The effect patch shrank to the socket pinger: `pingTimeoutPaused` restarts the silence
        window after a hidden page or a late tick, and an open counts as the first sign of
        life, so a silent Mate always gets three pings (17.5 s between the third and fourth).
      - The Effect 4.0.1 codemod is deleted.
    - **Hygiene.**
      - The desktop bootstrap envelope is deleted whole (the grant, `--bootstrap-fd`,
        `T3CODE_BOOTSTRAP_FD`, its contract).
      - The server's HTTP log lines redact signed URL tokens, and a client hang-up logs as 499.
      - A bare Claude alias resolves to the newest model the installed CLI can run. A failed
        probe keeps the last known version.
      - Electron 44.10.1.
  - _Open for the owner:_
    - The Claude `>=2.1.301` and Codex `>=0.159.0` floors. The CLIs come from the platform's
      `zcp@1` image, whose versions no repository states: a floor moves only on a measured image
      version. Claude, Codex and OpenCode move forward to the `recommendedVersion` the model
      manifest names, installed at each server start on a Mate whose CLI is older
      (`apps/server/src/spi/agentCliRelease.ts`).
    - Kiro as an ACP provider.
    - A scheduled message from a person or HQ, through the engine's existing wakes.
    - The React Compiler migration.
    - The screen-reader activity announcer.
  - _Open security candidates:_
    - Antigravity's check-then-write race, which is inherent while the agent has a shell anyway.
- `c3a330d8342f0825293b56c0fd22b20c6ef3206c` (`upstream/main`, 2026-11-22)
  - _Date:_ 2026-11-22
  - _Decisions:_ 2,925 upstream commits since row 7 (upstream v0.1.10–v0.1.12 nightlies); 1,246
    touch only files the fork no longer has. The owner: "do everything that's worth doing, just
    confirm it makes sense", and on V2: staying off it means "we do things that are only worth and
    have chance to improve upon them". Six lanes confirmed each candidate against fork code first.
    - **Wire packages.** Both re-imported byte for byte at this SHA, no transform, on Effect 4.1.2
      unchanged. They carry an ACP cancel that waited for nothing, blank-line and queue-bound
      framing fixes, and Codex hook events newer than the pin no longer failing decode. Antigravity's
      cancel now waits until its prompt is queued.
    - **Toolchain.** Effect 4.1.5: a stalled stream consumer no longer blocks responses and pings,
      socket write failures are typed. The fork's Effect patch carries over unchanged in meaning.
    - **Terminal.**
      - Scrollback is a 10 MB byte budget: the pinned libghostty-vt reads `max_scrollback` as bytes,
        so the old 10,000 kept about 1,150 rows (now about 9,400 at 80 columns).
      - libghostty-vt 9f62873b → 3ff6d08f, additive only (exports and layouts compared); it answers
        OSC 10/11 with the theme colours. Only one viewer per terminal answers PTY queries (a
        per-socket viewer id and an optional `reply` flag on writes).
      - Every stop sends SIGHUP before SIGTERM, so a closed terminal takes its background jobs with
        it; shutdown waits for pending kills; a shell start error reaches later viewers.
      - Pastes over 64K are split on the client behind an ordered input queue, so older servers
        take them too.
      - Renderer, input and link fixes (cursor at fractional ratios, wide glyphs, powerline, hidden
        text and decorations under the cursor, non-Latin copy/paste keys, keypad, focus reports,
        `git@` remotes, OSC 8 `file://` without the container hostname, linear bracket trimming).
    - **Client runtime.** Engine calls time out at 60 s, then ask the Mate for the stored receipt
      before calling a send failed. A defect while applying a frame, a subscription chunk that
      fails to decode, a failed attempt, loop or listener in the connection supervisor: each now
      retries on a backoff instead of leaving a blank or dead link. Reconnect works while the browser wrongly
      reports offline; a slow foreground probe no longer tears down a live socket.
    - **Providers.** Codex usage answers within the probe budget, skills scans share one
      app-server, text generation runs without the user's hooks, plugins and apps; Fable 5.2 offers
      Fast Mode; a Claude 413 fails the turn in
      plain words.
    - **Server.** A non-UTF-8 file opens as binary instead of being corrupted on save, and a BOM
      survives; background status fetches write into a private object directory, so a killed fetch
      leaves no `tmp_pack_*`; status snapshots capped at 256 paths with one shared follow-up
      refresh; push reads branch and divergence only; asset symlinks must resolve to a previewable
      type; an empty persisted secret is regenerated (an empty HMAC key signs forgeable tokens);
      whole-word search and recovery after a slow first scan.
    - **Web.** Copy-as-Markdown keeps inline-code spaces, mailto labels and list numbering; window
      refocus keeps a selection; digit keys stay with the focused dialog; the suggestion menu fits
      short windows; Shift-wheel on a table keeps timeline follow; selected rows stay drawn while
      scrolling; Enter waits for pictures to prepare; a settings write in one tab no longer reverts
      another's; no second Markdown render at stream end; file tabs keep their scroll; sent line
      comments no longer return to the prompt; a copy button on file previews.
  - _Declined:_
    - **The engine candidates** (restart retry, unaccepted prompts, goal pauses, Stop and steer
      cards, cross-thread locks, long-thread reads): the V1 engine already handles each, or lacks
      the feature.
    - **Settings switches** (terminal close confirmation): Mate decides for people.
    - **Ghostty drain on clear and per-line output batching**: row 7's decision stands; Linux reads
      arrive batched already.
    - **fff 0.11**: no freeze measured on 0.9.4 (40k files, a 300 MB growing file, 21 ms worst lag).
    - **Grok refresh skip**: our check also reads Grok's usage, so skipping it would freeze the
      meter.
    - **Codex probe SSH guard**: a container has no SSH agent.
    - **OpenCode cached models on a warning probe**: our OpenCode warns only when no provider is
      connected, so keeping the list would show a disconnected provider's models forever.
  - _Open for the owner:_
    - An unread Claude steer at Stop still reads "steered"; the fix needs Claude Agent SDK
      ≥ 0.3.321 (the fork is on 0.3.276).
    - The background status fetch stops at 5 s, so a large remote update is never fetched in the
      background (upstream detaches it with a 5-minute limit).
    - Content search during a first scan over 15 s answers "still scanning" and the client does not
      retry by itself.
    - Unassigning a default shortcut and searching actions when adding one.
    - Ideas from upstream's V2, to take in Mate's own shape when worth it: a turn that returns a
      schema-checked result (HQ or zcp asking a Mate for a verdict), usage-limit pace, editing an
      earlier message by rewinding the agent, agents reading failing build logs (zcp's side).
    - Row 7's list still stands: CLI floors, Kiro, a scheduled message, the React Compiler, the
      screen-reader announcer.
  - _Open security candidates:_
    - Row 7's two still stand.
- `4480110b5758633c2d736cccca4bec050bc4a3d3` (`upstream/main`, 2026-12-13)
  - _Date:_ 2026-12-13
  - _Decisions:_ 5,942 upstream commits since row 8 (upstream v0.1.12–v0.1.17 nightlies); about
    2,600 touch files the fork still has. The owner: "make sure nothing is done blindly and it's
    thoroughly thought through". Seven scouts triaged against fork code, six lanes re-confirmed
    each defect before porting, and an independent reviewer read every lane before it landed.
    - **Wire packages.** Both re-imported byte for byte at this SHA on Effect 4.1.5 unchanged.
      They carry Codex skipping stray non-JSON-RPC stdout lines, Vertex AI (`gcp`) accounts, an
      ACP agent's real exit and stderr when it dies, and ACP v1 bindings at schema 1.35.
      `imported.lock` records no transform any more; the packages' own tests and unimported
      sources are checked upstream, not here.
    - **Security.**
      - The crew's ACP gate judges a call that names an MCP tool in its input also by the command,
        files or address it carries (a fork defect found during triage).
      - HttpApi request bodies stop at 1 MiB.
      - A project favicon must resolve to an image when issued and when served.
      - A repository identity carries no login or query from its git remote.
      - An unfinished terminal escape sequence no longer costs quadratic CPU on the Mate.
      - Approval cards name hidden characters (bidi overrides, zero-width, CR) and keep the end
        of a long command on the card; the projects overview shows the command beside Approve.
    - **Providers.** A provider update runs in the server's scope, so closing the tab no longer
      kills an installer, with one lock for all clients and the 5-minute bound kept. Renaming or
      recolouring an agent keeps its sessions. Partitioned Codex model caches stay private to a
      shadow login. ACP `initialize`/`session/new` give up after 90 s and the child is killed
      after 5 s. Antigravity: a failed command is failed, an undecodable text attachment goes by
      path, relative paths resolve against the session folder, frontmatter with `: ` is read.
    - **Server.** Workspace reads run in two lanes with a 10 s limit and open files non-blocking,
      so a stalled sshfs mount cannot pin Node's pool. Git stops at the review cap. Each Git status
      subscriber keeps a bounded backlog with revisions.
    - **Terminal.** History is 512 KiB on both sides; persist writes run per terminal so close
      and clear wait only for their own; no trace span per chunk; quiet running commands polled
      every 5 s; colour setters kept; closed histories cannot be recreated by late output. Browser
      keys: OS remaps, layout switches, alternate-screen arrows, copy chords, macOS Control-click,
      the scrollbar wheel, pane activation. URLs end where they end. A path clicked in a Mate's
      terminal opens in the Files tab by the chat links' rule, with `.` and `..` collapsed.
    - **Web.** A failed autosave is retried on close only while its draft is current. Provider
      environment variables save again. Diff comments send one `@@` header per run. Search lists
      keep their results while the container answers. Dotfile searches keep the dot. Copy as
      Markdown keeps line breaks and partial tables. Escape and IME guards. Keybinding Reset,
      conflicts and labels. The picked model holds for runtime-catalog agents. The stash's keys
      act once. Cmd+S stashes only from the composer. Focus inside shadow roots counts as editing.
      An office app's paste is text. Money after a currency sign is prose for the menu, the chips
      and Codex.
  - _Declined:_
    - **Symlinks outside the workspace in Files** (`641d082b11`): the fork's read boundary keeps
      the container's provider credentials out of reach.
    - **An empty PATH entry meaning the current folder** (`2a7980308e`).
    - **Direct-route 2 GiB uploads** (`8b316f9f3c`): the direct-peer test means nothing behind
      Zerops' balancer.
    - **Upstream's `ws` override**: it pins a version with a published advisory.
    - **Minified server bundle** (`ca82379a01`): minifying breaks the desktop build's inlined-package
      scan, blinds the pack's import check and loses readable stack positions; the ASCII-only
      variant's measured RSS gain was within noise.
    - **Antigravity's unscanned-folder mark** (`73c48a4341`): nothing in the fork rescans a
      pending folder, so the mark would stay forever.
    - **`update_steps` as a plan** (`e6b4825800`): the engine keeps no plan steps.
    - **Browser trace upload pauses** (`c67f103eae`): the Mate records browser spans into its own
      trace file even without a target.
    - **A BOM-safe lenient JSON parser** (`211e93f91d`): every reader goes through
      `readFileString`, which strips it.
    - **Full-width comma menu triggers**: nothing downstream reads a mention after `，`.
  - _Taken after the first landing, same range:_
    - Effect 4.2.1 and `@effect/tsgo` 0.77.1. The fork's Effect patch keeps its three fixes, and
      the SQLite connection reports `isTransaction`, so a transaction SQLite ends by itself fails
      as a store error instead of dying.
    - libghostty-vt 1.0.2 (`6d49f5ec95`): upstream's wasm, headers and Android libraries byte for
      byte, with the ABI migration of `core.ts` and `runtime.ts`.
    - A Codex reply abandoned on reconnect is withdrawn once a later final answer completes a
      completed turn (`f0471c8639`), through a `withdrawn` item status that closes the note empty.
    - A fresh Antigravity session waits, at most 10 s, for its profile MCP servers before the first
      prompt (`05d9838e9d`); agy 1.5.30 carries the log flag and state endpoint this reads.
    - A schedule's brief starts with a cheap check and ends with "Nothing to do." when it finds
      none.
  - _Declined after the first landing:_
    - **A check run before a scheduled chore** (`1e37ea4d89`): schedules run at most daily, so it
      would save cents per empty run at the cost of a new task state in HQ and a path that runs
      commands without an agent.
    - **Compaction prepared in the background** (`62de746ee0`): the engine already compacts as
      the turn ends, and upstream's swap splices Claude Code's undocumented transcript.
    - **Releasing idle agents after two minutes** (`1d61429c02`): a person's conversation would
      pay a session reopen on most replies, and no Mate has shown memory pressure that would
      justify it for crewmates.
  - _Open for the owner:_
    - HQ's Board could fold a scheduled occurrence that ended with no change into its schedule's
      row instead of a Done card.
  - _Open security candidates:_
    - Row 7's two still stand.
- `898f531da35d6beb11027a853cb470a0b2cacf1b` (`upstream/main`, 2026-12-19)
  - _Date:_ 2026-12-19
  - _Decisions:_ 2,389 upstream commits since row 9; 1,009 touch files the fork still has. The owner:
    "do it all, pick your picks, but we need to do everything clean and safely, not blindly port".
    Seven scouts triaged against fork code; nine lanes re-confirmed each defect before porting; an
    independent reviewer read every lane before it landed.
    - **Wire packages.** Both re-imported byte for byte at this SHA; no consumer change. Their
      schema modules load lazily.
    - **Claude.** A message steered into a run is read while a long Bash or helper call runs: the
      call moves to the background when the task registers and an unread steer of this turn waits
      (41 s → 3.5 s measured), and Stop still ends it. After a safety fallback the conversation
      shows the model actually running for the rest of that turn; the person's pick stays as
      chosen. Editing only an agent's custom models keeps its running sessions.
    - **Engine.** Archive is the engine's rule: refused with "The agent is still working: stop it
      first." while a run works, and an archived conversation holds its queue until restored, as
      every reader of the queue agrees. A crew save that drops a working crewmate is refused whole.
      The dead conversation rollback chain and the V1 command receipts table are deleted.
    - **Antigravity and usage.** agy ≥ 1.5.26 loads the thread's own MCP tools up front; messages
      over 30 MiB of pictures send the rest by path; the first prompt's MCP wait polls early.
      OpenCode Go usage failures say why. A run's end reads a usage hub at most every 5 minutes.
      Skill names compare and search composed or decomposed alike. Antigravity's settings hold no
      custom models: agy refuses any id its account does not list.
    - **Server.** Workspace search spends less CPU; whole-word search finds `user.id`; content
      search finds accented text in either case. Git discovery and remote reads wait for an SSH
      slot instead of failing at 5 s, and two reads save an SSH round trip each. The Git tab reads
      `-z`: non-ASCII names, renames and spaces are named as written. A file vanishing mid-read no
      longer fails the diff preview. SvelteKit favicons. The unused folder listing is deleted.
      Download names keep literal `%XX`; terminals open in folders with edge spaces;
      `keybindings.json` keeps hand-written fields; event-loop stalls across a sample boundary are
      recorded; Claude WebSocket MCP servers stay WebSocket; adding, removing or turning off an MCP
      server never touches one Mate can't show.
    - **Terminal.** The fork's own link recognizer, fixed instead of re-synced: scoped and pnpm
      folders, `[slug]` and `(group)` segments, Unicode names, `file://`, PHP, Python, Ruby, grep
      and webpack positions; routes, other schemes and globs link nothing; one linear pass per line
      (a 60,000-character line went from seconds to milliseconds). Mouse side buttons, local
      Shift-drags, wrap gaps, Windows Ctrl+V, Ctrl+Alt+C, Firefox middle-click, one wheel write; a
      pending paste cancels on interrupt, blur or hide and no longer opens the browser's Paste
      prompt. Rendering: CRLF paste, non-BMP keys, synchronized frames, box and block characters
      meet across cells, fewer allocations, fewer re-renders.
    - **Web chat.** micromark's label-end and footnote patches (40,000 `]` took 10 s on the main
      thread). Alerts, minimap keyboard and wheel, question focus, picker and copy names, a picture
      not yet copied, triple-click, CSV alt text, script digits, favicons, title graphemes, a raw
      checkbox no longer ticks a task, a copied message keeps its pictures.
    - **Web.** Clipboard fallback, truncated copies without line breaks, file-name highlights, a
      file the Mate says is gone or binary drops its old contents and a draft never writes over it,
      Markdown tabs stay rendered, search shows it is running, Escape steps back in palette
      submenus, an agent being checked reads as being checked everywhere, two tabs keep each other's
      read marks, the slow-request toast is deleted, long error toasts expand, phone-width context
      menus, dialogs return focus to their opener (a menu's trigger for one opened from a menu),
      the Changes diff follows a Files-tab save, AltGr letters fire no bare shortcut, durations
      round into the next unit.
  - _Declined:_
    - **Upstream's terminal link recognizer re-sync** (89 commits): the fork's recognizer, fixed,
      keeps Mate's routing and is linear.
    - **Document-to-text attachments**: a worker and three dependencies for documents an agent
      reads in its container itself.
    - **Mac Usage shortcuts** (`df7d04718b`): every Mate already wrote `keybindings.json`, so the
      default reaches none, and Reset to default on a Mac would drop them.
    - **Antigravity child tool ids** (`6e0367dc04`): no evidence agy 1.5.30 sends them.
    - **The provider drain on a custom-model edit** and `5e97878ab4`: V1 routing would resume
      sessions twice; the edit now keeps the instance instead.
    - **Terminal allocation perf** (`58f5876e4a`, `8bdd7edba0`, `c210c26b0f`, `6df99f5224`): no
      measurable gain on the fork's renderer.
    - **Git hooks path** (`2640f12349`): `ZeropsGitSpawner` does not remap `hooksPath`.
  - _Open for the owner:_
    - A Files-tab save refused before it left is recorded as uncertain, so the duplicate guard
      blocks its retry when the Mate returns; the fix is a data-layer `operation-unsent` outcome.
    - Ideas to take in Mate's own shape once their logic is agreed: a pasted key offered to the
      vault instead of the agent, find in a conversation, masking while screen sharing, `BROWSER`
      in Mate terminals so `gh auth login --web` opens in the person's browser, next-prompt
      suggestions for every agent.
  - _Open security candidates:_
    - Row 7's two still stand.
- `f639fc460d0caf1ef154575f172d4320dced6e48` (`upstream/main`, 2026-12-28)
  - _Date:_ 2026-12-29
  - _Decisions:_ 3,144 upstream commits since row 10, most of them for upstream's mobile and desktop
    apps, its V2 engine and its forges. The owner: "take in what makes sense". Changed lines were
    matched against the whole fork, since `main` has split its large files; four scouts and the lead
    confirmed each defect in fork code; five lanes built, and an independent reviewer read each
    lane twice.
    - **Wire packages.** Both re-imported byte for byte at this SHA on Effect 4.2.1. Upstream
      renamed 22 Codex types the drivers use.
    - **Files.** A save names the text it was typed over, and the Mate refuses it when the file
      holds other text: the person keeps theirs or takes the Mate's. A full disk keeps the old file.
      Typing stays in the file after a window switch. Comments keep the code they were made on.
      A folder that becomes a file no longer breaks the panel.
    - **Engine.** A refused write of an effect's outcome is written again until storage takes it,
      so one failed write no longer holds a conversation until the restart.
    - **Claude.** A refusal for missing usage credits, or a short throttle, is no usage limit. A
      message sent during "build, then test" no longer starts the test early. A new process waits
      until the conversation's old one has exited. Skills with a bracketed argument hint show.
      Opus 4.7 and Sonnet 4.6 run at the picked effort.
    - **Codex.** Its instructions are not put back mid-turn after a compaction (`8b21cbdf1e`,
      `e66a0063aa`, both missed in rows 7 and 8).
    - **OpenCode.** A helper's approval outlives the main reply and ends with the helper. A long
      or repeated provider retry says why once.
    - **Antigravity.** The picked model is bound before the first prompt, and an open conversation
      takes a model added since.
    - **Web.** micromark's table, bracket and autolink patches (a 4,000-row table: 4.3 s to
      0.17 s). Pictures keep their order and wait for a composed word. A long question scrolls.
      The jump box ignores accents.
    - **Terminal.** One WebAssembly instance per terminal, so closing one frees its memory; one
      report per wheel notch; Ctrl+[, I, M and @ as control bytes.
    - **Connection.** The browser's `online` event finds a dead link in about 6 s.
    - **Server.** Content search finds `*/`; a lease's new branch gets a new file index; Changes
      makes fewer Git round trips.
  - _Declined:_
    - **Android Back closing layers** (`b8d6f8a52`): no one place in the fork knows every open
      layer. It needs one `CloseWatcher` per kit Root.
    - **Effect 4.2.2**: 4.2.1 keeps a descriptor when a child's output is never read, and every
      spawn here reads its output.
    - **Compressing small frames outside the thread pool** (`3c5f65071`): the patch is for another
      `ws` version and no outage was seen.
    - **The terminal's stream window** (`88c8676e4`): chat shares the socket, and no slow terminal
      was measured.
    - **A locale for terminals** (`38734470c`): the Mate's server already sets one.
    - **Git index refresh and file monitor** (`f54e63924`, `9a08a3d00`): unsafe while Git runs on
      the service.
  - _Open for the owner:_
    - Android Back, in the shape above.
    - A message sent while the link is down could wait in the queue instead of being refused.
    - A text mirror of the terminal for screen readers.
  - _Open security candidates:_
    - Row 7's two still stand.
