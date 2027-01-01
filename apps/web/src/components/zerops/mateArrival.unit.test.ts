import { hqKeyWords } from "../../zerops/noticeWords.ts";
import { expect, it } from "vite-plus/test";
import {
  arrivalLink,
  arrivalSentence,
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
      ) ?? (line.startsWith("Wren couldn't be connected.") ? "generic" : "other"));

// witness: apps/web/src/zerops/mateArrival.ts | if (input.link !== "coming" || containerFailed(input.containerStatus)) → if (input.link !== "coming")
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
    "key_without_project",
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

// witness: apps/web/src/zerops/mateArrival.ts | if (!input.signIn.canSignIn) return "sign-in-watching"; → if (false) return "sign-in-watching";
it("MN256: A Mate nobody signed in offers its sign-in only to a person HQ lets operate it, promises it to a colleague but not to the person it was already handed to, and tells a watcher who can; breaks: a colleague is promised the Mate and every sign-in press is refused", () => {
  const needed = (canSignIn: boolean, waitsOnViewer = false) =>
    ({
      kind: "needs-sign-in",
      canSignIn,
      waitsOnViewer,
      need: "first-sign-in",
      line: canSignIn ? "Waiting for your sign-in" : "Waiting for sign-in",
    }) as const;
  const signedIn = {
    kind: "signed-in",
    viewerCanRun: true,
    signedInAgents: ["codex"],
    keyAgents: [],
  } as const;
  // phase, verdict, adder → what the stage says.
  const rows = [
    [null, needed(true), "Mira", "sign-in-colleague"],
    // Mira added it and it was handed to the reader since: it is theirs already.
    [null, needed(true, true), "Mira", "sign-in-plain"],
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

  const named = arrivalSentence(mate, "sign-in-watching", { addedBy: "Karl", ownerName: "Mira" });
  const unnamed = arrivalSentence(mate, "sign-in-watching", { addedBy: "Karl" });
  expect(named).toBe("Only Mira can sign it in. You can watch.");
  expect(unnamed).toBe("Someone who works on its project can sign it in. You can watch.");
  for (const said of [named, unnamed]) expect(said).not.toContain("yours");
});

// witness: apps/web/src/zerops/mateArrival.ts | key_without_project: (name) => → key_without_project_unknown: (name) =>
it("MN-KEYBIRTH: A refused birth and the live notice explain how restoring project access reconnects the Mate", () => {
  const reason = "key_without_project";
  const shown = arrivalLink(mate, {
    link: "coming",
    containerStatus: "ACTIVE",
    refusal: refusal(reason),
    nowMs: NOW,
  }).refused;
  const repair =
    "Give its key access to this project in Zerops again and the Mate reconnects on its own. If the key is gone, hand the Mate over: it gets a new one.";
  // An unfinished birth can't be handed over: its second way is Delete.
  expect(shown?.line).toContain(
    "Give its key access to this project in Zerops again and the Mate reconnects on its own. If the key is gone, delete the Mate and add it again.",
  );
  expect(shown?.details).toBeUndefined();
  const notice = hqKeyWords({ state: "refused", reason }, mate.name);
  expect(notice.headline).toContain("no access to its project");
  expect(notice.secondary).toContain(repair);
  const automated = hqKeyWords({ state: "refused", reason }, mate.name, true);
  expect(automated.secondary).toContain("delete the Mate in its settings");
});
