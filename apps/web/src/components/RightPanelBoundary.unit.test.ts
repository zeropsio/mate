import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { act, createElement, Fragment, type ReactNode } from "react";
import { create, type ReactTestInstance, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, expect, it } from "vite-plus/test";

import { selectThreadRightPanelState, shownPlace, useRightPanelStore } from "../rightPanelStore";
import { RenderErrorBoundary } from "./RenderErrorBoundary";
import { RightPanelBoundary } from "./RightPanelBoundary";
import { MATE_PLACES } from "./sidePanel/sidePanel.logic";

const threadRef = scopeThreadRef(EnvironmentId.make("mate"), ThreadId.make("thread"));
const readPanel = () =>
  selectThreadRightPanelState(useRightPanelStore.getState().byThreadKey, threadRef);

function BrokenPage(): ReactNode {
  throw new Error("The page failed while rendering");
}

function Conversation({ broken }: { readonly broken: string | undefined }) {
  const panel = useRightPanelStore((state) =>
    selectThreadRightPanelState(state.byThreadKey, threadRef),
  );
  const page = panel.visit?.kind ?? shownPlace(panel, MATE_PLACES);
  return createElement(
    Fragment,
    null,
    createElement("article", null, "The latest reply"),
    createElement("textarea", { defaultValue: "A draft reply" }),
    createElement(RightPanelBoundary, {
      open: panel.isOpen,
      page,
      threadRef,
      render: () =>
        createElement(
          "section",
          null,
          page === broken ? createElement(BrokenPage) : createElement("output", null, page),
          createElement("input", { defaultValue: "A panel draft" }),
        ),
    }),
  );
}

let view: ReactTestRenderer | undefined;

function renderConversation(broken?: string) {
  const conversation = createElement(RenderErrorBoundary, {
    children: createElement(Conversation, { broken }),
    fallback: createElement("main"),
  });
  act(() => {
    if (view === undefined) view = create(conversation);
    else view.update(conversation);
  });
  return view!.root;
}

function unmountConversation() {
  act(() => view?.unmount());
  view = undefined;
}

function errorsShown(root: ReactTestInstance) {
  return root.findAll((node) => node.type === "div" && node.props.role === "alert");
}

function pressClose(root: ReactTestInstance) {
  const buttons = errorsShown(root).flatMap((alert) => alert.findAllByType("button"));
  expect(buttons).toHaveLength(1);
  const close: () => void = buttons[0]?.props.onClick;
  act(close);
}

afterEach(() => {
  unmountConversation();
  useRightPanelStore.getState().removeThread(threadRef);
});

// witness: apps/web/src/components/RightPanelBoundary.tsx | resetKey={JSON.stringify([scopedThreadKey(threadRef), page])} → resetKey={scopedThreadKey(threadRef)}
it("RPB1: A failed side-panel page leaves the composer and transcript mounted, and another place can open.", () => {
  const store = useRightPanelStore.getState();
  store.openPlace(threadRef, "files");
  const first = renderConversation();
  const composer = first.findByType("textarea");
  const transcript = first.findByType("article");
  const panelDraft = first.findByType("input");

  act(() => store.openVisit(threadRef, "subagents"));
  expect(first.findByType("input")).toBe(panelDraft);
  expect(first.findByType("output").props.children).toBe("subagents");

  const updated = renderConversation("subagents");
  expect(errorsShown(updated)).toHaveLength(1);
  expect(updated.findByType("textarea")).toBe(composer);
  expect(updated.findByType("article")).toBe(transcript);

  act(() => store.back(threadRef));
  expect(updated.findAllByType("output").map(({ props }) => props.children)).toEqual(["files"]);
});

// witness: apps/web/src/components/RightPanelBoundary.tsx | const close = () => useRightPanelStore.getState().reset(threadRef); → const close = () => useRightPanelStore.getState().close(threadRef);
it("RPB3: Closing a failed side-panel page leaves the panel closed on its first place, so the failing page is not drawn again when the conversation remounts and the panel opens.", () => {
  useRightPanelStore.getState().openPlace(threadRef, "data");
  const failed = renderConversation("data");
  pressClose(failed);
  expect(readPanel().isOpen).toBe(false);

  unmountConversation();
  act(() => useRightPanelStore.getState().show(threadRef));
  const reopened = renderConversation("data");
  expect(errorsShown(reopened)).toEqual([]);
  expect(reopened.findByType("output").props.children).toBe("app");
  expect(reopened.findByType("textarea").props.defaultValue).toBe("A draft reply");
});
