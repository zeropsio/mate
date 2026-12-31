# Instrumentation rules

Instrument side-effect boundaries: requests, persistence, external processes and queue handoffs.
Small helpers inherit the active span rather than creating a span for each call.
Request middleware owns request spans and metrics; handlers add context to the existing span.

Metric labels describe bounded categories such as operation, provider and outcome.
Identifiers, paths and detailed context belong on spans, never in metric labels.

## A run's timing

Each ended run of a conversation is one `engine.run` span in the server trace. Its duration is the
run's wall time; its attributes split that time into the model, waiting on the person, compaction
and each tool class, which always sum to the wall. A call's time starts when the agent starts writing
the call, so writing a large edit counts to its tool.

Read one conversation's runs with:

```sh
grep -h '"name":"engine.run"' <logs dir>/server.trace.ndjson* | grep -F '<conversation id>'
```

Read all runs' p50 and p90 with `mate trace summary`.

## A conversation open's timing

Each conversation subscription is one `engine.open` span in the server trace, from its subscribe to
its `synchronized` frame: the Mate's share of an open. `engine.open.from` is `resume` (changes
since the client's cursor) or `snapshot`, and `engine.open.reset` names why a cursor was not resumed.
Around it stands the connection: for each socket HQ admitted, the server logs one `mate connection`
line at the first conversation sent, or at the socket's end. From the socket's opening it says when
the ticket was in (`ticketMs`), when HQ said yes (`yesMs`) and when the conversation left (`wordsMs`).
`workedMs` and `waitedMs` say how long the server's thread ran meanwhile and how long it waited for a
processor.
The whole open, as the person waits for it, is the web's: each one it times goes to HQ as one
`conversation opened` line, and an opening of any other page as one `page opened` line (`zeropsio/mate-hq:docs/operations/logging.md`), whose daily query gives
open p50 and p90 by kind.

```sh
grep -h '"name":"engine.open"' <logs dir>/server.trace.ndjson* | grep -F '<conversation id>'
```

## A design's save pass

Each design a save pass takes is one `design.pass` span in the server trace: `design.name`,
`design.woke` (what woke the pass: `write`, `picture`, `look`, `retry`, `press`, or `rest` for what
a pass that gave way left), `design.end` (`saved`, `drawing`, `again`, `waiting`, `saving`,
`nothing`), `design.why` for `waiting`, `design.tries`, and `design.due`: what it left due (`own`,
due again in its own time; `retry`, the retry for HQ; `none`). A person's steps waiting for the
design's lock behind a pass show as `design.lockWaitMs` on their `Designs.write` span.

```sh
grep -h '"name":"design.pass"' <logs dir>/server.trace.ndjson* | grep -F '<design name>'
```

## An error in the browser

What breaks in the hosted web goes to HQ as one `browser error` line
(`zeropsio/mate-hq:docs/operations/logging.md` has its query): the error's name, up to four places in
the build's own files, the route's pattern and the web's build, never its message, the address or
what a person wrote (`apps/web/src/zerops/browserErrors.ts`). The hosted build ships no source maps:
build the named commit with `T3CODE_WEB_SOURCEMAP=hidden` to read a place back to its source.
