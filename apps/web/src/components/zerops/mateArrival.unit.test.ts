import { expect, it } from "vite-plus/test";
import type { BirthStepState } from "@t3tools/client-runtime/zerops/birthProgress";
import {
  arrivalHeadline,
  arrivalLink,
  arrivalRow,
  arrivalSentence,
  arrivalSteps,
  mateArrivalKind,
  LINK_REFUSAL_WORDS,
} from "../../zerops/mateArrival.ts";

const mate = { name: "Wren", project: "Shop" };
const NOW = Date.parse("2026-11-24T10:00:00.000Z");
const refusal = (code: string) => ({ code, at: "2026-11-24T09:55:00.000Z" });

/** Whose words the line says: a code's own, the generic sentence, or none. */
const said = (line: string | undefined) =>
  line === undefined
    ? "none"
    : (Object.keys(LINK_REFUSAL_WORDS).find((code) =>
        line.startsWith(LINK_REFUSAL_WORDS[code]!(mate.name)),
      ) ?? (line.startsWith("HQ could not link Wren.") ? "generic" : "other"));

// witness: apps/web/src/zerops/mateArrival.ts | if (input.link !== "coming" || containerFailed) → if (input.link !== "coming")
it("MN75: A new Mate HQ says is coming offers no Try now unless its container failed at Zerops, and turns failed with HQ's reason for each refusal code HQ put on its birth, a code this build does not know in its details, its way out its birth's Delete; breaks: Try now on a Mate with no server does nothing, a refused Mate waits as coming forever or offers a Delete HQ does not, or a failed container loses its stop and start", () => {
  const rows = [
    // HQ link, container status at Zerops, refusal → shown kind, verb, whose words, details,
    // Try now, which Delete.
    ["coming", "ACTIVE", null, "none", undefined, "none", undefined, false, "entry"],
    ["coming", undefined, null, "none", undefined, "none", undefined, false, "entry"],
    ...Object.keys(LINK_REFUSAL_WORDS).map(
      (code) =>
        [
          "coming",
          "ACTIVE",
          refusal(code),
          "failed",
          "remove",
          code,
          undefined,
          false,
          "birth",
        ] as const,
    ),
    [
      "coming",
      "ACTIVE",
      refusal("key_lost"),
      "failed",
      "remove",
      "generic",
      "key_lost",
      false,
      "birth",
    ],
    ["coming", "FAILED", null, "none", undefined, "none", undefined, true, "entry"],
    [
      "coming",
      "SERVICE_ACTION_FAILED",
      refusal("key_refused"),
      "none",
      undefined,
      "none",
      undefined,
      true,
      "entry",
    ],
    ["live", "ACTIVE", refusal("key_refused"), "none", undefined, "none", undefined, true, "entry"],
    ["live", "FAILED", null, "none", undefined, "none", undefined, true, "entry"],
    [
      "offline",
      "ACTIVE",
      refusal("not_a_mate"),
      "none",
      undefined,
      "none",
      undefined,
      true,
      "entry",
    ],
  ] as const;
  expect(Object.keys(LINK_REFUSAL_WORDS).toSorted()).toEqual([
    "key_not_sensitive",
    "key_refused",
    "key_too_wide",
    "not_a_mate",
  ]);
  expect(
    rows.map(([link, containerStatus, given]) => {
      const answer = arrivalLink(mate, { link, containerStatus, refusal: given, nowMs: NOW });
      const shown = answer.refused;
      return [
        link,
        containerStatus,
        given,
        shown?.kind ?? "none",
        shown?.kind === "failed" ? shown.verb : undefined,
        said(shown?.line),
        shown?.kind === "failed" ? shown.details : undefined,
        answer.tryNow,
        answer.exit,
      ];
    }),
  ).toEqual(rows);
});

// witness: apps/web/src/zerops/mateArrival.ts | if (progress.linkRefused === true) { → if (false) {
it("MN76: A new Mate whose hello HQ refused stops its arrival's row on the step that waited for that hello, failed, and nowhere else; breaks: the failed page still spins on Starting under its failed headline", () => {
  const birth = (mate: BirthStepState, connect: BirthStepState) =>
    [
      { id: "project", label: "Project", state: "done" },
      { id: "container", label: "Container", state: "done" },
      { id: "mate", label: "Mate", state: mate },
      { id: "connect", label: "Connect", state: connect },
    ] as const;
  const rows = [
    // Mate step, connect step, HQ refused its hello → the row's state, the step it is on.
    ["active", "waiting", false, "running", "start"],
    ["active", "waiting", true, "failed", "start"],
    ["done", "active", true, "failed", "open"],
    ["done", "done", true, "running", "you"],
  ] as const;
  expect(
    rows.map(([mateStep, connect, linkRefused]) => {
      const steps = birth(mateStep, connect);
      const shown = arrivalSteps({ steps, linkRefused }, mate);
      const row = arrivalRow(shown, steps);
      return [mateStep, connect, linkRefused, row.state, shown[row.at]?.id];
    }),
  ).toEqual(rows);
});

// witness: apps/web/src/zerops/mateArrival.ts | if (!input.signIn.canSignIn) return "sign-in-watching"; → if (false) return "sign-in-watching";
it("MN256: A Mate nobody signed in offers its sign-in only to a person HQ lets operate it, and tells a watcher who can; breaks: a colleague is promised the Mate and every sign-in press is refused", () => {
  const needed = (canSignIn: boolean) =>
    ({
      kind: "needs-sign-in",
      canSignIn,
      waitsOnViewer: canSignIn,
      need: "first-sign-in",
      replace: [],
      line: canSignIn ? "Waiting for your sign-in" : "Waiting for sign-in",
    }) as const;
  const signedIn = { kind: "signed-in", viewerCanRun: true } as const;
  // phase, verdict, adder → what the stage says.
  const rows = [
    [null, needed(true), "Mira", "sign-in-colleague"],
    [null, needed(false), "Mira", "sign-in-watching"],
    [null, needed(false), null, "sign-in-watching"],
    [null, needed(true), undefined, "sign-in-plain"],
    [null, needed(false), undefined, "sign-in-watching"],
    // The verdict has not settled: nothing is offered and nothing is refused.
    [null, { kind: "unknown" } as const, "Mira", "question"],
    [null, { kind: "unknown" } as const, undefined, "question"],
    ["sign-in", needed(true), undefined, "sign-in"],
    ["sign-in", needed(false), undefined, "sign-in"],
    [null, signedIn, undefined, "question"],
  ] as const;
  for (const [phase, signIn, addedBy, kind] of rows)
    expect(
      mateArrivalKind({ coming: null, phase, signIn, addedBy }),
      `${phase} ${signIn.kind} ${addedBy}`,
    ).toBe(kind);

  expect(arrivalHeadline(mate, "sign-in-watching")).toBe("Wren isn't signed in yet.");
  const named = arrivalSentence(mate, "sign-in-watching", { addedBy: "Karl", ownerName: "Mira" });
  const unnamed = arrivalSentence(mate, "sign-in-watching", { addedBy: "Karl" });
  expect(named).toBe("Only Mira can sign it in. You can watch.");
  expect(unnamed).toBe("Someone who works on its project can sign it in. You can watch.");
  for (const said of [named, unnamed]) expect(said).not.toContain("yours");
});

// witness: apps/web/src/zerops/mateArrival.ts | if (input.signIn?.kind === "signed-in-outside-mate") → if (false)
it("MN+11: A provider signed in outside Mate says so on the page, offers Mate sign-in to an operator and tells a watcher who can sign in", () => {
  const outside = (canSignIn: boolean) =>
    ({
      kind: "signed-in-outside-mate",
      canSignIn,
      waitsOnViewer: canSignIn,
      need: "outside-mate",
      replace: ["claude-code"],
      line: "Signed in outside this Mate",
    }) as const;
  const rows = [
    [true, "sign-in-outside-mate", "Sign in here to make it yours."],
    [false, "sign-in-outside-mate-watching", "Mira can sign in here. You can watch."],
  ] as const;
  for (const [canSignIn, kind, sentence] of rows) {
    const actual = mateArrivalKind({
      coming: null,
      phase: null,
      signIn: outside(canSignIn),
      addedBy: undefined,
    });
    expect(actual).toBe(kind);
    expect(arrivalHeadline(mate, actual)).toBe("Wren is signed in outside this Mate.");
    expect(arrivalSentence(mate, actual, { ownerName: "Mira" })).toBe(sentence);
  }
});
