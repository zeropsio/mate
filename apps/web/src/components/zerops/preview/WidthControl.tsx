import { Toggle, ToggleGroup } from "~/components/ui/toggle-group";
import { PREVIEW_WIDTHS, previewWidthChoice, type PreviewWidthChoice } from "~/zerops/previewWidth";

export function WidthControl({
  choice,
  onChoice,
}: {
  readonly choice: PreviewWidthChoice;
  readonly onChoice: (choice: PreviewWidthChoice) => void;
}) {
  return (
    <ToggleGroup
      aria-label="Preview width"
      className="shrink-0"
      onValueChange={([value]) => {
        const chosen = previewWidthChoice(value);
        if (chosen !== undefined) onChoice(chosen);
      }}
      size="segmented-sm"
      value={[choice]}
    >
      {Object.entries(PREVIEW_WIDTHS).map(([id, { label, width }]) => (
        <Toggle key={id} title={width === null ? label : `${label} · ${width} px`} value={id}>
          {label}
        </Toggle>
      ))}
    </ToggleGroup>
  );
}
