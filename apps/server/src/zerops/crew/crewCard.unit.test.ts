import { expect, it } from "vite-plus/test";

import { crewCardText, draftedCardText } from "./crewCard.ts";

const FORMS = { ask: /```crew-ask fence/u, run: /```crew-run fence/u } as const;
const formsOf = (text: string) =>
  (["ask", "run"] as const).filter((form) => FORMS[form].test(text));

/** Nothing stands in a start's way. */
const CLEAR = { changes: [], offMain: [], unread: [] };

// witness: apps/server/src/zerops/crew/crewCard.ts | return [stands, ...unfit, ...refusedNow(start), CREW_RUN, → return [stands, ...unfit, ...refusedNow(start),
it("CM-CARD: crew_card answers by the Mate's crews: with none only how a crew is made, with one at rest also how it gets its next work, by its name, and with one at work that its work gets no card but its lead's word; breaks: a Mate offers to make a second crew for the work of the one it has, or draws a card for what a working crew builds", () => {
  const none = crewCardText([], CLEAR);
  const rests = crewCardText([{ name: "Checkout crew", atWork: false, lacks: [] }], CLEAR);
  const works = crewCardText(
    [
      { name: "Checkout crew", atWork: true, lacks: [] },
      { name: "Docs crew", atWork: false, lacks: [] },
    ],
    CLEAR,
  );
  expect([none, rests, works].map(formsOf)).toEqual([["ask"], ["ask", "run"], ["ask", "run"]]);
  expect(rests).toContain('Your crews: "Checkout crew", none at work.');
  expect(works).toContain(
    '"Checkout crew" is at work; your others: "Docs crew". Draw no card for what it builds: tell its lead with crew_tell_lead',
  );
});

// witness: apps/server/src/zerops/crew/crewCard.ts | Shipping never moves a dev service off the branch it is on, since crews build on it as it stands: → Shipping may move a dev service to the branch it ships:
it("CM-SHIPKEEPS: A crew's card has the Mate ship the crew's work without moving the dev service it landed on off its branch, opening the Draft from a branch pushed without checking it out; breaks: the Mate ships by checking a new branch out on the dev service, and the crew up next is refused because it is off main", () => {
  expect(crewCardText([], CLEAR)).toContain(
    "Shipping never moves a dev service off the branch it is on, since crews build on it as it stands:",
  );
});

// witness: apps/server/src/zerops/crew/crewCard.ts | so never reset a dev service's main for a crew yourself. → so reset a dev service's main to the origin's before a crew starts.
it("CM-NOHANDRESET: A crew's card leaves bringing a dev service's main back to the origin's to the crew's start, where its commits are already on a branch, and never has the Mate reset it for a crew itself; breaks: the Mate resets appdev by hand before each crew run on main, a duty the start owns and that can drop the person's edits", () => {
  expect(crewCardText([], CLEAR)).toContain(
    "the run's start brings that dev service's main back to the origin's by itself, so never reset a dev service's main for a crew yourself.",
  );
});

// witness: apps/server/src/zerops/crew/crewCard.ts | return answer.kind === "several-repos" → return answer.kind === "not-open"
it("CM-REFUSEDNOW: crew_card names before any card what a start would be refused for now and what to do instead: a Draft with code in several repositories, a dev service off main, Drafts HQ does not answer for; with none of them it says nothing of it; breaks: a Mate draws a card for a Draft no crew can work in, and the person reads it only after the press", () => {
  const draft = (number: number, repos: ReadonlyArray<string>) => ({
    number,
    title: "Shop",
    state: "open" as const,
    branch: "shop",
    repos: repos.map((repo) => ({ repo, head: "a".repeat(40) })),
  });
  const says = (start: Parameters<typeof crewCardText>[1]) => {
    const text = crewCardText([], start);
    return [
      /Draft #7 "Shop" has code in several repositories.*do that work yourself/u.test(text),
      text.includes("Draft #8"),
      text.includes("apidev isn't on main, so a crew that builds on main can't start"),
      text.includes("Your open Drafts can't be read right now"),
      text.includes("The branch of webdev can't be read right now"),
      text.includes("What a card would be refused for now:"),
    ];
  };
  expect([
    says({ changes: [draft(7, ["app", "api"]), draft(8, ["app"])], offMain: [], unread: [] }),
    says({ changes: [], offMain: ["apidev isn't on main"], unread: [] }),
    says({ changes: null, offMain: [], unread: [] }),
    says({ changes: [], offMain: [], unread: ["webdev"] }),
    says(CLEAR),
  ]).toEqual([
    [true, false, false, false, false, true],
    [false, false, true, false, false, true],
    [false, false, false, true, false, true],
    [false, false, false, false, true, true],
    [false, false, false, false, false, false],
  ]);
});

// witness: apps/server/src/zerops/crew/crewCard.ts | if (why != null) return lacking( → if (why === "") return lacking(
it("CM-CARDCHECK: crew_card given the card an agent drafted answers in that call what it lacks to start a crew: a lead or a builder, in the card or in the crew it runs, a crew by the name it gives; a card that can start is to be drawn; breaks: the agent hears of an empty seat only after the person was shown a card that cannot start", () => {
  const seat = (role: string) => ({ name: role, role, part: "Does its part." });
  const work = { title: "Build the shop", goal: "Build the shop." };
  const crews = [
    { name: "Shop crew", atWork: false, lacks: [] },
    { name: "Docs crew", atWork: false, lacks: ["builder" as const] },
  ];
  const check = (card: object) => {
    const { text, isError } = draftedCardText(JSON.stringify(card), crews, CLEAR);
    return [isError, text];
  };
  expect([
    check({ ...work, crew: [seat("builder")] }),
    check({ ...work, crew: [seat("lead"), seat("reviewer")] }),
    check({ ...work, crew: "Docs crew" }),
    check({ ...work, crew: "Game crew" }),
    check({ ...work, crew: [seat("lead"), seat("builder")] }),
    check({ ...work, crew: "shop crew" }),
  ]).toEqual([
    [true, expect.stringContaining('"crew" has no lead')],
    [true, expect.stringContaining('"crew" has no builder')],
    [true, expect.stringContaining('"Docs crew" has no builder')],
    [true, expect.stringContaining('"crew" must name one of your crews')],
    [false, expect.stringContaining("Draw it as a ```crew-ask fence")],
    [false, expect.stringContaining("Draw it as a ```crew-run fence")],
  ]);
  expect(crewCardText(crews, CLEAR)).toContain(
    '"Docs crew" has no builder, so it can\'t take a task',
  );
});
