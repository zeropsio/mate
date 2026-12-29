import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { expect, it, vi } from "vite-plus/test";

import type { CrewCardActions } from "./crewOnCard.logic";
import { CrewReplyField, CrewTell, useReplyDraft } from "./CrewWorker";

vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

/** A field on the page with the Mate behind it, which answers only when the test says. */
function onPage(kind: "answer" | "tell") {
  let take: (() => void) | undefined;
  const onReply: CrewCardActions["onReply"] = (_reply, _text, taken) => {
    take = taken;
  };
  let closed = false;
  const asked = { kind: "answer", handle: "lead", taskId: null, choices: ["Yes"] } as const;
  const Host = () => {
    const draftState = useReplyDraft();
    return kind === "answer" ? (
      <CrewReplyField
        draftState={draftState}
        onReply={onReply}
        reply={{ ...asked, placeholder: "Answer" }}
      />
    ) : (
      <CrewTell
        draftState={draftState}
        lead="lead"
        name="Nell"
        onDone={() => {
          closed = true;
        }}
        onReply={onReply}
        pressing={null}
      />
    );
  };
  let drawn!: ReactTestRenderer;
  act(() => {
    drawn = create(<Host />);
  });
  const stands = () => ({ words: String(drawn.root.findByType("input").props.value), closed });
  return {
    stands,
    send: (text: string) => {
      act(() => {
        const input = drawn.root.findByType("input");
        input.props.onChange({
          target: { value: text },
          currentTarget: { value: text },
          nativeEvent: {},
        });
      });
      act(() => drawn.root.findByType("form").props.onSubmit({ preventDefault: () => {} }));
    },
    /** The Mate takes the last words sent; a refusal never comes here (`CrewAct.press`). */
    taken: () => act(() => take?.()),
  };
}

// witness: apps/web/src/components/ask/CrewWorker.tsx | setDraft((current) => (current === draft ? null : current)); → void draft;
it("AK-ANSWERKEPT: An answer typed to a crewmate stays in its field after it is sent until the Mate took it, then the field empties; breaks: words the Mate refuses are gone and the reader writes them again", () => {
  const field = onPage("answer");
  field.send("Use the blue one");
  const sent = field.stands();
  field.taken();
  expect([sent.words, field.stands().words]).toEqual(["Use the blue one", ""]);
});

// witness: apps/web/src/components/ask/CrewWorker.tsx | onReply(sent, text, () => { → (onDone(), onReply)(sent, text, () => {
it("AK-TELLKEPT: Words told to a crew from its Draft's sheet stay in their open field after they are sent until the Mate took them, then the field closes; breaks: the field closes on the press and words the Mate refuses are lost", () => {
  const field = onPage("tell");
  field.send("Keep the old header");
  const sent = field.stands();
  field.taken();
  expect([sent, field.stands()]).toEqual([
    { words: "Keep the old header", closed: false },
    { words: "", closed: true },
  ]);
});
