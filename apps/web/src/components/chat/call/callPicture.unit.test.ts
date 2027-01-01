import { handOffers, now } from "@t3tools/shared/__fixtures__/changeOffers";
import { checkWords } from "@t3tools/client-runtime/zerops";
import type { ChangeCardRead } from "@t3tools/client-runtime/data/projections/changeCardOf";
import type { WorkProcess } from "@t3tools/client-runtime/zerops/work/processSteps";
import { describe, expect, it } from "vite-plus/test";

import { FITS, tokensAtMost } from "~/zerops/voice/call/callFits";

import { changesStand, inSightOf, type PictureNow, aroundWords } from "./callPicture";
import type { ShowNow } from "./callShow";

const AT = Date.parse("2026-12-28T14:24:00Z");
const mate = (name: string) => ({ id: name.toLowerCase(), name, tint: "violet" }) as const;
const ida = { id: "ida", name: "Ida" };

const card = (
  number: number,
  title: string,
  process: object,
  over: Partial<ChangeCardRead> = {},
): ChangeCardRead => ({
  number,
  title,
  mate: mate("Nova"),
  person: ida,
  facts: { app: "Shop" },
  process: {
    process: "work",
    mate: over.mate ?? mate("Nova"),
    owner: ida,
    step: { state: "making", word: "", tone: "quiet", waits: false },
    ...process,
  } as unknown as WorkProcess,
  ...over,
});
const says = {
  ...now,
  word: "checking",
  label: "Checking",
  line: "Checking",
  moving: true,
  since: "2026-12-28T14:20:00Z",
};
const checking = {
  offered: {
    reading: { ...handOffers(), now: says },
    order: [],
    accepts: [],
    check: checkWords({
      origin: "accept",
      id: "build",
      check: { says, reason: "taken", total: null, done: null },
    }),
  },
  at: "checking",
  accepted: {},
  checkFrom: "2026-12-28T14:20:00Z",
  check: [
    { name: "web", state: "done" },
    { name: "api", state: "running" },
  ],
};
const waits = {
  offered: {
    reading: handOffers("accept"),
    order: ["accept"],
    accepts: [{ act: "accept-draft", label: "Accept" }],
  },
  at: "draft",
  draft: 4,
  step: { state: "making", word: "ready to accept", tone: "quiet", waits: true },
};
const live = { at: "live", live: { tag: "v13" } };

const picture = (over: Partial<PictureNow> = {}): PictureNow => ({
  at: AT,
  lostSince: null,
  inSight: { is: "nothing" },
  made: "none",
  now: undefined,
  cards: { own: [], others: [], more: 0 },
  places: null,
  computers: undefined,
  ...over,
});
const lines = (over: Partial<PictureNow>, reads: "cs" | "en" | "head" = "cs") =>
  aroundWords(picture(over), reads).split("\n");

describe("what stands around a call", () => {
  // witness: apps/web/src/components/chat/call/callPicture.ts | const inWork = own.find(({ number }) => number === now.now); → const inWork = own.at(0);
  it("VSH-PICTURE: The picture names what is before the person, the version made here as its card says it, whose change elsewhere waits for a press, and the places; breaks: asked what goes on, the voice speaks of another version than the one being made", () => {
    const told = lines({
      inSight: { is: "app", change: "Platba kartou", where: "its Draft" },
      made: "change",
      now: 7,
      cards: {
        own: [card(3, "Patička", live), card(7, "Platba kartou #7", checking)],
        others: [card(4, "Košík", waits, { mate: mate("Ben") })],
        more: 3,
      },
      places: {
        production: { label: "prod", state: "releasing", version: "v12", next: "v13", waiting: 2 },
        stages: { label: "stage", state: "ok" },
      } as PictureNow["places"] & object,
    });
    expect(told[1]).toBe('Před sebou má: prohlížeč, "Platba kartou", its Draft.');
    expect(told[2]).toMatch(/^Tady se dělá: "Platba kartou": .*Checking.*od \d+:20/u);
    expect(told[3]).toMatch(/^Stage: Running\. Production: Deploying, v13, v12 serves, .*: 2\.$/u);
    expect(told[4]).toMatch(/^Odsud taky: "Patička": .*Live in v13/u);
    expect(told[5]).toMatch(/^Jinde: "Košík" \(Ben\): .*čeká na něj, na tlačítko Accept/u);
    expect(told[6]).toContain("3");
    expect(told.join(" ")).not.toContain("#");
  });

  // witness: apps/web/src/components/chat/call/callPicture.ts | production.state === "stopped" || production.state === "down" → production.state === "down"
  it("VSH-PLACESTANDS: A stopped Production serves nothing, and a release nobody knows the end of is not told as failed; breaks: the voice says the app runs while it is stopped", () => {
    const production = (over: object) =>
      lines({
        places: { production: { label: "prod", version: "v12", ...over } } as PictureNow["places"],
      })[3];
    expect(production({ state: "stopped" })).toBe("Production: Stopped, v12.");
    expect(production({ state: "failed" })).toContain("v12 serves");
    expect(production({ state: "failed", releaseUnknown: true })).toBe(
      "Production: Deploy status unknown, v12 serves.",
    );
  });

  // witness: apps/web/src/components/chat/call/callPicture.ts | made === "unread" || made === "change" ? words.unread : words[made] → made === "unread" ? words.unread : words[made as "none"]
  it("VSH-UNKNOWN: Changes not read yet, a work without a version, no version made and no application each say so, and a lost line says since when it is not known; breaks: the voice says nothing is being made where it only does not know", () => {
    const [unread, unreadCard, begun, none, alone] = [
      lines({ made: "unread", cards: null }),
      lines({ made: "change", now: 7, cards: null }),
      lines({ made: "begun" }),
      lines({ made: "none" }),
      lines({ made: null, cards: null }),
    ].map((told) => told[2]);
    expect(unread).toContain("nejsou načtené");
    expect(unreadCard).toBe(unread);
    expect(begun).toContain("teprve začala");
    expect(none).toContain("Žádná verze");
    expect(alone).toBeUndefined();
    expect(lines({ lostSince: AT - 240_000 })[1]).toMatch(/^Od \d+:20 nevím/u);
    expect(lines({ lostSince: AT - 240_000 }, "en")[1]).toMatch(/^Not known since/u);
  });

  // witness: apps/web/src/components/chat/call/callPicture.ts | while (lines.length > 1 && tokensAtMost(lines.join("\n")) > MOST_TOKENS) lines.pop(); →
  it("VSH-FITS: However much goes on, the picture stays within what the voice may be told, its last lines falling off whole, and the head reads it with numbers; breaks: a long picture is cut in the middle of what is said, or not taken at all", () => {
    const long = "Velmi dlouhý název změny, který popisuje úplně všechno, co se v ní děje";
    const others = [1, 2, 3, 4].map((number) =>
      card(number, `${number} ${long}`, waits, { mate: mate("Ben") }),
    );
    const own = [5, 6, 7, 8].map((number) => card(number, `${number} ${long}`, checking));
    const over = { made: "change", now: 8, cards: { own, others, more: 9 } } as const;
    const told = aroundWords(picture(over), "cs");
    expect(tokensAtMost(told)).toBeLessThanOrEqual(FITS - 30);
    expect(told).toContain(`Tady se dělá: "8 ${long}"`);
    expect(told.endsWith(".")).toBe(true);
    expect(lines(over, "head")[2]).toContain("(#8)");
  });

  // witness: apps/web/src/components/chat/call/callComputers.ts | words[one.presence], → words.here,
  it("VSH-COMPUTERS: The picture says of each connected computer whether it answers, what the Mate may do there, that it was stopped, and what runs, and where one is connected while there is none; breaks: asked about their Mac, the Mate does not know of the page or says a sleeping one is ready", () => {
    const mac = (over: object = {}, computer: object = {}) => ({
      id: "m1",
      computer: {
        name: "Studio",
        system: "mac",
        version: "26",
        confined: false,
        apps: "off",
        missing: [],
        level: "programs",
        ...computer,
      },
      presence: "here",
      runs: [],
      inUse: false,
      made: [],
      ...over,
    });
    const view = (computers: ReadonlyArray<object>) => ({
      computers: { computers, unreadable: false } as unknown as PictureNow["computers"],
    });
    const told = (computers: ReadonlyArray<object>, reads: "cs" | "en" | "head" = "en") =>
      lines(view(computers), reads).slice(3).join("\n");
    const run = (label: string, ago: number) => ({ id: label, label, startedAt: AT - ago });
    const page = "Their computers, the panel's page Your computers: ";
    const programs = "you may use its programs, files and accounts";
    expect(told([])).toBe(`${page}none is connected, they connect one from there.`);
    expect(told([], "cs")).toMatch(/^Jeho počítače, stránka panelu Your computers: žádný není/u);
    expect(
      told([
        mac({ runs: [run("render", 60_000), run("ls", 500)] }, { apps: "on" }),
        mac({ id: "p1", presence: "away" }, { name: "PC", system: "windows", level: "files" }),
      ]),
    ).toBe(
      [
        `${page.replace(": ", ", 2 of them: ")}"Studio" (Mac), connected, ${programs}, you see and use apps there, running there: render.`,
        `Another of their computers: "PC" (Windows), does not answer now (asleep, off or without a connection), as it last said, and that may have changed: you may only exchange files with it.`,
      ].join("\n"),
    );
    expect(told([mac({ presence: "away" })], "cs")).toContain(
      "jak řekl naposledy a mohlo se to změnit: smíš používat jeho programy",
    );
    expect(told([mac({ runs: [run("ls", 500)] })], "head")).toContain("running there: ls");
    const stopped = mac({}, { stopped: 1, apps: "on" });
    expect(told([stopped])).toMatch(/connected, they stopped you there, and you may do nothing/u);
    expect(told([stopped])).not.toMatch(/you may use|you see/u);
    expect(told([stopped], "cs")).toContain("zastavil tě tam a nic tam nesmíš");
    expect(told([stopped], "cs")).not.toMatch(/smíš používat|vidíš a ovládáš/u);
    const over = mac({ takesGoAhead: true }, { loan: { kind: "work", over: 1 }, apps: "on" });
    expect(told([over])).toContain("until they lend it again, at that computer");
    expect(told([over], "cs")).toContain("dokud ti ho u toho počítače zase nepůjčí");
    expect(told([over])).not.toMatch(/you may use|you see|Let it click/u);
    // Their word that it may click now is told while it holds, and never of a computer that stopped it.
    const takes = { takesGoAhead: true };
    const goesOn = { ...takes, goAhead: {} };
    expect(told([mac(takes, { apps: "on" })])).toContain(
      "you can look there at any time; while they use it your clicks and typing wait, until they press Let it click now on that page",
    );
    expect(told([mac(takes, { apps: "on" })], "cs")).toContain(
      "dokud na té stránce nestiskne Let it click now",
    );
    expect(told([mac(takes, { apps: "asking" })])).not.toContain("Let it click now");
    expect(told([mac(goesOn, { apps: "on" })])).not.toContain("clicks and typing wait");
    expect(told([mac(goesOn, { apps: "on" })])).toContain("you may click and type there now");
    expect(told([mac(goesOn, { apps: "on", stopped: 1 })])).not.toContain("click and type");
    // Asked for is not allowed yet.
    const asked = told([mac({}, { apps: "asking" })]);
    expect(asked).toContain(`${programs}, apps wait there for their yes`);
    expect(asked).not.toContain("you see and use apps");
    expect(told([mac({}, { level: "newer", apps: "on" })])).not.toContain("you may use");
    // Too many to hold: the one that answers stays, and how many there are.
    const many = Array.from({ length: 6 }, (_, at) =>
      mac({ id: `m${at}`, presence: at === 5 ? "here" : "away" }, { name: `M${at}`, stopped: 1 }),
    );
    const others = Array.from({ length: 9 }, (_, at) =>
      card(20 + at, `Košík ${at}`, waits, { mate: mate("Ben") }),
    );
    for (const reads of ["cs", "en", "head"] as const) {
      const all = lines({ ...view(many), cards: { own: [], others, more: 0 } }, reads);
      expect(all[3]).toMatch(/(?:celkem 6|6 of them): "M5" \(Mac\), (?:připojený|connected)/u);
    }
    expect(lines({ computers: "unavailable" }, "en")[3]).toContain("can't be read now");
    expect(lines({ computers: undefined })[3]).toBeUndefined();
  });

  // witness: apps/web/src/components/chat/call/callPicture.ts | if (!shown) return { is: "hidden" }; →
  it("VSH-INSIGHT: A hidden tab, an open review, a design, a page of the panel and a Draft in the browser are each named as what the person has before them; breaks: the voice speaks of a page that is not on their screen", () => {
    const url = "https://draft-1.example";
    const now = {
      pages: [{ kind: "vault", label: "Vault", available: true, unavailableHint: "" }],
      addresses: [
        {
          key: "d",
          host: "draft-1.example",
          url,
          place: "draft",
          kind: "draft",
          state: "live",
          answers: "serves",
          open: true,
          listed: true,
          tab: "d",
          line: ["d"],
          versionKey: undefined,
          change: { number: 1 },
          mate: { projectId: "nova", name: "Nova" },
        },
      ],
      read: "ready",
      from: { kind: "conversation", mateProjectId: "nova" },
      changes: [{ number: 1, title: "Košík" }],
      follow: () => ({ kind: "runs", url }),
    } as unknown as ShowNow;
    const stands = { shown: true, surface: null, review: null, design: null };
    const browser = { id: "b", kind: "browser", url, copy: { number: 1 } } as never;
    expect(inSightOf(now, { ...stands, shown: false, surface: browser })).toEqual({ is: "hidden" });
    expect(inSightOf(now, stands)).toEqual({ is: "nothing" });
    expect(inSightOf(now, { ...stands, surface: browser, review: "change:shop#1" })).toEqual({
      is: "review",
      what: "change",
      of: "Košík",
    });
    const open = (review: string) => lines({ inSight: inSightOf(now, { ...stands, review }) })[1];
    expect(open("change:shop#1")).toBe('Před sebou má: kontrolu změny "Košík".');
    expect(open("release:shop:v3")).toBe("Před sebou má: kontrolu vydání.");
    expect(open("task:shop:42")).toBe("Před sebou má: otevřený úkol.");
    expect(open("crew-run:e:c")).toBe("Před sebou má: otevřený úkol.");
    expect(inSightOf(now, { ...stands, surface: { id: "v", kind: "vault" } as never })).toEqual({
      is: "page",
      label: "Vault",
    });
    expect(inSightOf(now, { ...stands, surface: browser })).toEqual({
      is: "app",
      change: "Košík",
      where: "its Draft",
    });
    const gone = { id: "b", kind: "browser", url: "https://old.example" } as never;
    const nothing = { ...now, addresses: [] };
    expect(inSightOf(nothing, { ...stands, surface: gone })).toEqual({
      is: "app",
      where: "nothing runs there now",
    });
    const design = { name: "Guestbook", page: "Home" };
    const told = lines({ inSight: inSightOf(now, { ...stands, design }) });
    expect(told[1]).toBe('Před sebou má: návrh "Guestbook", stránku "Home".');
  });

  // witness: apps/web/src/components/chat/call/callPicture.ts | return [{ is: "live", tag: process.live?.tag }, merged]; → return [{ is: "live", tag: process.live?.tag }];
  it("VSH-TRUTHS: What may be told of a change is its check once ended, its merge, its failed release and that it is live, a live one merged too, and a check still running nothing; breaks: a release rolled back is told as a new merge", () => {
    const passed = { id: "b1", passed: true };
    const stood = changesStand(
      [
        card(1, "A", checking),
        card(
          2,
          "B",
          { ...checking, at: "checked", checkParts: 1, merger: { kind: "nobody" } },
          { check: passed, mergesAlone: true },
        ),
        card(3, "C", { at: "merged", release: { state: "failed", tag: "v13" } }),
        card(4, "D", live),
      ],
      AT,
    ).map(({ truths }) => truths.map(({ is }) => is));
    expect(stood).toEqual([[], ["check"], ["release-failed", "merged"], ["live", "merged"]]);
  });
});
