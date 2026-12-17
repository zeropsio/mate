import type { DevPreview } from "@t3tools/client-runtime/data/devWork";
import { PLACE_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import { EyeIcon } from "lucide-react";

import { Row } from "~/components/ui/row";
import { AddressLink } from "~/components/zerops/addresses/AddressLink";

import { MateFace } from "./MateFace";

/**
 * One Mate's Preview in any list of work (`devWork`): its Mate's face where the list holds several
 * Mates' work, `Preview` and the part it previews, then what it runs and its host, which opens
 * beside its Mate's conversation (`AddressLink`).
 */
export function PreviewRow({
  face = false,
  groupId,
  preview,
}: {
  /** Lead with its Mate's face: the list holds several Mates' work. */
  readonly face?: boolean;
  readonly groupId: string;
  readonly preview: DevPreview;
}) {
  return (
    <Row
      data-preview={preview.part ?? PLACE_WORDS.preview}
      lead={
        face ? (
          <MateFace
            shape={preview.mate.face.shape}
            size={20}
            state="idle"
            tint={preview.mate.face.tint}
          />
        ) : (
          <EyeIcon aria-hidden="true" />
        )
      }
      line={
        <span className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-0.5">
          {preview.runs === undefined ? null : <span className="min-w-0">Runs {preview.runs}</span>}
          <AddressLink
            address={{
              url: preview.url,
              place: "preview",
              groupId,
              mateProjectId: preview.mate.projectId,
            }}
            host={preview.host}
          />
        </span>
      }
      lineWraps
      size="sm"
      title={
        preview.part === undefined
          ? PLACE_WORDS.preview
          : `${PLACE_WORDS.preview} · ${preview.part}`
      }
      titleWraps
    />
  );
}
