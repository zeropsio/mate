# Zerops Mate fork rules

## 1. Identity

Zerops Mate is a hard fork of [T3 Code](https://github.com/pingdotgg/t3code) (MIT).
Upstream is not a merge partner. Wire packages are imported; provider drivers are ported behind
our interface. Everything else is ours.

## 2. The freeze

The upstream baseline is `f94a0d646ed78a4788e4af6417f74202a628a5e9`, tagged
`upstream-base-2026-08-28`. Never merge `upstream/*` or rebase onto `upstream/main`.
Versioning belongs to this fork. The executable is `mate`; the release package is `zerops-mate`.
The zcp↔mate release and environment contract belongs to `zeropsio/zcp:docs/mate-contract.md`.

## 3. Zones

- **Imported** — `packages/effect-codex-app-server/**`, `packages/effect-acp/**`.
  Never edit them. Re-import both from one upstream SHA in one `import:` commit.
  `imported.lock` owns its upstream identity; no edit of ours is allowed.
- **Ported** — `apps/server/src/provider/**`, `packages/contracts/src/provider*.ts`,
  `apps/server/src/codexModelOptions.ts`. Port upstream changes behind the SPI; keep our edits minimal.
- **Owned core** — the remaining server and web code, shared packages and desktop source.
  Upstream changes are optional.
- **Owned product** — `apps/server/src/zerops/**`, `apps/server/src/engine/**`,
  `packages/contracts/src/engine*.ts`, `apps/web/src/zerops/**`, `apps/web/src/components/zerops/**`,
  `packages/client-runtime/src/zerops/**`, `apps/ios/**`,
  `packages/shared/src/{brand,threadStatus,crewHome,crewTemplates}.ts` and
  `docs/internals/zerops/**`. This code is ours only. Client code follows the [design guide](design-system.md).
- **Removed** — delete retired code; do not disable it or preserve compatibility shims.

### 3.1 Boundaries

Imported paths match their locked upstream trees byte for byte.

Ported code imports no Zerops code. Owned product reaches providers only through the
[provider runtime SPI](spi.md). The engine is the product's provider consumer; other product code
reaches conversations through the engine. Zerops services enter the engine through its ports.

### 3.2 Provider ports

Repair a changed provider shape at the SPI boundary, never by teaching product consumers its raw
format. A changed public SPI expectation requires explicit contract/version review; do not silently
regenerate goldens. Synthetic
fixtures prove translation, not native CLI enforcement.

## 4. Product constraints

The Mac app (`apps/desktop`) is one window over the hosted web client: it bundles no client and no
server, so a web release reaches it as it reaches a browser. It is released by hand
([how](../../../apps/desktop/README.md)) as a pre-release of this repository, `desktop-vX.Y.Z`, never
a full one: Mates and HQ read the latest release here for the server package. People download it, and
it updates itself, from get.zerops.io.
Do not offer upstream desktop or mobile packages to users.

The iPhone app (`apps/ios`, Swift, no dependency) is a window over the hosted web client. It has no
screen of a product feature, no product data type and no credential: a feature is built in the web,
and the app has it at once. The shell does only what a page in Safari cannot: sign-in windows, the
keyboard's edge, files out and in, a photo shared to a Mate, links into the app, notifications of its
own (`Bell.swift`: Apple's address for the phone and the press; whether it rings is the page's and HQ's
to say). `Origins.swift`
decides where every address opens (here, a sign-in window, Safari, nowhere) and is its security
boundary. The page asks the shell through `window.mateShell`
(`packages/contracts/src/shellBridge.ts`), one shape for every shell: each member is optional, the
page asks for the member and never for the app it runs in, and only our own origin gets it.
`apps/ios/app.sh` puts it on a phone and into TestFlight.

The mobile client (upstream's Expo and React Native app, the workspace's `mobile` app) was deleted
on 2026-12-21: it was never released, its screen only sent people to the web, and every install,
lockfile change and CI run still paid for it. The last commit that changed it is
`279c35854fce6cbedb30afeb4f54ffbf0e416861`; that tree holds the whole client with its patches, CI
jobs and lockfile. A phone uses the hosted web client. Do not bring the old client back piece by
piece, and take no upstream change to it. The `mobile` device and surface values stay in the wire
schemas, because stored sessions carry them.

Account-backed Zerops access replaces upstream pairing, managed endpoints and Tailscale.
The container is the product environment; do not restore a local backend or a device-local
preview browser as the primary path. Upstream marketing and release pipelines are excluded.
Provider drivers may remain in the ported tree without being offered in the product catalog.
The upstream relay, cloud link and DPoP access are deleted; an activity relay, if one returns,
is ours to host.

### 4.1 Names

Use Zerops Mate in product copy and agent instructions. Keep inherited plumbing identifiers:
`t3`, `t3code`, `T3CODE_*`, `@t3tools/*`, `t3.json` and `/.well-known/t3/environment`.
Keep vendor-facing identifiers and platform registry keys; changing their spelling is not a copy
edit. The zcp-side names and `/mate` base path belong to the zcp↔mate seam.

## 5. Knowledge homes

Knowledge homes and documentation rules live in
[AGENTS.md](../../../AGENTS.md#where-knowledge-lives).
Worktree, checks and shipping commands live in [Commands](../../../AGENTS.md#commands) and
[Verification](../../../AGENTS.md#verification).

## 6. Upstream constraints

A local clone may keep a fetch-only `upstream` remote for inspecting and porting. Its refs, tags and
history never reach origin: never merge or rebase onto them, push only named refs (never `--tags` or
`--mirror`). A port may bring the necessary preimage blobs, but not upstream history.
Keep ported-zone changes explicit; do not hide skipped prerequisites by advancing a review SHA.
Exclude upstream user guides, bot configuration, release pipelines and unconfigured Knip sweeps.
Keep port commits free of upstream PR numbers, handles and trailers.
