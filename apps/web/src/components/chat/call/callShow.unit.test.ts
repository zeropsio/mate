import { said, now as checkNow } from "@t3tools/shared/__fixtures__/changeOffers";
import type { AppAddress } from "@t3tools/client-runtime/data/projections/place";
import { describe, expect, it } from "vite-plus/test";

import { VoicePageWord } from "@t3tools/contracts";
import { launcherActions, RIGHT_PANEL_KINDS, type RightPanelKind } from "~/rightPanelKinds";

import { planShow, type PanelPage, type ShowChange, type ShowNow } from "./callShow";

const page = (kind: PanelPage["kind"], label: string, available = true): PanelPage => ({
  kind,
  label,
  available,
  unavailableHint: `${label} isn’t here yet.`,
});
const PAGES = [
  page("browser", "Browser"),
  page("vault", "Vault"),
  page("data", "Data", false),
  page("terminal", "Terminal"),
];

const change = (number: number, title: string, over: object = {}) =>
  ({
    number,
    title,
    state: "open",
    mateProjectId: "nova",
    updatedAt: `2026-12-27T10:0${number}:00Z`,
    ...over,
  }) as ShowChange;
const CHANGES = [
  change(1, "Zelené tlačítko"),
  change(2, "Tmavý košík"),
  change(3, "Tmavá patička"),
  change(4, "Přihlášení", { mateProjectId: "ben" }),
  change(5, "Starý košík", { state: "closed" }),
];

const address = (kind: AppAddress["kind"], host: string, over: Partial<AppAddress> = {}) =>
  ({
    key: host,
    host,
    url: `https://${host}`,
    place: kind === "main" ? "preview" : kind,
    kind,
    state: "live",
    answers: "serves",
    open: true,
    listed: true,
    tab: host,
    line: [host],
    versionKey: undefined,
    mate: { projectId: "nova", name: "Nova" },
    ...over,
  }) as AppAddress;
const draftOf = (number: number, over: Partial<AppAddress> = {}) =>
  address("draft", `draft-${number}.example`, { change: { number }, ...over });

/** Each change follows to its own address here, as `copyFollowOf` finds it. */
const now = (over: Partial<ShowNow> = {}): ShowNow => {
  const addresses = over.addresses ?? [draftOf(1), draftOf(2)];
  return {
    pages: PAGES,
    addresses,
    read: "ready",
    from: { kind: "conversation", mateProjectId: "nova" },
    making: [],
    working: false,
    changes: CHANGES,
    worked: undefined,
    follow: (number) => {
      const url = addresses.find((each) => each.change?.number === number)?.url;
      return url === undefined ? { kind: "checking" } : { kind: "runs", url };
    },
    mergedDoor: () => undefined,
    mateName: (projectId) => (projectId === "ben" ? "Ben" : undefined),
    card: () => undefined,
    gate: () => ({ g: "unread" }),
    review: null,
    covers: { panel: false, design: false },
    ...over,
  };
};
const opened = ({ opens }: ReturnType<typeof planShow>) =>
  opens === null
    ? null
    : opens.kind === "site"
      ? opens.url.slice("https://".length)
      : opens.kind === "page"
        ? opens.page
        : opens.kind === "change"
          ? opens.number
          : opens.kind;

describe("what a call shows beside the conversation", () => {
  // witness: apps/web/src/components/chat/call/callShow.ts | worked !== undefined && isOpen(worked) → worked === null
  it("VSH-SHOWN: Asked for the version being made, the call opens the one this conversation worked on last, else one it still holds, else the last one merged, else what the browser opens on first, and says which, never Stage for a work only begun; breaks: they are shown another version than the one being worked on", () => {
    const stage = address("stage", "stage.example", { frontDoor: true });
    const dev = address("dev", "dev.example");
    const merged = [change(1, "Zelené tlačítko", { state: "merged" })];
    const table: ReadonlyArray<readonly [Partial<ShowNow>, string | number | null, unknown]> = [
      // Worked on last here, though another conversation holds it.
      [{ making: [1], worked: 2 }, 2, "Tmavý košík, its Draft"],
      [{ making: [2], worked: 1 }, 1, "Zelené tlačítko, its Draft"],
      [
        {
          making: [2],
          changes: [change(1, "Zelené tlačítko", { state: "merged" }), change(2, "Tmavý košík")],
          worked: 1,
        },
        2,
        "Tmavý košík, its Draft",
      ],
      // Of two it holds, the one moved last.
      [{ making: [1, 2] }, 2, "Tmavý košík, its Draft"],
      [{ worked: 2 }, 2, "Tmavý košík, its Draft"],
      [{ making: [5], worked: 1 }, 1, "Zelené tlačítko, its Draft"],
      [{ worked: 3 }, 3, "Tmavá patička"],
      [{ addresses: [stage], worked: 5 }, "stage.example", "Stage"],
      [{ addresses: [stage] }, "stage.example", "Stage"],
      [
        { addresses: [stage], working: true },
        null,
        expect.stringMatching(/^the work has only begun.*Stage opens when asked/u),
      ],
      [
        { changes: merged, worked: 1, working: true },
        null,
        expect.stringMatching(/^the work has only begun/u),
      ],
      [{ addresses: [] }, null, "no version runs yet"],
      [{ changes: undefined, read: "reading" }, null, "the versions are still being read"],
      // A Mate in no application.
      [{ changes: undefined, working: true, addresses: [dev] }, "dev.example", "its Draft"],
      [{ addresses: [], read: "reading" }, null, "it is still being read"],
      [{ read: "unavailable", worked: 1 }, null, "this application isn't available"],
    ];
    for (const [over, opens, says] of table) {
      const plan = planShow("change", null, now(over));
      expect([opened(plan), plan.answer.shown ? plan.answer.now : plan.answer.why]).toEqual([
        opens,
        says,
      ]);
    }
  });

  // witness: apps/web/src/components/chat/call/callShow.ts | if (fit?.length === 1) return showChange( → if (fit !== undefined) return showChange(
  it("VSH-SHOWNAMED: A version is opened by its number or by words that stand in one title alone, whatever their case and accents; with none or several nothing opens and the call is told which there are, and another Mate's is said to be that Mate's; breaks: a guess is opened as the one they named", () => {
    const table: ReadonlyArray<readonly [string, number | null, unknown]> = [
      ["2", 2, { shown: true }],
      ["#2", 2, { shown: true }],
      ["zelene TLACITKO", 1, { shown: true }],
      // A name that ends in a digit is no number.
      ["MP3", null, { shown: false, why: "no version of this Mate fits that name" }],
      // A closed one of that name does not stand in the way.
      ["košík", 2, { shown: true }],
      [
        "tmav",
        null,
        {
          shown: false,
          why: "several versions fit that name",
          others: [
            { number: 3, title: "Tmavá patička", where: expect.stringMatching(/being checked/u) },
            { number: 2, title: "Tmavý košík", where: "its Draft" },
          ],
        },
      ],
      [
        "platby",
        null,
        {
          shown: false,
          why: "no version of this Mate fits that name",
          others: [{ number: 3 }, { number: 2 }, { number: 1 }],
        },
      ],
      ["4", null, { shown: false, why: "it is Ben's, and opens in Ben's conversation" }],
    ];
    for (const [which, opens, answer] of table) {
      const plan = planShow("change", which, now());
      expect([which, opened(plan)]).toEqual([which, opens]);
      expect(plan.answer).toMatchObject(answer as object);
    }
    expect(planShow("change", "zelené", now({ changes: undefined })).opens).toBeNull();
  });

  // witness: apps/web/src/components/chat/call/callShow.ts | ...(view.kind === "asleep" ? { wakes: target.url } : {}), →
  it("VSH-SHOWNOTE: The call says of a version what the browser shows of it: where it runs, that it is checked, failed or not read, that a sleeping one is woken, and that on a narrow window it covers the conversation; breaks: an empty page is announced as the version", () => {
    const noted = (over: Partial<ShowNow>, which = "3") => {
      const { answer } = planShow("change", which, now(over));
      return answer.shown ? answer.note : answer.why;
    };
    expect(noted({})).toMatch(/^it is being checked/u);
    expect(noted({ follow: () => ({ kind: "failed" }) })).toMatch(/^it didn’t pass its check/u);
    expect(noted({ follow: () => undefined })).toMatch(/still being read/u);
    expect(noted({}, "2")).toBeUndefined();
    const built = (state: string, over: object = {}) => ({
      changes: [
        change(2, "Tmavý košík", {
          said,
          previewBuild: {
            id: "build",
            state,
            origin: "accept",
            check: {
              says: { ...checkNow, word: state === "building" ? "checking" : "failed" },
              reason: "reported",
              total: null,
              done: null,
            },
          },
          ...over,
        }),
      ],
    });
    expect(noted(built("building"), "2")).toMatch(/being checked, and its Draft stands/u);
    const failed = { standing: { draft: { kind: "failed" } } };
    expect(noted(built("failed", failed), "2")).toMatch(/did not pass its check/u);
    expect(noted({ covers: { panel: true, design: true } }, "2")).toMatch(/covers the conv/u);

    const asleep = draftOf(2, { open: false, sleep: { kind: "asleep" } as never });
    const plan = planShow("change", "2", now({ addresses: [asleep] }));
    expect(plan.opens).toEqual({ kind: "change", number: 2, wakes: asleep.url });
    expect(plan.answer).toMatchObject({ note: expect.stringMatching(/asked to wake/u) });

    const main = address("main", "main.example");
    const merged = planShow(
      "change",
      "2",
      now({ addresses: [main], follow: () => ({ kind: "runs", url: main.url }) }),
    );
    expect(merged.answer).toMatchObject({ now: "Tmavý košík, its app" });
  });

  // witness: apps/web/src/components/chat/call/callShow.ts | frontDoor === true || key === merged → frontDoor === true
  it("VSH-SHOWPLACE: The merged app, Stage and Production open at the address people open there, Production only as a link; breaks: the API's address is shown for the app, or Production is framed", () => {
    const addresses = [
      address("stage", "api.stage.example"),
      address("stage", "stage.example", { frontDoor: true }),
      address("production", "shop.example", { frontDoor: true }),
      address("main", "ben.example", { mate: { projectId: "ben", name: "Ben" } }),
    ];
    const stage = planShow("stage", null, now({ addresses }));
    expect([opened(stage), stage.answer]).toEqual([
      "stage.example",
      { shown: true, now: "stage.example" },
    ]);
    const parts = [address("main", "api.example"), address("main", "web.example")];
    const mergedDoor = () => "https://web.example";
    expect(opened(planShow("merged", null, now({ addresses: parts, mergedDoor })))).toBe(
      "web.example",
    );
    const production = planShow("production", null, now({ addresses }));
    expect(opened(production)).toBe("shop.example");
    expect(production.answer).toMatchObject({ note: expect.stringMatching(/own tab/u) });
    expect(planShow("merged", null, now({ addresses }))).toEqual({
      opens: null,
      answer: { shown: false, why: "nothing runs there yet" },
    });
  });

  // witness: apps/web/src/components/chat/call/callShow.ts | if (!page.available) return refused(page.unavailableHint); →
  it("VSH-SHOWPAGE: Of the panel a call can open only the pages its own menu lists for this person, never the terminal, and one that cannot open now says the menu's reason; breaks: a page the person may not see opens by voice", () => {
    expect(planShow("vault", null, now())).toEqual({
      opens: { kind: "page", page: "vault" },
      answer: { shown: true, now: "Vault" },
    });
    expect(planShow("close", null, now({ covers: { panel: true, design: true } }))).toEqual({
      opens: { kind: "close" },
      answer: { shown: true, now: "the conversation, with the panel closed" },
    });
    expect(planShow("data", null, now()).answer).toEqual({
      shown: false,
      why: "Data isn’t here yet.",
    });
    for (const word of ["terminal", "code", "nonsense", "toString"])
      expect(planShow(word, null, now())).toEqual({
        opens: null,
        answer: { shown: false, why: "that page is not offered here" },
      });
    const design = now({
      pages: [page("design", "Design")],
      covers: { panel: false, design: true },
    });
    expect(planShow("design", null, design).answer).toMatchObject({
      note: expect.stringMatching(/covers the conversation/u),
    });
  });

  // witness: apps/web/src/rightPanelKinds.ts | voice: { word: "computers" }, → voice: { never: "" },
  it("VSH-ONELIST: Every page of the panel's own list opens in a call by one word, but for the four that say why not, and Your computers says how one is connected there; breaks: a page added to the panel is unknown to the Mate in a call", () => {
    const all = Object.fromEntries(
      RIGHT_PANEL_KINDS.map((kind) => [kind, "available"]),
    ) as Parameters<typeof launcherActions>[0];
    const pages = launcherActions(all);
    const opens = VoicePageWord.literals.map((word) => {
      const plan = planShow(word, null, now({ pages }));
      return plan.opens?.kind === "page" ? plan.opens.page : undefined;
    });
    const without = new Set<RightPanelKind | undefined>(["browser", "file", "terminal", "express"]);
    expect(opens.toSorted()).toEqual(
      RIGHT_PANEL_KINDS.filter((kind) => !without.has(kind)).toSorted(),
    );
    expect(planShow("computers", null, now({ pages })).answer).toMatchObject({
      now: "Your computers",
      note: expect.stringMatching(
        /^looking at apps works there at any time, .*Let it click now.*; only when they ask how to connect one: .*copy the line/u,
      ),
    });
  });

  // witness: apps/web/src/components/chat/call/callShow.ts | ({ act }) => act !== "open-release", → () => true,
  it("VSH-SIGNS: Asked to accept or merge, the call opens that change's review, a colleague's by its name too, and says which button waits there or that none does; breaks: they hear that a press is enough where there is no button, or another change is put under their hand", () => {
    const offers = [
      { act: "accept", label: "Accept" },
      { act: "accept-merge", label: "Accept & merge" },
    ];
    const cards = new Map([
      [1, { stop: 0, press: { held: "Accept" }, status: { says: "Nova is working" } }],
      [2, { stop: 0, press: { offers } }],
      [4, { stop: 1, press: { running: "Merging…" } }],
      [
        6,
        {
          stop: 2,
          press: { offers: [{ act: "open-release", label: "Review release…" }] },
        },
      ],
    ]);
    const changes = [...CHANGES, change(6, "Logo", { state: "merged" })];
    const at = (over: Partial<ShowNow>) =>
      now({ changes, card: (number) => cards.get(number) as never, ...over });
    const table: ReadonlyArray<readonly [Partial<ShowNow>, string | null, number | null, RegExp]> =
      [
        [{ making: [1], worked: 2 }, null, 2, /^theirs to press there: Accept or Accept & merge$/u],
        [{ worked: 1 }, null, 1, /^no button waits for them there now; Nova is working$/u],
        [{}, "přihlášení", 4, /^pressed already: Merging…$/u],
        [{}, "6", 6, /^it is merged already, and goes live by the next release; no button waits/u],
        [{}, "3", 3, /still being read/u],
        [{ working: true }, null, null, /only begun/u],
        [{}, null, null, /^nothing is being made/u],
        [{}, "tmav", null, /^several changes fit/u],
        [{}, "platby", null, /^no change fits/u],
        [{ changes: undefined, read: "reading" }, null, null, /still being read/u],
      ];
    for (const [over, which, number, says] of table) {
      const { opens, answer } = planShow("review", which, at(over));
      expect(opens).toEqual(number === null ? null : { kind: "review", number });
      expect(answer.shown ? answer.note : answer.why).toMatch(says);
    }
    expect(planShow("review", null, at({ worked: 2 })).answer).toMatchObject({
      now: "the review of Tmavý košík",
    });
    // What closes first is what lies on top.
    expect(planShow("close", null, now({ review: "change:shop#2" })).opens).toEqual({
      kind: "close-review",
    });
  });

  // witness: apps/web/src/components/chat/call/callShow.ts | asks === false ? refused(whose) → true ? refused(whose)
  it("VSH-RELEASES: Asked to release, the call opens the next release where it holds something for them, a press or an ask, and else says why there is nothing to open; breaks: an empty release is opened as one to press, or a call says something went out", () => {
    const ann = { id: "ann", name: "Ann", you: false };
    const request = { kind: "mayAsk", choices: [] };
    const table: ReadonlyArray<readonly [object, boolean, RegExp]> = [
      [{ g: "ready" }, true, /^nothing goes out until they press/u],
      [{ g: "releasing", version: "v4" }, true, /already on its way/u],
      [{ g: "failed", next: null }, true, /did not get there$/u],
      [{ g: "failed", next: "v5" }, true, /releasing again is theirs/u],
      [{ g: "noProduction", first: { kind: "yours", empty: false } }, true, /no production yet/u],
      [{ g: "noProduction", first: { kind: "yours", empty: true } }, false, /^nothing merged/u],
      [
        { g: "noProduction", first: { kind: "waits", says: "Setup first" } },
        false,
        /^Setup first/u,
      ],
      [{ g: "noRelease", says: null, releasers: [ann] }, false, /^the release is for Ann$/u],
      [{ g: "noRelease", says: null, releasers: [ann], request }, true, /for Ann; they can ask/u],
      [{ g: "nothing" }, false, /^nothing merged/u],
      [{ g: "reading" }, false, /still being read/u],
    ];
    for (const [gate, opens, says] of table) {
      const plan = planShow("release", null, now({ gate: () => gate as never }));
      expect([gate, plan.opens]).toEqual([gate, opens ? { kind: "release" } : null]);
      expect(plan.answer.shown ? plan.answer.note : plan.answer.why).toMatch(says);
    }
  });
});
