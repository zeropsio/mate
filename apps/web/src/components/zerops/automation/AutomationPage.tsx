/**
 * A project's Automation on its own page, in the order a task passes: where tasks come from, the
 * Mates that take them, what those run on and what they may spend.
 */
import { backToProject, PageTop } from "~/components/settingsNext/PageTop";

import type { SourceKind } from "./sourceKinds";

export function AutomationPage({
  groupId,
}: {
  readonly groupId: string;
  /** The kind of source whose form stands in the list's place. */
  readonly source: SourceKind | undefined;
}) {
  return <PageTop back={backToProject(groupId)} name="Automation" />;
}
