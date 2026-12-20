/**
 * Pictures Dana sent with a request, as its quote draws them before its work has a name
 * (`QuotedRequest`): made-up sketches of the weather dashboard, drawn inline so a look needs no Mate.
 */
import { EnvironmentId } from "@t3tools/contracts";

import type { QuotedRequestPictures } from "~/components/zerops/process/QuotedRequest";

const drawn = (body: string) =>
  `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="360" height="240" viewBox="0 0 36 24">${body}</svg>`,
  )}`;

const SKETCHES = [
  // Today's card large, five days under it.
  '<rect width="36" height="24" fill="#e9eef5"/><rect x="3" y="3" width="30" height="10" rx="1.5" fill="#fff"/><circle cx="9" cy="8" r="3" fill="#f2b33d"/><rect x="15" y="6" width="14" height="2" rx="1" fill="#9aa7b8"/><rect x="3" y="15" width="5" height="6" rx="1" fill="#fff"/><rect x="9.25" y="15" width="5" height="6" rx="1" fill="#fff"/><rect x="15.5" y="15" width="5" height="6" rx="1" fill="#fff"/><rect x="21.75" y="15" width="5" height="6" rx="1" fill="#fff"/><rect x="28" y="15" width="5" height="6" rx="1" fill="#fff"/>',
  // A dark header over two panels.
  '<rect width="36" height="24" fill="#20242b"/><rect x="3" y="4" width="30" height="5" rx="1" fill="#39414d"/><rect x="3" y="11" width="14" height="10" rx="1" fill="#2f6f5e"/><rect x="19" y="11" width="14" height="10" rx="1" fill="#6b4a86"/>',
  // A rain chart.
  '<rect width="36" height="24" fill="#f7f4ee"/><path d="M3 18 L9 12 L15 15 L21 8 L27 11 L33 6" fill="none" stroke="#3d7bd9" stroke-width="1.5"/><rect x="3" y="20" width="30" height="1" fill="#c9c2b4"/>',
  // The page's menu.
  '<rect width="36" height="24" fill="#fff"/><rect x="0" y="0" width="9" height="24" fill="#dfe5ec"/><rect x="2" y="4" width="5" height="1.5" fill="#8794a6"/><rect x="2" y="8" width="5" height="1.5" fill="#8794a6"/><rect x="2" y="12" width="5" height="1.5" fill="#8794a6"/><rect x="12" y="4" width="20" height="16" rx="1" fill="#eef1f5"/>',
  // The icon set.
  '<rect width="36" height="24" fill="#eaf4ee"/><circle cx="9" cy="12" r="4" fill="#f2b33d"/><circle cx="18" cy="12" r="4" fill="#9aa7b8"/><circle cx="27" cy="12" r="4" fill="#3d7bd9"/>',
];

const PICTURES = SKETCHES.map((body, index) => ({
  type: "image" as const,
  id: `sketch-${String(index + 1)}`,
  name: `sketch-${String(index + 1)}.svg`,
  mimeType: "image/svg+xml",
  sizeBytes: body.length,
  previewUrl: drawn(body),
}));

/** The first `shown` sketches and `more` beyond them, as a quote shows them. */
export const sketches = (shown: number, more = 0): QuotedRequestPictures => ({
  environmentId: EnvironmentId.make("design-request-pictures"),
  shown: PICTURES.slice(0, shown),
  more,
});
