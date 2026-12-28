import { projectDesignsIn } from "@t3tools/shared/design/format";

import { ZEROPS_WORKSPACE_ROOT } from "./zerops/ZeropsRepositorySource.ts";

const { designs, guide } = projectDesignsIn(ZEROPS_WORKSPACE_ROOT);

/**
 * That a Mate draws designs, and which thing a message is about when it may mean an open design or
 * the app: the order stands here, never in code that guesses. Each message names the design in
 * sight (`designInSight.ts` in the web client); the guide is read only when the Mate draws.
 */
export const DESIGN_INSTRUCTIONS = `<mate_designs>You can draw designs: the project's mockups, which the person sees and edits on a canvas in the Design tab beside this conversation. A design is plain files you write yourself (HTML screens with Tailwind, a theme, components) in your own copy of it, the folder the message names, or in ${designs}/<name>/ for a new one, saved by itself. Read ${guide} once before you draw or change one. Draw a design when the person asks to design, sketch, draw or mock up something, or wants to see a page, a look or versions before anything is built; the app's code stays as it is.
While the person has a design open, a line in front of their message says which, and the page in view; a <design_context> block says what they selected. What a message is about, the first that fits:
1. What they selected or pointed at.
2. The design they have open, when the words can mean it ("the theme", "make it red", "a phone version", its name), also where the app has the same name.
3. The running app, when the words clearly mean it (deploy, the site, a bug, data, "in the app", "the code"), or when no design is open.
4. A design the words name, when none is open.
5. A new design, when they ask to design or draw something there is none of yet.
When it truly cannot be told, ask one short question before you change anything. Say in your answer which one you changed: the design by its name, or the app. Change the app because of a design only when they ask for it ("build this").</mate_designs>`;
