import { Button } from "../ui/button";
import type { useQuestionAttachments } from "./useQuestionAttachments";

export function ComposerQuestionAttachments(props: {
  readonly questionAttachments?: ReturnType<typeof useQuestionAttachments> | undefined;
}) {
  return (
    <>
      {props.questionAttachments?.current.map(({ attachment }) => {
        const upload = props.questionAttachments?.uploads[attachment.id];
        return (
          <div key={attachment.id} className="flex items-center gap-2 px-3 pb-2">
            <span style={{ overflowWrap: "anywhere" }}>{attachment.name}</span>
            <span>
              {upload?.status === "ready"
                ? "Attached to this answer"
                : upload?.status === "failed"
                  ? upload.lasting
                    ? upload.reason
                    : "Upload failed"
                  : "Uploading"}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label={`Remove ${attachment.name} from this answer`}
              onClick={() => props.questionAttachments?.remove(attachment.id)}
            >
              Remove
            </Button>
            {upload?.status === "failed" && !upload.lasting && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => props.questionAttachments?.retry(attachment.id)}
              >
                Retry upload
              </Button>
            )}
          </div>
        );
      })}
    </>
  );
}
