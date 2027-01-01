/**
 * The Mate engine's direction rule and its run-admission door, read by the `engine-boundary`,
 * `run-admission-door` and `crew-boundary` lint rules. Data only.
 *
 * The engine lives in `apps/server/src/engine/**` and reaches outside only to its neutral seams,
 * named in `ENGINE_ALLOWED_OUTSIDE` and `ENGINE_ALLOWED_OUTSIDE_DIRS`: the tool-activity projection and
 * the Zerops result it carries, the content assets and retained media, the update fence and drains, the config, the
 * provider service, the transport's stream window, the migrations' newer-state guard and the SPI.
 * It never reaches `orchestration/**` or `zerops/**`:
 * what both sides need lives in a neutral seam, added to the lists in review. Zerops reaches the
 * engine through `ports.ts`, and a neutral seam may itself import zerops modules.
 * Outside the engine, only the wiring files reach in, and only to its public surface (the service,
 * the layer, the ports and the wire's RPC registration); the crew's owner kind also reaches the
 * engine's owner seams. Tests and `testing/` harnesses may reach further.
 *
 * Every engine run is admitted once: the engine asks its `RunAdmission` port in one module, and
 * `ZeropsTurnAdmission.admitRun` is called only by the files in `ADMIT_RUN_CALLERS`.
 */

export const ENGINE_DIR = "apps/server/src/engine";

/** The update module's seams both the engine and the crew may reach. */
export const UPDATE_NEUTRAL_SEAMS = [
  "apps/server/src/update/AdmissionFence.ts",
  "apps/server/src/update/MateUpdateDrain.ts",
  "apps/server/src/update/NativeResume.ts",
  "apps/server/src/update/subscribeChanges.ts",
  "apps/server/src/update/UpdateCandidate.ts",
] as const;

const ENGINE_PUBLIC_FILES: ReadonlySet<string> = new Set([
  "apps/server/src/engine/MateEngine.ts",
  "apps/server/src/engine/layer.ts",
  "apps/server/src/engine/ports.ts",
  "apps/server/src/engine/registerEngineRpc.ts",
  // The records the wire sends, which the link to HQ sends too.
  "apps/server/src/engine/wire/records.ts",
]);

/** The wiring files and graft layers that reach the engine's public surface. */
const ENGINE_WIRING_FILES: ReadonlySet<string> = new Set([
  "apps/server/src/engineSessionDirectory.ts",
  // The shared SQLite file's opener: the update snapshot names the engine chain by its known migration.
  "apps/server/src/persistence/Layers/Sqlite.ts",
  "apps/server/src/zerops/mateUpdateDrainLive.ts",
  "apps/server/src/serverRuntimeStartup.ts",
  "apps/server/src/ws.ts",
  "apps/server/src/zerops/ThreadFileWrites.ts",
  "apps/server/src/zerops/ZeropsHqLink.ts",
  "apps/server/src/zerops/ZeropsMateAttention.ts",
  "apps/server/src/zerops/ZeropsMateMessages.ts",
  "apps/server/src/zerops/ZeropsSetup.ts",
  "apps/server/src/zerops/ZeropsSignOut.ts",
  "apps/server/src/zerops/ZeropsCheckRelay.ts",
  "apps/server/src/zerops/ZeropsTakenTasks.ts",
  "apps/server/src/zerops/ZeropsTasks.ts",
  // The engine's `TurnsAsked` port, as the computer's side keeps it.
  "apps/server/src/zerops/computer/turnsAsked.ts",
  "apps/server/src/zerops/engineAdapters.ts",
  "apps/server/src/zerops/engineOverview.ts",
  "apps/server/src/zerops/zeropsFeedsLayer.ts",
]);

/** The engine's neutral seams outside its directory. */
const ENGINE_ALLOWED_OUTSIDE: ReadonlySet<string> = new Set([
  // A tool activity's slimmed payload and the bounded Zerops result on it: V1's rows and an engine call show
  // one projection.
  "apps/server/src/activity/ActivityPayloadProjection.ts",
  "apps/server/src/activity/zeropsActivityResult.ts",
  // The Mate's content-addressed picture store.
  "apps/server/src/assets/ContentAssets.ts",
  // The pictures and films an answer shows are kept there as it is recorded.
  "apps/server/src/assets/AnswerPictures.ts",
  ...UPDATE_NEUTRAL_SEAMS,
  "apps/server/src/config.ts",
  "apps/server/src/provider/Services/ProviderService.ts",
  // The transport's stream window: no domain in it; `ws.ts` and the terminal's protocol use it alike.
  "apps/server/src/RpcStreamWindow.ts",
  // The guard every migration chain calls.
  "apps/server/src/persistence/NewerState.ts",
  // The driver of the shared SQLite file: long reads go over a read-only connection of their own.
  "apps/server/src/persistence/NodeSqliteClient.ts",
  // The line that names a picture's path to an agent, as every driver says it.
  "apps/server/src/providerPictures.ts",
]);
const ENGINE_ALLOWED_OUTSIDE_DIRS: ReadonlyArray<string> = ["apps/server/src/spi/"];

// The crew on the engine is an owner kind of the engine (CREW-DESIGN §5), and so is the work HQ
// hands the Mate (`zerops/work/**`, its messages): each reaches the engine's owner seams — the
// owner registry and its doors, the effect outbox and worker its effects run in, the command, the
// turn pump's directory — besides its public surface. The rest of crew never reaches the engine.
const ENGINE_OWNER_KIND_DIRS = [
  "apps/server/src/zerops/crew/engine/",
  "apps/server/src/zerops/work/",
] as const;
const ENGINE_OWNER_SEAMS: ReadonlySet<string> = new Set([
  "apps/server/src/engine/Conversations.ts",
  "apps/server/src/engine/domain/command.ts",
  "apps/server/src/engine/effects/index.ts",
  "apps/server/src/engine/outbox/EffectOutbox.ts",
  "apps/server/src/engine/outbox/EffectWorker.ts",
  "apps/server/src/engine/owners.ts",
  "apps/server/src/engine/pump/TurnPump.ts",
  // The key a repeated press is known by: a crew's press is asked under the same one.
  "apps/server/src/engine/store/receipts.ts",
]);
export const isEngineOwnerSeam = (file: string, target: string): boolean =>
  ENGINE_OWNER_KIND_DIRS.some((dir) => file.startsWith(dir)) &&
  (ENGINE_OWNER_SEAMS.has(target) || ENGINE_PUBLIC_FILES.has(target));

/** Whether a repo-relative import from `file` to `target` keeps the engine's direction rule. */
export const engineImportAllowed = (file: string, target: string): boolean => {
  const insideEngine = file.startsWith(`${ENGINE_DIR}/`);
  const targetInEngine = target.startsWith(`${ENGINE_DIR}/`);
  if (insideEngine) {
    return (
      targetInEngine ||
      ENGINE_ALLOWED_OUTSIDE.has(target) ||
      ENGINE_ALLOWED_OUTSIDE_DIRS.some((dir) => target.startsWith(dir))
    );
  }
  return (
    !targetInEngine ||
    (ENGINE_WIRING_FILES.has(file) && ENGINE_PUBLIC_FILES.has(target)) ||
    isEngineOwnerSeam(file, target)
  );
};

/** The callers of `ZeropsTurnAdmission.admitRun`, D6's run door, each with why it calls it. */
export const ADMIT_RUN_CALLERS: Readonly<Record<string, string>> = {
  "apps/server/src/zerops/engineAdapters.ts":
    "the engine's RunAdmission port's adapter: every engine run is admitted through it",
  "apps/server/src/zerops/work/MessageWork.ts":
    "asks the run's own verdict before it opens the run, so a Mate's message waits instead of opening a run that is refused; it starts no run there, and has no RunTrigger for the port",
};

/** The engine module that asks the `RunAdmission` port: the run's workspace capture. */
export const ENGINE_RUN_ADMISSION_SITE = "apps/server/src/engine/effects/admission.ts";
/** The port's definition, which names `RunAdmission` without asking it. */
export const ENGINE_PORTS_FILE = "apps/server/src/engine/ports.ts";
