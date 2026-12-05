import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { act, createElement, Fragment, type ReactNode } from "react";
import { create, type ReactTestInstance, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, expect, it } from "vite-plus/test";

import { useClosedViewStore } from "../closedViewStore";
import {
  launcherActions,
  resolveRightPanelAvailability,
  type RightPanelAvailabilityInput,
} from "../rightPanelKinds";
import { selectThreadRightPanelState, useRightPanelStore } from "../rightPanelStore";
import { RenderErrorBoundary } from "./RenderErrorBoundary";
import { RightPanelBoundary } from "./RightPanelBoundary";
import { RightPanelPage } from "./RightPanelPage";

const threadRef = scopeThreadRef(EnvironmentId.make("mate"), ThreadId.make("thread"));
const readPanel = () =>
  selectThreadRightPanelState(useRightPanelStore.getState().byThreadKey, threadRef);

const project: RightPanelAvailabilityInput = {
  gitRepo: true,
  projectOpen: true,
  serverThread: true,
  zeropsPanel: "available",
  crewStatus: null,
  matePersona: null,
};
const unreadableProject: RightPanelAvailabilityInput = {
  ...project,
  get zeropsPanel(): never {
    throw new Error("The launcher failed looking up a page's availability");
  },
};

function BrokenPage(): ReactNode {
  throw new Error("The surface failed while rendering its page");
}

type Failure = "page" | "launcher";

function Conversation({ failure }: { readonly failure: Failure | undefined }) {
  const { activeSurfaceId, isOpen, surfaces } = useRightPanelStore((state) =>
    selectThreadRightPanelState(state.byThreadKey, threadRef),
  );
  const active = surfaces.find((surface) => surface.id === activeSurfaceId);
  return createElement(
    Fragment,
    null,
    createElement("article", null, "The latest reply"),
    createElement("textarea", { defaultValue: "A draft reply" }),
    createElement(RightPanelBoundary, {
      activeSurfaceId,
      open: isOpen,
      threadRef,
      render: () => {
        if (active === undefined || active.kind === "draft") {
          const availability = resolveRightPanelAvailability(
            failure === "launcher" ? unreadableProject : project,
          );
          return createElement(
            "output",
            null,
            launcherActions(availability).map(({ kind }) => kind),
          );
        }
        return createElement(
          "section",
          null,
          createElement(RightPanelPage, {
            kind: active.kind,
            mate: undefined,
            children:
              failure === "page" && active.kind === "agents"
                ? createElement(BrokenPage)
                : createElement("output", null, active.id),
          }),
          createElement("input", { defaultValue: "A panel draft" }),
        );
      },
    }),
  );
}

let view: ReactTestRenderer | undefined;

function renderConversation(failure?: Failure) {
  const conversation = createElement(RenderErrorBoundary, {
    children: createElement(Conversation, { failure }),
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
  useClosedViewStore.setState(useClosedViewStore.getInitialState());
});

// witness: apps/web/src/components/RightPanelBoundary.tsx | resetKey={JSON.stringify([scopedThreadKey(threadRef), activeSurfaceId])} → resetKey={scopedThreadKey(threadRef)}
it("RPB1: A failed right-panel page leaves the composer and transcript mounted, and a different tab can open.", () => {
  const store = useRightPanelStore.getState();
  store.open(threadRef, "files");
  const first = renderConversation();
  const composer = first.findByType("textarea");
  const transcript = first.findByType("article");
  const panelDraft = first.findByType("input");

  act(() => store.open(threadRef, "agents"));
  expect(first.findByType("input")).toBe(panelDraft);
  expect(first.findByType("output").props.children).toBe("agents");

  act(() => store.activateSurface(threadRef, "files"));
  const updated = renderConversation("page");
  act(() => store.activateSurface(threadRef, "agents"));
  expect(errorsShown(updated)).toHaveLength(1);
  expect(updated.findByType("textarea")).toBe(composer);
  expect(updated.findByType("article")).toBe(transcript);

  act(() => store.activateSurface(threadRef, "files"));
  expect(updated.findAllByType("output").map(({ props }) => props.children)).toEqual(["files"]);
});

// witness: apps/web/src/components/RightPanelBoundary.tsx | <RightPanelContents render={render} threadRef={threadRef} /> → {render(threadRef)}
it("RPB2: A failure looking up the right-panel launcher's metadata leaves the conversation mounted and offers Close.", () => {
  useRightPanelStore.getState().show(threadRef);
  const first = renderConversation();
  const transcript = first.findByType("article");
  expect(first.findByType("output").props.children).toContain("agents");

  const failed = renderConversation("launcher");
  expect(errorsShown(failed)).toHaveLength(1);
  expect(failed.findByType("article")).toBe(transcript);
  pressClose(failed);
  expect(readPanel().isOpen).toBe(false);
});

// witness: apps/web/src/components/RightPanelBoundary.tsx | else panel.closeSurface(threadRef, activeSurfaceId); → else panel.close(threadRef);
it("RPB3: Closing a failed right-panel surface removes its saved tab, so the last tab stays closed when the conversation remounts.", () => {
  useRightPanelStore.getState().open(threadRef, "agents");
  const failed = renderConversation("page");
  pressClose(failed);
  expect(readPanel().surfaces).toEqual([]);

  unmountConversation();
  const reopened = renderConversation("page");
  expect(errorsShown(reopened)).toEqual([]);
  expect(reopened.findAllByType("section")).toEqual([]);
  expect(reopened.findByType("textarea").props.defaultValue).toBe("A draft reply");
});
