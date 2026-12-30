import { useState } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { expect, it, vi } from "vite-plus/test";

import { FRAME, run } from "~/design/crew-task.fixtures";
import { stillCrew } from "~/components/ask/__fixtures__/crewTask";
import type { CrewCardActions, CrewCardReply } from "~/components/ask/crewOnCard.logic";
import { CrewPresses, CrewReplyField, CrewTell, useReplyDraft } from "~/components/ask/CrewWorker";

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

// witness: apps/web/src/components/ask/CrewWorker.tsx | draftScope={crew.draftScope} → draftScope={undefined}
it("AK-REPLYRETURN: Reopening a crew question restores its own unsent words until the answer is accepted or erased; breaks: closing the sheet or list loses the reply or shows it on another question", () => {
  let taken: (() => void) | undefined;
  const actions: CrewCardActions = {
    onPress: () => {},
    onReply: (_reply, _text, accept) => {
      taken = accept;
    },
    onMenu: () => {},
    onPiece: () => {},
    faces: FRAME.faces,
  };
  const open = (crewId: string, question: string) => {
    const input = run("question");
    const snapshot = input.crew!;
    const card = {
      ...input,
      environmentId: "env",
      crew: {
        ...snapshot,
        crewId,
        attention: snapshot.attention.map((row) =>
          crewId === "older" ? { ...row, at: question } : { ...row, replyKey: question },
        ),
      },
    };
    const crew = stillCrew({ run: card }, FRAME)!;
    let drawn!: ReactTestRenderer;
    act(() => {
      drawn = create(<CrewPresses actions={actions} crew={crew} />);
    });
    const field = () => drawn.root.findByType("input").props;
    return {
      words: String(field().value),
      type: (value: string) =>
        act(() => {
          const typed = { value };
          field().onChange({ target: typed, currentTarget: typed, nativeEvent: {} });
        }),
      send: () =>
        act(() => drawn.root.findByType("form").props.onSubmit({ preventDefault: () => {} })),
      close: () => act(() => drawn.unmount()),
    };
  };
  const drafts = [
    ["one", "first", "Keep it"],
    ["two", "first", "Replace it"],
    ["one", "second", "Wait"],
    ["older", "2026-09-27T09:55:00.000Z", "First"],
    ["older", "2026-09-27T09:56:00.000Z", "Next"],
  ] as const;
  for (const [crew, key, words] of drafts) {
    const field = open(crew, key);
    expect(field.words).toBe("");
    field.type(words);
    field.close();
  }
  for (const [crew, key, words] of drafts) {
    const field = open(crew, key);
    expect(field.words).toBe(words);
    if (key === "first") field.send();
    else field.type("");
    field.close();
    if (key === "first") act(() => taken?.());
    const cleared = open(crew, key);
    expect(cleared.words).toBe("");
    cleared.close();
  }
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

// witness: apps/web/src/components/ask/CrewWorker.tsx |           onReply(draft.reply, answer, () => { →           onReply(reply, answer, () => {
it("AK-REPLYBEGUN: Of two questions open at once, words begun on one are sent to that one though the card shows the other by then, on a Mate that names its questions and on an older one, and refused they stay and go there again; breaks: an answer reaches the crewmate who did not ask it, or is lost where the Mate refuses it", () => {
  const sentTo = (named: boolean) => {
    const asks = (handle: string, taskId: string | null): CrewCardReply => ({
      kind: "answer",
      handle,
      taskId,
      ...(named ? { replyKey: `question:${handle}` } : {}),
      choices: [],
      placeholder: "Answer",
    });
    const sent: Array<string> = [];
    let shows: (reply: CrewCardReply) => void = () => {};
    const Host = () => {
      const draftState = useReplyDraft();
      const [reply, setReply] = useState(asks("nico", "t-2"));
      shows = setReply;
      return (
        <CrewReplyField
          draftState={draftState}
          // The Mate refuses each: `taken` never runs.
          onReply={(to, text) => sent.push(`${text} → ${to.handle} ${to.taskId}`)}
          reply={reply}
        />
      );
    };
    let drawn!: ReactTestRenderer;
    act(() => {
      drawn = create(<Host />);
    });
    act(() => {
      const typed = { value: "Size six" };
      drawn.root
        .findByType("input")
        .props.onChange({ target: typed, currentTarget: typed, nativeEvent: {} });
    });
    act(() => shows(asks("lea", "t-1")));
    const submit = () =>
      act(() => drawn.root.findByType("form").props.onSubmit({ preventDefault: () => {} }));
    submit();
    submit();
    return { sent, words: String(drawn.root.findByType("input").props.value) };
  };
  const kept = { sent: ["Size six → nico t-2", "Size six → nico t-2"], words: "Size six" };
  expect([sentTo(true), sentTo(false)]).toEqual([kept, kept]);
});

// witness: apps/web/src/components/ask/CrewWorker.tsx | whole.current ? reply : (draft?.reply ?? reply); → draft?.reply ?? reply;
it("AK-REPLYANEW: Words written over the whole field answer the question the card shows by then, and an edit inside them keeps the one they were begun on; breaks: an answer meant for the crewmate on the card goes to another", () => {
  const sentTo = (selected: readonly [number, number]) => {
    const asks = (handle: string): CrewCardReply => ({
      kind: "answer",
      handle,
      taskId: null,
      replyKey: `question:${handle}`,
      choices: [],
      placeholder: "Answer",
    });
    const sent: Array<string> = [];
    let shows: (reply: CrewCardReply) => void = () => {};
    const Host = () => {
      const [reply, setReply] = useState(asks("nico"));
      shows = setReply;
      return (
        <CrewReplyField onReply={(to, text) => sent.push(`${text} → ${to.handle}`)} reply={reply} />
      );
    };
    let drawn!: ReactTestRenderer;
    act(() => {
      drawn = create(<Host />);
    });
    const field = () => drawn.root.findByType("input").props;
    const type = (value: string) =>
      act(() => {
        const typed = { value };
        field().onChange({ target: typed, currentTarget: typed, nativeEvent: {} });
      });
    type("Size six");
    act(() => shows(asks("lea")));
    const [selectionStart, selectionEnd] = selected;
    act(() =>
      field().onSelect({ currentTarget: { selectionStart, selectionEnd, value: "Size six" } }),
    );
    type("Size ten");
    act(() => drawn.root.findByType("form").props.onSubmit({ preventDefault: () => {} }));
    return sent;
  };
  expect([sentTo([0, 8]), sentTo([5, 8])]).toEqual([["Size ten → lea"], ["Size ten → nico"]]);
});

// witness: apps/web/src/components/ask/CrewWorker.tsx | current !== null && sameReply(current.reply, reply) ? null : current, → null,
it("AK-CHOICEKEEPS: A choice the Mate took empties the field of words begun on the same question and leaves words begun on another crewmate's; breaks: answering one crewmate by a choice deletes the unsent answer to another", () => {
  const asks = (handle: string, taskId: string): CrewCardReply => ({
    kind: "answer",
    handle,
    taskId,
    replyKey: `question:${handle}`,
    choices: ["Yes"],
    placeholder: "Answer",
  });
  const lea = asks("lea", "t-2");
  const kept = [asks("nico", "t-1"), lea].map((next) => {
    let choose: (reply: CrewCardReply) => void = () => {};
    const Host = () => {
      const draftState = useReplyDraft();
      const [reply, setReply] = useState(lea);
      choose = setReply;
      return (
        <CrewReplyField
          draftState={draftState}
          onReply={(_reply, _text, taken) => taken?.()}
          reply={reply}
        />
      );
    };
    let drawn!: ReactTestRenderer;
    act(() => {
      drawn = create(<Host />);
    });
    act(() => {
      const typed = { value: "Size six" };
      drawn.root
        .findByType("input")
        .props.onChange({ target: typed, currentTarget: typed, nativeEvent: {} });
    });
    act(() => choose(next));
    act(() => drawn.root.findAllByType("button")[0]!.props.onClick({}));
    return String(drawn.root.findByType("input").props.value);
  });
  expect(kept).toEqual(["Size six", ""]);
});
