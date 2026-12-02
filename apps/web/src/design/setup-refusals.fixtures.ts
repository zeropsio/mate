import type { NewProjectFormInput } from "~/components/zerops/ZeropsNewProjectForm";
import type { NewProjectFailure } from "~/zerops/newProjectBirth";

export const refusedChief = {
  reason: "That project name is already in use.",
  code: "app_name_taken",
  uncertain: false,
} satisfies NewProjectFailure;

export const refusedProject = {
  reason: "Your Zerops identity is required to create the project.",
  code: "token_required",
  uncertain: false,
} satisfies NewProjectFailure;

export const unansweredProject = {
  reason: "The platform may have taken that request.",
  uncertain: true,
} satisfies NewProjectFailure;

export const newProjectFormEvidence = {
  creating: false,
  defaultBotName: "Quinn",
  defaultTintFor: () => "slate",
  locationError: null,
  locationId: null,
  loading: false,
  locations: [],
  names: { check: () => ({ kind: "ok" }), opensKeptCode: () => false },
  onCreate: () => {},
  onLocation: () => {},
  proposeAnotherName: () => "Wren",
  takenBotNames: { names: [], complete: true },
} satisfies NewProjectFormInput;
