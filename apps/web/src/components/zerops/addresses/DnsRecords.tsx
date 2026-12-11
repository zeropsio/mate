/**
 * The records a domain needs at the person's DNS provider, as that provider's own form asks for
 * them: each record's type, its name the way the *Name* field takes it (`@`, `www`), and the value
 * to copy. A record the platform's last look-up already found is ticked, so what is still missing
 * shows. What a person can get wrong is said under the table, one short line each, and the other
 * ways to point a domain fold under it. The addresses page and an approved domain's card draw the
 * same block.
 */
import type { DnsRecord } from "@t3tools/client-runtime/data/projections/place";
import { CheckIcon, ChevronRightIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "../../ui/button";
import { listWords } from "@t3tools/shared/listWords";
import { dnsZone, recordHost, recordKey } from "./addresses.logic";
import { CopyButton } from "~/components/ui/copy-button";
import { Text } from "~/components/ui/text";
import { Card } from "~/components/ui/card";

const NONE_FOUND: ReadonlySet<string> = new Set();
const NO_CNAMES: ReadonlyArray<DnsRecord & { readonly ipv4: boolean }> = [];

export function DnsRecords({
  records,
  bothRequired,
  certificates,
  cnames = NO_CNAMES,
  cloudflare = false,
  found = NONE_FOUND,
  ownIpv4,
}: {
  readonly records: ReadonlyArray<DnsRecord>;
  /** The A points at the shared IPv4: it works only with the AAAA beside it. */
  readonly bothRequired: boolean;
  /** What each wildcard's certificate needs, whichever way it points. */
  readonly certificates: ReadonlyArray<DnsRecord>;
  /** The one-record way for each domain, and whether it reaches IPv4 visitors. */
  readonly cnames?: ReadonlyArray<DnsRecord & { readonly ipv4: boolean }>;
  /** The records are kept at Cloudflare, whose proxy is on unless the person turns it off. */
  readonly cloudflare?: boolean;
  /** The records already found in place, by `recordKey`. */
  readonly found?: ReadonlySet<string>;
  /**
   * The place has no IPv4 of its own, with which the A record alone would do; `onGet` leads to
   * getting one where the surface can.
   */
  readonly ownIpv4?: { readonly onGet: (() => void) | undefined };
}) {
  const [ways, setWays] = useState(false);
  const all = [...records, ...certificates];
  const beside = all.map((record) => record.name);
  const roots = [
    ...new Set(
      all.flatMap((record) =>
        recordHost(record.name, beside) === "@" ? [dnsZone(record.name, beside) ?? ""] : [],
      ),
    ),
  ];
  // A name whose registered domain cannot be told stands in full.
  const full = all.some((record) => dnsZone(record.name, beside) === null);
  // A CNAME that leaves IPv4 visitors out is no way to offer.
  const oneRecord = cnames.filter((cname) => cname.ipv4);
  return (
    <div className="grid gap-2" data-dns-records="">
      <RecordTable found={found} records={all} rooted={roots.length > 1} />
      <ul className="m-0 grid list-none gap-0.5 p-0 text-muted-foreground text-caption">
        {roots.length === 0 ? null : (
          <li>
            <span className="font-mono text-foreground">@</span> means {listWords(roots)} itself.
          </li>
        )}
        {full ? (
          <li>
            If your provider's Name field takes only the part before your domain, leave the domain
            off, or type <span className="font-mono text-foreground">@</span> for the domain itself.
          </li>
        ) : null}
        {bothRequired ? <li>Each name needs both its A and its AAAA record.</li> : null}
        {cloudflare ? (
          <li>
            On Cloudflare, set each record's Proxy status to{" "}
            <b className="font-medium text-foreground">DNS only</b>.
          </li>
        ) : null}
        {certificates.length === 0 ? null : (
          <li>The _acme-challenge record gets the wildcard its https certificate.</li>
        )}
      </ul>
      <div>
        <div className="-ms-2">
          <Button
            aria-expanded={ways}
            onClick={() => setWays((was) => !was)}
            size="sm"
            variant="ghost"
          >
            <ChevronRightIcon className={ways ? "rotate-90" : undefined} />
            Other ways
          </Button>
        </div>
        {ways ? (
          <Text className="grid gap-2.5 pt-1.5" render={<div />} variant="note">
            {oneRecord.length === 0 ? null : (
              <div className="grid gap-1.5" data-dns-way="cname">
                <p>
                  <b className="font-medium text-foreground">One CNAME instead:</b> for www and
                  other subdomains, or a whole domain where your provider flattens CNAMEs.
                </p>
                <RecordTable records={oneRecord} rooted={roots.length > 1} />
              </div>
            )}
            <p>
              <b className="font-medium text-foreground">Behind Cloudflare's proxy:</b> add only the
              AAAA, proxied, and set SSL/TLS to Full (strict).
            </p>
            {ownIpv4 === undefined ? null : (
              <p>
                <b className="font-medium text-foreground">With your own IPv4</b> the A record alone
                is enough.{" "}
                {ownIpv4.onGet === undefined ? null : (
                  <Button onClick={ownIpv4.onGet} size="sm" variant="link">
                    Get your own IPv4
                  </Button>
                )}
              </p>
            )}
          </Text>
        ) : null}
      </div>
    </div>
  );
}

/**
 * A record's name: what goes in the provider's field in ink, the rest of the domain after it. `@`
 * says whose it is only where the table holds several domains' (`rooted`).
 */
function RecordName({
  name,
  beside,
  rooted,
}: {
  readonly name: string;
  readonly beside: ReadonlyArray<string>;
  readonly rooted: boolean;
}) {
  const host = recordHost(name, beside);
  const zone = dnsZone(name, beside);
  const rest = host === "@" ? (rooted ? ` ${zone ?? ""}` : "") : name.slice(host.length);
  return (
    // What is typed is never cut: it wraps where it is long. The rest of the domain after it is
    // there to be recognised, and gives way first.
    <Text className="flex min-w-0 items-baseline" variant="code">
      <span className="min-w-0 break-all">{host}</span>
      {rest === "" ? null : (
        <span className="min-w-0 flex-1 truncate whitespace-pre text-muted-foreground/70">
          {rest}
        </span>
      )}
    </Text>
  );
}

/**
 * The records on a deeper tint, so what is copied stands out of the words around it. A phone has
 * no room for a record on one line: there its value stands under its type and name, read whole.
 */
function RecordTable({
  records,
  rooted = false,
  found = NONE_FOUND,
}: {
  readonly records: ReadonlyArray<DnsRecord>;
  readonly rooted?: boolean;
  readonly found?: ReadonlySet<string>;
}) {
  const beside = records.map((record) => record.name);
  return (
    <Card variant="inset">
      <div className="px-3 text-foreground text-body" data-dns-table="" role="table">
        {/* A phone hides the header's line, not its names: each cell still has its column's. */}
        <div
          className={`${COLUMNS} h-8 border-b border-rule text-muted-foreground text-caption max-sm:sr-only`}
          role="row"
        >
          <span role="columnheader">Type</span>
          <span role="columnheader">Name</span>
          <span role="columnheader">Value</span>
          <span className="sr-only" role="columnheader">
            Copy
          </span>
        </div>
        <div role="rowgroup">
          {records.map((record) => {
            const there = found.has(recordKey(record));
            return (
              <div
                className={`${COLUMNS} min-h-10 py-1 max-sm:grid-cols-[3.5rem_minmax(0,1fr)_auto] max-sm:gap-y-0.5 max-sm:py-2`}
                data-record={record.type}
                data-record-found={there ? "" : undefined}
                key={recordKey(record)}
                role="row"
              >
                <span className="font-medium" role="cell">
                  {record.type}
                </span>
                <span className="min-w-0 pe-3" role="cell">
                  <RecordName beside={beside} name={record.name} rooted={rooted} />
                </span>
                <span
                  className="min-w-0 break-all font-mono max-sm:col-span-2 max-sm:row-start-2 max-sm:text-caption"
                  role="cell"
                >
                  {record.value}
                </span>
                <span
                  className="-me-1.5 flex items-center justify-end max-sm:col-start-3 max-sm:row-span-2 max-sm:row-start-1"
                  role="cell"
                >
                  {there ? (
                    <span className="me-1.5 inline-flex items-center gap-1 font-medium text-status-ok-text text-caption">
                      <CheckIcon aria-hidden="true" className="size-3.5" strokeWidth={2.5} />
                      Found
                    </span>
                  ) : (
                    <CopyButton label={record.value} value={record.value} />
                  )}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </Card>
  );
}

/** A record's line: its type, its name, its value, then its copy or that it was found. */
const COLUMNS = "grid grid-cols-[4rem_minmax(0,34%)_minmax(0,1fr)_4.25rem] items-center";
