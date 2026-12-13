import { memo, use, useState, useId } from "react";
import { ConversationWatchContext } from "~/components/chat/conversationWatch";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId, ScopedThreadRef } from "@t3tools/contracts";
import {
  buildCollapsedProposedPlanPreviewMarkdown,
  buildProposedPlanMarkdownFilename,
  downloadPlanAsTextFile,
  normalizePlanMarkdownForExport,
  proposedPlanTitle,
  stripDisplayedPlanMarkdown,
} from "../../proposedPlan";
import ChatMarkdown, { MESSAGE_HEADING_LEVEL } from "../ChatMarkdown";
import { EllipsisIcon } from "lucide-react";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../ui/menu";
import { cn } from "~/lib/utils";
import { Badge } from "../ui/badge";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { stackedThreadToast, toastManager } from "~/lib/toasts";
import { projectEnvironment } from "~/state/projects";
import { useCopyToClipboard } from "~/hooks/useCopyToClipboard";
import { useAtomCommand } from "~/state/use-atom-command";
import { Text } from "~/components/ui/text";
import { Card } from "~/components/ui/card";
import { failureWords } from "@t3tools/shared/failureWords";

export const ProposedPlanCard = memo(function ProposedPlanCard({
  planMarkdown,
  environmentId,
  threadRef,
  cwd,
  workspaceRoot,
}: {
  planMarkdown: string;
  environmentId: EnvironmentId;
  threadRef?: ScopedThreadRef | undefined;
  cwd: string | undefined;
  workspaceRoot: string | undefined;
}) {
  const watching = use(ConversationWatchContext);
  const [expanded, setExpanded] = useState(false);
  const [isSaveDialogOpen, setIsSaveDialogOpen] = useState(false);
  const [savePath, setSavePath] = useState("");
  const [isSavingToWorkspace, setIsSavingToWorkspace] = useState(false);
  const writeProjectFile = useAtomCommand(projectEnvironment.writeFile, {
    reportFailure: false,
  });
  const { copyToClipboard, isCopied } = useCopyToClipboard({
    target: "plan",
    onError: (error) => {
      toastManager.add(
        stackedThreadToast({
          type: "error",
          title: "Could not copy plan",
          description: failureWords(error, "An error occurred while copying."),
        }),
      );
    },
  });
  const savePathInputId = useId();
  const title = proposedPlanTitle(planMarkdown) ?? "Proposed plan";
  const lineCount = planMarkdown.split("\n").length;
  const canCollapse = planMarkdown.length > 900 || lineCount > 20;
  const displayedPlanMarkdown = stripDisplayedPlanMarkdown(planMarkdown);
  const collapsedPreview = canCollapse
    ? buildCollapsedProposedPlanPreviewMarkdown(planMarkdown, { maxLines: 10 })
    : null;
  const downloadFilename = buildProposedPlanMarkdownFilename(planMarkdown);
  const saveContents = normalizePlanMarkdownForExport(planMarkdown);

  const handleDownload = () => {
    downloadPlanAsTextFile(downloadFilename, saveContents);
  };

  const handleCopyPlan = () => {
    copyToClipboard(saveContents);
  };

  const openSaveDialog = () => {
    if (!workspaceRoot) {
      toastManager.add(
        stackedThreadToast({
          type: "error",
          title: "Workspace path is unavailable",
          description: "This thread does not have a workspace path to save into.",
        }),
      );
      return;
    }
    setSavePath((existing) => (existing.length > 0 ? existing : downloadFilename));
    setIsSaveDialogOpen(true);
  };

  const handleSaveToWorkspace = () => {
    const relativePath = savePath.trim();
    if (!workspaceRoot) {
      return;
    }
    if (!relativePath) {
      toastManager.add({
        type: "warning",
        title: "Enter a workspace path",
      });
      return;
    }

    setIsSavingToWorkspace(true);
    void (async () => {
      const result = await writeProjectFile({
        environmentId,
        input: {
          cwd: workspaceRoot,
          relativePath,
          contents: saveContents,
        },
      });
      setIsSavingToWorkspace(false);
      if (result._tag === "Success") {
        setIsSaveDialogOpen(false);
        toastManager.add({
          type: "success",
          title: "Plan saved to workspace",
          description: result.value.relativePath,
        });
        return;
      }
      if (!isAtomCommandInterrupted(result)) {
        const error = squashAtomCommandFailure(result);
        toastManager.add(
          stackedThreadToast({
            type: "error",
            title: "Could not save plan",
            description: failureWords(error, "An error occurred while saving."),
          }),
        );
      }
    })();
  };

  return (
    <Card>
      <div className="px-2.75 py-4 sm:px-3.75 sm:py-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2">
            <Badge tone="neutral">Plan</Badge>
            {/* Same heading level as the message author headings in the timeline,
              so a plan's own headings nest beneath it in the outline. */}
            <Text render={<h3 />} truncate variant="heading">
              {title}
            </Text>
          </div>
          <Menu>
            <MenuTrigger
              render={<Button aria-label="Plan actions" size="icon-sm" variant="secondary" />}
            >
              <EllipsisIcon aria-hidden="true" className="size-4" />
            </MenuTrigger>
            <MenuPopup align="end">
              <MenuItem onClick={handleCopyPlan}>
                {isCopied ? "Copied!" : "Copy to clipboard"}
              </MenuItem>
              <MenuItem onClick={handleDownload}>Download as markdown</MenuItem>
              {watching ? null : (
                <MenuItem onClick={openSaveDialog} disabled={!workspaceRoot || isSavingToWorkspace}>
                  Save to workspace
                </MenuItem>
              )}
            </MenuPopup>
          </Menu>
        </div>
        <div className="mt-4">
          <div className={cn("relative", canCollapse && !expanded && "max-h-104 overflow-hidden")}>
            {canCollapse && !expanded ? (
              <ChatMarkdown
                text={collapsedPreview ?? ""}
                cwd={cwd}
                threadRef={threadRef}
                isStreaming={false}
                headingLevelOffset={MESSAGE_HEADING_LEVEL}
              />
            ) : (
              <ChatMarkdown
                text={displayedPlanMarkdown}
                cwd={cwd}
                threadRef={threadRef}
                isStreaming={false}
                headingLevelOffset={MESSAGE_HEADING_LEVEL}
              />
            )}
            {canCollapse && !expanded ? (
              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-linear-to-t from-card/95 via-card/80 to-transparent" />
            ) : null}
          </div>
          {canCollapse ? (
            <div className="mt-4 flex justify-center">
              <Button size="sm" variant="secondary" onClick={() => setExpanded((value) => !value)}>
                {expanded ? "Collapse plan" : "Expand plan"}
              </Button>
            </div>
          ) : null}
        </div>

        <Dialog open={!watching && isSaveDialogOpen} onOpenChange={setIsSaveDialogOpen}>
          <DialogPopup className="max-w-xl">
            {/* Enter in the path saves, as Save does. */}
            <form
              className="flex min-h-0 flex-col"
              onSubmit={(event) => {
                event.preventDefault();
                if (!isSavingToWorkspace) handleSaveToWorkspace();
              }}
            >
              <DialogHeader>
                <DialogTitle>Save plan to workspace</DialogTitle>
                <DialogDescription>
                  Enter a path relative to <code>{workspaceRoot ?? "the workspace"}</code>.
                </DialogDescription>
              </DialogHeader>
              <DialogPanel>
                <label htmlFor={savePathInputId} className="grid gap-1.5">
                  <span className="text-caption font-medium text-foreground">Workspace path</span>
                  <Input
                    id={savePathInputId}
                    value={savePath}
                    onChange={(event) => setSavePath(event.target.value)}
                    placeholder={downloadFilename}
                    spellCheck={false}
                    disabled={isSavingToWorkspace}
                  />
                </label>
              </DialogPanel>
              <DialogFooter>
                <Button variant="secondary" size="sm" onClick={() => setIsSaveDialogOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" size="sm" disabled={isSavingToWorkspace}>
                  {isSavingToWorkspace ? "Saving…" : "Save"}
                </Button>
              </DialogFooter>
            </form>
          </DialogPopup>
        </Dialog>
      </div>
    </Card>
  );
});
