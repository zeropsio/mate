import type { ServerProviderModel } from "@t3tools/contracts";
import { getProviderOptionCurrentValue, getProviderOptionDescriptors } from "@t3tools/shared/model";

/**
 * The effort a turn runs with when the person picked none: the one the picker
 * shows for the model. The picker sends only an explicit choice, and a turn
 * that names no effort runs on whatever the Codex thread last had.
 */
export const codexModelEffort = (
  model: Pick<ServerProviderModel, "capabilities"> | undefined,
): string | undefined => {
  const effort = getProviderOptionDescriptors({ caps: model?.capabilities ?? {} }).find(
    ({ id }) => id === "reasoningEffort",
  );
  const value = getProviderOptionCurrentValue(effort);
  return typeof value === "string" ? value : undefined;
};
