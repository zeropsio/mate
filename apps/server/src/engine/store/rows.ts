/**
 * The engine's row stores as one context, for a door that gives its readers all of them: the live
 * engine, the wire and the held views. Only these services are taken, never the whole context, so
 * a reader keeps its caller's span and its caller's transaction.
 *
 * @module engine/store/rows
 */
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

import { EffectOutbox } from "../outbox/EffectOutbox.ts";
import { ConversationRows } from "./ConversationRows.ts";
import { Events } from "./Events.ts";
import { ItemContents } from "./ItemContents.ts";
import { Items } from "./Items.ts";
import { Requests } from "./Requests.ts";
import { Runs } from "./Runs.ts";
import { SentRuns } from "./SentRuns.ts";
import { Wakes } from "./Wakes.ts";
import { WindowItems } from "./WindowItems.ts";

const services = [
  ConversationRows,
  EffectOutbox,
  Events,
  ItemContents,
  Items,
  Requests,
  Runs,
  SentRuns,
  SqlClient.SqlClient,
  Wakes,
  WindowItems,
] as const;

export type EngineRows = (typeof services)[number]["Identifier"];

export const engineRows = Effect.map(Effect.context<EngineRows>(), Context.pick(...services));
