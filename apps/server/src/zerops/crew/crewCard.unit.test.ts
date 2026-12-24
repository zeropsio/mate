import { expect, it } from "vite-plus/test";

import { crewCardText } from "./crewCard.ts";

const FORMS = { ask: /```crew-ask fence/u, run: /```crew-run fence/u } as const;
const formsOf = (text: string) =>
  (["ask", "run"] as const).filter((form) => FORMS[form].test(text));

// witness: apps/server/src/zerops/crew/crewCard.ts | return [stands, CREW_RUN, CREW_ASK, EITHER_CARD].join("\n\n"); → return [stands, CREW_ASK, EITHER_CARD].join("\n\n");
it("CM-CARD: crew_card answers by the Mate's crews: with none only how a crew is made, with one at rest also how it gets its next work, by its name, and with one at work that its work gets no card but its lead's word; breaks: a Mate offers to make a second crew for the work of the one it has, or draws a card for what a working crew builds", () => {
  const none = crewCardText([]);
  const rests = crewCardText([{ name: "Checkout crew", atWork: false }]);
  const works = crewCardText([
    { name: "Checkout crew", atWork: true },
    { name: "Docs crew", atWork: false },
  ]);
  expect([none, rests, works].map(formsOf)).toEqual([["ask"], ["ask", "run"], ["ask", "run"]]);
  expect(rests).toContain('Your crews: "Checkout crew", none at work.');
  expect(works).toContain(
    '"Checkout crew" is at work; your others: "Docs crew". Draw no card for what it builds: tell its lead with crew_tell_lead',
  );
});

// witness: apps/server/src/zerops/crew/crewCard.ts | Shipping never moves a dev service off the branch it is on, since crews build on it as it stands: → Shipping may move a dev service to the branch it ships:
it("CM-SHIPKEEPS: A crew's card has the Mate ship the crew's work without moving the dev service it landed on off its branch, opening the Draft from a branch pushed without checking it out; breaks: the Mate ships by checking a new branch out on the dev service, and the crew up next is refused because it is off main", () => {
  expect(crewCardText([])).toContain(
    "Shipping never moves a dev service off the branch it is on, since crews build on it as it stands:",
  );
});

// witness: apps/server/src/zerops/crew/crewCard.ts | so never reset a dev service's main for a crew yourself. → so reset a dev service's main to the origin's before a crew starts.
it("CM-NOHANDRESET: A crew's card leaves bringing a dev service's main back to the origin's to the crew's start, where its commits are already on a branch, and never has the Mate reset it for a crew itself; breaks: the Mate resets appdev by hand before each crew run on main, a duty the start owns and that can drop the person's edits", () => {
  expect(crewCardText([])).toContain(
    "the run's start brings that dev service's main back to the origin's by itself, so never reset a dev service's main for a crew yourself.",
  );
});
