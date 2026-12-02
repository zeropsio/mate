import { ComposerFooterPrimaryActions } from "~/components/chat/ComposerFooterPrimaryActions";
import { TooltipProvider } from "~/components/ui/tooltip";

import { composerContextArchive } from "./composerTopHarness.fixtures";

export const contextArchiveDock = {
  children: (
    <TooltipProvider>
      <div className="px-4 pt-3 pb-12 text-placeholder text-body">Ask anything...</div>
      <div className="flex items-center justify-end gap-1 px-2.5 pb-2.5">
        <ComposerFooterPrimaryActions {...composerContextArchive} contextDefaultOpen />
      </div>
    </TooltipProvider>
  ),
};
