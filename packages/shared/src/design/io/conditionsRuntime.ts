/**
 * What runs inside a played page to decide its conditions (`conditions.ts`), as one script:
 * `CONDITIONS_RUNTIME`. A browser's code, so it stands apart from the grammar, which the Mate's
 * server reads too.
 */
import { conditionHolds, FORM_CONDITION, pressTaken, readCondition } from "./conditions.ts";
import { clickPresses, hoverOver, keyMatches, readStart, START_ATTRIBUTE } from "./starts.ts";

/** On an element of a played page that its condition hides. */
export const HIDDEN_ATTRIBUTE = "data-design-hidden";

/** The elements of a page that lead somewhere, however they start (`starts.ts`). */
const LEADS = ["a[href]", "[data-go]", "[data-open]", "[data-close]"];

/** On the element whose press its start (a delay, a key) presses, while it does. */
const STARTED_ATTRIBUTE = "data-design-started";

/**
 * The elements of a page a press leads from: what leads, but for what a delay or a key starts,
 * which a click never presses, and the one such a start presses meanwhile.
 */
export const PRESS_SELECTOR = [
  ...LEADS.map(
    (each) => `${each}:not([${START_ATTRIBUTE}^="after" i], [${START_ATTRIBUTE}^="key" i])`,
  ),
  `[${STARTED_ATTRIBUTE}]`,
].join(", ");

/**
 * Inside a played page: reads its fields, remembers them, fills them in from what was remembered,
 * hides what its condition hides, and decides a press. Sent as its own source text: it references
 * nothing outside itself and the decisions it is given.
 */
function conditionsRuntime(
  decide: {
    readonly readCondition: typeof readCondition;
    readonly conditionHolds: typeof conditionHolds;
    readonly pressTaken: typeof pressTaken;
  },
  formName: string,
  hidden: string,
  leads: string,
) {
  type Field = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
  const secret = (field: Element) =>
    /^(?:password|file)$/iu.test(field.getAttribute("type") ?? "") ||
    /\bcc-/iu.test(field.getAttribute("autocomplete") ?? "");
  const fields = (): ReadonlyArray<Field> =>
    [...document.querySelectorAll<Field>("input[name], select[name], textarea[name]")].filter(
      (field) =>
        !secret(field) &&
        !/^(?:submit|button|reset|image)$/iu.test(field.getAttribute("type") ?? ""),
    );
  const isChecked = (field: Field): field is HTMLInputElement =>
    field instanceof HTMLInputElement && (field.type === "checkbox" || field.type === "radio");
  const read = () => {
    const out: Record<string, string[]> = {};
    for (const field of fields()) {
      const values = (out[field.name] ??= []);
      if (isChecked(field)) {
        if (field.checked) values.push(field.value);
      } else if (field instanceof HTMLSelectElement) {
        for (const option of field.selectedOptions) values.push(option.value);
      } else values.push(field.value);
    }
    return out;
  };
  let memory: Record<string, ReadonlyArray<string>> = {};
  const formOf = (near: Element | null) =>
    near?.closest("form") ?? (document.forms.length === 1 ? document.forms[0]! : null);
  const valuesOf = (name: string, near: Element | null): ReadonlyArray<string> => {
    if (name === formName) {
      const form = formOf(near);
      const complete = form
        ? form.checkValidity()
        : [...document.querySelectorAll<Field>("input, select, textarea")].every((field) =>
            field.checkValidity(),
          );
      return complete ? ["on"] : [];
    }
    return read()[name] ?? memory[name] ?? [];
  };
  const conditionOn = (element: Element) =>
    decide.readCondition((name) => element.getAttribute(name));
  const holds = (element: Element) => {
    const condition = conditionOn(element);
    return (
      condition === null || decide.conditionHolds(condition, valuesOf(condition.name, element))
    );
  };
  const show = () => {
    for (const element of document.querySelectorAll("[data-if], [data-if-not]")) {
      if (!element.matches(leads)) element.toggleAttribute(hidden, !holds(element));
    }
  };
  const fill = () => {
    for (const field of fields()) {
      const values = memory[field.name];
      if (values === undefined) continue;
      if (isChecked(field)) field.checked = values.includes(field.value);
      else if (field instanceof HTMLSelectElement) {
        for (const option of field.options) option.selected = values.includes(option.value);
      } else field.value = values[0] ?? "";
    }
    for (const output of document.querySelectorAll("output[name]")) {
      const values = memory[output.getAttribute("name")!];
      if (values !== undefined) output.textContent = values.join(", ");
    }
  };
  /** What the page holds now, a named button pressed with it, over what was remembered. */
  const remember = (pressed: Element | null) => {
    const now: Record<string, ReadonlyArray<string>> = read();
    const name = pressed?.getAttribute("name");
    if (pressed && name && pressed.matches("button, input[type=submit], input[type=button]")) {
      now[name] = [(pressed as HTMLButtonElement).value || "on"];
    }
    memory = { ...memory, ...now };
    return memory;
  };
  /** The browser's own word on what is missing, where it has one. */
  const explain = (element: Element) => {
    const condition = conditionOn(element);
    if (condition === null || condition.not) return false;
    if (condition.name === formName) {
      const form = formOf(element);
      if (form) return (form.reportValidity(), true);
      const wrong = [...document.querySelectorAll<Field>("input, select, textarea")].find(
        (field) => !field.checkValidity(),
      );
      return wrong ? (wrong.reportValidity(), true) : false;
    }
    if (condition.value !== null) return false;
    const field = fields().find(
      (each) =>
        each.name === condition.name &&
        !(each instanceof HTMLSelectElement) &&
        !(each instanceof HTMLInputElement && each.type === "radio"),
    );
    if (!field) return false;
    // Asked for here only: the field is wanted until it is given.
    if (!field.required) {
      field.required = true;
      field.addEventListener("input", () => (field.required = false), { once: true });
    }
    field.reportValidity();
    return true;
  };
  const style = document.createElement("style");
  style.textContent = `[${hidden}]{display:none!important}`;
  document.head.append(style);
  addEventListener("input", show, true);
  addEventListener("change", show, true);
  return {
    /** The page comes in with what was remembered: its fields filled in, its conditions decided. */
    arrive(given: Record<string, ReadonlyArray<string>>) {
      memory = { ...given };
      fill();
      show();
    },
    /** The page's body drawn anew (the design saved meanwhile): filled in and decided again. */
    again() {
      fill();
      show();
    },
    /** What another page remembered meanwhile: what this page shows follows it. */
    hear(given: Record<string, ReadonlyArray<string>>) {
      memory = { ...given, ...read() };
      show();
    },
    remember(pressed: Element | null) {
      const now = remember(pressed);
      show();
      return now;
    },
    /**
     * A press: what it remembers, and the press that happens (null: it stays, said by the
     * browser where it can say it).
     */
    press(element: Element, attributes: Record<string, string>) {
      const now = remember(element);
      const taken = decide.pressTaken(attributes, holds(element));
      const explained = taken === null && explain(element);
      show();
      return { taken, explained, memory: now };
    },
    /** The press that would happen now, by every attribute of the element; null: it stays. */
    taken(element: Element) {
      const attributes: Record<string, string> = {};
      for (const attribute of element.attributes) attributes[attribute.name] = attribute.value;
      return decide.pressTaken(attributes, holds(element));
    },
  };
}

/** What a played page's own runtime asks of `designConditions`. */
export type ConditionsRuntime = ReturnType<typeof conditionsRuntime>;

/**
 * Inside a played page: starts the presses a click does not (`starts.ts`) by pressing them as a
 * click would, so the page's own runtime goes on as for any press, its condition deciding alike.
 * The pointer coming onto an element that starts on hover presses it, and leaving it closes the
 * screen that press opened over this one (`design-unhover`, which the page's runtime hears);
 * a click by a pointer that hovered is not pressed again. A key pressed presses what starts by
 * it. A delay counts from when the page is shown (`begin`) until it is left (`end`). Sent as its
 * own source text: it references nothing outside itself and what it is given.
 */
function startsRuntime(
  decide: {
    readonly readStart: typeof readStart;
    readonly keyMatches: typeof keyMatches;
    readonly clickPresses: typeof clickPresses;
    readonly hoverOver: typeof hoverOver;
  },
  conditions: ConditionsRuntime,
  attribute: string,
  started: string,
  presses: string,
) {
  const startOf = (element: Element) => decide.readStart((name) => element.getAttribute(name));
  const over = (taken: Readonly<Record<string, string>>) =>
    decide.hoverOver(
      decide.readStart((name) => taken[name] ?? null),
      "data-keep" in taken,
    );
  /** Presses the element as a click would: its runtime sees a press of it. */
  const start = (element: Element) => {
    if (!element.isConnected) return;
    element.setAttribute(started, "");
    try {
      (element as HTMLElement).click();
    } finally {
      element.removeAttribute(started);
    }
  };
  const all = (kind: string) =>
    [...document.querySelectorAll(`[${attribute}]`)].filter(
      (element) => startOf(element).kind === kind,
    );
  // What pressed last: a click after a mouse hovered is no press of what starts on hover.
  let pointer = "";
  addEventListener("pointerdown", (event) => (pointer = event.pointerType), true);
  addEventListener(
    "click",
    (event) => {
      const press = event.target instanceof Element ? event.target.closest(presses) : null;
      const by = pointer;
      pointer = "";
      if (press === null || press.hasAttribute(started)) return;
      if (decide.clickPresses(startOf(press), by)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    },
    true,
  );
  /** A press is being started by the pointer coming onto it, not by a finger or the keys. */
  let hovering = false;
  /** The element the pointer is on that started on hover, and whether it opened a screen. */
  let hovered: { readonly element: Element; readonly opened: boolean } | null = null;
  const hoverOf = (target: EventTarget | null) => {
    const element = target instanceof Element ? target.closest(`[${attribute}]`) : null;
    return element !== null && startOf(element).kind === "hover" ? element : null;
  };
  addEventListener("pointerover", (event) => {
    if (event.pointerType !== "mouse") return;
    const element = hoverOf(event.target);
    if (element === null || element === hovered?.element) return;
    const taken = conditions.taken(element);
    hovered = {
      element,
      opened: taken !== null && "data-open" in taken && over(taken) === "passes",
    };
    hovering = true;
    try {
      start(element);
    } finally {
      hovering = false;
    }
  });
  addEventListener("pointerout", (event) => {
    if (event.pointerType !== "mouse" || hovered === null) return;
    const into = event.relatedTarget;
    if (into instanceof Node && hovered.element.contains(into)) return;
    const left = hovered;
    hovered = null;
    if (left.opened) dispatchEvent(new CustomEvent("design-unhover"));
  });
  const typing = (target: EventTarget | null) =>
    target instanceof HTMLElement &&
    (target.isContentEditable || /^(?:input|textarea|select)$/u.test(target.localName));
  /** Presses what starts by the key; whether anything did. */
  const key = (pressed: string) => {
    const element = all("key").find((each) => {
      const own = startOf(each);
      return own.kind === "key" && decide.keyMatches(own.key, pressed);
    });
    if (element === undefined) return false;
    start(element);
    return true;
  };
  addEventListener(
    "keydown",
    (event) => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.repeat || typing(event.target) || !key(event.key)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    },
    true,
  );
  let counting: ReturnType<typeof setTimeout>[] = [];
  const end = () => {
    for (const each of counting) clearTimeout(each);
    counting = [];
  };
  return {
    /** The page is shown: each delay counts from now, pressing what holds it then. */
    begin() {
      end();
      all("delay").forEach((element, index) => {
        const own = startOf(element);
        if (own.kind !== "delay") return;
        // The page drawn anew meanwhile (the design saved) has its own element there now.
        // @effect-diagnostics-next-line globalTimers:off -- runs inside the played page, where the delay is the browser's own clock.
        counting.push(setTimeout(() => start(all("delay")[index] ?? element), own.ms));
      });
    },
    /** The page is left: no delay presses any more. */
    end,
    /** A key pressed beside the page, where the page has no keys (the player's own). */
    key,
    /** How a screen a press opens over this one closes, by the press that happens. */
    over,
    /**
     * The press as it happens: one that starts on hover but was tapped or pressed by the keys is
     * a press, so what it opens is closed as a press's is.
     */
    played(taken: Readonly<Record<string, string>>) {
      if (hovering) return taken;
      const { [attribute]: _start, ...rest } = taken;
      return rest;
    },
  };
}

/** What a played page's own runtime asks of `designStarts`. */
export type StartsRuntime = ReturnType<typeof startsRuntime>;

/**
 * A played page's videos for one who asked for less motion: none starts by itself; each stands
 * at its poster with the browser's own controls, its play press among them.
 */
function stillVideos() {
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const hold = () => {
    if (!still.matches) return;
    for (const video of document.querySelectorAll("video")) {
      if (!video.autoplay) continue;
      video.autoplay = false;
      video.controls = true;
      // From its start again: a film that began before this ran stands at its poster.
      video.load();
    }
  };
  hold();
  still.addEventListener("change", hold);
}

/**
 * Makes the presses a page draws as words or a box (a headline that leads on, a header's words)
 * pressable as a link is: reached by Tab and pressed by Enter, and by a finger in Safari, which
 * gives a tap on what cannot take the focus no click. Reached by the keys, one wears a ring unless
 * the page draws its own. The call it gives marks the page again once its body is another.
 */
function reachRuntime(presses: string) {
  const own = "a[href], button, input, select, textarea";
  const ring = document.createElement("style");
  ring.textContent = `:where(${presses}):focus-visible{outline:2px solid Highlight;outline-offset:2px}`;
  document.head.append(ring);
  const mark = () => {
    for (const element of document.querySelectorAll(presses)) {
      if (!(element instanceof HTMLElement) || element.matches(own)) continue;
      if (!element.hasAttribute("tabindex")) element.tabIndex = 0;
      if (!element.hasAttribute("role")) element.setAttribute("role", "link");
    }
  };
  mark();
  addEventListener("keydown", (event) => {
    const target = event.target;
    if (
      event.key === "Enter" &&
      target instanceof HTMLElement &&
      target.matches(presses) &&
      !target.matches(own)
    ) {
      event.preventDefault();
      target.click();
    }
  });
  return mark;
}

/** The runtime inside a played page, as a script: `designConditions`, `designStarts` and `designReach` are it. */
export const CONDITIONS_RUNTIME = `const designConditions = (${conditionsRuntime.toString()})({ readCondition: ${readCondition.toString()}, conditionHolds: ${conditionHolds.toString()}, pressTaken: ${pressTaken.toString()} }, ${JSON.stringify(FORM_CONDITION)}, ${JSON.stringify(HIDDEN_ATTRIBUTE)}, ${JSON.stringify(LEADS.join(", "))});\nconst designStarts = (${startsRuntime.toString()})({ readStart: ${readStart.toString()}, keyMatches: ${keyMatches.toString()}, clickPresses: ${clickPresses.toString()}, hoverOver: ${hoverOver.toString()} }, designConditions, ${JSON.stringify(START_ATTRIBUTE)}, ${JSON.stringify(STARTED_ATTRIBUTE)}, ${JSON.stringify(PRESS_SELECTOR)});\nconst designReach = (${reachRuntime.toString()})(${JSON.stringify(PRESS_SELECTOR)});\n(${stillVideos.toString()})();`;
