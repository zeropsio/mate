import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import {
  PROVIDER_SEND_TURN_MAX_FILE_BYTES,
  PROVIDER_SEND_TURN_MAX_IMAGE_BYTES,
  type ChatAttachment,
  type RuntimeMode,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as FileSystem from "effect/FileSystem";
import type * as EffectAcpSchema from "effect-acp/compat";
import * as EffectAcpErrors from "effect-acp/errors";

import { resolveAttachmentPath } from "../../attachmentStore.ts";
import type { AcpConfigOptionWrite } from "./AcpSessionRuntime.ts";
import {
  antigravitySessionMeta,
  applyAntigravityAcpModelSelection,
  buildAntigravityAcpSpawnInput,
  buildAntigravityPrompt,
} from "./AntigravityAcpSupport.ts";
import { antigravityProfileMcpSettled } from "./AntigravityProfileMcp.ts";
import {
  type AntigravitySelfReply,
  type AntigravitySelfReplyUpdate,
  antigravitySelfReplyAfter,
  antigravitySelfReplyOver,
} from "./AntigravityProtocol.ts";

// witness: apps/server/src/provider/acp/AntigravityAcpSupport.ts | input.runtimeMode === "full-access" ? → input.runtimeMode !== "approval-required" ?
it("AP16: Antigravity starts with its own approve-everything flag only under full access; supervised, auto-accept-edits and auto start without it, so the person is asked", () => {
  const modes: ReadonlyArray<RuntimeMode> = [
    "approval-required",
    "auto-accept-edits",
    "auto",
    "full-access",
  ];
  const skipsApproval = Object.fromEntries(
    modes.map((runtimeMode) => [
      runtimeMode,
      buildAntigravityAcpSpawnInput({
        binaryPath: "agy",
        cwd: "/workspace",
        environment: {},
        runtimeMode,
      }).args.includes("--dangerously-skip-permissions"),
    ]),
  );
  expect(skipsApproval).toEqual({
    "approval-required": false,
    "auto-accept-edits": false,
    auto: false,
    "full-access": true,
  });
});

// witness: apps/server/src/provider/acp/AntigravityAcpSupport.ts | : { ...input.environment, TMPDIR: input.temporaryDirectory }, → : input.environment,
it("AP21: Antigravity started with a temporary folder of its own has it as its TMPDIR over the server's, the rest of its environment unchanged", () => {
  const spawn = (temporaryDirectory?: string) =>
    buildAntigravityAcpSpawnInput({
      binaryPath: "agy",
      cwd: "/state/read-only-threads/antigravity/thread-1",
      environment: { HOME: "/home/mate", TMPDIR: "/tmp" },
      temporaryDirectory,
    }).env;
  expect(spawn("/state/read-only-threads/antigravity/thread-1")).toEqual({
    HOME: "/home/mate",
    TMPDIR: "/state/read-only-threads/antigravity/thread-1",
  });
  expect(spawn()).toEqual({ HOME: "/home/mate", TMPDIR: "/tmp" });
});

/**
 * agy's session as the ACP runtime writes its model: a value agy already names current is not
 * sent again unless resent, and one its list lacks is refused unless sent unlisted.
 */
const agyModels = (currentValue: string) => {
  const configOptions: ReadonlyArray<EffectAcpSchema.SessionConfigOption> = [
    {
      id: "model",
      name: "Model",
      type: "select",
      currentValue,
      options: [
        { value: "gemini-cold-default", name: "Cold default" },
        { value: "gemini-saved", name: "Saved" },
      ],
    },
  ];
  const sent: string[] = [];
  const runtime = {
    getConfigOptions: Effect.succeed(configOptions),
    setModel: (model: string, write?: AcpConfigOptionWrite) =>
      write?.unlisted !== true && !["gemini-cold-default", "gemini-saved"].includes(model)
        ? Effect.fail(EffectAcpErrors.AcpRequestError.invalidParams(`Invalid value ${model}`))
        : Effect.sync(() => {
            if (write?.resend === true || model !== currentValue) sent.push(model);
          }),
  };
  const select = (model: string, binds = false) =>
    applyAntigravityAcpModelSelection({ runtime, model, binds, mapError: (cause) => cause });
  return { sent, select };
};

// witness: apps/server/src/provider/acp/AntigravityAcpSupport.ts | if (input.model && input.model !== ANTIGRAVITY_DEFAULT_MODEL) return input.model; → if (input.model === ANTIGRAVITY_DEFAULT_MODEL) return input.model;
it.effect(
  "AP17: An Antigravity session restores the conversation's saved model over the cold-resume default, and a model its list lacks, as one added since the session opened, goes to agy as asked, never replaced by a fallback; breaks: a resumed conversation runs on agy's default, or an open conversation cannot switch to a newly added model",
  () =>
    Effect.gen(function* () {
      // After a cold resume agy reports its own default as the current model.
      const agy = agyModels("gemini-cold-default");
      const restored = yield* agy.select("gemini-saved");
      const added = yield* Effect.exit(agy.select("gemini-added"));
      expect({ restored, added: Exit.isSuccess(added) && added.value, sent: agy.sent }).toEqual({
        restored: "gemini-saved",
        added: "gemini-added",
        sent: ["gemini-saved", "gemini-added"],
      });
    }),
);

// witness: apps/server/src/provider/acp/AntigravityAcpSupport.ts | resend: input.binds === true → resend: true
it.effect(
  "AP-AGYBIND: An Antigravity session sends the picked model to agy before its first prompt even when agy already names it current, since agy can name a model it has not bound yet, and on later turns only a changed model; breaks: the first prompt of a conversation fails, or every turn rewrites the model",
  () =>
    Effect.gen(function* () {
      const agy = agyModels("gemini-saved");
      yield* agy.select("gemini-saved", true);
      yield* agy.select("gemini-saved");
      expect(agy.sent).toEqual(["gemini-saved"]);
    }),
);

const picture = {
  type: "image",
  id: "thread-1-picture",
  name: "screen.png",
  mimeType: "image/png",
  sizeBytes: 1,
} satisfies ChatAttachment;

const report = {
  type: "file",
  id: "thread-1-report",
  name: "report.pdf",
  mimeType: "application/pdf",
  sizeBytes: 1,
} satisfies ChatAttachment;

// witness: apps/server/src/provider/acp/AntigravityAcpSupport.ts | const isPathOnly = attachment.type === "file" && (isPastedText || (!pdf && !textFile)); → const isPathOnly = isPastedText || (!pdf && !textFile);
it.effect(
  "AP18: An Antigravity prompt that cannot carry an attachment (a missing upload, an image over its own size limit) is refused whole, never sent without it",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const sized = (attachmentsDir: string, attachment: ChatAttachment, bytes: number) =>
        Effect.gen(function* () {
          const filePath = resolveAttachmentPath({ attachmentsDir, attachment });
          expect(filePath).not.toBeNull();
          yield* fs.writeFile(filePath!, new Uint8Array());
          yield* fs.truncate(filePath!, bytes);
        });
      const prompt = (attachmentsDir: string, attachments: ReadonlyArray<ChatAttachment>) =>
        Effect.exit(
          buildAntigravityPrompt({ input: "Look at these.", attachments, attachmentsDir }),
        );

      const missingDir = yield* fs.makeTempDirectoryScoped();
      const missing = yield* prompt(missingDir, [picture]);

      const oversizedDir = yield* fs.makeTempDirectoryScoped();
      yield* sized(oversizedDir, picture, PROVIDER_SEND_TURN_MAX_IMAGE_BYTES + 1);
      const oversized = yield* prompt(oversizedDir, [picture]);

      expect({
        missing: Exit.isFailure(missing),
        oversized: Exit.isFailure(oversized),
      }).toEqual({ missing: true, oversized: true });
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/provider/acp/AntigravityAcpSupport.ts | const ANTIGRAVITY_MAX_INLINE_IMAGE_BYTES = 30 * 1024 * 1024; → const ANTIGRAVITY_MAX_INLINE_IMAGE_BYTES = 50 * 1024 * 1024;
it.effect(
  "AP-IMAGEBUDGET: An Antigravity message whose pictures together pass agy's 30 MiB image limit, or whose attachments pass the message's 50 MiB, sends what fits natively and the other pictures by their saved path, never refused whole",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const attachmentsDir = yield* fs.makeTempDirectoryScoped();
      // Four 9 MiB pictures: each under the 10 MiB picture limit, 36 MiB together.
      const pictures = [1, 2, 3, 4].map(
        (n) =>
          ({
            ...picture,
            id: `thread-1-picture-${n}`,
            name: `screen-${n}.png`,
          }) satisfies ChatAttachment,
      );
      for (const attachment of pictures) {
        const filePath = resolveAttachmentPath({ attachmentsDir, attachment });
        expect(filePath).not.toBeNull();
        yield* fs.writeFile(filePath!, new Uint8Array());
        yield* fs.truncate(filePath!, 9 * 1024 * 1024);
      }
      const blocks = yield* buildAntigravityPrompt({
        input: "Look at these.",
        attachments: pictures,
        attachmentsDir,
      });

      // The report fills the message's 50 MiB exactly; the small picture overflows it.
      const fullDir = yield* fs.makeTempDirectoryScoped();
      for (const [attachment, bytes] of [
        [report, PROVIDER_SEND_TURN_MAX_FILE_BYTES],
        [picture, 1],
      ] as const) {
        const filePath = resolveAttachmentPath({ attachmentsDir: fullDir, attachment });
        expect(filePath).not.toBeNull();
        yield* fs.writeFile(filePath!, new Uint8Array());
        yield* fs.truncate(filePath!, bytes);
      }
      const full = yield* buildAntigravityPrompt({
        input: "Look at these.",
        attachments: [report, picture],
        attachmentsDir: fullDir,
      });

      expect({
        pastImageLimit: blocks.map((block) => block.type),
        pastMessageLimit: full.map((block) => block.type),
      }).toEqual({
        pastImageLimit: ["text", "image", "image", "image"],
        pastMessageLimit: ["text", "resource_link"],
      });
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/provider/acp/AntigravityAcpSupport.ts | const EAGER_MCP_SERVERS_RELEASE = "1.5.26"; → const EAGER_MCP_SERVERS_RELEASE = "1.5.31";
it("AP-EAGERMCP: A conversation's agy from 1.5.26, which offers a session's tool servers only on demand, is told to load each of them up front, so the model sees the thread's own tools; an older or unknown agy, or a session without servers, is told nothing", () => {
  const crew = { type: "http", name: "crew", url: "http://127.0.0.1:1/mcp", headers: [] } as const;
  expect({
    current: antigravitySessionMeta("1.5.30", [crew]),
    first: antigravitySessionMeta("1.5.26", [crew]),
    older: antigravitySessionMeta("1.5.25", [crew]),
    unknown: antigravitySessionMeta(null, [crew]),
    unreadable: antigravitySessionMeta("nightly", [crew]),
    noServers: antigravitySessionMeta("1.5.30", []),
  }).toEqual({
    current: { antigravity: { eagerMcpServers: ["crew"] } },
    first: { antigravity: { eagerMcpServers: ["crew"] } },
    older: undefined,
    unknown: undefined,
    unreadable: undefined,
    noServers: undefined,
  });
});

// witness: apps/server/src/provider/acp/AntigravityProfileMcp.ts | "MCP_SERVER_STATUS_READY", → "MCP_SERVER_STATUS_READY", "MCP_SERVER_STATUS_PENDING",
it("AP-MCPREADY: A new Antigravity session's first prompt waits until agy reports each of its profile's MCP servers ready, failed or turned off by an admin; one still pending or not yet reported holds it, so the first turn never runs without the Zerops tools; a server agy reports that the profile does not list, such as the session's own, is ignored", () => {
  const names = ["zerops", "docs"];
  const zeropsReady = { spec: { serverName: "zerops" }, status: "MCP_SERVER_STATUS_READY" };
  const docs = (status: string) => ({ spec: { serverName: "docs" }, status });
  const settled = (states: ReadonlyArray<{ spec: { serverName: string }; status?: string }>) =>
    antigravityProfileMcpSettled(names, { states });
  expect({
    pending: settled([zeropsReady, docs("MCP_SERVER_STATUS_PENDING")]),
    unreported: settled([zeropsReady]),
    noStatus: settled([zeropsReady, { spec: { serverName: "docs" } }]),
    ready: settled([zeropsReady, docs("MCP_SERVER_STATUS_READY")]),
    failed: settled([zeropsReady, docs("MCP_SERVER_STATUS_ERROR")]),
    disabledByAdmin: settled([zeropsReady, docs("MCP_SERVER_STATUS_DISABLED_BY_ADMIN")]),
    sessionServerOnly: settled([
      { spec: { serverName: "crew" }, status: "MCP_SERVER_STATUS_READY" },
    ]),
  }).toEqual({
    pending: false,
    unreported: false,
    noStatus: false,
    ready: true,
    failed: true,
    disabledByAdmin: true,
    sessionServerOnly: false,
  });
});

// witness: apps/server/src/provider/acp/AntigravityProtocol.ts | return { open: true, running }; → return { open: !running.has(update.id), running };
it("AP-AGYSELFEND: A reply agy started by itself is over only once agy's usage report came after everything else of it, however long agy is silent: a call it started since its last report keeps it going until the call is back and agy reports again, and a call still running when a later report came, a command agy went on without, holds nothing; breaks: a deploy agy waits on in a reply of its own reads done with its call unreturned, and agy's words after the deploy never reach the person", () => {
  const usage = { kind: "usage" } as const;
  const said = { kind: "said" } as const;
  const call = (id: string, status?: string): AntigravitySelfReplyUpdate => ({
    kind: "call",
    id,
    status,
  });
  const over = (updates: ReadonlyArray<AntigravitySelfReplyUpdate>) =>
    antigravitySelfReplyOver(
      updates.reduce<AntigravitySelfReply>(
        (reply, update) => antigravitySelfReplyAfter(reply, update) ?? reply,
        { open: true, running: new Set() },
      ),
    );
  expect({
    saidOnly: over([said]),
    saidThenUsage: over([said, usage]),
    waitsOnDeploy: over([said, usage, call("deploy", "inProgress")]),
    deployProgress: over([said, usage, call("deploy", "inProgress"), call("deploy", "inProgress")]),
    deployBackThenUsage: over([
      usage,
      call("deploy", "inProgress"),
      call("deploy", "completed"),
      said,
      usage,
    ]),
    leftAtWork: over([usage, call("dev", "inProgress"), said, usage]),
    leftAtWorkEnds: over([usage, call("dev", "inProgress"), said, usage, call("dev", "completed")]),
    stateless: over([said, usage, call("other")]),
  }).toEqual({
    saidOnly: false,
    saidThenUsage: true,
    waitsOnDeploy: false,
    deployProgress: false,
    deployBackThenUsage: true,
    leftAtWork: true,
    leftAtWorkEnds: false,
    stateless: true,
  });
});
