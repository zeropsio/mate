import { accessAnswers } from "@t3tools/client-runtime/data/projections/project/__fixtures__/projectAccess";
import type { ComponentProps } from "react";

import type { AccessView } from "~/components/settingsNext/access/AccessView";

type Props = ComponentProps<typeof AccessView>;

const noWrite = async () => {};

/** The words the merge limit's own choices unfold with; the product unfolds `ProjectMergingLimit`. */
export const MERGING_CHOICES = "Choose who merges and releases here.";

/** An Owner's Access tab: every press HQ offers them. */
function asOwner(access: Props["access"]): Props {
  return {
    access,
    grantActions: {
      saving: new Set<string>(),
      troubles: {},
      changeGrant: noWrite,
      addAccess: noWrite,
      onContinue: noWrite,
      onDelete: noWrite,
    },
    requestActions: {
      busy: new Set<string>(),
      troubles: {},
      grant: noWrite,
      decline: noWrite,
      retry: noWrite,
    },
    onInvite: noWrite,
    merging: MERGING_CHOICES,
  };
}

export const accessOwner = asOwner(accessAnswers.owner);
export const accessDeveloper: Props = { access: accessAnswers.developer };
export const accessHarbor = asOwner(accessAnswers.harbor);
export const accessReading = asOwner(accessAnswers.reading);
export const accessPartial: Props = { access: accessAnswers.partial };
export const accessUnreadable: Props = { access: accessAnswers.unreadable };
export const accessEmpty = asOwner(accessAnswers.empty);
export const accessRecovery = asOwner(accessAnswers.recovery);
