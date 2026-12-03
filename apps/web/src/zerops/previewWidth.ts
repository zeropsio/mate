export const PREVIEW_WIDTHS = {
  fit: { label: "Fit", width: null },
  phone: { label: "Phone", width: 390 },
  tablet: { label: "Tablet", width: 820 },
  laptop: { label: "Laptop", width: 1280 },
  desktop: { label: "Desktop", width: 1920 },
} as const;

export type PreviewWidthChoice = keyof typeof PREVIEW_WIDTHS;

export function previewWidthChoice(value: unknown): PreviewWidthChoice | undefined {
  return typeof value === "string" && Object.hasOwn(PREVIEW_WIDTHS, value)
    ? (value as PreviewWidthChoice)
    : undefined;
}

export function previewWidth(choice: PreviewWidthChoice, room: number) {
  const width = PREVIEW_WIDTHS[choice].width ?? room;
  return { width, scale: width === 0 ? 1 : Math.min(room / width, 1) };
}
