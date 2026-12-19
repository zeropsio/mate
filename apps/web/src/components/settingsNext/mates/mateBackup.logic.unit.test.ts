import { expect, it } from "vite-plus/test";

import { mateBackupLine } from "./mateBackup.logic";

// witness: apps/web/src/components/settingsNext/mates/mateBackup.logic.ts | if (status?.kind === "restore-waits") → if (false)

const clock = "24-hour" as const;
const zone = "Europe/Prague";

it("SNM-BACKUP: The Daily backup row says the last copy with its size and storage, a failed copy by its cause beside the last good one in the failed tone, off as a lost disk starting fresh, and a restore waiting on the bucket even while off; breaks: a failure reads as a quiet last copy, or a Mate that runs fresh on a lost disk reads as backed up", () => {
  expect(
    mateBackupLine(
      true,
      { kind: "taken", at: "2026-12-19T03:12:00Z", bytes: 142_400_000, quotaGb: 1 },
      clock,
      zone,
    ),
  ).toEqual({
    words: "Last copy Dec 19, 04:12 · 142 MB · 3 days kept · storage 1 GB, grows as needed",
    tone: "muted",
  });
  expect(
    mateBackupLine(
      true,
      { kind: "failed", lastAt: "2026-12-18T03:12:00Z", why: { kind: "grow-failed", targetGb: 3 } },
      clock,
      zone,
    ),
  ).toEqual({
    words:
      "Last copy Dec 18, 04:12 · the next one failed: storage could not grow to 3 GB, trying again in an hour",
    tone: "failed",
  });
  expect(
    mateBackupLine(
      true,
      { kind: "failed", lastAt: null, why: { kind: "over-limit", neededGb: 104 } },
      clock,
      zone,
    ).words,
  ).toBe(
    "No copy yet · the next one failed: it needs 104 GB, over the 100 GB storage limit, trying again in an hour",
  );
  expect(mateBackupLine(false, { kind: "first" }, clock, zone)).toEqual({
    words: "Off: a lost disk starts fresh",
    tone: "muted",
  });
  expect(
    mateBackupLine(false, { kind: "restore-waits", since: "2026-12-19T03:12:00Z" }, clock, zone)
      .tone,
  ).toBe("failed");
  expect(mateBackupLine(true, undefined, clock, zone).words).toBe(
    "A copy each day in its project, so a lost disk comes back",
  );
});
