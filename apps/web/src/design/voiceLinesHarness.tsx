/**
 * The page on which the call's string and the Mate's voice are picked: five other ways to draw the
 * string beside today's, all hearing one recorded talk, and samples of the voice. Nothing here ships.
 */
import { MicIcon, PauseIcon, PlayIcon } from "lucide-react";
import { StrictMode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";

import { LineContext } from "~/components/chat/call/CallStage";
import { Box } from "~/components/chat/call/DrawnCall";
import { LINE_VARIANTS, type LineId } from "~/components/chat/call/lineVariants";
import { Button } from "~/components/ui/button";
import { holdAppearance } from "~/hooks/useTheme";
import type { Call } from "~/zerops/voice/call/call.logic";
import type { CallLevels } from "~/zerops/voice/call/callFigure";
import "../index.css";

import { legacyStateElement } from "./mount";
import {
  callAt,
  levelsAt,
  LIVE,
  loadTalk,
  microphone,
  MOMENTS,
  soundFrom,
  TALK_MS,
} from "./voiceLinesDemo";
import { SAMPLES, type Sample } from "./voiceSamples";

type Shown = LineId | "today";

const LINES: ReadonlyArray<{
  readonly id: Shown;
  readonly name: string;
  readonly how: string;
}> = [
  { id: "today", name: "Dnes", how: "Krátké vlnky, které hranou proběhnou osmkrát za vteřinu." },
  {
    id: "wave",
    name: "1 Dlouhá vlna",
    how: "Pořád jedna linka, ale vlna je čtyřikrát delší a pomalá. Hlas ji zvedá, neroztřese.",
  },
  {
    id: "silk",
    name: "2 Vlákna",
    how: "Hrana zůstane rovná a hlas z ní rozevře pět tenkých vláken. V tichu se zase složí do jedné linky.",
  },
  {
    id: "light",
    name: "3 Světlo",
    how: "Nic se nehýbe do výšky. Hlas je světlo, které hranou proběhne od toho, kdo mluví.",
  },
  {
    id: "hills",
    name: "4 Kopečky",
    how: "Hlas kreslí sám sebe: každé slovo je nízký kopeček, který po hraně odejde na druhou stranu.",
  },
  {
    id: "ticks",
    name: "5 Čárky",
    how: "Jemné čárky jako v hlasové zprávě. Stojí na místě, hlas jimi jen projde.",
  },
];
const lineOf = (id: Shown) => (id === "today" ? undefined : LINE_VARIANTS[id]);

type Source = "talk" | "mic-you" | "mic-mate";

/** What every string on the page hears, and when. */
function useTalk() {
  const [source, setSource] = useState<Source>("talk");
  const [playing, setPlaying] = useState(false);
  const [call, setCall] = useState<Call>(LIVE);
  const [refused, setRefused] = useState(false);
  const listeners = useRef(new Set<() => void>());
  const began = useRef<{ readonly at: number; readonly from: number } | null>(null);
  const silence = useRef<() => void>(() => undefined);
  const ear = useRef<Awaited<ReturnType<typeof microphone>> | null>(null);
  const heard = useRef<Source>("talk");
  const timeNow = () =>
    began.current === null ? null : performance.now() - began.current.at + began.current.from;

  const stop = useCallback(() => {
    silence.current();
    began.current = null;
    ear.current?.stop();
    ear.current = null;
    setPlaying(false);
    setCall(LIVE);
  }, []);
  const play = useCallback(
    (from: number) => {
      stop();
      heard.current = "talk";
      setSource("talk");
      began.current = { at: performance.now(), from };
      silence.current = soundFrom(from);
      setPlaying(true);
    },
    [stop],
  );
  const listen = useCallback(
    async (to: "mic-you" | "mic-mate") => {
      if (ear.current === null) {
        stop();
        try {
          ear.current = await microphone();
        } catch {
          setRefused(true);
          return;
        }
      }
      setRefused(false);
      heard.current = to;
      setSource(to);
      setPlaying(true);
      setCall({ ...LIVE, turn: to === "mic-you" ? "you" : "mate" });
    },
    [stop],
  );

  const sound = useMemo(
    () => ({
      levels: (): CallLevels => {
        if (ear.current !== null) {
          const loud = ear.current.loud();
          return heard.current === "mic-you"
            ? { you: loud, mate: 0, open: 0, spread: 0.4 }
            : { you: 0, mate: loud, open: loud, spread: 0.5 };
        }
        return levelsAt(timeNow() ?? -1);
      },
      onSound: (listener: () => void) => {
        listeners.current.add(listener);
        return () => void listeners.current.delete(listener);
      },
    }),
    [],
  );

  useEffect(() => {
    if (!playing) return;
    let shown = "";
    const timer = setInterval(() => {
      const { you, mate } = sound.levels();
      if (you > 0.02 || mate > 0.02) for (const wake of listeners.current) wake();
      const time = timeNow();
      if (time === null) return;
      if (time > TALK_MS) return stop();
      const next = callAt(time);
      const seen = JSON.stringify(next);
      if (seen !== shown) setCall(next);
      shown = seen;
    }, 50);
    return () => clearInterval(timer);
  }, [playing, sound, stop]);
  useEffect(() => stop, [stop]);
  return { source, playing, call, refused, sound, play, stop, listen };
}

type Talk = ReturnType<typeof useTalk>;

/** What one drawing of each string costs, for the measurement. */
const spent: Record<string, { ms: number; frames: number }> = {};
Object.assign(window, { __spent: spent });

function Line({
  id,
  talk,
  bare,
}: {
  readonly id: Shown;
  readonly talk: Talk;
  readonly bare?: boolean;
}) {
  const drawn = useMemo(
    () => ({
      line: lineOf(id),
      spent: (ms: number) => {
        const sum = (spent[`${id} ${bare ? "row" : "stage"}`] ??= { ms: 0, frames: 0 });
        sum.ms += ms;
        sum.frames += 1;
      },
    }),
    [id, bare],
  );
  return (
    <LineContext value={drawn}>
      <Box call={talk.call} sound={talk.sound} bare />
    </LineContext>
  );
}

function Pick<Value extends string>({
  label,
  options,
  value,
  onPick,
}: {
  readonly label: string;
  readonly options: ReadonlyArray<{ readonly id: Value; readonly name: string }>;
  readonly value: Value | null;
  readonly onPick: (value: Value) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1">
      {options.map(({ id, name }) => (
        <Button
          key={id}
          size="sm"
          variant={id === value ? "secondary" : "ghost-muted"}
          aria-pressed={id === value}
          onClick={() => onPick(id)}
        >
          {name}
        </Button>
      ))}
    </div>
  );
}

function VoiceSamples({ onPlay }: { readonly onPlay: () => void }) {
  const [on, setOn] = useState<string | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  const stop = () => {
    audio.current?.pause();
    audio.current = null;
    setOn(null);
  };
  const play = (sample: Sample) => {
    if (on === sample.id) return stop();
    stop();
    onPlay();
    const next = new Audio(sample.url);
    next.addEventListener("ended", () => {
      if (audio.current === next) stop();
    });
    audio.current = next;
    setOn(sample.id);
    void next.play().catch(stop);
  };
  return (
    <ul className="flex flex-col divide-y divide-border border-y border-border">
      {SAMPLES.map((sample) => (
        <li key={sample.id} className="flex items-start gap-4 py-4">
          <Button
            size="icon-md"
            variant={on === sample.id ? "secondary" : "outline"}
            aria-label={on === sample.id ? `Zastavit ${sample.name}` : `Přehrát ${sample.name}`}
            data-sample={sample.id}
            onClick={() => play(sample)}
          >
            {on === sample.id ? <PauseIcon aria-hidden="true" /> : <PlayIcon aria-hidden="true" />}
          </Button>
          <div className="min-w-0 flex-1">
            <p className="font-medium text-foreground">
              {sample.name}
              {sample.mark === undefined ? null : (
                <span className="ps-2 font-normal text-muted-foreground">{sample.mark}</span>
              )}
            </p>
            <p className="max-w-prose text-pretty text-muted-foreground">{sample.how}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}

function Page() {
  const talk = useTalk();
  const asked = new URLSearchParams(location.search);
  const [shown, setShown] = useState<Shown>((asked.get("line") as Shown | null) ?? "silk");
  const [phone, setPhone] = useState(asked.get("width") === "phone");
  const [dark, setDark] = useState(asked.get("theme") === "dark");
  useEffect(() => holdAppearance(dark ? "dark" : "light"), [dark]);
  useEffect(loadTalk, []);
  const picked = LINES.find(({ id }) => id === shown)!;
  return (
    <main className="mx-auto flex min-h-screen max-w-6xl flex-col gap-8 px-4 pt-8 pb-24 text-body text-foreground sm:px-8">
      <header className="flex max-w-prose flex-col gap-2">
        <h1 className="text-title font-semibold">Vlnka a hlas hovoru</h1>
        <p className="text-pretty text-muted-foreground">
          Pět jiných způsobů, jak kreslit oba hlasy, a dnešní vlnka vedle nich. Všechny slyší
          stejnou nahrávku. Mate pořád mluví od tváře a ty zprava. Doporučuji 2 Vlákna: jsou
          nejjemnější, pohybují se pomalu a pořád je z nich poznat, kdo mluví.
        </p>
      </header>

      <div className="sm:sticky top-0 z-30 -mx-4 flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-border bg-background px-4 py-3 sm:-mx-8 sm:px-8">
        <Button
          data-play=""
          onClick={() => (talk.playing ? talk.stop() : talk.play(0))}
          className="min-w-36"
        >
          {talk.playing ? <PauseIcon aria-hidden="true" /> : <PlayIcon aria-hidden="true" />}
          {talk.playing ? "Zastavit" : "Přehrát hovor"}
        </Button>
        <div role="group" aria-label="Skočit na" className="flex flex-wrap gap-1">
          {MOMENTS.map(({ label, at }) => (
            <Button key={label} size="sm" variant="ghost-muted" onClick={() => talk.play(at)}>
              {label}
            </Button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-1 sm:ms-auto">
          <Pick
            label="Vzhled"
            options={[
              { id: "light", name: "Světlý" },
              { id: "dark", name: "Tmavý" },
            ]}
            value={dark ? "dark" : "light"}
            onPick={(to) => setDark(to === "dark")}
          />
        </div>
      </div>

      <section className="flex flex-col gap-4" aria-label="Vybraná vlnka">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Pick label="Vlnka" options={LINES} value={shown} onPick={setShown} />
          <div className="max-sm:hidden">
            <Pick
              label="Šířka"
              options={[
                { id: "wide", name: "Počítač" },
                { id: "phone", name: "Telefon" },
              ]}
              value={phone ? "phone" : "wide"}
              onPick={(to) => setPhone(to === "phone")}
            />
          </div>
        </div>
        <p className="max-w-prose text-pretty text-muted-foreground">{picked.how}</p>
        <div
          data-stage=""
          className={`mx-auto w-full pt-4 ${phone ? "max-w-[366px]" : "max-w-3xl"}`}
        >
          <Line key={String(phone)} id={shown} talk={talk} />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="flex items-center gap-1.5 text-muted-foreground">
            <MicIcon aria-hidden="true" className="size-3.5" />
            Zkus to vlastním hlasem
          </span>
          {isSecureContext ? (
            <>
              <Pick
                label="Můj mikrofon"
                options={[
                  { id: "mic-you", name: "Jako ty, zprava" },
                  { id: "mic-mate", name: "Jako Mate, od tváře" },
                ]}
                value={talk.playing && talk.source !== "talk" ? talk.source : null}
                onPick={(to) => void talk.listen(to as "mic-you" | "mic-mate")}
              />
              <span className="text-muted-foreground">
                {talk.refused
                  ? "Prohlížeč mikrofon nepustil."
                  : "Zvuk zůstává v prohlížeči, jen hýbe vlnkou."}
              </span>
            </>
          ) : (
            <a
              className="underline underline-offset-2"
              href="http://localhost:14283/design-voice-lines.html"
              target="_blank"
              rel="noreferrer"
            >
              Otevřít tuhle stránku s mikrofonem
            </a>
          )}
        </div>
      </section>

      <section className="flex flex-col gap-6" aria-label="Všechny vedle sebe">
        <h2 className="text-lead font-semibold">Všechny vedle sebe</h2>
        <div className="grid gap-x-10 gap-y-10 lg:grid-cols-2">
          {LINES.map(({ id, name }) => (
            <div key={id} data-line={id} className="flex min-w-0 flex-col gap-3">
              <div className="flex items-center justify-between">
                <h3 className="font-medium">{name}</h3>
              </div>
              <Line id={id} talk={talk} bare />
            </div>
          ))}
        </div>
      </section>

      <section className="flex flex-col gap-4" aria-label="Hlas">
        <h2 className="text-lead font-semibold">Hlas</h2>
        <p className="max-w-prose text-pretty text-muted-foreground">
          Stejné tři věty z hovoru, pokaždé jiný hlas nebo jiný pokyn, jak mluvit. Doporučuji první:
          je nejhlubší, má mluvit uvolněně, ne jako hlášení, a jeho češtině rozuměl automatický
          přepis skoro bez chyby. Já ho neslyším, posoudit ho musíš ty.
        </p>
        <VoiceSamples onPlay={talk.stop} />
        <p className="max-w-prose text-pretty text-muted-foreground">
          Vlastní hlas by mohl mít každý Mate, ženský i mužský, podle své povahy: hlas i to, jak
          mluví, se určuje na začátku každého hovoru. Postavené to zatím není.
        </p>
      </section>
    </main>
  );
}

const host = document.getElementById("design");
if (host)
  createRoot(host).render(
    <StrictMode>
      {legacyStateElement(<Page />, { viewer: { activeOrganization: null, user: null } })}
    </StrictMode>,
  );
