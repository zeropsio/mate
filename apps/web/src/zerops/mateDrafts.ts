/**
 * A Mate's drafts setting (`ServerSettings.drafts`, product.md One draft), as its own server holds
 * it: Step by step, or One draft.
 */
import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentId, MateDrafts } from "@t3tools/contracts";
import { Atom } from "effect/reactivity";

import { useUpdateEnvironmentSettings } from "../hooks/useSettings";
import { serverEnvironment } from "../state/server";

const NO_SETTINGS = Atom.make<{ readonly drafts?: MateDrafts } | null>(null);

/** The Mate's drafts setting (`ServerSettings.drafts`); Step by step while unread. */
export function useMateDrafts(environmentId: EnvironmentId | null): MateDrafts {
  const settings = useAtomValue(
    environmentId === null ? NO_SETTINGS : serverEnvironment.settingsValueAtom(environmentId),
  );
  return settings?.drafts ?? "step-by-step";
}

/** The Mate's drafts setting and its change, for its How it works; undefined while unread. */
export function useMateDraftsSetting(
  environmentId: EnvironmentId,
): { readonly value: MateDrafts; readonly choose: (value: MateDrafts) => void } | undefined {
  const settings = useAtomValue(serverEnvironment.settingsValueAtom(environmentId));
  const update = useUpdateEnvironmentSettings(environmentId);
  return settings === null
    ? undefined
    : { value: settings.drafts, choose: (drafts) => update({ drafts }) };
}
