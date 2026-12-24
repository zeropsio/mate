/**
 * What runs inside a played page to decide its conditions (`conditions.ts`), as one script:
 * `CONDITIONS_RUNTIME`. A browser's code, so it stands apart from the grammar, which the Mate's
 * server reads too.
 */
import { conditionHolds, FORM_CONDITION, pressTaken, readCondition } from "./conditions.ts";

/** On an element of a played page that its condition hides. */
export const HIDDEN_ATTRIBUTE = "data-design-hidden";

/** The elements of a page a press leads from. */
export const PRESS_SELECTOR = "a[href], [data-go], [data-open], [data-close]";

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
  presses: string,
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
      if (!element.matches(presses)) element.toggleAttribute(hidden, !holds(element));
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
  };
}

/** What a played page's own runtime asks of `designConditions`. */
export type ConditionsRuntime = ReturnType<typeof conditionsRuntime>;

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

/** The runtime inside a played page, as a script: `designConditions` is it. */
export const CONDITIONS_RUNTIME = `const designConditions = (${conditionsRuntime.toString()})({ readCondition: ${readCondition.toString()}, conditionHolds: ${conditionHolds.toString()}, pressTaken: ${pressTaken.toString()} }, ${JSON.stringify(FORM_CONDITION)}, ${JSON.stringify(HIDDEN_ATTRIBUTE)}, ${JSON.stringify(PRESS_SELECTOR)});\n(${stillVideos.toString()})();`;
