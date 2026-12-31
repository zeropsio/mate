import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";

import { holdTokens, leaveOutHeldTokens } from "./heldTokens.ts";

const inTheProject = () => ({
  CLAUDE_CODE_OAUTH_TOKEN: "oat-old",
  NEBIUS_API_KEY: "nebius-old",
  DATABASE_URL: "postgres://db",
});

// witness: apps/server/src/zerops/heldTokens.ts | kept.value.includes(print) → false
it.effect(
  "RH-TOKEN-HELD: The AI tokens a Mate ran on in the organization it left are used no more, after a restart too, while a new token in the same variable and every other variable stay; breaks: the former organization goes on paying for the new one's work",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const stateDir = yield* fs.makeTempDirectoryScoped({ prefix: "mate-held-" });
      const before: Record<string, string | undefined> = inTheProject();
      yield* leaveOutHeldTokens(stateDir, before);
      expect(before).toEqual(inTheProject());

      expect(yield* holdTokens(stateDir, before)).toBe(true);
      expect(before).toEqual({ DATABASE_URL: "postgres://db" });

      const restarted: Record<string, string | undefined> = inTheProject();
      yield* leaveOutHeldTokens(stateDir, restarted);
      expect(restarted).toEqual({ DATABASE_URL: "postgres://db" });
      const given = { ...inTheProject(), CLAUDE_CODE_OAUTH_TOKEN: "oat-new" };
      yield* leaveOutHeldTokens(stateDir, given);
      expect(given).toEqual({
        CLAUDE_CODE_OAUTH_TOKEN: "oat-new",
        DATABASE_URL: "postgres://db",
      });

      // A second move holds the new one beside the first, and no value is on the disk.
      expect(yield* holdTokens(stateDir, given)).toBe(true);
      const again: Record<string, string | undefined> = inTheProject();
      yield* leaveOutHeldTokens(stateDir, again);
      expect(again).toEqual({ DATABASE_URL: "postgres://db" });
      const [file] = yield* fs.readDirectory(stateDir);
      const kept = yield* fs.readFileString(`${stateDir}/${file}`);
      expect(kept).not.toMatch(/oat-|nebius-/);
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/zerops/heldTokens.ts | if (!written) return false; → if (false) return false;
it.effect(
  "RH-TOKEN-UNKEPT: A hold that cannot be written is told and leaves the tokens for the next try, and a list that cannot be read lets no token through; breaks: a restart brings back a token nobody knows is the former organization's",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const stateDir = yield* fs.makeTempDirectoryScoped({ prefix: "mate-held-" });
      const environment: Record<string, string | undefined> = inTheProject();
      yield* fs.makeDirectory(`${stateDir}/held-tokens.json`);
      expect(yield* holdTokens(stateDir, environment)).toBe(false);
      expect(environment).toEqual(inTheProject());
      yield* leaveOutHeldTokens(stateDir, environment);
      expect(environment).toEqual({ DATABASE_URL: "postgres://db" });
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);
