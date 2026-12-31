/**
 * crewCard — `crew_card`, the tool a Mate calls before it draws a crew's card: it answers with the
 * card's form, by how the Mate's crews stand at that call.
 *
 * The `crew-ask` fence is the card whose one press makes a crew and starts it
 * (`apps/web/src/components/ask/CrewAsk.tsx`); the `crew-run` fence gives a crew the Mate has its
 * next goal (`CrewRunAsk.tsx`). The form is long and most conversations draw neither card, so an
 * agent gets it when it asks. How a Mate steers a crew it has stands in the descriptions of `crewMateTools`.
 *
 * @module crewCard
 */
import {
  type AgentCardKind,
  agentCard,
  cardsDrawn,
  CREW_PICTURES_MAX,
} from "@t3tools/shared/agentCards";
import * as Effect from "effect/Effect";

import { currentModelsOf } from "../../spi/providerInstances.ts";
import type { ThreadTool } from "../../spi/threadToolPolicy.ts";
import { decideDraft, type MateDraftChange } from "./crewDraft.ts";

/**
 * The models a crew ask names: a Mate that names one from memory names one its login may not
 * offer, and that crewmate silently starts on its agent's own default instead.
 */
const CLAUDE_MODELS = currentModelsOf("claudeAgent");
const CODEX_MODELS = currentModelsOf("codex");

/** One of the Mate's crews, as the card's form depends on it. */
export interface CrewOfCard {
  readonly name: string;
  readonly atWork: boolean;
  /** The seats it needs before it takes a task that stand empty (`crewLacks`). */
  readonly lacks: ReadonlyArray<"lead" | "builder">;
}

const CREW_ASK = `A crew ask makes a crew and starts it: after one sentence, a \`\`\`crew-ask fence holding one JSON object. The app draws it as the task's own card, showing who does what on which model; its one press makes the crew and starts it, with no spend or time limit to choose.
- {"title":"Set up a crew for the checkout","name":"Checkout crew","why":"…","goal":"…","crew":[{"name":"Lead","role":"lead","part":"Plans the checkout and reviews each part.","agent":"claude-code","model":"${CLAUDE_MODELS[0] ?? "claude-opus-5-6"}","effort":"high"},{"name":"Ivo","role":"builder","part":"Builds the payment API.","agent":"codex","host":"apidev","setup":"npm ci","check":"npm run build"},{"name":"Vera","role":"reviewer","part":"Reviews each finished part against the goal."}]}
- At most seven crewmates, named with short first names, never yours and never a model's, such as Sol, Terra, Luna or Astra: a row shows a crewmate's name beside its agent, and a model's name there says it runs on another one. title is a verb and its subject; name is the crew's own name, a few words saying what it is for; why is one sentence in your words.
- Every crew needs exactly one lead and at least one builder, or its card is not drawn. The lead plans and reviews and never changes files; builders change code, each in its own copy; reviewers read the work and look at the running app, and change nothing. When the goal is about how something looks or feels (a page, a design, a game), include a reviewer whose part is to look. part is one line, starting with a verb, saying what that crewmate is responsible for.
- host is the hostname of the dev service or dev pool a builder works on: leave it out when this Mate has only one; with several, name the one each builder's part lives on, or leave it out and the person chooses.
- setup is a builder's setup: the command that readies its fresh copy before its first turn, installing what the repository's .gitignore keeps out of the copy (dependencies such as node_modules). Name one for every builder whose part needs installed dependencies to build or run. A copy whose setup fails stays out of work and says why; the person's Try again, or the crew's next run, sets it up again. A setup that finds no package.json is on code without the app: the crew builds on the wrong code, so name the Draft the app lives on.
- check is a builder's check: the command that builds its part, run in its copy on the code that would land, and a failure goes back to it to fix. Name one for every builder whose part builds: without it nothing tells a builder its work broke the build. A check builds or type-checks only, never runs the tests: the repository's CI runs them on the Draft's pull request.
- agent: claude-code, codex, grok, antigravity or opencode; effort: low, medium, high, xhigh or max, or left out for the model's default. model is one of that agent's models, strongest first: claude-code's ${CLAUDE_MODELS.join(", ")}; codex's ${CODEX_MODELS.join(", ")}. Put every crewmate, lead and reviewers included, on its agent's first model unless the person asks for another, and never name a model these lists leave out. For grok, antigravity and opencode leave model out. An agent this Mate isn't signed in to runs on one it is, and the card says so.`;

const CREW_RUN = `A crew run gives a crew you have its work: after one sentence, a \`\`\`crew-run fence holding {"title":"Run the crew on the entry count","crew":"Checkout crew","why":"…","goal":"…"}. crew is its name as listed above. Its one press saves the goal as the crew's and starts the crew on that card.`;

const EITHER_CARD = `For either card:
- Before you draw it, call crew_card with card set to its JSON: it answers what the card lacks, or that you can draw it.
- goal is the crew's brief: what it builds and why, then "## Binding decisions" and "## Done when" as lists. When it is about how something looks or feels, write Done when as what a person sees.
- pictures: the pictures the crew has to see for this work, the person's among them: "pictures":["/path/to/file.png","shot-12"], each by its file or its shot-N, at most ${CREW_PICTURES_MAX}. The lead gets them with the goal, and nobody in the crew can open them otherwise. Say in goal what each one shows; leave it out when there is none.
- A builder needs a development copy to work in, on a dev service or a dev pool. When this Mate has neither, start development first (zcp's bootstrap workflow) and draw the card only once it is set up.
- For work a person opens (a page, an app, a game), have the code the crew's pieces land on run at its address before you draw the card, name that address in goal, where the lead and the reviewers open it, and leave it running: each piece shows there once it lands, so the person can open the work at any time of the run. Do now what that needs on the platform, a redeploy above all: once the crew works, it stops every builder. A crew on a dev pool that builds on main has no such address yet: at its first landing it asks you to open its Draft, and each piece shows there from then on.
- draft: {"number":3} has the crew build on that open Draft of yours and put its work into it, so you describe the same Draft again: each builder's copy starts from that Draft's head. "draft":"main" has it build on main. A card that says neither builds in the newest open Draft this conversation left, where it left one, else on main; the card says which. Name the Draft whenever the work you hand over lives on one, and say "main" only for new work that must not go into this conversation's Draft. New work on top of a Draft that is not accepted yet is offered as "the crew continues that Draft" or "accept it first".
- A builder on a pool holds its copy only while the crew works: each run's start gets every builder a copy at its code, the Draft's head or main's, and gives it back once the run ends, unless it holds work not landed yet: never lease or release them yourself. A run on main does not start while a builder's copy holds the crew's last work, or a dev service's main holds commits, that no Draft has yet: ship that work first. Commits a branch of the origin already holds need nothing from you: the run's start brings that dev service's main back to the origin's by itself, so never reset a dev service's main for a crew yourself.
- A card that does a Board task's work, also one the person asks for in a message of their own, names that task as "task":"<id>", the id your zerops-where gives with its title: the run then holds that task and its Draft links to it. In the conversation of a task taken from the Board, a crew run is how that task goes to a crew you have. Leave task out for any other work.
- Whenever a crew's start is up to the person, also one that did not take the first time, your answer is its card, right after its one sentence: never describe the Crew tab or where to press instead. The person starts the crew by the card's press and follows the task there; Stop and Finish are behind the ··· of the card its run started from. A card you draw while its crew's run is paused starts too: its press ends that run first and keeps its work, so never send the person to stop it. A crew's plan starts at once, so never ask the person to accept or approve it, unless its lead asks before building (its own setting, off until the person turns it on in the Crew tab): then the plan waits on the card for Accept. Never send the person elsewhere to approve a plan, write the crew's files, read Mate's database or watch the crew.
- When the run ends, the crew's report arrives in the conversation that started it: ship the work it names as landed from that conversation, so the change links to its task, and say what did not land. Shipping never moves a dev service off the branch it is on, since crews build on it as it stands: open the Draft from the branch the report names, or, where work sits only on a dev service's main, push its head to a new branch (\`zcp git <host> push origin <head>:refs/heads/<branch>\`) and open it from there, never checking that branch out.
- Your crews change, and what to draw with them: call crew_card again before your next card.`;

/** What a crew's start is judged by, as it stands before a card is drawn. */
export interface CrewStartReads {
  /** The Mate's changes as HQ answers; `null` while it does not. */
  readonly changes: ReadonlyArray<MateDraftChange> | null;
  /** Why a run on main can't start on a dev service, one each (`treeOffMain`). */
  readonly offMain: ReadonlyArray<string>;
  /** The dev services whose branch did not answer. */
  readonly unread: ReadonlyArray<string>;
}

/** What a card's press would be refused for now, and what to do instead: the press judges alike. */
const refusedNow = ({ changes, offMain, unread }: CrewStartReads): ReadonlyArray<string> => {
  const drafts =
    changes === null
      ? [
          'Your open Drafts can\'t be read right now, so a card that builds on one is refused. Call crew_card again in a moment; only new work with "draft":"main" can start now.',
        ]
      : changes
          .filter((change) => change.state === "open")
          .flatMap(({ number, title }) => {
            const answer = decideDraft("start", { draft: { number }, changes });
            const draft = title === null ? `Draft #${number}` : `Draft #${number} "${title}"`;
            return answer.kind === "several-repos"
              ? [
                  `${draft} has code in several repositories, and a crew works in a Draft of one. Draw no card for work that goes into it: do that work yourself. A crew can take a part that touches one repository and stands on main; say "draft":"main" on its card, since a card that names no Draft may pick this one.`,
                ]
              : [];
          });
  const trees = offMain.map(
    (why) =>
      `${why}, so a crew that builds on main can't start with a builder there. Name the Draft the work goes into, or ship what it holds and put it back on main before you draw the card.`,
  );
  const unknown =
    unread.length === 0
      ? []
      : [
          `The branch of ${unread.join(", ")} can't be read right now, so a start on main there may be refused. Call crew_card again in a moment, before a card with a builder there.`,
        ];
  const lines = [...drafts, ...trees, ...unknown];
  return lines.length === 0
    ? []
    : [["What a card would be refused for now:", ...lines.map((line) => `- ${line}`)].join("\n")];
};

/** An existing crew that cannot take a task, and whose the way on is: only a person changes its seats. */
const lacksWords = ({ name, lacks }: CrewOfCard): string =>
  `"${name}" has no ${lacks.join(" and no ")}, so it can't take a task: draw no crew run for it. Offer a new crew with a crew ask; only the person can add one to this crew, in the Crew tab.`;

/** The pictures a drafted card names; none where it does not read. */
const picturesOfDraft = (source: string): ReadonlyArray<string> =>
  (agentCard("crew-ask", source) ?? agentCard("crew-run", source))?.pictures ?? [];

/** What `crew_card` answers to a card its Mate drafted: what it lacks, or that it can be drawn. */
export const draftedCardText = (
  source: string,
  crews: ReadonlyArray<CrewOfCard>,
  start: CrewStartReads,
  unreadPictures?: string,
): { readonly text: string; readonly isError: boolean } => {
  const kind: AgentCardKind = /"crew"\s*:\s*\[/u.test(source) ? "crew-ask" : "crew-run";
  const lacking = (what: string) => ({
    text: `This card can't start a crew: ${what} Draw nothing yet: mend it and call crew_card with it again.`,
    isError: true,
  });
  const why = cardsDrawn(`~~~~~~${kind}\n${source}\n~~~~~~`)[0]?.why;
  if (why != null) return lacking(`${why}.`);
  if (unreadPictures !== undefined)
    return lacking(`its pictures can't go with it: ${unreadPictures}`);
  const asked = kind === "crew-run" ? agentCard("crew-run", source)?.crew : undefined;
  const crew =
    kind === "crew-ask"
      ? undefined
      : asked === undefined && crews.length === 1
        ? crews[0]
        : crews.find((each) => each.name.toLowerCase() === asked?.trim().toLowerCase());
  if (kind === "crew-run" && crews.length === 0)
    return lacking("you have no crew to run, so it must be a crew ask.");
  if (asked !== undefined && crew === undefined)
    return lacking(`"crew" must name one of your crews: ${named(crews)}.`);
  if (crew !== undefined && crew.lacks.length > 0) return lacking(lacksWords(crew));
  return {
    text: [
      `This card reads. Draw it as a \`\`\`${kind} fence with this JSON.`,
      ...refusedNow(start),
    ].join("\n\n"),
    isError: false,
  };
};

const named = (crews: ReadonlyArray<CrewOfCard>) =>
  crews.map((crew) => `"${crew.name}"`).join(", ");

/** What `crew_card` answers a Mate with these crews, whose start reads so. */
export const crewCardText = (crews: ReadonlyArray<CrewOfCard>, start: CrewStartReads): string => {
  if (crews.length === 0) {
    return [
      "You have no crew yet: draw a crew ask.",
      ...refusedNow(start),
      CREW_ASK,
      EITHER_CARD,
    ].join("\n\n");
  }
  const working = crews.filter((crew) => crew.atWork);
  const stands =
    working.length === 0
      ? `Your crews: ${named(crews)}, none at work. Give one the work with a crew run. A crew ask makes one more crew: draw it when the person wants another.`
      : `${named(working)} is at work${crews.length > working.length ? `; your others: ${named(crews.filter((crew) => !crew.atWork))}` : ""}. Draw no card for what it builds: tell its lead with crew_tell_lead what the person wants of it, or, when you have no such tool, point the person to the task's card. When what you are asked would change what it builds on (its goal, a binding decision, the code its copies start from), tell the person that before you change anything, and never diverge from it quietly. Crews take turns: another task's card, once pressed, waits as up next and starts by itself when the crew at work is done.`;
  const unfit = crews.filter((crew) => crew.lacks.length > 0).map(lacksWords);
  return [stands, ...unfit, ...refusedNow(start), CREW_RUN, CREW_ASK, EITHER_CARD].join("\n\n");
};

/** The card a call carries, also from an agent that sends its JSON as an object. */
const draftedCard = (input: unknown): string | null => {
  const card = (input as { readonly card?: unknown } | null | undefined)?.card;
  if (typeof card === "string") return card.trim() === "" ? null : card;
  return card == null ? null : JSON.stringify(card);
};

/** `crew_card` as every thread of a person has it; both are read at each call. */
export const crewCardTool = (
  crews: Effect.Effect<ReadonlyArray<CrewOfCard>>,
  start: Effect.Effect<CrewStartReads>,
  /** Why the pictures a card names can't be read; none: they can. */
  unreadPictures: (named: ReadonlyArray<string>) => Effect.Effect<string | undefined>,
): ThreadTool => ({
  name: "crew_card",
  description:
    "Get the form of the card that proposes a crew of agents to the person, or gives a crew you have its next task. When work splits into parts several agents could build at once (a feature across the server and the app, a rewrite with reviews), when the person wants part of it built or reviewed by an agent or model that isn't yours (your own subagents run only on your agent's models), or when they ask for a crew, call this and draw the card it describes, instead of describing a crew in words. Never run another agent's command line for that work: the person sees nothing of what it does there. Call it before every such card: what it answers follows your crews and what a crew could start on now. Then call it again with the card you wrote: a crew without a lead or a builder can't start, and it says what is missing. It changes nothing: the crew starts when the person presses the card.",
  inputSchema: {
    type: "object",
    properties: {
      card: {
        type: "string",
        description: "The JSON of the card you are about to draw, checked instead of the form.",
      },
    },
    additionalProperties: false,
  },
  inEveryRequest: true,
  run: (input) =>
    Effect.gen(function* () {
      const card = draftedCard(input);
      const [now, reads] = yield* Effect.all([crews, start], { concurrency: "unbounded" });
      if (card === null) return { text: crewCardText(now, reads), isError: false };
      const unread = yield* unreadPictures(picturesOfDraft(card));
      return draftedCardText(card, now, reads, unread);
    }),
});
