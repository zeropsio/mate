import { useEffect } from "react";
import { needsYouFigure } from "~/zerops/waiting.logic";

export function NeedsYouBadge({
  count,
  orgId,
}: {
  readonly count: number | null;
  readonly orgId: string | null;
}) {
  useEffect(() => () => setNeedsYouBadge(0), [orgId]);
  useEffect(() => {
    if (count !== null) setNeedsYouBadge(count);
  }, [count, orgId]);
  return null;
}

let originalFavicon: HTMLLinkElement | undefined;
let badgeFavicon: HTMLLinkElement | undefined;

function setNeedsYouBadge(count: number) {
  if (window.desktopBridge) {
    window.desktopBridge.setBadge(count);
    return;
  }
  let image: string | null = null;
  if (count > 0) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 64;
    const context = canvas.getContext("2d");
    if (context) {
      context.fillStyle = "#e5484d";
      context.beginPath();
      context.arc(32, 32, 28, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = "white";
      const figure = needsYouFigure(count);
      context.font = `600 ${figure.length === 1 ? 40 : figure.length === 2 ? 34 : 24}px "Segoe UI", sans-serif`;
      context.textAlign = "center";
      context.textBaseline = "middle";
      context.fillText(figure, 32, 34, 48);
      image = canvas.toDataURL("image/png");
    }
  }
  if (image) {
    if (!badgeFavicon) {
      originalFavicon = document.querySelector<HTMLLinkElement>('link[rel="icon"]') ?? undefined;
      badgeFavicon = document.createElement("link");
      badgeFavicon.rel = "icon";
      badgeFavicon.type = "image/png";
      badgeFavicon.sizes.value = "64x64";
      originalFavicon?.remove();
      document.head.append(badgeFavicon);
    }
    badgeFavicon.href = image;
  } else if (badgeFavicon) {
    badgeFavicon.remove();
    badgeFavicon = undefined;
    if (originalFavicon) document.head.append(originalFavicon);
    originalFavicon = undefined;
  }
}
