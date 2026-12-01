import { expect, it } from "vite-plus/test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ServiceBrowserScope } from "../ServiceBrowserLink";
import { TurnReport } from "../chat/TurnReport";
import {
  draftAddressReport,
  draftAddressUrl,
  resolveReportAddress,
} from "../../design/change-rows.fixtures";

// witness: apps/web/src/components/chat/TurnReport.tsx | {addressLabel} → {"Preview"}
it("MN268: A turn report labels its address as Draft or Preview only when the link goes there", () => {
  const report = createElement(TurnReport, draftAddressReport);
  const markup = renderToStaticMarkup(
    createElement(
      ServiceBrowserScope,
      {
        threadRef: null,
        addresses: [],
        resolveDraftAddress: resolveReportAddress,
      },
      report,
    ),
  );
  expect(markup).toContain(`href="${draftAddressUrl}"`);
  expect(markup).toContain(">Draft address");
});
