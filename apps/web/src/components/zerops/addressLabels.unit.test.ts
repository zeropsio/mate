import { expect, it } from "vite-plus/test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ChatMarkdown from "../ChatMarkdown";
import { ServiceBrowserScope } from "../ServiceBrowserLink";
import { TurnReport } from "../chat/TurnReport";
import {
  draftAddressReport,
  draftAddressUrl,
  previewAddressUrl,
} from "../../design/change-rows.fixtures";

const open = () => {};

// witness: apps/web/src/components/chat/TurnReport.tsx | {addressLabel} → {"Preview"}
it("MN268: A turn report labels its address as Draft or Preview only when the link goes there", () => {
  const report = createElement(TurnReport, draftAddressReport);
  const markup = renderToStaticMarkup(
    createElement(
      ServiceBrowserScope,
      {
        threadRef: null,
        addresses: [],
        resolveDraftAddress: () => ({ href: draftAddressUrl, open, role: "draft" as const }),
      },
      report,
    ),
  );
  expect(markup).toContain(`href="${draftAddressUrl}"`);
  expect(markup).toContain(">Draft address");
});

// witness: apps/web/src/components/ChatMarkdown.tsx | {redirected ?? bareUrl ?? plainText ?? children} → {bareUrl ?? plainText ?? children}
it("MN269: A chat link redirected from a former Draft address labels the destination by its current address", () => {
  const words = createElement(ChatMarkdown, {
    text: `Look at [${new URL(draftAddressUrl).host}](${draftAddressUrl}).`,
    variant: "answer",
    cwd: undefined,
  });
  const markup = renderToStaticMarkup(
    createElement(
      ServiceBrowserScope,
      {
        threadRef: null,
        addresses: [],
        resolveDraftAddress: () => ({ href: previewAddressUrl, open, role: "preview" as const }),
      },
      words,
    ),
  );
  expect(markup).toContain(`href="${previewAddressUrl}"`);
  const text = markup.replace(/<[^>]*>/gu, "");
  expect(text).not.toContain(new URL(draftAddressUrl).host);
  expect(text).toContain(new URL(previewAddressUrl).host);
});
