import { expect, it } from "vite-plus/test";

import { STOP_WORDS } from "../phaseWords.ts";
import { currentWorkLine, mateDot } from "../mateLine.ts";
import { workChangeTone } from "../mateNextStep.ts";
import { workLine, workRungTone } from "./workLadder.ts";
import { workStep } from "./workStep.ts";

const reader = { mateName: "Wren", person: () => undefined };
const at = "2026-12-03T08:00:00Z";

// witness: packages/client-runtime/src/zerops/work/workLadder.ts | if (row.cell === "C8" || row.cell === "M14b") return "failed"; → if (row.cell === "C8" || row.cell === "C13" || row.cell === "M14b") return "failed";
it("WSA160: A change a disconnected GitHub blocks waits on the reader HQ asks to reconnect on the menu, the pill, the Board and compact change rows alike, and on nobody else, never failed; breaks: the Board paints it red while the menu and the pill say it waits on you", () => {
  const key = "c:web:25";
  const standing = {
    draft: null,
    change: { kind: "blocked", reason: "GitHub disconnected" },
  } as const;
  const reconnect = { kind: "reconnect", since: at } as const;
  const title = "Refresh app search";
  const nav = { key, title, state: "checked", standing, liveTag: null, busy: [], failed: [] };
  const row = {
    change: { repo: "web", number: 25 },
    mine: true,
    mate: "wren",
    title,
    state: "checked",
    standing,
  } as const;

  const asked = workStep({ ...row, ask: reconnect }, reader);
  expect(asked).toMatchObject({ cell: "C13", waits: true });
  expect(asked.tone).not.toBe("failed");
  expect(workRungTone(asked)).toBe("your-turn");
  expect(workChangeTone(asked)).toBe("attention");
  expect(mateDot(currentWorkLine({ work: nav }, [], { [key]: reconnect }), false)).toBe(
    "attention",
  );

  const unasked = workStep({ ...row, ask: null }, reader);
  expect(unasked).toMatchObject({ cell: "C13", waits: false });
  expect(workRungTone(unasked)).toBe("quiet");
  expect(workChangeTone(unasked)).toBe("off");
  expect(mateDot(currentWorkLine({ work: nav }, [], {}), false)).toBeUndefined();
});

const REACHES = { production: true } as const;

// witness: packages/client-runtime/src/zerops/work/workLadder.ts | phase === null ? [] : workLiveStop(state, reach) ? rungOrder : rungOrder.slice(0, 3) → workLiveStop(state, reach) ? rungOrder : rungOrder.slice(0, 3)
it("WSA96: The Work ladder lights In progress, In review, Merged or Live at the phase HQ records. Backlog is unlit, work HQ does not say can reach Production has three stops, and ended work has no ladder", () => {
  const drawn = (line: ReturnType<typeof workLine>) => ({
    names: line.stops.map(({ name }) => name),
    lit: line.stops[line.at]?.name,
  });
  const code = [...STOP_WORDS];
  const [progress, review, merged, live] = STOP_WORDS;
  expect(drawn(workLine("notStarted", REACHES))).toEqual({ names: code, lit: undefined });
  expect(drawn(workLine("making", REACHES))).toEqual({ names: code, lit: progress });
  expect(drawn(workLine("checked", REACHES))).toEqual({ names: code, lit: review });
  expect(drawn(workLine("merged", REACHES))).toEqual({ names: code, lit: merged });
  expect(drawn(workLine("live", undefined))).toEqual({ names: code, lit: live });
  expect(drawn(workLine("merged", { production: false, reason: "not-production" }))).toEqual({
    names: code.slice(0, 3),
    lit: merged,
  });
  expect(drawn(workLine("merged", undefined))).toEqual({ names: code.slice(0, 3), lit: merged });
  expect(drawn(workLine("ended", REACHES))).toEqual({
    names: [],
    lit: undefined,
  });
});
