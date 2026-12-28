/**
 * A screen's conditions (`conditions.ts`) as the React export decides them: in plain React state.
 * Each name a condition reads is one `useState` where the screen has its field (the field then
 * controlled by it, a named button setting it as pressed), or a prop of the screen where another
 * screen holds it; a form a condition waits on has its own `…Filled` state, its own rules read
 * as it is typed in. A press's way is chosen by the condition (`data-go={email.trim() !== "" ?
 * "checkout.html" : "sign-in.html"}`), by the same `pressTaken` Play uses; an element shown only
 * if stands as `{cart !== "" && …}`. The fields no condition reads keep their own values as
 * React's `defaultValue` and `defaultChecked`.
 */
import type { DefaultTreeAdapterTypes } from "parse5";

import { CONDITION_ATTRIBUTES, FORM_CONDITION, pressTaken, readCondition } from "./conditions.ts";
import { PRESS_ATTRIBUTES } from "./play.ts";

type Element = DefaultTreeAdapterTypes.Element;
type ParentNode = DefaultTreeAdapterTypes.ParentNode;

const isElement = (node: unknown): node is Element =>
  typeof node === "object" && node !== null && "tagName" in node;

const attributeOf = (element: Element, name: string) =>
  element.attrs.find((attribute) => attribute.name === name)?.value ?? null;

const quote = (text: string) => JSON.stringify(text);

const textOf = (element: Element): string =>
  element.childNodes
    .map((child) =>
      isElement(child) ? textOf(child) : ((child as { value?: string }).value ?? ""),
    )
    .join("");

/** Input types whose `value` is no state (React's own list): kept as written. */
const FIXED_VALUE = /^(?:button|checkbox|image|hidden|radio|reset|submit)$/u;

/** Whether an element leads somewhere (`PRESS_SELECTOR`). */
const isPress = (element: Element) =>
  (element.tagName === "a" && attributeOf(element, "href") !== null) ||
  ["data-go", "data-open", "data-close"].some((name) => attributeOf(element, name) !== null);

/** Names a module already uses: a state never takes one. */
const TAKEN = new Set([
  "React",
  "useState",
  "useId",
  "paint",
  "children",
  "className",
  "motionCss",
  "moveTo",
  "themeCss",
  "pageCss",
  "event",
]);
const RESERVED =
  /^(?:break|case|catch|class|const|continue|debugger|default|delete|do|else|enum|export|extends|false|finally|for|function|if|import|in|instanceof|let|new|null|return|static|super|switch|this|throw|true|try|typeof|var|void|while|with|yield|await|undefined)$/u;

/** One name a condition reads, as the screen holds it. */
interface Held {
  readonly variable: string;
  readonly setter: string;
  /**
   * `text` a field to type in, `check` a box, `boxes` several boxes of the name (the values
   * ticked), `choice` a select or radios, `button` pressed, `prop` another screen's.
   */
  readonly kind: "text" | "check" | "boxes" | "choice" | "button" | "prop";
  readonly initial: string;
  /** The values the screen's own fields of this name can hold, as written. */
  readonly values: ReadonlyArray<string>;
}

/** What the export writes for one screen's conditions. */
export interface ReactConditions {
  /** The lines the screen's function starts with: its state. */
  readonly state: ReadonlyArray<string>;
  /** Values another screen holds, as the screen's props: `{ cart = "" }: { cart?: string }`. */
  readonly props: ReadonlyArray<string>;
  /** An element shown only when its condition holds: the expression; null for any other. */
  readonly shownIf: (element: Element) => string | null;
  /**
   * What the element's attributes become: those it no longer writes, and the attributes it adds
   * as `[name, JSX value]`; null when nothing of it is decided.
   */
  readonly attributes: (element: Element) => {
    readonly drop: ReadonlySet<string>;
    readonly add: ReadonlyArray<readonly [string, string]>;
    /** A textarea's words are its state now. */
    readonly words: boolean;
  } | null;
}

const fieldKind = (element: Element): Held["kind"] | null => {
  const type = (attributeOf(element, "type") ?? "").toLowerCase();
  if (element.tagName === "textarea") return "text";
  if (element.tagName === "select") return "choice";
  if (element.tagName === "button") return "button";
  if (element.tagName !== "input") return null;
  if (/^(?:password|file|hidden)$/u.test(type)) return null;
  if (type === "checkbox") return "check";
  if (type === "radio") return "choice";
  if (/^(?:submit|button|image)$/u.test(type)) return "button";
  return "text";
};

const optionsOf = (select: Element): ReadonlyArray<Element> =>
  select.childNodes.flatMap((child) =>
    !isElement(child)
      ? []
      : child.tagName === "option"
        ? [child]
        : child.tagName === "optgroup"
          ? child.childNodes.filter(
              (each): each is Element => isElement(each) && each.tagName === "option",
            )
          : [],
  );
const optionValue = (option: Element) => attributeOf(option, "value") ?? textOf(option).trim();

/** Whether a form is complete by its own `required` as written: the state it starts in. */
function completeAsWritten(form: Element): boolean {
  const fields: Element[] = [];
  const walk = (parent: ParentNode) => {
    for (const child of parent.childNodes) {
      if (!isElement(child)) continue;
      if (["input", "select", "textarea"].includes(child.tagName)) fields.push(child);
      walk(child);
    }
  };
  walk(form);
  return fields.every((field) => {
    if (attributeOf(field, "required") === null || attributeOf(field, "disabled") !== null)
      return true;
    const type = (attributeOf(field, "type") ?? "").toLowerCase();
    if (field.tagName === "textarea") return textOf(field).trim() !== "";
    if (field.tagName === "select") {
      const options = optionsOf(field);
      const chosen = options.find((option) => attributeOf(option, "selected") !== null);
      return optionValue(chosen ?? options[0] ?? field) !== "";
    }
    if (type === "checkbox") return attributeOf(field, "checked") !== null;
    if (type === "radio") {
      const name = attributeOf(field, "name");
      return fields.some(
        (each) =>
          attributeOf(each, "type")?.toLowerCase() === "radio" &&
          attributeOf(each, "name") === name &&
          attributeOf(each, "checked") !== null,
      );
    }
    return (attributeOf(field, "value") ?? "").trim() !== "";
  });
}

/** The conditions of a screen's markup, decided as React state. */
export function reactConditions(fragment: ParentNode): ReactConditions {
  const all: Element[] = [];
  const walk = (parent: ParentNode) => {
    for (const child of parent.childNodes) {
      if (!isElement(child)) continue;
      all.push(child);
      walk(
        child.tagName === "template" ? (child as DefaultTreeAdapterTypes.Template).content : child,
      );
    }
  };
  walk(fragment);
  const conditionOf = (element: Element) => readCondition((name) => attributeOf(element, name));
  const used = new Set(TAKEN);
  const variableFor = (written: string) => {
    const words = written.split(/[^a-zA-Z0-9]+/u).filter(Boolean);
    let base = words
      .map(
        (word, at) => (at === 0 ? word[0]!.toLowerCase() : word[0]!.toUpperCase()) + word.slice(1),
      )
      .join("");
    if (base === "" || /^\d/u.test(base) || RESERVED.test(base)) base = `${base || "field"}Value`;
    let variable = base;
    for (let count = 2; used.has(variable); count += 1) variable = `${base}${String(count)}`;
    used.add(variable);
    return variable;
  };
  const setterOf = (variable: string) => `set${variable[0]!.toUpperCase()}${variable.slice(1)}`;

  // Each name a condition reads, once, in the order the screen reads them.
  const held = new Map<string, Held>();
  const fieldsNamed = (name: string) =>
    all.filter((element) => attributeOf(element, "name") === name && fieldKind(element) !== null);
  for (const element of all) {
    const condition = conditionOf(element);
    if (condition === null || condition.name === FORM_CONDITION || held.has(condition.name))
      continue;
    const fields = fieldsNamed(condition.name);
    const first = fields[0];
    const kind = ((): Held["kind"] => {
      if (first === undefined) return "prop";
      const kind = fieldKind(first)!;
      return kind === "check" && fields.length > 1 ? "boxes" : kind;
    })();
    const values =
      first === undefined
        ? []
        : first.tagName === "select"
          ? optionsOf(first).map(optionValue)
          : fields.map(
              (each) =>
                attributeOf(each, "value") ??
                (each.tagName === "button" ? textOf(each).trim() : "on"),
            );
    const initial = (() => {
      if (first === undefined) return quote("");
      if (kind === "check") return String(attributeOf(first, "checked") !== null);
      if (kind === "boxes")
        return `[${fields
          .filter((each) => attributeOf(each, "checked") !== null)
          .map((each) => quote(attributeOf(each, "value") ?? "on"))
          .join(", ")}]`;
      if (kind === "button") return quote("");
      if (first.tagName === "textarea") return quote(textOf(first));
      if (first.tagName === "select") {
        const options = optionsOf(first);
        const chosen =
          options.find((option) => attributeOf(option, "selected") !== null) ?? options[0];
        return quote(chosen === undefined ? "" : optionValue(chosen));
      }
      if (kind === "choice") {
        const checked = fields.find((each) => attributeOf(each, "checked") !== null);
        return quote(checked ? (attributeOf(checked, "value") ?? "on") : "");
      }
      return quote(attributeOf(first, "value") ?? "");
    })();
    const variable = variableFor(condition.name);
    held.set(condition.name, { variable, setter: setterOf(variable), kind, initial, values });
  }

  // Each form a press waits on: its own state of being complete.
  const forms = all.filter((element) => element.tagName === "form");
  const formOf = (element: Element): Element | null => {
    for (let at = element.parentNode; isElement(at); at = at.parentNode) {
      if (at.tagName === "form") return at;
    }
    return forms.length === 1 ? forms[0]! : null;
  };
  const filled = new Map<Element, { readonly variable: string; readonly setter: string }>();
  for (const element of all) {
    if (conditionOf(element)?.name !== FORM_CONDITION) continue;
    const form = formOf(element);
    if (form === null || filled.has(form)) continue;
    const variable = variableFor("formFilled");
    filled.set(form, { variable, setter: setterOf(variable) });
  }

  /** The condition as an expression over the screen's state; null when the screen cannot say. */
  const expression = (element: Element): string | null => {
    const condition = conditionOf(element);
    if (condition === null) return null;
    const { not } = condition;
    if (condition.name === FORM_CONDITION) {
      const form = formOf(element);
      const own = form === null ? undefined : filled.get(form);
      return own === undefined ? null : `${not ? "!" : ""}${own.variable}`;
    }
    const name = held.get(condition.name);
    if (name === undefined) return null;
    const v = name.variable;
    const wanted = condition.value;
    const is = not ? "!==" : "===";
    if (name.kind === "check") {
      const holds =
        wanted === null || name.values.some((each) => each.toLowerCase() === wanted.toLowerCase());
      return holds ? `${not ? "!" : ""}${v}` : String(not);
    }
    if (name.kind === "boxes") {
      if (wanted === null) return `${v}.length ${not ? "===" : ">"} 0`;
      const exact = name.values.find((each) => each.toLowerCase() === wanted.toLowerCase());
      return exact === undefined ? String(not) : `${not ? "!" : ""}${v}.includes(${quote(exact)})`;
    }
    if (wanted === null)
      return name.kind === "text" ? `${v}.trim() ${is} ""` : `${v} ${not ? "===" : "!=="} ""`;
    // Read as Play reads what another screen holds or what is typed: past blanks, in any case.
    if (name.kind === "text" || name.kind === "prop")
      return `${v}.trim().toLowerCase() ${is} ${quote(wanted.toLowerCase())}`;
    const exact = name.values.find((each) => each.toLowerCase() === wanted.toLowerCase());
    return exact !== undefined
      ? `${v} ${is} ${quote(exact)}`
      : `${v}.toLowerCase() ${is} ${quote(wanted.toLowerCase())}`;
  };

  const own = (element: Element) =>
    Object.fromEntries(element.attrs.map((attribute) => [attribute.name, attribute.value]));
  const jsxValue = (value: string | undefined) =>
    value === undefined ? "undefined" : quote(value);

  const attributes: ReactConditions["attributes"] = (element) => {
    const drop = new Set<string>();
    const add: Array<readonly [string, string]> = [];
    let words = false;
    const condition = conditionOf(element);
    if (condition !== null) {
      for (const name of CONDITION_ATTRIBUTES) drop.add(name);
      const holds = isPress(element) ? expression(element) : null;
      if (isPress(element)) {
        const met = pressTaken(own(element), true) ?? {};
        // A condition the screen cannot read (a form it does not have): the press goes on always.
        const otherwise = holds === null ? met : (pressTaken(own(element), false) ?? {});
        // A link goes otherwise by its own href, as it goes when the condition holds.
        const way = otherwise["data-go"];
        if (element.tagName === "a" && "href" in met && way !== undefined && way !== "back") {
          delete otherwise["data-go"];
          otherwise.href = way;
        }
        const ways = new Set([...PRESS_ATTRIBUTES, "href"]);
        for (const name of ways) {
          if (attributeOf(element, name) === null && !(name in otherwise)) continue;
          drop.add(name);
          const yes = met[name];
          const no = otherwise[name];
          if (yes === no) {
            if (yes !== undefined) add.push([name, quote(yes)]);
          } else add.push([name, `{${holds} ? ${jsxValue(yes)} : ${jsxValue(no)}}`]);
        }
      }
    }
    // A field a condition reads is its state's; any other keeps its own value as its default.
    const name = attributeOf(element, "name");
    const state = name === null || fieldKind(element) === null ? undefined : held.get(name);
    const type = (attributeOf(element, "type") ?? "").toLowerCase();
    if (state !== undefined) {
      const { variable: v, setter: set } = state;
      if (state.kind === "button") {
        const value = attributeOf(element, "value") ?? "on";
        add.push(["onClick", `{() => ${set}(${quote(value)})}`]);
      } else if (state.kind === "check") {
        drop.add("checked");
        add.push(["checked", `{${v}}`], ["onChange", `{(event) => ${set}(event.target.checked)}`]);
      } else if (state.kind === "boxes") {
        // Each box ticks its own value in the list.
        const value = quote(attributeOf(element, "value") ?? "on");
        drop.add("checked");
        add.push(
          ["checked", `{${v}.includes(${value})}`],
          [
            "onChange",
            `{(event) => ${set}((now) => (event.target.checked ? [...now, ${value}] : now.filter((one) => one !== ${value})))}`,
          ],
        );
      } else if (element.tagName === "input" && type === "radio") {
        const value = attributeOf(element, "value") ?? "on";
        drop.add("checked");
        add.push(
          ["checked", `{${v} === ${quote(value)}}`],
          ["onChange", `{() => ${set}(${quote(value)})}`],
        );
      } else {
        drop.add("value");
        words = element.tagName === "textarea";
        add.push(["value", `{${v}}`], ["onChange", `{(event) => ${set}(event.target.value)}`]);
      }
    } else if (element.tagName === "input") {
      if (attributeOf(element, "value") !== null && !FIXED_VALUE.test(type)) {
        drop.add("value");
        add.push(["defaultValue", quote(attributeOf(element, "value")!)]);
      }
      if (attributeOf(element, "checked") !== null) {
        drop.add("checked");
        add.push(["defaultChecked", "{true}"]);
      }
    }
    // A select a condition reads says its choice itself.
    if (element.tagName === "option") {
      for (let at = element.parentNode; isElement(at); at = at.parentNode) {
        if (at.tagName !== "select") continue;
        const named = attributeOf(at, "name");
        if (named !== null && held.has(named)) drop.add("selected");
        break;
      }
    }
    const form = filled.get(element);
    if (form !== undefined)
      add.push(["onInput", `{(event) => ${form.setter}(event.currentTarget.checkValidity())}`]);
    return drop.size === 0 && add.length === 0 ? null : { drop, add, words };
  };

  const state = [
    ...[...held.values()]
      .filter((each) => each.kind !== "prop")
      .map(
        (each) =>
          `  const [${each.variable}, ${each.setter}] = useState${each.kind === "boxes" ? "<string[]>" : ""}(${each.initial});`,
      ),
    ...[...filled.entries()].map(
      ([form, each]) =>
        `  const [${each.variable}, ${each.setter}] = useState(${String(completeAsWritten(form))});`,
    ),
  ];
  const props = [...held.values()]
    .filter((each) => each.kind === "prop")
    .map((each) => each.variable);
  return {
    state,
    props,
    shownIf: (element) => (isPress(element) ? null : expression(element)),
    attributes,
  };
}
