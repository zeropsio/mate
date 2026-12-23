/**
 * What a press on the selected element does when the design plays: nothing, go to a screen, open
 * one over this one, go back, or close what stands over; and how the next screen comes in. It
 * writes the element's own link or data attributes (`pressEdits`), as the Mate would.
 */
import {
  pressEdits,
  pressOf,
  type PlayMotion,
  type PlayPress,
} from "@t3tools/shared/design/io/play";

import { useDesignSession, useDesignSessionStore } from "../designSession";
import { ChoiceSelect, InspectorRow, InspectorSection } from "../inspector/InspectorParts";

type PressKind = "none" | PlayPress["kind"];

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

export function PressSection() {
  const store = useDesignSessionStore();
  const selection = useDesignSession((s) => s.selection);
  const mayEdit = useDesignSession((s) => s.mayEdit);
  const screens = useDesignSession((s) => s.screens);
  const screen =
    selection.kind === "nodes" && selection.nodes.length === 1 ? selection.screen : null;
  const tree = useDesignSession((s) => (screen === null ? null : s.tree(screen)));
  const node =
    selection.kind === "nodes" && selection.nodes.length === 1
      ? tree?.nodes.get(selection.nodes[0]!)
      : undefined;
  if (screen === null || node === undefined || node.id === tree?.body) return null;
  const others = screens.filter(
    (file) => file !== screen && file.endsWith(".html") && !file.includes("/"),
  );
  const press = pressOf(node.tag, node.attributes, screens);
  const kind: PressKind = press?.kind ?? "none";
  const target = press?.kind === "go" || press?.kind === "open" ? press.screen : null;
  const motion = press?.motion ?? "none";
  const titleOf = (file: string) => store.getState().screenName(file);

  const set = (next: PlayPress | null) => {
    const edits = pressEdits(node, next);
    if (edits.length > 0) store.getState().edit(screen, edits);
  };
  const choose = (next: PressKind) => {
    const to = target ?? others[0];
    if (next === "none") set(null);
    else if (next === "go" || next === "open") {
      if (to !== undefined) set({ kind: next, screen: to, motion });
    } else set({ kind: next, motion });
  };

  return (
    <InspectorSection title="Prototype">
      <InspectorRow>
        <ChoiceSelect
          choices={KINDS}
          disabled={!mayEdit}
          name="On press"
          word="On press"
          onChoose={choose}
          rest="none"
          value={kind}
        />
      </InspectorRow>
      {press?.kind === "go" || press?.kind === "open" ? (
        <InspectorRow>
          <ChoiceSelect
            choices={others.map((file) => ({ value: file, label: titleOf(file) }))}
            disabled={!mayEdit}
            name="Screen"
            word="Screen"
            onChoose={(file) => set({ ...press, screen: file })}
            value={target}
          />
        </InspectorRow>
      ) : null}
      {press !== null ? (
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
