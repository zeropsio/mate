# Release and deploy

How mate reaches users. Each step names the file that owns its detail.

- **CI.** Run suites beyond T1 and test machinery by manually dispatching CI or selecting the
  suites in a manifest as described in the [CI workflow](../../.github/workflows/ci.yml).
  To measure warm Check Guards timings, use consecutive runs on the same ref with unchanged
  dependency manifests, lockfile, workspace settings and patches. Let the first run finish before
  starting the second so it can publish its caches. The dependency cache step reports the restore
  outcome, and Reconcile guard exceptions reports the count of finding hits and misses.
  A pull request needs no repository secret. A push to `main` checks the mate-hq pin against
  mate-hq's `main`, read with the repository secret `MATE_HQ_DEPLOY_KEY` (an SSH deploy key of
  `zeropsio/mate-hq`).
- **Landing.** `node scripts/land.ts` lands the commit checked out when it starts on `main`.
  Before it takes the landing lock, it fetches, rebases onto `origin/main`, writes the gate's
  autofix, checks that the fetched mate-hq `main` contains `.mate-hq-ref` and runs
  `scripts/gate-changed.ts`, the cheap checks scoped to the diff (T1, the builds and the lockfile policy
  run in CI on `main`; a diff that changes the web builds it here to count its openings): every refusal those steps give (`conflict`,
  `pin`, `env`, `gate`) comes without the lock. Then it queues for a lock shared by
  every worktree. Holding it, it fetches again: when `origin/main` has not moved it pushes the
  tree it gated; otherwise it rebases that tree onto the new `main`, checks the pin and
  fast-forward pushes with no second gate (what two landings break only together is CI's to catch), printing `LANDED <sha>`. A gate's verdict is that commit id: the landing's
  own, or `ZBOARD_GATE_PASSED`, the commit `bench ship` passed through the same `gate-changed.ts --base origin/main`
  before it queued (so a red stage refuses before any land round); a tip that is exactly that commit is not gated
  again, any other tip is. The
  landing host needs `MATE_HQ_CHECKOUT` set to a mate-hq clone and `flock` (Homebrew `flock` or
  Linux util-linux). Each fetch holds an exclusive
  flock on `land-fetch.lock` in that repository's common Git directory through the lookup of
  the fetched commit. The directory lookup, lock wait, transfer and commit lookup share a 20 s
  budget, or 2 s when checking the outcome of a push. A refusal
  (`land: refused <class>: <reason>`, non-zero exit) pushes nothing unless its
  reason says the push may have landed; a `gate` refusal names each red stage with its full log
  (`gate red on <tip>: <stage> (<log path>)[; …]`, the gate's own last stderr line). The line before
  the last one is `land: waited <s> s, held the lock <s> s`. When a rebase, before the lock or
  under it, changes `scripts/land.ts` or a `scripts/` module it imports, the landing lets go of the
  lock and its place in the queue and runs the rebased `scripts/land.ts` in its place, with the same
  arguments; that run's last line and exit code are the landing's. A waiting landing whose commits do not merge with the
  local `origin/main` is refused `conflict` while it waits. The command owns the queue, so a lane,
  a person and a script land alike and none adds its own lock or clock: it waits for the lock as
  long as another landing holds it (a holder that died releases it), and holding it has no time
  limit. SIGINT or SIGTERM, queued or landing, ends it as `interrupted` within 5 s, so a
  caller that stops it waits 5 s before SIGKILL. Once the push has started, origin decides: when
  its `main` contains the pushed tip, the landing prints `LANDED <sha>` whatever stopped it. A lock
  directory that names no holder (no landing makes one) is refused `lock` with its path, to be
  removed once no landing runs. On the rebased tree the landing first writes the gate's autofix
  (`gate-changed.ts --fix`: the formatter on the touched files), so formatting is never refused, and amends it into the rebased branch's last commit,
  never a commit of its own, so a landing pushes only the branch's commits and the gate covers
  that tip; a landing that does not land leaves its branch on its own rebased commit.
- **Hosted web client.** A `web-v*` tag deploys https://mate.zerops.io through `zerops.yml`'s `prod`
  setup. A successful CI run on `main` runs the release cutter automatically. It releases the newest
  `main` commit at or after that run's own whose CI is green by then: CI runs end out of order and
  GitHub keeps one waiting release run, so an older commit's run may replace a newer one's.
  The web release waits until get.zerops.io serves the connector for that commit so the page offers
  only lines the connector understands.
  The cutter verifies the chosen commit's run and its jobs by run ID. For a minor release or a chosen
  green `main` commit, run **Release hosted web** on `main` in GitHub
  Actions or use `node scripts/release-web.ts` with `--minor` or `--from-sha <sha>` (`--dry-run`
  prints the plan).
  The script uses `gh`; set `MATE_GH` to a release-token wrapper if needed. It requires the same
  green CI verdict as the server release, skips a commit already included in a web tag, and prints
  `nothing to release` when no web build input changed. It cuts no tag at a commit whose workflow
  files differ from `main`'s, since GitHub refuses that tag to the workflow token; `main`'s own CI
  run releases the change (`superseded`). Configure the production web service's
  Zerops pipeline trigger to **New Tag** with regex `^web-v` and setup `prod`. Keep `main` releasable;
  never break signing in with a Zerops account.
  A newer web tag cancels only the production builds of older tags still queued: a running build
  finishes, and Mates' projects are never touched (`scripts/cancel-superseded-web-builds.ts`).
  The run's `watch` job then waits, up to 30 minutes, for Zerops' verdict on the tag's app version
  and turns the run red when production will not serve it (a failed build or deploy, or none by
  then), with Zerops' words; a build a newer tag cancelled passes, since that tag's run judges
  production. A build Zerops' platform broke (its process failed `containerAction`) is deployed
  again after 10 s, 1 min and 5 min: Zerops builds a tag only when it is pushed, so the watch cuts
  the next tag at the same commit (`release-web.ts --again`, only while the newest web tag is at
  that commit) and follows it; a build whose own command failed fails the run. Only the run that cut
  the tag watches it, unless a person starts a release. A re-run of a red
  release deploys its newest tag again whatever broke it, once, then follows the same rule; a
  cancelled build is never deployed again
  (`scripts/watch-web-release.ts`). Both production steps read the repository secret
  `ZEROPS_PROD_BUILD_TOKEN` (a Zerops token that reads and cancels the production web service's
  builds) and the variable `ZEROPS_PROD_WEB_SERVICE` (that service's id); without them the cancel
  is skipped and the watch fails.
  Before landing a higher Mate server floor, check installed versions in HQ's operator fleet view.
  Update any Mate below the floor and verify the fleet meets it
  (`zeropsio/mate-hq:docs/operations/mate-command.md`, “Restart or update a Mate” and “Read every
  Mate's versions”).
- **Web build cache.** The static web setups install pnpm in the Zerops base layer and preserve its
  store and workspace dependency directories across builds. The frozen install checks the current
  lockfile on every build. They keep the React Compiler's output per file too, inside the cached
  `node_modules` (`MATE_REACT_COMPILER_CACHE`), keyed by the file's id and code, `vite.config.ts` and the compiling
  packages' installs: a pass compiles only what changed, and the harness pass reuses the app pass's
  output. After a cache configuration change, use the second successful build's Zerops log to check
  restoration, pnpm's install result and the app's `React Compiler cache: N kept, M compiled` line.
- **The web's file server.** Every static web setup is served by its own nginx file in
  `infra/web/nginx/` (`run.siteConfigPath`), never by `run.routing`: Zerops ignores the file where
  `routing` stands. `files.conf` holds what they share; `hosted.conf` (`prod`, `staging`),
  `dev.conf` and `preview.conf` (`preview`, `harness`) state the page's headers. The last build
  command (`build:pack`) writes a Brotli copy of each script, style and wasm file to
  `packed` beside the build's `dist`, which nginx sends to a browser that takes Brotli. A missing file under
  `/assets/` is a 404 with `no-store`, never the page.
- **Staging web.** `zerops.yml`'s `staging` setup builds a test target's web against that target's
  HQ. Set the web service's `MATE_HQ_URL` (`VITE_HQ_ORIGIN`) to that HQ's URL. Mates born from it
  pin `T3CODE_ZEROPS_HQ_ORIGIN` to that HQ. The web runs at the service's `zeropsSubdomain`. Deploy it
  with `ZEROPS_TOKEN=<token reaching the project> node scripts/deploy-web.ts --sha <commit>
  [--project <id>]` from an installed checkout (alfa's project by default). It builds the
  `staging` setup of that commit on the machine that runs it and sends the files with
  `zcli service deploy`: no Zerops build, about a minute with a warm cache (the pnpm store and
  the built files per commit, in `~/.cache/mate-web-deploy`). It is the one way a test target's
  web is deployed: by a person and by CI.
  Alfa's web follows web releases, so its web and HQ speak one protocol: **Deploy alfa web**
  (`.github/workflows/deploy-alfa-web.yml`) runs the script on each `web-v*` tag (a tag pushed by hand
  starts it; **Release hosted web** dispatches it at the tag it cuts, since a tag pushed with
  `GITHUB_TOKEN` starts no workflow) with the
  repository secret `ZEROPS_ALFA_TOKEN`. Alfa's web service has no Zerops git trigger. Alfa is for
  released versions and never blocks production: the dispatch comes at each tag, so alfa may
  serve a new version before production's build finishes. A manual run deploys any commit it is
  given (the workflow does not refuse one), so give it a `web-v*` tag; a candidate is checked on a dev environment, never on alfa.
- **Dev environments' web.** `zerops.yml`'s `dev` setup serves `https://mate.<host>` of each dev
  environment, one service per environment, named after it. Deploy a branch with the manual
  **Deploy dev Mate** workflow (`.github/workflows/deploy-dev.yml`). It reads the GitHub `dev`
  environment's secret `ZEROPS_ACCESS_TOKEN` and variable `MATE_DEV_PROJECT_ID`; the service needs
  the variables `DEV_ENV_HOST` and `MATE_HQ_URL` (`zerops.yml`).
- **Design harness.** Every `apps/web/design*.html` page over its fixtures, listed at `/design/`
  and in the kit at `/kit` as its flows: the dev server always serves it, and `prod`, `staging`,
  `dev` and a Mate's `preview` build it beside the app (`VITE_DESIGN_HARNESS=beside`). On Zerops
  that is a second build command after the app's (`build:harness`): its build container has 8 GB,
  and the two passes in one process get the build killed (exit 137). A builder with room runs
  them at once. The harness reads no account and calls no server.
  The `harness` setup builds the design pages as a standalone site (`VITE_DESIGN_HARNESS=alone`):
  a static place to look at states with no account and no Mate. Deploy that from a checkout with
  `zcli push -P <project id> -S <service id> --setup harness`; nothing deploys it by itself.
- **Hosted client's service worker.** `prod` and `staging` build with
  `VITE_APP_SHELL_WORKER: app-shell`: `/sw.js` answers every load with the page it kept, held
  open until the origin answers: the same page ends and its app starts; a newer one (a deploy) makes
  it reload into that page before any of the app runs, so the first load after a deploy runs it. The
  origin's page is then kept with its files; where the origin cannot answer (offline, an error
  status), the kept page runs. To retire it, set the variable
  to `retire` and deploy: `/sw.js` becomes a worker that clears its caches and unregisters on each
  browser's next navigation. Keep that deploy up; deleting the variable or `/sw.js` leaves
  installed workers in place.
- **Shared production HQ.** Deployment is owned by the private `zeropsio/mate-hq` repository.
- **Mate server release.** `node scripts/release-mate.ts` (`--minor` when the client's compatibility
  floor rises, `--dry-run` prints the plan). It calls GitHub through `gh`; set `MATE_GH` to use a
  wrapper that holds the release token instead. It refuses a source that does not contain the last
  release's commit, so the newest release is always the highest version.
  Each release carries the self-contained loader artifact with `release.json`: what a crossed
  container's release loader installs and what HQ takes into its catalog. The npm tarball (zcp's old
  updater's channel) is no longer published, and every release's `stable.json` is the same frozen
  one (`apps/server/scripts/legacy-stable.json`) naming v0.16.623, the last Mate before the cut: a
  container that has not crossed reaches it, then today's zcp, which crosses it. `server-inputs.json` lists what the artifact was
  built from, for the next release's `nothing to release` check: each pack of `apps/server/vite.config.ts`
  records the modules it packed, and a packed file of no known origin fails the build and the release by name. A release push fails
  without the repository variables `MATE_RELEASE_TOOL_URL` and `MATE_RELEASE_TOOL_SHA256`, which name
  the loader repository's `mate-release` that writes `release.json` (`MATE_ZCP_FLOOR` optionally
  gives its zcp floor). What brings each container to the loader, and what its person sees, is in
  `zeropsio/zcp:docs/mate-contract.md` (Crossing, group by group).
  The server cutter, bundle verification and manual hosted web releases look for the source's
  `ci.yml` run on `main` in the latest 300 runs of the repository. The newest matching run must have completed with its
  Release Smoke green, which demands every required job that run's own workflow had (`checkJobIds` in
  `scripts/ci-blame.ts`). Informative jobs (tests, smokes) do not affect this verdict. The lockfile
  policy check is part of `Check`.
  The script compares the source with the last published release and with every newer `v*` tag, over
  the published release's `server-inputs.json` (made by `scripts/lib/server-artifact-inputs.ts`).
  A newer tag counts while its release builds and after it failed, because a rerun can still publish it.
  If no input differs from any of them, it cuts no release: it prints `nothing to release: no server
  artifact input changed since <published tag>` and exits 0. Version-only edits never count.
  The same holds for a source whose change `main`'s newest commit has already taken back.
  `--from-sha <sha> --would-release` prints `release` if the source needs a tag or already has
  one, and `no-release` if no server artifact input changed. It cuts, tags and pushes nothing.
  A `v*` tag on origin at the source or its version bump prevents tagging that source again.
  A release run waits for that tag's successful publication and checksum verification, including
  a tag another clone pushed. A superseded tag uses its own manifest. Only the newest tag is
  eligible for a workflow rerun.
  A run that may cut a release holds `<git common dir>/mate-release.lock` until it ends; a second
  run from the same clone or one of its worktrees prints `another release holds <path>; nothing cut`
  and exits 1. Between clones or machines the tag push decides which tag is verified.
- **The app on a person's Mac.** [Zerops Mate Connector](mate-connector.md) says when to build it and what an Apple
  certificate changes.
- **Unreleased server build in a running container.** `eval/scripts/mate-dev-push.sh {zcp|mate|all}`
  in a `zeropsio/zcp` checkout; `MATE_REPO` names this checkout when it is not at the script's
  default. It needs the project VPN and an explicit `EVAL_REMOTE_HOST`.
  It is not a release: the script places a dev pin first (`zcp mate pin --for <duration> --reason
  <text>`), and the dev builds stay only while it holds. End the work with `zcp mate pin --end`, so
  the container goes back to the release. In a container the release loader owns, the pin and the
  dev builds are the loader's requests (`zeropsio/zcp:docs/mate-contract.md`, The release loader).
