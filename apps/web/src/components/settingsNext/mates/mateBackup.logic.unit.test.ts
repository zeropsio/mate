import { expect, it } from "vite-plus/test";

import { mateBackupLine, restoredWords } from "./mateBackup.logic";

const clock = "24-hour" as const;
const zone = "Europe/Prague";

// witness: apps/web/src/components/settingsNext/mates/mateBackup.logic.ts | if (status?.kind === "waiting") → if (false)
it("SNM-BACKUP: The Daily backup row says the last copy with its size, a failed copy by its cause beside the last good one with its next try in the failed tone, off as every conversation lost with the disk, and a lost disk's backup that cannot be read yet even while off; breaks: a failure reads as a quiet last copy, or a Mate whose conversations are not back reads as backed up", () => {
  expect(
    mateBackupLine(
      true,
      { kind: "taken", at: "2026-12-19T03:12:00Z", bytes: 142_400_000 },
      clock,
      zone,
    ),
  ).toEqual({ words: "Last copy Dec 19, 04:12 · 142 MB · the 3 latest kept", tone: "muted" });
  expect(
    mateBackupLine(
      true,
      {
        kind: "failed",
        lastAt: "2026-12-18T03:12:00Z",
        why: { kind: "grow-failed", targetGb: 3 },
        retryAt: "2026-12-19T04:12:00Z",
      },
      clock,
      zone,
    ),
  ).toEqual({
    words:
      "Last copy Dec 18, 04:12 · the next failed: storage could not grow to 3 GB · trying again Dec 19, 05:12",
    tone: "failed",
  });
  expect(mateBackupLine(false, { kind: "first" }, clock, zone).words).toBe(
    "Off: if its disk is lost, every conversation is lost",
  );
  expect(mateBackupLine(false, { kind: "waiting", why: "unreachable" }, clock, zone)).toEqual({
    words: "Conversations not back yet: its backup storage is not answering",
    tone: "failed",
  });
  expect(restoredWords("2026-12-18T03:12:00Z", clock, zone)).toMatch(
    /^Restored from the copy of Dec 18, 04:12\./u,
  );
});
