/**
 * Every ask the canvas prepares for the composer, in two halves: `words`, what a person would
 * write, naming things as the canvas names them (never a path, key, JSON, tool or design.json), and
 * `forMate`, how to do it, written behind the chip into the design_context block. Nothing is sent
 * for the person: they read the words, may change them, and send.
 */
import type { DesignNote, LiveScreen } from "@t3tools/shared/design/model";
import { partWords } from "@t3tools/shared/design/parts";
import { listWords, oneOrMany } from "@t3tools/shared/listWords";

import type { PictureTarget } from "@t3tools/shared/design/pictures";

import type { PictureAct } from "./pictures/pictures.logic";
import type { SubagentModel } from "./versions/versionModels";
import type { VersionKind } from "./versions/versions.logic";

export interface PreparedAsk {
  /** In the composer's box: the person's words. */
  readonly words: string;
  /** Behind the chip: everything the Mate needs to do it. */
  readonly forMate: string;
}

const ask = (words: string, ...forMate: ReadonlyArray<string>): PreparedAsk => ({
  words,
  forMate: forMate.join(" "),
});

/** The app's part by its real name where the conversation shows one, else a placeholder. */
const serviceOr = (service: string | null) => service ?? "<service>";

// ── A first screen ───────────────────────────────────────────────────────────────────────────

/** What an empty design offers to start with: the press's name and the ask it prepares. */
export const FIRST_SCREENS = [
  {
    label: "A home page",
    ask: ask(
      "Draw a home page.",
      'Draw it as home.html, 1440 wide, titled "Home", with theme.css\'s variables;',
      "write theme.css first if the design has none.",
    ),
  },
  {
    label: "A phone page",
    ask: ask(
      "Draw a sign-in page for a phone.",
      'Draw it as sign-in.html, 390 wide, titled "Sign in", with theme.css\'s variables;',
      "write theme.css first if the design has none.",
    ),
  },
  {
    label: "A few components",
    ask: ask(
      "Draw a button, a text field and a card as components.",
      "Write each as parts/<name>.html: its variants as the template's attributes (a | b for a choice,",
      "the first its default), its children as <slot>, styled with theme.css's variables (write it first",
      'if the design has none). Then draw components.html, titled "Components", showing each in every variant.',
    ),
  },
] as const satisfies ReadonlyArray<{ readonly label: string; readonly ask: PreparedAsk }>;

// ── Versions ─────────────────────────────────────────────────────────────────────────────────

/** What each kind keeps and changes: the person's words, and the Mate's. */
const KINDS: Readonly<Record<VersionKind, { readonly words: string; readonly differ: string }>> = {
  layout: {
    words: "each a different layout",
    differ: "each a different layout: the same words and style, arranged another way",
  },
  style: {
    words: "each in another style",
    differ:
      "each a different style: the same layout and words in another look (type, colour, density, surfaces)",
  },
  surprise: {
    words: "each a bold idea of its own",
    differ: "each a bold idea of its own, unlike the others and unlike what stands",
  },
};

const HOW =
  "Start one subagent per version so they draw at the same time, each named after what its version draws in two or three words (never V2 or a file name); without subagents, draw them one after another.";

/** The model each version's subagent starts on, where the person picked one; null keeps this one. */
function modelsWords(
  files: ReadonlyArray<string>,
  models: ReadonlyArray<SubagentModel | null> | undefined,
): ReadonlyArray<string> {
  const picked = files.flatMap((file, index) => {
    const model = models?.[index];
    return model ? [`${file} on ${model.name} (model "${model.id}")`] : [];
  });
  return picked.length === 0
    ? []
    : [`Start the subagent for ${listWords(picked)}; any other on this conversation's model.`];
}

/** Versions of a screen, each its own file beside it. */
export function versionsOfScreenAsk(input: {
  readonly title: string;
  readonly file: string;
  readonly kind: VersionKind;
  readonly files: ReadonlyArray<string>;
  /** Per version, in `files`' order: the model its subagent starts on; null or missing: this one. */
  readonly models?: ReadonlyArray<SubagentModel | null>;
}): PreparedAsk {
  const one = input.files.length === 1;
  const how = one ? "another version" : `${String(input.files.length)} versions`;
  return ask(
    `Draw ${how} of ${input.title}, ${KINDS[input.kind].words}.`,
    `Draw ${how} of ${input.file}, ${KINDS[input.kind].differ}.`,
    `Write ${one ? "it" : "each"} as its own file beside it: ${listWords(input.files)}, titled "${input.title} · " and its idea in two or three words.`,
    HOW,
    ...modelsWords(input.files, input.models),
    `Leave ${input.file} as it is.`,
  );
}

/** The person's next ask drawn in versions: their words follow. */
export function versionsOfNextAsk(input: {
  readonly count: number;
  readonly kind: VersionKind;
  readonly models?: ReadonlyArray<SubagentModel | null>;
}): PreparedAsk {
  const others = Array.from({ length: input.count - 1 }, (_, i) => `<name>.v${String(i + 2)}.html`);
  return ask(
    `Draw this in ${String(input.count)} versions, ${KINDS[input.kind].words}: `,
    `Draw what is asked in ${String(input.count)} versions, ${KINDS[input.kind].differ}.`,
    `The first is the screen, <name>.html; the others stand beside it as ${listWords(others)}, each titled with the screen's name, " · " and its idea in two or three words.`,
    HOW,
    ...modelsWords(others, input.models),
  );
}

/** Three more versions of each screen a reply drew, beside its own; `screens`: how many it drew. */
export function moreVersionsAsk(input: { readonly screens: number }): PreparedAsk {
  return ask(
    `Three more versions of ${oneOrMany(input.screens, "this", "each of these")}, in different layouts.`,
    `For each screen named above, draw three versions beside it, ${KINDS.layout.differ},`,
    'as <name>.vN.html with the next free numbers, each titled with the screen\'s name, " · " and its idea in two or three words.',
    HOW,
    "Leave the screens as they are.",
  );
}

/** The person's next ask drawn by one subagent per page. */
export function screensSplitAsk(): PreparedAsk {
  return ask(
    "Draw this with a subagent per page: ",
    "Draw what is asked with one subagent per page, its desktop and phone screens drawn together, frame first and then section after section as the guide says, so they draw at the same time; without subagents, draw them one after another.",
    "Write theme.css first, alone; then the header as a component and the front page's first section; then start them. The front page's helper draws the footer; a component pages share is made by the helper whose page needs it first, named in the brief; the others put its tag, which stands as a calm block until it comes.",
  );
}

/** The screens a reply drew, drawn again for a phone, each beside its own; `screens`: how many. */
export function phoneTooAsk(input: { readonly screens: number }): PreparedAsk {
  return ask(
    `Draw ${oneOrMany(input.screens, "this", "these")} for a phone too.`,
    "Draw each screen named above for a phone too, 390 wide, as <name>-phone.html beside its own,",
    'titled with the screen\'s name and ", phone", with the same components and variables.',
  );
}

/** The pages a link shows that have no phone page get one each: named, since nothing is pointed at. */
export function phonePagesAsk(
  screens: ReadonlyArray<{ readonly file: string; readonly title: string }>,
): PreparedAsk {
  return ask(
    `Draw ${listWords(screens.map((screen) => screen.title))} for a phone too.`,
    `Draw each of ${listWords(screens.map((screen) => screen.file))} for a phone too, 390 wide, as <name>-phone.html beside its own,`,
    'titled with the screen\'s name and ", phone", with the same components and variables; its presses lead to the phone pages.',
  );
}

/** A screen's phone and tablet pages take what changed on it: one thing of it, or all of it. */
export function phoneFollowsAsk(input: {
  readonly title: string;
  readonly file: string;
  readonly pages: ReadonlyArray<string>;
  /** Its one other page is a tablet's (`deviceOfPage`). */
  readonly tablet: boolean;
  /** What is pointed at is something inside the screen, not the screen itself. */
  readonly part: boolean;
}): PreparedAsk {
  const one = input.pages.length === 1;
  const which = one ? (input.tablet ? "tablet page" : "phone page") : "other sizes";
  return input.part
    ? ask(
        `Make the same change on ${one ? `the ${which}` : `its ${which}`} too.`,
        `What is named above was just changed by hand in ${input.file}. Make the same change in`,
        `${listWords(input.pages)}, the same screen at ${one ? "another width" : "other widths"}:`,
        "find the matching element by its name and words, change only what changed here, and keep",
        "what is that width's own (its sizes and its layout).",
      )
    : ask(
        `Bring ${input.title}'s ${which} up to date with it.`,
        `Bring ${listWords(input.pages)} in line with ${input.file} as it stands now: the same`,
        `content, order and look, laid out for ${one ? "its" : "each one's"} own width.`,
        `Leave ${input.file} as it is.`,
      );
}

// ── Notes ────────────────────────────────────────────────────────────────────────────────────

const openOf = (notes: ReadonlyArray<DesignNote>) =>
  notes.filter((note) => !note.done && (note.text.trim() !== "" || note.lines !== undefined));

/** Every open note answered at once. */
export function openNotesAsk(notes: ReadonlyArray<DesignNote>): PreparedAsk {
  return ask(
    "Do what the open notes ask.",
    `Do what the open notes in design.json ask: ${listWords(openOf(notes).map((note) => note.id))}.`,
    "Answer each in its replies, naming what changed in words; leave done to the person.",
  );
}

/**
 * A note tried on a copy of its screen: the copy is the screen's next version, so the screen stays
 * as it is and the two stand side by side to keep one.
 */
export function noteOnCopyAsk(input: {
  readonly note: string;
  readonly screen: string;
  readonly title: string;
  readonly copy: string;
}): PreparedAsk {
  return ask(
    "Try this on a copy.",
    `On a copy: do what note ${input.note} asks in ${input.copy}, a new version of ${input.screen} as it stands with the change,`,
    `titled "${input.title} · " and the change in two or three words. Leave ${input.screen} as it is.`,
    `Set the note's "copy" to "${input.copy}" and reply on it naming the version by its title.`,
  );
}

/** Every open note pinned to a screen tried on its own copy; null when there is none. */
export function openNotesOnCopiesAsk(input: {
  readonly notes: ReadonlyArray<DesignNote>;
  /** The note's screen's next version files, by screen: as many as its open notes. */
  readonly copiesOf: (screen: string, count: number) => ReadonlyArray<string>;
}): PreparedAsk | null {
  const open = openOf(input.notes).filter((note) => note.screen !== null);
  if (open.length === 0) return null;
  const byScreen = new Map<string, DesignNote[]>();
  for (const note of open)
    byScreen.set(note.screen!, [...(byScreen.get(note.screen!) ?? []), note]);
  const pairs = [...byScreen].flatMap(([screen, notes]) => {
    const copies = input.copiesOf(screen, notes.length);
    return notes.map((note, index) => `${note.id} in ${copies[index]!}`);
  });
  return ask(
    "Try the open notes on copies.",
    `Do each open note in design.json on its own copy of its screen, leaving the screen as it is: ${listWords(pairs)},`,
    `each a new version titled with its screen's name, " · " and the change in two or three words.`,
    `Set each note's "copy" to its file and reply on it naming the version by its title; done stays the person's.`,
  );
}

// ── Pictures ─────────────────────────────────────────────────────────────────────────────────

const STYLE = "in the design's own style: the colours, light and mood of theme.css and its screens";

/** Where a new picture goes and how the element takes it. */
function setAs(target: PictureTarget): string {
  return target.kind === "image"
    ? "set it as this picture's src, and its alt to what it shows"
    : "make it this element's background in place of its fill: bg-[url(assets/<name>)] bg-cover bg-center";
}

/** A picture the Mate makes for the element of the chip; the person says what it shows. */
export function pictureAsk(input: {
  readonly act: PictureAct;
  readonly target: PictureTarget;
  /** The element's size on its screen, in pixels. */
  readonly width: number;
  readonly height: number;
}): PreparedAsk {
  const { act, target, width, height } = input;
  const size = `${Math.round(width)} × ${Math.round(height)} px`;
  const file = target.kind === "box" ? null : target.file;
  const save = `Save it in the design's assets/ as a PNG under a short name of its own, then ${setAs(target)}`;
  switch (act) {
    case "picture":
      return ask(
        "Make a picture for this. It shows ",
        `A picture for this element, ${size}, ${STYLE}. ${save}.`,
      );
    case "drawing":
      return ask(
        "Draw an icon or illustration here: ",
        `An icon or illustration for this element, ${size}, as an inline <svg>`,
        target.kind === "image" ? "in place of this picture," : "inside this element,",
        `${STYLE}. Colour it with theme.css's variables (var(--color-…)) or currentColor, so it stays editable on the canvas.`,
      );
    case "another":
      return ask(
        "Make another picture like this one.",
        `Another picture like ${file}, ${size}: look at it first, keep its subject, style and framing, and take it another way. ${save}; keep ${file}.`,
      );
    case "cutout":
      return ask(
        "Take this picture's background away.",
        `Take the background away from ${file}: keep only its subject, on a transparent background, and check the edges. ${save}; keep ${file}.`,
      );
    case "wider":
      return ask(
        "Make this picture wider.",
        `Make ${file} wider: look at it first, then extend the scene past its left and right edges to ${Math.round(width * 1.5)} × ${Math.round(height)} px, keeping everything already in it exactly where and as it is, in the same light and style. ${save}; keep ${file}.`,
      );
    case "edit":
      return ask(
        "Change this picture: ",
        `Change ${file} as the person says, ${size}: look at it first and keep everything not named. ${save}; keep ${file}.`,
      );
  }
}

// ── The app ──────────────────────────────────────────────────────────────────────────────────

/** A page of the app drawn as a new screen of the design. */
export function drawPageAsk(input: {
  readonly design: string;
  readonly page: Pick<LiveScreen, "service" | "path" | "width" | "title">;
}): PreparedAsk {
  const { page } = input;
  return ask(
    page.title === null
      ? "Draw this page of the app on the canvas."
      : `Draw the ${page.title} page on the canvas.`,
    `Draw the ${page.service} page at ${page.path} as a new screen of the design in ${input.design}, ${String(page.width)} wide,`,
    "with the design's own components and variables. Look at the page with zerops_browser and at your screen beside it until they match.",
  );
}

/**
 * About a page on the canvas, or the one element of it picked on its picture: the page by its name
 * in the words; its address, its picture and the element's selector behind the chip.
 */
export function pageAboutAsk(input: {
  readonly name: string;
  readonly url: string;
  readonly width: number;
  readonly picture: string | null;
  readonly element: {
    readonly selector: string;
    readonly tag: string;
    readonly words: string;
    readonly x: number;
    readonly y: number;
    readonly w: number;
    readonly h: number;
  } | null;
}): PreparedAsk {
  const { element } = input;
  return ask(
    element === null
      ? `About ${input.name}: `
      : `About “${element.words || element.tag}” on ${input.name}: `,
    `A page of the web on the design's canvas: ${input.url}, ${String(input.width)} wide.`,
    ...(input.picture === null
      ? []
      : [`Its picture, as the Mate's own browser took it: ${input.picture} in the design.`]),
    ...(element === null
      ? []
      : [
          `The element pointed at: document.querySelector(${JSON.stringify(element.selector)}), a <${element.tag}> at ${String(element.x)}, ${String(element.y)}, ${String(element.w)} × ${String(element.h)} of the page.`,
        ]),
  );
}

/**
 * A screen (or what is pointed at in it) built into the app, paired with the page that serves it
 * and its components linked, so the two stand side by side and a later change on either is seen.
 */
export function buildAsk(input: {
  readonly design: string;
  readonly screen: { readonly file: string; readonly title: string; readonly width: number };
  /** Only part of the screen is pointed at: build that part into the page. */
  readonly part: boolean;
  /** The app's part the page goes in, by name, where the conversation shows one. */
  readonly service: string | null;
}): PreparedAsk {
  const { screen } = input;
  return ask(
    input.part
      ? `Build this part of ${screen.title} into the app.`
      : `Build ${screen.title} into the app.`,
    `Build ${input.part ? "the part pointed at in " : ""}${input.design}/${screen.file} as a page of the app.`,
    "Use the app's own components and its variables, not the design's classes copied over.",
    `When it serves, add it to the live pages in ${input.design}/design.json as`,
    `{"id": "built-${screen.file.replace(/\.html$/u, "")}", "service": "${serviceOr(input.service)}", "path": "<path>", "screen": "${screen.file}", "width": ${String(screen.width)}},`,
    `and link each of the design's components you build as one of the app's in its "links": "parts/<name>.html": {"app": "<its file>"};`,
    "then take a picture of the page with zerops_browser and one of the screen, compare them and fix the differences.",
  );
}

/** A page brought back to the screen it was built from. */
export function fixDifferencesAsk(input: {
  readonly design: string;
  readonly page: Pick<LiveScreen, "service" | "path">;
  readonly screen: { readonly file: string; readonly title: string };
}): PreparedAsk {
  return ask(
    `Make the app's page match ${input.screen.title}.`,
    `The ${input.page.service} page at ${input.page.path} differs from ${input.design}/${input.screen.file}.`,
    "Take a picture of both with zerops_browser, list what differs, and change the page until it matches the screen.",
  );
}

const LINK_DONE = (part: string) => `Then delete "at" from "${part}" in design.json's "links".`;

/** The app's components brought in as the design's, each linked to its file and checked beside it. */
export function bringInAsk(input: {
  readonly design: string;
  readonly files: ReadonlyArray<string>;
  /** Each file's component by its name on the canvas, for the person's words. */
  readonly names: ReadonlyArray<string>;
  readonly service: string | null;
}): PreparedAsk {
  const { design, files } = input;
  return ask(
    `Bring in ${listWords(input.names.map(partWords))} from the app as components.`,
    `Bring these components of the app into the design in ${design}: ${files.join(", ")}.`,
    "Read each and write it as parts/<name>.html, named after it: its props as the template's attributes",
    "(a | b for a choice, the first its default), its children as <slot>, styled with theme.css's variables;",
    "a colour or font of the app's that the theme lacks goes into theme.css first.",
    `Link each in design.json's "links": "parts/<name>.html": { "app": "<its file>" }.`,
    'Add to "live" a page of the app that shows it:',
    `{ "id": "app-<name>", "service": "${serviceOr(input.service)}", "path": "<path>", "screen": "parts/<name>.html" }.`,
    `Look at that page and at /api/mate/design/screen?design=${design}&screen=parts/<name>.html`,
    "with zerops_browser, and change the part until they match.",
  );
}

/** The app's file changed since they matched: the design's component follows it. */
export function bringChangeAsk(input: {
  readonly design: string;
  readonly part: string;
  readonly name: string;
  readonly app: string;
}): PreparedAsk {
  return ask(
    `${input.name} changed in the app: bring it in.`,
    `${input.app} changed in the app since ${input.design}/${input.part} matched it.`,
    `Read it and change ${input.part} to match, keeping its name and props.`,
    LINK_DONE(input.part),
  );
}

/** The design's component changed since they matched: the app's file follows it. */
export function buildChangeAsk(input: {
  readonly design: string;
  readonly part: string;
  readonly name: string;
  readonly app: string;
}): PreparedAsk {
  return ask(
    `${input.name} changed here: build it into the app.`,
    `${input.design}/${input.part} changed since ${input.app} matched it.`,
    `Change ${input.app} to match, with the app's own components and variables, keeping its name and what it exports.`,
    LINK_DONE(input.part),
  );
}

/** The design's variables changed since the app held them alike: the app's stylesheet follows. */
export function buildThemeAsk(input: {
  readonly design: string;
  /** The app's stylesheet the theme came from. */
  readonly app: string;
  /** Each changed value: its variable in the person's words, its name, its theme (null: the base), the design's value. */
  readonly changed: ReadonlyArray<{
    readonly words: string;
    readonly name: string;
    readonly theme: string | null;
    readonly value: string | null;
  }>;
}): PreparedAsk {
  const names = [...new Set(input.changed.map((each) => each.words))];
  const values = input.changed.map(
    (each) =>
      `${each.name}${each.theme === null ? "" : ` in the ${each.theme} theme`}: ${each.value ?? "removed from the design"}`,
  );
  return ask(
    `${listWords(names)} changed here: build ${oneOrMany(names.length, "it", "them")} into the app.`,
    `These variables in ${input.design}/theme.css changed since ${input.app} held them alike: ${values.join("; ")}.`,
    `Change ${input.app} to hold each value under the same name, a theme's value in that theme's own rule (.dark for dark), each in the form the file already writes that variable (three numbers where it writes hsl()'s numbers alone, as shadcn does), and leave the rest of the file as it is.`,
  );
}

/**
 * A design started from the app: its theme is the app's already (or not found), its components
 * come in as Bring in from the app brings them, then the app's first page is drawn of them as
 * home.html, paired with that page so the two stand side by side.
 */
export function startFromAppAsk(input: {
  readonly design: string;
  /** The app's stylesheet the theme came from; null when the canvas found none. */
  readonly theme: string | null;
  readonly files: ReadonlyArray<string>;
  readonly names: ReadonlyArray<string>;
  readonly service: string | null;
}): PreparedAsk {
  const { design, theme, files } = input;
  const service = serviceOr(input.service);
  return ask(
    "Start this design from the app: its theme, its components and its first page.",
    `Start the design in ${design} from the app.`,
    theme === null
      ? "Bring the app's colours and type into theme.css as variables first."
      : `Its theme.css has the app's variables already, from ${theme}.`,
    files.length === 0
      ? "Find the app's components and write each as parts/<name>.html, linked in design.json's \"links\"."
      : bringInAsk({ design, files, names: input.names, service: input.service }).forMate,
    "Then draw the app's first page, at /, as home.html, built of those components and variables,",
    `and add it to "live": { "id": "app-home", "service": "${service}", "path": "/", "screen": "home.html" }.`,
    "Look at the page and at home.html with zerops_browser until they match.",
  );
}

/**
 * The app's design system, its pages standing already: the app's components come in as Bring in
 * from the app brings them; where no stylesheet held the app's theme, its look is read first.
 */
export function startSystemAsk(input: {
  readonly design: string;
  /** The app's stylesheet the theme came from; null when the canvas found none. */
  readonly theme: string | null;
  readonly files: ReadonlyArray<string>;
  readonly names: ReadonlyArray<string>;
  readonly service: string | null;
}): PreparedAsk {
  const { design, theme, files } = input;
  return ask(
    theme === null
      ? "Read the app's colours and type into this design system."
      : "Bring the app's components into this design system.",
    `The design in ${design} is the app's design system: the pages drawn from theme.css (colours, type, spacing, corners, shadows) are the canvas's own and follow the theme by themselves, so never edit them.`,
    theme === null
      ? "Bring the app's colours, fonts, sizes, corners and shadows into theme.css as variables first, light and dark where the app has both."
      : `Its theme.css has the app's variables already, from ${theme}.`,
    files.length === 0
      ? "Find the app's components and write each as parts/<name>.html, linked in design.json's \"links\"."
      : bringInAsk({ design, files, names: input.names, service: input.service }).forMate,
    "Draw no screen for them: the canvas shows each component in its states itself.",
  );
}

/**
 * The states of a component that need data, which no class can force: drawn by the Mate as choices
 * of the component itself, so the canvas's page of its states shows each beside the others.
 */
export function dataStatesAsk(input: {
  readonly design: string;
  /** The component's own name, as its file has it: `button`. */
  readonly name: string;
}): PreparedAsk {
  const { design, name } = input;
  return ask(
    `Draw ${partWords(name)}'s loading, empty and error states.`,
    `In the design in ${design}, give parts/${name}.html the states that need data, as the app shows them:`,
    'a prop state="default | loading | empty | error" on its template, only the choices that mean something for it,',
    "each drawn with data-[state=…]: classes on its elements (a skeleton or a spinner while loading, what stands when there is nothing, what an error says).",
    `Where it is linked to a file of the app in design.json's "links", read that file for how the app shows each.`,
    `The page ${name}-states.html is the canvas's own and shows every choice by itself: never edit it.`,
  );
}

/** A page the person pasted by its address, drawn as a screen of the design. */
export function drawAddressAsk(input: { readonly url: string }): PreparedAsk {
  return ask(
    `Draw ${input.url} as a page.`,
    `Draw the page at ${input.url} as a new screen of this design, with the design's own components and variables.`,
    "Look at the page with zerops_browser and at your screen beside it until they match.",
  );
}
