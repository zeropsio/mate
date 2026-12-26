/**
 * What a press on the selected element does when the design plays: what starts it (a press, the
 * pointer on it, a delay, a key; a page itself starts by a delay or a key), then nothing, go to a
 * screen, open one over this one, go back, or close what stands over; when it goes (always, or only when what
 * the page holds says so) and where it goes otherwise; and how the next screen comes in. An
 * element that is no press says when it shows. Otherwise opens a screen over this one where the
 * element's own place says: one Where per element, shown with its press or its otherwise. Each
 * row is one menu of whole phrases, read top to
 * bottom as one sentence ("Go to Cart, when Add to cart was pressed, otherwise Empty cart"). It
 * writes the element's own link or data attributes (`pressEdits`, `conditionEdits`), as the Mate
 * would; a field or button a condition names gets a name from its words in the same step.
 */
import { useMemo, useState } from "react";

import { applyEdit } from "@t3tools/shared/design/edit";
import { designFileKind, desktopOf, THEME_FILE } from "@t3tools/shared/design/format";
import { sessionPages } from "../sessionPages";
import {
  conditionEdits,
  conditionOf,
  conditionPhrase,
  FORM_CONDITION,
  newFieldName,
  otherwiseOf,
  staysExplained,
  type ConditionField,
  type PlayCondition,
  type PlayOtherwise,
} from "@t3tools/shared/design/io/conditions";
import {
  goneWayOf,
  pressEdits,
  pressOf,
  screenOf,
  type OverPlace,
  type PlayMotion,
  type PlayPress,
} from "@t3tools/shared/design/io/play";
import type { ScreenEdit, ScreenNode, ScreenTree } from "@t3tools/shared/design/model";
import {
  keyName,
  keySign,
  START_DELAY_MS,
  startEdits,
  startOf,
  type PlayStart,
} from "@t3tools/shared/design/io/starts";

import { useDesignSession, useDesignSessionStore } from "../designSession";
import { Button } from "~/components/ui/button";
import { FieldBar, FieldBarPress } from "~/components/ui/field-bar";
import { Kbd } from "~/components/ui/kbd";
import { ScrubField } from "~/components/ui/scrub-field";
import { Menu, MenuPopup, MenuTrigger } from "~/components/ui/menu";
import { Text } from "~/components/ui/text";

import { FieldMenuItems } from "../canvas/FieldPress";
import { ChoiceSelect, InspectorRow, InspectorSection } from "../inspector/InspectorParts";
import { designFields, fieldOf } from "./conditionFields";
import { screensInOrder } from "./playing";

type PressKind = "none" | PlayPress["kind"];

/** The Page row's choice for a page the design no longer has. */
const GONE = "gone";

const KINDS: ReadonlyArray<{ readonly value: PressKind; readonly label: string }> = [
  { value: "none", label: "Nothing" },
  { value: "go", label: "Go to" },
  { value: "open", label: "Open over" },
  { value: "back", label: "Go back" },
  { value: "close", label: "Close" },
];

const MOTIONS: ReadonlyArray<{ readonly value: PlayMotion; readonly label: string }> = [
  { value: "none", label: "At once" },
  { value: "fade", label: "Fade" },
  { value: "slide", label: "From the right" },
  { value: "slide-right", label: "From the left" },
  { value: "up", label: "From below" },
  { value: "down", label: "From above" },
  { value: "smart", label: "Smart" },
];

const PLACES: ReadonlyArray<{ readonly value: OverPlace; readonly label: string }> = [
  { value: "center", label: "In the middle" },
  { value: "left", label: "At the left" },
  { value: "right", label: "At the right" },
  { value: "top", label: "At the top" },
  { value: "bottom", label: "At the bottom" },
  { value: "by", label: "By the press" },
];

const OUTSIDE: ReadonlyArray<{ readonly value: "closes" | "keeps"; readonly label: string }> = [
  { value: "closes", label: "Closes it" },
  { value: "keeps", label: "Does nothing" },
];

/** Opened on hover: whether the pointer leaving its press closes it. */
const LEAVING: ReadonlyArray<{ readonly value: "closes" | "keeps"; readonly label: string }> = [
  { value: "closes", label: "Closes it" },
  { value: "keeps", label: "Keeps it open" },
];

type StartKind = PlayStart["kind"];

const STARTS: ReadonlyArray<{ readonly value: StartKind; readonly label: string }> = [
  { value: "press", label: "On press" },
  { value: "hover", label: "On hover" },
  { value: "delay", label: "After a delay" },
  { value: "key", label: "By a key" },
];

/** A start as it is first chosen: a splash's delay, the key a deck goes on by. */
const chosenStart = (kind: StartKind): PlayStart =>
  kind === "delay"
    ? { kind, ms: START_DELAY_MS }
    : kind === "key"
      ? { kind, key: "ArrowRight" }
      : { kind };

/** One phrase a condition menu offers: what it writes, and the field it names a name to. */
interface WhenChoice {
  readonly value: string;
  readonly label: string;
  /** Another page's field stands under that page's name; this page's lead, unnamed. */
  readonly group?: string;
  readonly condition: PlayCondition | null;
  /** A field without a name: named from its words as it is chosen. */
  readonly field: ConditionField | null;
}

const ALWAYS = "always";

const keyOf = (condition: PlayCondition) =>
  `${condition.not ? "-" : "+"}${condition.name}=${condition.value ?? ""}`;

/**
 * Every phrase a condition can say over the design's fields: the form's, then each field's two
 * (filled in or empty, ticked or not, pressed or not), a choice's one per option; and the one
 * written, where the design no longer has what it names.
 */
function whenChoices(
  fields: ReadonlyArray<ConditionField>,
  here: string,
  pageName: (screen: string) => string,
  hasForm: boolean,
  current: PlayCondition | null,
): ReadonlyArray<WhenChoice> {
  const out: WhenChoice[] = [{ value: ALWAYS, label: "Always", condition: null, field: null }];
  // What the design no longer has stands where it was chosen: first, under Always.
  if (current !== null && current.name !== FORM_CONDITION && fieldOf(fields, current) === null) {
    out.push({
      value: keyOf(current),
      label: conditionPhrase(current, null),
      condition: current,
      field: null,
    });
  }
  const add = (condition: PlayCondition, field: ConditionField | null, unnamed: boolean) =>
    out.push({
      value: unnamed
        ? `new:${field!.node}:${condition.not ? "-" : "+"}${condition.value ?? ""}`
        : keyOf(condition),
      label: conditionPhrase(condition, field),
      ...(field === null || field.screen === here ? {} : { group: pageName(field.screen) }),
      condition,
      field: unnamed ? field : null,
    });
  if (hasForm) {
    for (const not of [false, true]) add({ name: FORM_CONDITION, value: null, not }, null, false);
  }
  for (const field of fields) {
    const name = field.name ?? "";
    if (field.kind === "choice") {
      for (const option of field.options)
        add({ name, value: option.value, not: false }, field, field.name === null);
    } else {
      for (const not of [false, true]) add({ name, value: null, not }, field, field.name === null);
    }
  }
  // A value the design's fields do not offer (a Mate wrote "plan=gold") is offered as written.
  if (current !== null && !out.some((each) => each.value === keyOf(current))) {
    out.splice(1, 0, {
      value: keyOf(current),
      label: conditionPhrase(current, fieldOf(fields, current)),
      condition: current,
      field: null,
    });
  }
  return out;
}

export function PressSection() {
  const store = useDesignSessionStore();
  const selection = useDesignSession((s) => s.selection);
  const files = useDesignSession((s) => s.files);
  // One element's press, or a page's own (the page selected).
  const screen =
    selection.kind === "nodes" && selection.nodes.length === 1
      ? selection.screen
      : selection.kind === "screens" && selection.screens.length === 1
        ? selection.screens[0]!
        : null;
  const tree = useDesignSession((s) => (screen === null ? null : s.tree(screen)));
  // What a condition can name: read again only when the design's files change.
  const fields = useMemo(
    () => (screen === null || files.size === 0 ? [] : designFields(store.getState(), screen)),
    [files, screen, store],
  );
  const id = selection.kind === "nodes" ? selection.nodes[0] : tree?.body;
  const node = id === undefined ? undefined : tree?.nodes.get(id);
  if (screen === null || tree === null || node === undefined) return null;
  // A page's way on is the page's when it is selected, never its body's as an element.
  if (selection.kind === "nodes" ? node.id === tree.body : designFileKind(screen) !== "screen")
    return null;
  return <PressRows fields={fields} node={node} screen={screen} tree={tree} />;
}

function PressRows({
  fields,
  node,
  screen,
  tree,
}: {
  readonly fields: ReadonlyArray<ConditionField>;
  readonly node: ScreenNode;
  readonly screen: string;
  readonly tree: ScreenTree;
}) {
  const store = useDesignSessionStore();
  const mayEdit = useDesignSession((s) => s.mayEdit);
  const screens = useDesignSession((s) => s.screens);
  const page = node.id === tree.body;
  const others = screens.filter(
    (file) => file !== screen && file.endsWith(".html") && !file.includes("/"),
  );
  // A press starts out going on: to the page after this one, on the same device where one is.
  const nextPage = () => {
    const order = screensInOrder(store.getState());
    const at = order.indexOf(screen);
    const held = sessionPages(store.getState());
    const phone = desktopOf(screen, held) !== null;
    const after = [...order.slice(at + 1), ...order.slice(0, at)].filter((file) => file !== screen);
    return after.find((file) => (desktopOf(file, held) !== null) === phone) ?? after[0];
  };
  const press = pressOf(node.tag, node.attributes, screens);
  // A way to a page the design no longer has stands as written, said gone as an otherwise is.
  const gone = press === null ? goneWayOf(node.tag, node.attributes, screens) : null;
  const kind: PressKind = press?.kind ?? (gone === null ? "none" : gone.over ? "open" : "go");
  /** It leads somewhere, or did: its rows are a press's. */
  const leads = press !== null || gone !== null;
  const target = press?.kind === "go" || press?.kind === "open" ? press.screen : null;
  const motion = press?.motion ?? "none";
  const titleOf = (file: string) => store.getState().screenName(file);
  const condition = conditionOf(node.attributes);
  const field = condition === null ? null : fieldOf(fields, condition);
  const otherwise = otherwiseOf(node.attributes, (way) => screenOf(way, screens));
  const hasForm = [...tree.nodes.values()].some((each) => each.tag === "form");
  // A press never waits on itself.
  const offered = fields.filter(
    (each) => each.node !== node.id || each.screen !== screen || each === field,
  );
  const choices = whenChoices(offered, screen, titleOf, hasForm, condition);

  const edit = (edits: ReadonlyArray<ScreenEdit>) => {
    if (edits.length > 0) store.getState().edit(screen, edits);
  };
  // What starts it: a page goes on by a delay or a key only; one with no way yet shows the delay
  // it would start by.
  const written = startOf(node.attributes);
  const start: PlayStart = page && !leads ? chosenStart("delay") : written;
  const starts = page
    ? STARTS.filter(
        (each) => each.value === "delay" || each.value === "key" || each.value === start.kind,
      )
    : STARTS;
  // A press that comes starts as shown; one taken away takes its start along (`pressEdits`).
  const set = (next: PlayPress | null) =>
    edit([...pressEdits(node, next), ...(next === null ? [] : startEdits(node, start))]);
  const chooseStart = (next: StartKind) => {
    if (next === start.kind) return;
    const chosen = chosenStart(next);
    if (press !== null) {
      edit(startEdits(node, chosen));
      return;
    }
    // Chosen on an element that leads nowhere yet, it leads on: to the page after this one.
    const to = nextPage();
    if (to !== undefined)
      edit([...pressEdits(node, { kind: "go", screen: to, motion }), ...startEdits(node, chosen)]);
  };
  const choose = (next: PressKind) => {
    const to = target ?? nextPage();
    if (next === "none") set(null);
    else if (next === "go") {
      if (to !== undefined) set({ kind: next, screen: to, motion });
    } else if (next === "open") {
      if (to !== undefined)
        set(
          press?.kind === "open"
            ? press
            : { kind: next, screen: to, motion, place: "center", keep: false },
        );
    } else set({ kind: next, motion });
  };
  // A press that stays where the browser cannot say why would look broken: it goes elsewhere.
  const goesSomewhere = (chosen: PlayCondition, named: ConditionField | null): PlayOtherwise => {
    if (otherwise.kind !== "stay" || staysExplained(chosen, named)) return otherwise;
    const elsewhere = others.find((file) => file !== target);
    return elsewhere === undefined ? { kind: "back" } : { kind: "go", screen: elsewhere };
  };
  const chooseWhen = (value: string) => {
    const picked = choices.find((each) => each.value === value);
    if (picked === undefined) return;
    if (picked.condition === null) {
      edit(conditionEdits(node, null, null));
      return;
    }
    const naming: ScreenEdit[] = [];
    let chosen = picked.condition;
    let named = picked.field === null ? fieldOf(fields, chosen) : picked.field;
    if (picked.field !== null) {
      // Named from its words, never with a name another element of the design has.
      const taken = new Set(
        screens.flatMap((file) =>
          [...(store.getState().tree(file)?.nodes.values() ?? [])].flatMap((each) => {
            const own = each.attributes.get("name")?.trim();
            return own ? [own] : [];
          }),
        ),
      );
      const name = newFieldName(picked.field.words, taken);
      // Radios that stand together take the name each, and the value their option offers.
      const group = picked.field.group ?? [];
      naming.push({
        kind: "attribute",
        nodes: group.length > 0 ? group.map((each) => each.node) : [picked.field.node],
        name: "name",
        value: name,
      });
      for (const each of group) {
        if (!each.written)
          naming.push({ kind: "attribute", nodes: [each.node], name: "value", value: each.value });
      }
      chosen = { ...chosen, name };
      named = { ...picked.field, name };
    }
    const own = conditionEdits(node, chosen, press === null ? null : goesSomewhere(chosen, named));
    const there = picked.field?.screen ?? screen;
    if (there === screen) {
      edit([...naming, ...own]);
      return;
    }
    // A field of a screen before this one is named on its own screen, in the same step.
    const theme = store.getState().files.get(THEME_FILE)?.text ?? null;
    store.getState().changeDesign({
      screen: { file: screen, edits: own },
      files: [
        {
          file: there,
          apply: (text) => {
            let now = text ?? undefined;
            for (const each of naming) now = now && applyEdit(now, each, theme)?.text;
            return now;
          },
          refused: `${titleOf(there)} changed meanwhile: choose it again.`,
        },
      ],
    });
  };
  const otherwiseChoices = [
    ...(condition !== null && (staysExplained(condition, field) || otherwise.kind === "stay")
      ? [{ value: "stay", label: "Stay" }]
      : []),
    { value: "back", label: "Go back" },
    ...others.map((file) => ({ value: `go:${file}`, label: titleOf(file) })),
    ...others.map((file) => ({
      value: `open:${file}`,
      label: `${titleOf(file)} over this one`,
      group: "Open over",
    })),
    ...(otherwise.kind === "gone"
      ? [{ value: "gone", label: `“${otherwise.written}” is no longer in the design` }]
      : []),
  ];
  const otherwiseValue =
    otherwise.kind === "go" || otherwise.kind === "open"
      ? `${otherwise.kind}:${otherwise.screen}`
      : otherwise.kind;
  const chooseOtherwise = (value: string) => {
    if (condition === null) return;
    const next: PlayOtherwise =
      value === "stay"
        ? { kind: "stay" }
        : value === "back"
          ? { kind: "back" }
          : value.startsWith("go:")
            ? { kind: "go", screen: value.slice(3) }
            : value.startsWith("open:")
              ? { kind: "open", screen: value.slice(5) }
              : otherwise;
    edit(conditionEdits(node, condition, next));
  };
  // Where a screen opened over this one stands, the press's own or its otherwise's: one per element.
  const otherwiseOpens = press !== null && condition !== null && otherwise.kind === "open";
  const place: OverPlace =
    press?.kind === "open"
      ? press.place
      : (PLACES.find((each) => each.value === node.attributes.get("data-place")?.trim())?.value ??
        "center");
  const keep = press?.kind === "open" ? press.keep : node.attributes.has("data-keep");
  const setOver = (next: { readonly place: OverPlace; readonly keep: boolean }) => {
    if (press?.kind === "open") {
      set({ ...press, ...next });
      return;
    }
    edit(
      (
        [
          ["data-place", next.place === "center" ? null : next.place],
          ["data-keep", next.keep ? "" : null],
        ] as const
      ).flatMap(([name, value]): ReadonlyArray<ScreenEdit> => {
        const now = node.attributes.get(name);
        return (value === null ? now === undefined : now === value)
          ? []
          : [{ kind: "attribute", nodes: [node.id], name, value }];
      }),
    );
  };
  // Opened on hover, it closes as the pointer leaves unless it is kept open; else a press
  // beside it closes it unless it is kept.
  const hovers = start.kind === "hover";
  const overRows = (
    <>
      <InspectorRow>
        <ChoiceSelect
          choices={PLACES}
          disabled={!mayEdit}
          name="Where"
          word="Where"
          onChoose={(next) => setOver({ place: next, keep })}
          rest="center"
          value={place}
        />
      </InspectorRow>
      <InspectorRow>
        <ChoiceSelect
          choices={hovers ? LEAVING : OUTSIDE}
          disabled={!mayEdit}
          name={hovers ? "The pointer leaving" : "A press outside"}
          word={hovers ? "Leaving" : "Outside"}
          onChoose={(next) => setOver({ place, keep: next === "keeps" })}
          rest="closes"
          value={keep ? "keeps" : "closes"}
        />
      </InspectorRow>
    </>
  );
  const whenValue = condition === null ? ALWAYS : keyOf(condition);

  return (
    <InspectorSection title="Prototype">
      <InspectorRow>
        <ChoiceSelect
          choices={starts}
          disabled={!mayEdit}
          name="What starts it"
          onChoose={chooseStart}
          rest={page ? "delay" : "press"}
          value={start.kind}
        />
        <ChoiceSelect
          choices={KINDS}
          disabled={!mayEdit}
          name="What it does"
          onChoose={choose}
          rest="none"
          value={kind}
        />
      </InspectorRow>
      {/* A page that goes nowhere waits on nothing: its delay shows once it leads somewhere. */}
      {start.kind === "delay" && !(page && !leads) ? (
        <InspectorRow>
          <DelayField
            disabled={!mayEdit}
            ms={start.ms}
            onCommit={(ms) => edit(startEdits(node, { kind: "delay", ms }))}
          />
        </InspectorRow>
      ) : null}
      {start.kind === "key" ? (
        <InspectorRow>
          <KeyField
            disabled={!mayEdit}
            pressed={start.key}
            onKey={(key) => edit(startEdits(node, { kind: "key", key }))}
          />
        </InspectorRow>
      ) : null}
      {press?.kind === "go" || press?.kind === "open" || gone !== null ? (
        <InspectorRow>
          <ChoiceSelect
            choices={[
              ...others.map((file) => ({ value: file, label: titleOf(file) })),
              ...(gone === null
                ? []
                : [{ value: GONE, label: `“${gone.written}” is no longer in the design` }]),
            ]}
            disabled={!mayEdit}
            name="Page"
            word="Page"
            onChoose={(file) => {
              if (file === GONE) return;
              if (press?.kind === "go" || press?.kind === "open") set({ ...press, screen: file });
              else if (gone?.over) set({ kind: "open", screen: file, motion, place, keep });
              else set({ kind: "go", screen: file, motion });
            }}
            value={target ?? GONE}
          />
        </InspectorRow>
      ) : null}
      {press?.kind === "open" ? overRows : null}
      {/* A press goes when its condition holds; an element that is no press shows when it holds,
          a page always. */}
      {page && !leads ? null : (
        <InspectorRow>
          <ChoiceSelect
            choices={
              !leads
                ? choices.map((each) =>
                    each.condition === null
                      ? each
                      : { ...each, label: `If ${each.label.replace(/^The /u, "the ")}` },
                  )
                : choices
            }
            disabled={!mayEdit}
            name={!leads ? "Shown" : "When"}
            word={!leads ? "Shown" : "When"}
            onChoose={chooseWhen}
            rest={ALWAYS}
            value={whenValue}
          />
        </InspectorRow>
      )}
      {/* Nothing to wait on: said once, with the press that puts a field beside this element. */}
      {choices.length === 1 && mayEdit && !(page && !leads) ? (
        <InspectorRow
          end={
            <Menu>
              <MenuTrigger render={<Button size="xs" variant="outline" />}>Put a field</MenuTrigger>
              <MenuPopup align="end" side="bottom">
                <FieldMenuItems keep />
              </MenuPopup>
            </Menu>
          }
        >
          <Text truncate variant="meta">
            No field to wait on
          </Text>
        </InspectorRow>
      ) : null}
      {press !== null && condition !== null ? (
        <InspectorRow>
          <ChoiceSelect
            choices={otherwiseChoices}
            disabled={!mayEdit}
            name="Otherwise"
            word="Otherwise"
            onChoose={chooseOtherwise}
            value={otherwiseValue}
          />
        </InspectorRow>
      ) : null}
      {otherwiseOpens && press.kind !== "open" ? overRows : null}
      {/* A screen at a place comes in from it: only one in the middle has a motion to choose. */}
      {press !== null && (press.kind !== "open" || press.place === "center") ? (
        <InspectorRow>
          <ChoiceSelect
            choices={MOTIONS}
            disabled={!mayEdit}
            name="Motion"
            word="Motion"
            onChoose={(next) => set({ ...press, motion: next })}
            rest="none"
            value={motion}
          />
        </InspectorRow>
      ) : null}
    </InspectorSection>
  );
}

/** How long a delay waits, in seconds: typed, stepped by the arrows, or scrubbed. */
function DelayField(props: {
  readonly ms: number;
  readonly disabled: boolean;
  readonly onCommit: (ms: number) => void;
}) {
  return (
    <FieldBar>
      <span className="shrink-0 ps-2 text-muted-foreground">After</span>
      <ScrubField
        bare
        disabled={props.disabled}
        label={null}
        max={60}
        min={0}
        name="After a delay"
        onCommit={(value) => {
          const seconds = Number.parseFloat(value);
          if (Number.isFinite(seconds)) props.onCommit(Math.round(seconds * 1000));
        }}
        step={0.1}
        unit="s"
        value={`${String(props.ms / 1000)}s`}
      />
    </FieldBar>
  );
}

/**
 * The key a press starts by, said by pressing it in the field: pressed into, it waits for a key,
 * and the key pressed is the start's (Escape leaves it as it was, Tab goes on).
 */
function KeyField(props: {
  readonly pressed: string;
  readonly disabled: boolean;
  readonly onKey: (key: string) => void;
}) {
  const [waiting, setWaiting] = useState(false);
  return (
    <FieldBar>
      <span className="shrink-0 ps-2 text-muted-foreground">Key</span>
      <FieldBarPress
        aria-label={waiting ? "Press a key" : `The key: ${props.pressed}`}
        disabled={props.disabled}
        onBlur={() => setWaiting(false)}
        onClick={() => setWaiting(true)}
        onKeyDown={(event) => {
          if (!waiting) {
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              setWaiting(true);
            }
            return;
          }
          if (event.key === "Tab") return;
          event.preventDefault();
          event.stopPropagation();
          const named = keyName(event.key);
          if (event.key === "Escape" || named !== null) setWaiting(false);
          if (named !== null && !event.metaKey && !event.ctrlKey && !event.altKey)
            props.onKey(named);
        }}
      >
        {waiting ? (
          <Text truncate variant="meta">
            Press a key
          </Text>
        ) : (
          <Kbd>{keySign(props.pressed)}</Kbd>
        )}
      </FieldBarPress>
    </FieldBar>
  );
}
