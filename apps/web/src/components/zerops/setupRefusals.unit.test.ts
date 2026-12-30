import { createElement, Fragment, useRef } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vite-plus/test";

import {
  newProjectFormEvidence,
  refusedChief,
  refusedProject,
  unansweredProject,
} from "../../design/setup-refusals.fixtures";
import { CHIEF_SETUP_IDLE, chiefSetupAfter } from "../../zerops/chiefSetup.logic";
import { createRefusalWay, type NewProjectFailure } from "../../zerops/newProjectBirth";
import { chiefPageView } from "./chief/chiefTop.logic";
import {
  CreateProjectButton,
  NewProjectLine,
  useNewProjectForm,
  type NewProjectFormInput,
} from "./ZeropsNewProjectForm";

// witness: apps/web/src/zerops/chiefSetup.logic.ts | return setup.phase === "failed" && setup.action === "start-again" ? CHIEF_SETUP_IDLE : setup; → return setup;
it("MN360: Start again returns a definitely refused Chief setup to its initial offer", () => {
  const first = chiefSetupAfter(CHIEF_SETUP_IDLE, { type: "start", birthId: "first" });
  const failed = (failure: NewProjectFailure) =>
    chiefSetupAfter(first, { type: "failed", failure });
  for (const failure of [refusedChief, refusedProject]) {
    const refused = failed(failure);
    expect(refused).toMatchObject({
      phase: "failed",
      reason: failure.reason,
      action: "start-again",
    });
    expect(chiefSetupAfter(refused, { type: "again" })).toBe(refused);
    const idle = chiefSetupAfter(refused, { type: "start-again" });
    expect(
      chiefPageView({
        own: null,
        setup: idle,
        pressedAt: null,
        birth: undefined,
        mayCreate: true,
      }),
    ).toEqual({
      kind: "offer",
      blocked: undefined,
    });
    expect(chiefSetupAfter(idle, { type: "start", birthId: "second" })).toEqual({
      phase: "running",
      birthId: "second",
    });
  }
  const retryable = failed({ reason: "No answer.", uncertain: false });
  expect(chiefSetupAfter(retryable, { type: "again" })).toEqual(first);
  expect(chiefSetupAfter(retryable, { type: "start-again" })).toBe(retryable);
  const uncertain = failed(unansweredProject);
  expect(chiefSetupAfter(uncertain, { type: "start-again" })).toBe(uncertain);
});

function ProjectForm({
  input,
  capture,
}: {
  readonly input: NewProjectFormInput;
  readonly capture: (press: () => void, held: boolean) => void;
}) {
  const form = useNewProjectForm(input, useRef(null));
  capture(form.press, form.held);
  return createElement(
    Fragment,
    null,
    createElement(CreateProjectButton, { form, label: "Create project" }),
    createElement(NewProjectLine, { form }),
  );
}

// witness: apps/web/src/components/zerops/ZeropsNewProjectForm.tsx | if (creating || closed !== undefined) return; → if (creating || closed !== undefined || ended !== undefined) return;
it("MN361: A definitely refused New project form can return to Create without sending a request", () => {
  let failure: NewProjectFailure | null = refusedProject;
  let press: (() => void) | undefined;
  let held: boolean | undefined;
  let creations = 0;
  const draw = () =>
    renderToStaticMarkup(
      createElement(ProjectForm, {
        input: {
          ...newProjectFormEvidence,
          onCreate: () => {
            creations += 1;
          },
          ended:
            failure === null
              ? undefined
              : {
                  reason: failure.reason,
                  startAgain:
                    createRefusalWay(failure) === "start-again"
                      ? () => {
                          failure = null;
                        }
                      : undefined,
                },
        },
        capture: (next, disabled) => {
          press = next;
          held = disabled;
        },
      }),
    );

  const refused = draw();
  expect(refused).toContain(refusedProject.reason);
  expect(refused).toContain(">Start again</button>");
  expect(held).toBe(false);
  press!();
  const idle = draw();
  expect(idle).toContain("Create project");
  expect(idle).not.toContain(refusedProject.reason);

  failure = unansweredProject;
  const uncertain = draw();
  expect(uncertain).toContain(unansweredProject.reason);
  expect(uncertain).not.toContain("Start again");
  expect(held).toBe(true);
  press!();
  expect(failure).toBe(unansweredProject);
  expect(creations).toBe(0);
});
