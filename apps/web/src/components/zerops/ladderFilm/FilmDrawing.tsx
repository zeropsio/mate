import { useId } from "react";

import { COMPOSER_PLACEHOLDER, MERGE_SENTENCE, PLACE, PRESS } from "./copy";
import { filmEmphasis, filmTrack } from "./timeline";

/** The illustrations and their highlights share the same clock as the words. */
export function FilmDrawing() {
  const clipId = useId();
  return (
    <svg
      aria-hidden="true"
      className="absolute inset-x-0 top-1 mx-auto block h-[234.5px] w-[calc(100%-4px)] max-w-96 overflow-hidden @min-[720px]/ladder-film:top-2 @min-[720px]/ladder-film:h-[271px] @min-[720px]/ladder-film:w-[91%] @min-[720px]/ladder-film:max-w-none"
      viewBox="-8 -7 416 254"
    >
      <defs>
        <clipPath id={clipId}>
          <rect x="0" y="0" width="400" height="240" rx="10" />
        </clipPath>
      </defs>
      <MateScreen clipId={clipId} />
      <Opening />
      <PathMap />
    </svg>
  );
}

function EmphasisRing({
  track,
  x,
  y,
  width,
  height,
  radius,
  color,
  strokeWidth,
}: {
  readonly track: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly radius: number;
  readonly color: string;
  readonly strokeWidth: number;
}) {
  return (
    <rect
      x={x}
      y={y}
      width={width}
      height={height}
      rx={radius}
      fill="none"
      stroke={color}
      strokeWidth={strokeWidth}
      opacity="0"
      style={filmEmphasis(track, "center")}
    />
  );
}

function LandingPress({
  track,
  x,
  y,
  width,
  height = 20,
  label,
  quiet = false,
}: {
  readonly track: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height?: number;
  readonly label: string;
  readonly quiet?: boolean;
}) {
  return (
    <>
      <EmphasisRing
        track={`${track}-ring`}
        x={x}
        y={y}
        width={width}
        height={height}
        radius={6}
        color={quiet ? "var(--lf-link)" : "var(--lf-ink)"}
        strokeWidth={1.3}
      />
      <g style={filmEmphasis(`${track}-land`, "center")}>
        <rect
          x={x}
          y={y}
          width={width}
          height={height}
          rx="6"
          fill={quiet ? "var(--card)" : "var(--lf-ink)"}
          stroke={quiet ? "var(--lf-edge)" : undefined}
          style={quiet ? undefined : { filter: "var(--lf-button-shadow)" }}
        />
        <text
          x={x + width / 2}
          y={y + height / 2 + 3.7}
          fontSize={quiet ? 10 : 10.5}
          fill={quiet ? "var(--lf-ink)" : "var(--card)"}
          fontWeight="500"
          textAnchor="middle"
        >
          {label}
        </text>
      </g>
    </>
  );
}

function CardEmphasis({
  track,
  width,
  color,
}: {
  readonly track: string;
  readonly width: number;
  readonly color: string;
}) {
  return (
    <>
      <rect
        x="21"
        y="128"
        width={width}
        height="15.5"
        rx="5"
        fill={color}
        opacity="0"
        style={filmEmphasis(`${track}-wash`)}
      />
      <circle
        cx="28.6"
        cy="135.6"
        r="4.4"
        fill="none"
        stroke={color}
        strokeWidth="1.5"
        opacity="0"
        style={filmEmphasis(`${track}-ring`, "center")}
      />
    </>
  );
}

function TabEmphasis({
  place,
  x,
  width,
}: {
  readonly place: "draft" | "preview" | "production";
  readonly x: number;
  readonly width: number;
}) {
  const color = `var(--lf-${place})`;
  return (
    <>
      <rect
        x={x - 4}
        y="28"
        width={width + 10}
        height="15"
        rx="5"
        fill={color}
        opacity="0"
        style={filmEmphasis(`${place}-tab-wash`)}
      />
      <rect
        x={x}
        y="43.4"
        width={width}
        height="2.6"
        rx="1.3"
        fill={color}
        style={filmEmphasis(`${place}-tab-underline`, "0 50%")}
      />
    </>
  );
}

function MateScreen({ clipId }: { readonly clipId: string }) {
  return (
    <g style={filmTrack("mate-screen")}>
      <rect
        x="0"
        y="0"
        width="400"
        height="240"
        rx="10"
        fill="var(--lf-window)"
        style={{ filter: "var(--lf-window-shadow)" }}
      />
      <g clipPath={`url(#${clipId})`}>
        <g transform="translate(12,9) scale(0.607)">
          <path
            d="M14 1c7.6 0 12.7 5 12.7 12.9 0 7.6-5.2 13.8-12.7 13.8S1.3 21.5 1.3 13.9C1.3 6 6.4 1 14 1z"
            fill="var(--zerops-mate-tint-sky)"
          />
          <rect x="9" y="10" width="3" height="6" rx="1.5" fill="var(--lf-face-eyes)" />
          <rect x="16.5" y="10" width="3" height="6" rx="1.5" fill="var(--lf-face-eyes)" />
        </g>
        <text
          x="35"
          y="21.8"
          fontSize="11.5"
          fill="var(--lf-ink)"
          fontWeight="600"
          textLength="54.6"
        >
          Your Mate
        </text>
        <g style={filmTrack("pill-view")}>
          <rect x="96" y="9" width="52.6" height="18" rx="9" fill="var(--lf-bubble)" />
          <circle
            cx="106.5"
            cy="18"
            r="3.9"
            fill="none"
            stroke="var(--lf-muted)"
            strokeWidth="1.2"
          />
          <path d="M106.5 14.1a3.9 3.9 0 0 0 0 7.8z" fill="var(--lf-muted)" />
          <text
            x="115"
            y="21.6"
            fontSize="10"
            fill="var(--lf-muted)"
            fontWeight="500"
            textLength="22.5"
          >
            View
          </text>
        </g>
        <g style={filmTrack("pill-review")}>
          <rect x="96" y="9" width="72.3" height="18" rx="9" fill="var(--message-action)" />
          <circle
            cx="106.5"
            cy="18"
            r="3.9"
            fill="none"
            stroke="var(--message-action-foreground)"
            strokeWidth="1.2"
          />
          <path d="M106.5 14.1a3.9 3.9 0 0 0 0 7.8z" fill="var(--message-action-foreground)" />
          <text
            x="115"
            y="21.6"
            fontSize="10"
            fill="var(--message-action-foreground)"
            fontWeight="500"
            textLength="41.2"
          >
            Review 1
          </text>
        </g>
        <g style={filmTrack("pill-preview-1")}>
          <rect
            x="96"
            y="9"
            width="85.3"
            height="18"
            rx="9"
            fill="var(--card)"
            stroke="var(--lf-edge)"
          />
          <circle
            cx="106.5"
            cy="18"
            r="3.9"
            fill="none"
            stroke="var(--lf-quiet)"
            strokeWidth="1.2"
            strokeDasharray="2 1.7"
          />
          <text
            x="115"
            y="21.6"
            fontSize="10"
            fill="var(--lf-ink)"
            fontWeight="500"
            textLength="53.6"
          >
            Preview 1/3
          </text>
        </g>
        <g style={filmTrack("pill-preview-2")}>
          <rect
            x="96"
            y="9"
            width="85.3"
            height="18"
            rx="9"
            fill="var(--card)"
            stroke="var(--lf-edge)"
          />
          <circle
            cx="106.5"
            cy="18"
            r="3.9"
            fill="none"
            stroke="var(--lf-quiet)"
            strokeWidth="1.2"
            strokeDasharray="2 1.7"
          />
          <text
            x="115"
            y="21.6"
            fontSize="10"
            fill="var(--lf-ink)"
            fontWeight="500"
            textLength="53.6"
          >
            Preview 2/3
          </text>
        </g>
        <g style={filmTrack("pill-preview-3")}>
          <rect
            x="96"
            y="9"
            width="85.3"
            height="18"
            rx="9"
            fill="var(--card)"
            stroke="var(--lf-edge)"
          />
          <circle
            cx="106.5"
            cy="18"
            r="3.9"
            fill="none"
            stroke="var(--lf-quiet)"
            strokeWidth="1.2"
            strokeDasharray="2 1.7"
          />
          <text
            x="115"
            y="21.6"
            fontSize="10"
            fill="var(--lf-ink)"
            fontWeight="500"
            textLength="53.6"
          >
            Preview 3/3
          </text>
        </g>
        <g style={filmTrack("pill-releasing")}>
          <rect
            x="96"
            y="9"
            width="113.3"
            height="18"
            rx="9"
            fill="var(--card)"
            stroke="var(--lf-edge)"
          />
          <circle
            cx="106.5"
            cy="18"
            r="3.9"
            fill="none"
            stroke="var(--lf-quiet)"
            strokeWidth="1.2"
            strokeDasharray="2 1.7"
          />
          <text
            x="115"
            y="21.6"
            fontSize="10"
            fill="var(--lf-ink)"
            fontWeight="500"
            textLength="80.3"
          >
            Releasing v0.1.0…
          </text>
        </g>
        <EmphasisRing
          track="pill-review-ring"
          x={96}
          y={9}
          width={72.26}
          height={18}
          radius={9}
          color="var(--lf-blue)"
          strokeWidth={1.4}
        />
        <EmphasisRing
          track="pill-preview-ring"
          x={96}
          y={9}
          width={85.28}
          height={18}
          radius={9}
          color="var(--lf-preview)"
          strokeWidth={1.4}
        />
        <EmphasisRing
          track="pill-releasing-ring"
          x={96}
          y={9}
          width={113.315}
          height={18}
          radius={9}
          color="var(--lf-production)"
          strokeWidth={1.4}
        />
        <text x="298" y="21.6" fontSize="9.5" fill="var(--lf-quiet)">
          Board
        </text>
        <text x="331" y="21.6" fontSize="9.5" fill="var(--lf-quiet)">
          Project
        </text>
        <text x="368" y="21.6" fontSize="9.5" fill="var(--lf-quiet)">
          Sites
        </text>
        <g style={filmTrack("conversation-scroll")}>
          <g style={filmTrack("message-first")}>
            <rect
              x="193.375"
              y="42"
              width="192.625"
              height="21"
              rx="10.5"
              fill="var(--lf-bubble)"
            />
            <text x="204.375" y="56.2" fontSize="10.5" fill="var(--lf-ink)" textLength="170.6">
              Add a page where people can sign up
            </text>
          </g>
          <g style={filmTrack("message-revision")}>
            <rect x="258.16" y="42" width="127.84" height="21" rx="10.5" fill="var(--lf-bubble)" />
            <text x="269.16" y="56.2" fontSize="10.5" fill="var(--lf-ink)" textLength="105.8">
              Make the button bigger
            </text>
          </g>
          <g style={filmTrack("message-next")}>
            <rect x="242.83" y="42" width="143.17" height="21" rx="10.5" fill="var(--lf-bubble)" />
            <text x="253.83" y="56.2" fontSize="10.5" fill="var(--lf-ink)" textLength="121.2">
              Now add a welcome email
            </text>
          </g>
          <g style={filmTrack("run-enters")}>
            <rect x="14" y="69" width="372" height="104" rx="8" fill="var(--lf-run)" />
            <g style={filmTrack("production-progress", "0 50%")}>
              <rect x="20" y="69" width="360" height="3" rx="1.5" fill="var(--lf-production)" />
            </g>
            <g transform="translate(24,75) scale(0.429)">
              <path
                d="M14 1c7.6 0 12.7 5 12.7 12.9 0 7.6-5.2 13.8-12.7 13.8S1.3 21.5 1.3 13.9C1.3 6 6.4 1 14 1z"
                fill="var(--zerops-mate-tint-sky)"
              />
              <rect x="9" y="10" width="3" height="6" rx="1.5" fill="var(--lf-face-eyes)" />
              <rect x="16.5" y="10" width="3" height="6" rx="1.5" fill="var(--lf-face-eyes)" />
            </g>
            <text
              x="41"
              y="84.6"
              fontSize="10.5"
              fill="var(--lf-ink)"
              fontWeight="600"
              textLength="49.8"
            >
              Your Mate
            </text>
            <g style={filmTrack("run-working")}>
              <text x="95.833" y="84.6" fontSize="10" fill="var(--lf-muted)" textLength="45.7">
                is working
              </text>
              <circle
                style={filmTrack("run-working-dot-1")}
                cx="148.5"
                cy="81.5"
                r="1.7"
                fill="var(--lf-quiet)"
              />
              <circle
                style={filmTrack("run-working-dot-2")}
                cx="154.5"
                cy="81.5"
                r="1.7"
                fill="var(--lf-quiet)"
              />
              <circle
                style={filmTrack("run-working-dot-3")}
                cx="160.5"
                cy="81.5"
                r="1.7"
                fill="var(--lf-quiet)"
              />
            </g>
            <g style={filmTrack("run-done-first")}>
              <text x="95.833" y="84.6" fontSize="10" fill="var(--lf-muted)">
                worked 3m 21s
              </text>
              <text x="24" y="101" fontSize="10.5" fill="var(--lf-ink)">
                Added a page where people can sign up.
              </text>
            </g>
            <g style={filmTrack("run-done-revision")}>
              <text x="95.833" y="84.6" fontSize="10" fill="var(--lf-muted)">
                worked 48s
              </text>
              <text x="24" y="101" fontSize="10.5" fill="var(--lf-ink)">
                Made the button bigger.
              </text>
            </g>
            <g style={filmTrack("run-done-next")}>
              <text x="95.833" y="84.6" fontSize="10" fill="var(--lf-muted)">
                worked 2m 05s
              </text>
              <text x="24" y="101" fontSize="10.5" fill="var(--lf-ink)">
                Added a welcome email.
              </text>
            </g>
            <path d="M24 109.5H376" stroke="var(--lf-rule)" fill="none" />
            <g style={filmTrack("card-sign-up")}>
              <text
                x="24"
                y="125"
                fontSize="11"
                fill="var(--lf-ink)"
                fontWeight="600"
                textLength="68.3"
              >
                Sign-up page
              </text>
              <text x="96.2605" y="125" fontSize="11" fill="var(--lf-muted)">
                #1
              </text>
            </g>
            <g style={filmTrack("card-welcome-email")}>
              <text
                x="24"
                y="125"
                fontSize="11"
                fill="var(--lf-ink)"
                fontWeight="600"
                textLength="77.0"
              >
                Welcome email
              </text>
              <text x="105.039" y="125" fontSize="11" fill="var(--lf-muted)">
                #2
              </text>
            </g>
            <g style={filmTrack("card-draft-working")}>
              <circle
                cx="28.6"
                cy="135.6"
                r="3.9"
                fill="none"
                stroke="var(--lf-quiet)"
                strokeWidth="1.2"
                strokeDasharray="2 1.7"
              />
              <text
                x="37"
                y="139"
                fontSize="10.5"
                fill="var(--lf-ink)"
              >{`${PLACE.draft} · your Mate is working`}</text>
            </g>
            <CardEmphasis track="draft-ready" width={79.7} color="var(--lf-draft)" />
            <g style={filmTrack("card-draft-ready")}>
              <circle
                cx="28.6"
                cy="135.6"
                r="3.9"
                fill="none"
                stroke="var(--lf-blue)"
                strokeWidth="1.2"
              />
              <path d="M28.6 131.7a3.9 3.9 0 0 0 0 7.8z" fill="var(--lf-blue)" />
              <text
                x="37"
                y="139"
                fontSize="10.5"
                fill="var(--lf-ink)"
              >{`${PLACE.draft} · ready`}</text>
            </g>
            <CardEmphasis track="preview-building" width={121.07} color="var(--lf-preview)" />
            <g style={filmTrack("card-preview-building-1")}>
              <circle
                cx="28.6"
                cy="135.6"
                r="3.9"
                fill="none"
                stroke="var(--lf-quiet)"
                strokeWidth="1.2"
                strokeDasharray="2 1.7"
              />
              <text
                x="37"
                y="139"
                fontSize="10.5"
                fill="var(--lf-ink)"
              >{`${PLACE.preview} · Build 1 of 3`}</text>
            </g>
            <g style={filmTrack("card-preview-building-2")}>
              <circle
                cx="28.6"
                cy="135.6"
                r="3.9"
                fill="none"
                stroke="var(--lf-quiet)"
                strokeWidth="1.2"
                strokeDasharray="2 1.7"
              />
              <text
                x="37"
                y="139"
                fontSize="10.5"
                fill="var(--lf-ink)"
              >{`${PLACE.preview} · Build 2 of 3`}</text>
            </g>
            <g style={filmTrack("card-preview-building-3")}>
              <circle
                cx="28.6"
                cy="135.6"
                r="3.9"
                fill="none"
                stroke="var(--lf-quiet)"
                strokeWidth="1.2"
                strokeDasharray="2 1.7"
              />
              <text
                x="37"
                y="139"
                fontSize="10.5"
                fill="var(--lf-ink)"
              >{`${PLACE.preview} · Build 3 of 3`}</text>
            </g>
            <CardEmphasis track="preview-ready" width={138.395} color="var(--lf-preview)" />
            <g style={filmTrack("card-preview-ready")}>
              <circle
                cx="28.6"
                cy="135.6"
                r="3.9"
                fill="none"
                stroke="var(--lf-blue)"
                strokeWidth="1.2"
              />
              <path d="M28.6 131.7a3.9 3.9 0 0 0 0 7.8z" fill="var(--lf-blue)" />
              <text
                x="37"
                y="139"
                fontSize="10.5"
                fill="var(--lf-ink)"
              >{`${PLACE.preview} · ready to merge`}</text>
            </g>
            <CardEmphasis track="merged" width={116.45} color="var(--lf-quiet)" />
            <g style={filmTrack("card-merged")}>
              <circle
                cx="28.6"
                cy="135.6"
                r="3.9"
                fill="none"
                stroke="var(--lf-blue)"
                strokeWidth="1.2"
              />
              <path d="M28.6 131.7a3.9 3.9 0 0 0 0 7.8z" fill="var(--lf-blue)" />
              <text x="37" y="139" fontSize="10.5" fill="var(--lf-ink)">
                Merged · not live yet
              </text>
            </g>
            <CardEmphasis
              track="production-releasing"
              width={154.04}
              color="var(--lf-production)"
            />
            <g style={filmTrack("card-production-releasing")}>
              <circle
                cx="28.6"
                cy="135.6"
                r="3.9"
                fill="none"
                stroke="var(--lf-muted)"
                strokeWidth="1.2"
              />
              <text
                x="37"
                y="139"
                fontSize="10.5"
                fill="var(--lf-ink)"
              >{`${PLACE.production} · releasing v0.1.0`}</text>
            </g>
            <CardEmphasis track="production-live" width={139.025} color="var(--lf-production)" />
            <g style={filmTrack("card-production-live")}>
              <circle cx="28.6" cy="135.6" r="4.3" fill="var(--success-foreground)" />
              <text
                x="37"
                y="139"
                fontSize="10.5"
                fill="var(--lf-ink)"
              >{`${PLACE.production} · live in v0.1.0`}</text>
            </g>
            <g style={filmTrack("card-note-working")}>
              <rect x="24" y="145.5" width="1.6" height="12" rx="0.8" fill="var(--lf-blue)" />
              <text x="31" y="154" fontSize="9.5" fill="var(--lf-muted)">
                Your Mate is building it. It appears here when there is something to look at.
              </text>
            </g>
            <g style={filmTrack("card-note-draft")}>
              <rect x="24" y="145.5" width="1.6" height="23" rx="0.8" fill="var(--lf-blue)" />
              <text x="31" y="154" fontSize="9.5" fill="var(--lf-muted)">
                It runs in your Mate’s Draft. Review shows what your Mate built, opens it,
              </text>
              <text x="31" y="165" fontSize="9.5" fill="var(--lf-muted)">
                and lets you accept it.
              </text>
            </g>
            <g style={filmTrack("card-note-merged")}>
              <rect x="24" y="145.5" width="1.6" height="12" rx="0.8" fill="var(--lf-blue)" />
              <text x="31" y="154" fontSize="9.5" fill="var(--lf-muted)">
                The next release, v0.1.0, puts #1 live.
              </text>
            </g>
            <g style={filmTrack("card-note-releasing")}>
              <rect x="24" y="145.5" width="1.6" height="12" rx="0.8" fill="var(--lf-blue)" />
              <text x="31" y="154" fontSize="9.5" fill="var(--lf-muted)">
                Production is taking v0.1.0. Nothing for you to do.
              </text>
            </g>
            <g style={filmTrack("card-note-live")}>
              <rect x="24" y="145.5" width="1.6" height="12" rx="0.8" fill="var(--lf-blue)" />
              <text x="31" y="154" fontSize="9.5" fill="var(--lf-muted)">
                Your app runs it for everyone. Ask your Mate below for the next change.
              </text>
            </g>
            <g style={filmTrack("card-review")}>
              <text
                x="322"
                y="128.7"
                fontSize="10"
                fill="var(--lf-link)"
                fontWeight="500"
                textAnchor="end"
              >
                Open ↗
              </text>
              <LandingPress track="review" x={332} y={115} width={46} label={PRESS.review} />
            </g>
            <g style={filmTrack("card-review-release")}>
              <text
                x="284"
                y="128.7"
                fontSize="10"
                fill="var(--lf-link)"
                fontWeight="500"
                textAnchor="end"
              >
                Open ↗
              </text>
              <LandingPress
                track="review-release"
                x={294}
                y={115}
                width={84}
                label={PRESS.reviewRelease}
              />
            </g>
            <g style={filmTrack("card-open-production")}>
              <LandingPress
                track="open-production"
                x={334}
                y={115}
                width={44}
                label="Open ↗"
                quiet
              />
            </g>
          </g>
          <g style={filmTrack("receipt-accepted")}>
            <text x="24" y="184" fontSize="9.5" fill="var(--lf-muted)">
              #1 accepted · You · 10:12
            </text>
          </g>
          <g style={filmTrack("receipt-merge-pending")}>
            <text x="24" y="195" fontSize="9.5" fill="var(--lf-muted)">
              #1 merged · You · 10:14
            </text>
          </g>
          <g style={filmTrack("receipt-merged")}>
            <text x="24" y="184" fontSize="9.5" fill="var(--lf-muted)">
              #1 merged · You · 10:14
            </text>
          </g>
          <g style={filmTrack("receipt-live")}>
            <text x="24" y="195" fontSize="9.5" fill="var(--lf-muted)">
              #1 live in v0.1.0 · 10:52
            </text>
          </g>
        </g>
        <rect
          x="14"
          y="200"
          width="372"
          height="32"
          rx="10"
          fill="var(--card)"
          stroke="var(--lf-edge)"
        />
        <g style={filmTrack("composer-placeholder")}>
          <text x="26" y="220" fontSize="10.5" fill="var(--lf-quiet)">
            {COMPOSER_PLACEHOLDER}
          </text>
        </g>
        <g style={filmTrack("composer-type-first")}>
          <text x="26" y="220" fontSize="10.5" fill="var(--lf-ink)" textLength="170.6">
            Add a page where people can sign up
          </text>
          <g style={filmTrack("typing-mask-1", "100% 50%")}>
            <rect x="25" y="209" width="173.625" height="16" rx="0" fill="var(--card)" />
          </g>
          <g style={filmTrack("typing-caret-1")}>
            <rect x="26.5" y="210.5" width="1.1" height="12.5" rx="0" fill="var(--lf-ink)" />
          </g>
        </g>
        <g style={filmTrack("composer-type-revision")}>
          <text x="26" y="220" fontSize="10.5" fill="var(--lf-ink)" textLength="105.8">
            Make the button bigger
          </text>
          <g style={filmTrack("typing-mask-2", "100% 50%")}>
            <rect x="25" y="209" width="108.84" height="16" rx="0" fill="var(--card)" />
          </g>
          <g style={filmTrack("typing-caret-2")}>
            <rect x="26.5" y="210.5" width="1.1" height="12.5" rx="0" fill="var(--lf-ink)" />
          </g>
        </g>
        <g style={filmTrack("composer-type-next")}>
          <text x="26" y="220" fontSize="10.5" fill="var(--lf-ink)" textLength="121.2">
            Now add a welcome email
          </text>
          <g style={filmTrack("typing-mask-3", "100% 50%")}>
            <rect x="25" y="209" width="124.17" height="16" rx="0" fill="var(--card)" />
          </g>
          <g style={filmTrack("typing-caret-3")}>
            <rect x="26.5" y="210.5" width="1.1" height="12.5" rx="0" fill="var(--lf-ink)" />
          </g>
        </g>
        <circle cx="370" cy="216" r="9" fill="var(--lf-arrow-idle)" />
        <path
          d="M370 220.4v-8.6M366.2 215.4l3.8-3.8 3.8 3.8"
          fill="none"
          stroke="var(--card)"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <g style={filmTrack("composer-send-active")}>
          <circle cx="370" cy="216" r="9" fill="var(--lf-ink)" />
          <path
            d="M370 220.4v-8.6M366.2 215.4l3.8-3.8 3.8 3.8"
            fill="none"
            stroke="var(--card)"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
        <g style={filmTrack("review-sheet")}>
          <g transform="translate(12 0)">
            <rect
              x="166"
              y="6"
              width="228"
              height="228"
              rx="10"
              fill="var(--card)"
              stroke="var(--lf-edge)"
              style={{ filter: "var(--lf-window-shadow)" }}
            />
            <g style={filmTrack("preview-progress", "0 50%")}>
              <rect x="174" y="6.6" width="212" height="3" rx="1.5" fill="var(--lf-preview)" />
            </g>
            <g transform="translate(178,15) scale(0.429)">
              <path
                d="M14 1c7.6 0 12.7 5 12.7 12.9 0 7.6-5.2 13.8-12.7 13.8S1.3 21.5 1.3 13.9C1.3 6 6.4 1 14 1z"
                fill="var(--zerops-mate-tint-sky)"
              />
              <rect x="9" y="10" width="3" height="6" rx="1.5" fill="var(--lf-face-eyes)" />
              <rect x="16.5" y="10" width="3" height="6" rx="1.5" fill="var(--lf-face-eyes)" />
            </g>
            <path
              d="M374.5 17.5l7 7M381.5 17.5l-7 7"
              stroke="var(--lf-muted)"
              strokeWidth="1.2"
              strokeLinecap="round"
              fill="none"
            />
            <text x="178" y="47" fontSize="12.5" fill="var(--lf-ink)" fontWeight="600">
              Sign-up page
            </text>
            <g style={filmTrack("sheet-draft-ready")}>
              <text
                x="178"
                y="61"
                fontSize="9.5"
                fill="var(--lf-muted)"
              >{`Your Mate · #1 · ${PLACE.draft} · ready`}</text>
            </g>
            <g style={filmTrack("sheet-preview-building-1")}>
              <text
                x="178"
                y="61"
                fontSize="9.5"
                fill="var(--lf-muted)"
              >{`Your Mate · #1 · ${PLACE.preview} · Build 1 of 3`}</text>
            </g>
            <g style={filmTrack("sheet-preview-building-2")}>
              <text
                x="178"
                y="61"
                fontSize="9.5"
                fill="var(--lf-muted)"
              >{`Your Mate · #1 · ${PLACE.preview} · Build 2 of 3`}</text>
            </g>
            <g style={filmTrack("sheet-preview-building-3")}>
              <text
                x="178"
                y="61"
                fontSize="9.5"
                fill="var(--lf-muted)"
              >{`Your Mate · #1 · ${PLACE.preview} · Build 3 of 3`}</text>
            </g>
            <g style={filmTrack("sheet-preview-ready")}>
              <text
                x="178"
                y="61"
                fontSize="9.5"
                fill="var(--lf-muted)"
              >{`Your Mate · #1 · ${PLACE.preview} · ready to merge`}</text>
            </g>
            <g style={filmTrack("sheet-merged")}>
              <text x="178" y="61" fontSize="9.5" fill="var(--lf-muted)">
                Your Mate · #1 · Merged · not live yet
              </text>
            </g>
            <rect
              x="178"
              y="68"
              width="44"
              height="18"
              rx="6"
              fill="var(--card)"
              stroke="var(--lf-edge)"
            />
            <text
              x="200"
              y="80.7"
              fontSize="10"
              fill="var(--lf-ink)"
              fontWeight="500"
              textAnchor="middle"
            >
              Open ↗
            </text>
            <path d="M166.6 94.5H393.4M166.6 174.5H393.4" stroke="var(--lf-rule)" fill="none" />
            <text x="178" y="110" fontSize="10" fill="var(--lf-ink)" fontWeight="600">
              Description
            </text>
            <rect x="178" y="117" width="196" height="4" rx="2" fill="var(--lf-skeleton)" />
            <rect x="178" y="125" width="180" height="4" rx="2" fill="var(--lf-skeleton)" />
            <rect x="178" y="133" width="118" height="4" rx="2" fill="var(--lf-skeleton)" />
            <text x="178" y="151" fontSize="10" fill="var(--lf-ink)" fontWeight="500">
              Files
            </text>
            <text x="178" y="165" fontSize="10" fill="var(--lf-ink)" fontWeight="500">
              Checks
            </text>
            <g style={filmTrack("sheet-accept")}>
              <rect x="178" y="179.5" width="1.6" height="23" rx="0.8" fill="var(--lf-blue)" />
              <text x="185" y="188" fontSize="9.5" fill="var(--lf-muted)">
                Builds it on your Mate’s Preview.
              </text>
              <text x="185" y="199" fontSize="9.5" fill="var(--lf-muted)">
                When it passes, it is ready to merge.
              </text>
              <rect
                x="334"
                y="211"
                width="48"
                height="19"
                rx="6"
                fill="var(--lf-ink)"
                style={{ filter: "var(--lf-button-shadow)" }}
              />
              <text
                x="358"
                y="224.2"
                fontSize="10.5"
                fill="var(--card)"
                fontWeight="500"
                textAnchor="middle"
              >
                {PRESS.accept}
              </text>
            </g>
            <g style={filmTrack("sheet-stop")}>
              <rect x="178" y="179.5" width="1.6" height="34" rx="0.8" fill="var(--lf-blue)" />
              <text x="185" y="188" fontSize="9.5" fill="var(--lf-muted)">
                Mate is building it on your Mate’s Preview.
              </text>
              <text x="185" y="199" fontSize="9.5" fill="var(--lf-muted)">
                Nothing for you to do; Merge comes
              </text>
              <text x="185" y="210" fontSize="9.5" fill="var(--lf-muted)">
                when it passes.
              </text>
              <rect
                x="334"
                y="211"
                width="48"
                height="19"
                rx="6"
                fill="var(--card)"
                stroke="var(--lf-edge)"
              />
              <text
                x="358"
                y="224.2"
                fontSize="10.5"
                fill="var(--lf-ink)"
                fontWeight="500"
                textAnchor="middle"
              >
                {PRESS.stop}
              </text>
            </g>
            <g style={filmTrack("sheet-merge")}>
              <rect x="178" y="179.5" width="1.6" height="12" rx="0.8" fill="var(--lf-blue)" />
              <text x="185" y="188" fontSize="9.5" fill="var(--lf-muted)">
                {MERGE_SENTENCE}
              </text>
              <LandingPress
                track="merge"
                x={334}
                y={211}
                width={48}
                height={19}
                label={PRESS.merge}
              />
            </g>
            <g style={filmTrack("sheet-merge-receipt")}>
              <rect x="178" y="179.5" width="1.6" height="12" rx="0.8" fill="var(--lf-blue)" />
              <text x="185" y="188" fontSize="9.5" fill="var(--lf-muted)">
                The next release, v0.1.0, puts #1 live.
              </text>
            </g>
          </g>
        </g>
        <rect
          style={filmTrack("release-scrim")}
          x="0"
          y="0"
          width="400"
          height="240"
          fill="var(--lf-scrim)"
        />
        <g style={filmTrack("release-review")}>
          <rect
            x="72"
            y="44"
            width="256"
            height="152"
            rx="10"
            fill="var(--card)"
            style={{ filter: "var(--lf-window-shadow)" }}
          />
          <text x="88" y="68" fontSize="12.5" fill="var(--lf-ink)" fontWeight="600">
            {PRESS.releaseVersion}
          </text>
          <text
            x="88"
            y="87"
            fontSize="8"
            fill="var(--lf-muted)"
            fontWeight="600"
            letterSpacing=".06em"
          >
            WHAT GOES LIVE
          </text>
          <text x="88" y="101" fontSize="10" fill="var(--lf-muted)">
            #1
          </text>
          <text x="101" y="101" fontSize="10" fill="var(--lf-ink)">
            Sign-up page
          </text>
          <text x="162.1" y="101" fontSize="10" fill="var(--lf-muted)">
            {" "}
            · your Mate
          </text>
          <text
            x="88"
            y="121"
            fontSize="8"
            fill="var(--lf-muted)"
            fontWeight="600"
            letterSpacing=".06em"
          >
            WHERE
          </text>
          <rect x="88" y="127.5" width="1.6" height="23" rx="0.8" fill="var(--lf-blue)" />
          <text x="95" y="136" fontSize="9.5" fill="var(--lf-muted)">
            Tags main as v0.1.0.
          </text>
          <text x="95" y="147" fontSize="9.5" fill="var(--lf-muted)">
            Production redeploys app from it.
          </text>
          <text
            x="226"
            y="179.7"
            fontSize="10.5"
            fill="var(--lf-ink)"
            fontWeight="500"
            textAnchor="end"
          >
            Cancel
          </text>
          <rect
            x="236"
            y="166"
            width="78"
            height="20"
            rx="6"
            fill="var(--lf-ink)"
            style={{ filter: "var(--lf-button-shadow)" }}
          />
          <text
            x="275"
            y="179.7"
            fontSize="10.5"
            fill="var(--card)"
            fontWeight="500"
            textAnchor="middle"
          >
            {PRESS.releaseVersion}
          </text>
        </g>
        <g style={filmTrack("app-tab")}>
          <rect x="0" y="0" width="400" height="240" rx="0" fill="var(--card)" />
          <rect x="0" y="0" width="400" height="24" rx="0" fill="var(--muted)" />
          <circle cx="13" cy="12" r="2.4" fill="var(--lf-dim-mark)" />
          <circle cx="21" cy="12" r="2.4" fill="var(--lf-dim-mark)" />
          <circle cx="29" cy="12" r="2.4" fill="var(--lf-dim-mark)" />
          <rect
            x="44"
            y="5"
            width="190"
            height="14"
            rx="7"
            fill="var(--card)"
            stroke="var(--lf-rule)"
          />
          <path
            d="M53.2 12.2l1.3-1.3a2.2 2.2 0 0 1 3.1 3.1l-1.3 1.3M54.8 15.8l-1.3 1.3a2.2 2.2 0 0 1-3.1-3.1l1.3-1.3M52.6 15.4l2.8-2.8"
            transform="translate(0,-2)"
            fill="none"
            stroke="var(--lf-muted)"
            strokeWidth="1.1"
            strokeLinecap="round"
          />
          <rect x="63" y="10" width="34" height="4" rx="2" fill="var(--lf-dim-mark)" />
          <text x="100" y="15.3" fontSize="9" fill="var(--lf-muted)">
            .zerops.app
          </text>
          <path d="M0 24.5H400M0 46.5H400" stroke="var(--lf-rule)" fill="none" />
          <g transform="translate(10,29.5) scale(0.429)">
            <path
              d="M14 1c7.6 0 12.7 5 12.7 12.9 0 7.6-5.2 13.8-12.7 13.8S1.3 21.5 1.3 13.9C1.3 6 6.4 1 14 1z"
              fill="var(--zerops-mate-tint-sky)"
            />
            <rect x="9" y="10" width="3" height="6" rx="1.5" fill="var(--lf-face-eyes)" />
            <rect x="16.5" y="10" width="3" height="6" rx="1.5" fill="var(--lf-face-eyes)" />
          </g>
          <text x="27" y="39" fontSize="9.5" fill="var(--lf-muted)">
            Your app
          </text>
          <text x="390" y="39" fontSize="9" fill="var(--lf-quiet)" textAnchor="end">
            Open without the bar
          </text>
          <g style={filmTrack("app-draft-tab")}>
            <TabEmphasis place="draft" x={75} width={46.511} />
            <circle cx="78.2" cy="35.6" r="2.2" fill="var(--lf-draft)" />
            <text
              x="84"
              y="39"
              fontSize="9.5"
              fill="var(--lf-ink)"
              fontWeight="600"
              textLength="35.5"
            >{`${PLACE.draft} #1`}</text>
          </g>
          <g style={filmTrack("app-preview-tab")}>
            <TabEmphasis place="preview" x={75} width={61.0745} />
            <circle cx="78.2" cy="35.6" r="2.2" fill="var(--lf-preview)" />
            <text
              x="84"
              y="39"
              fontSize="9.5"
              fill="var(--lf-ink)"
              fontWeight="600"
              textLength="50.1"
            >{`${PLACE.preview} #1`}</text>
          </g>
          <g style={filmTrack("app-production-tab")}>
            <TabEmphasis place="production" x={143.69} width={87.9073} />
            <circle cx="78.2" cy="35.6" r="2.2" fill="var(--lf-preview)" />
            <text
              x="84"
              y="39"
              fontSize="9.5"
              fill="var(--lf-muted)"
              textLength="47.7"
            >{`${PLACE.preview} #1`}</text>
            <circle cx="146.89" cy="35.6" r="2.2" fill="var(--lf-production)" />
            <text
              x="152.69"
              y="39"
              fontSize="9.5"
              fill="var(--lf-ink)"
              fontWeight="600"
              textLength="76.9"
            >{`${PLACE.production} v0.1.0`}</text>
          </g>
          <rect x="16" y="56" width="12" height="12" rx="3" fill="var(--lf-dim-mark)" />
          <rect x="322" y="60" width="18" height="4" rx="2" fill="var(--lf-rule)" />
          <rect x="346" y="60" width="18" height="4" rx="2" fill="var(--lf-rule)" />
          <rect x="370" y="60" width="14" height="4" rx="2" fill="var(--lf-rule)" />
          <rect x="140" y="80" width="120" height="8" rx="4" fill="var(--lf-ink)" />
          <rect x="160" y="95" width="80" height="4" rx="2" fill="var(--lf-dim-mark)" />
          <rect
            x="130"
            y="108"
            width="140"
            height="104"
            rx="8"
            fill="var(--card)"
            stroke="var(--lf-edge)"
          />
          <rect
            x="142"
            y="121"
            width="116"
            height="18"
            rx="4"
            fill="var(--card)"
            stroke="var(--lf-edge)"
          />
          <rect
            x="142"
            y="146"
            width="116"
            height="18"
            rx="4"
            fill="var(--card)"
            stroke="var(--lf-edge)"
          />
          <g style={filmTrack("app-draft-button")}>
            <rect x="142" y="174" width="46" height="20" rx="5" fill="var(--lf-ink)" />
            <rect x="155" y="182.5" width="20" height="3" rx="1.5" fill="var(--card)" />
          </g>
          <g style={filmTrack("app-expanded-button")}>
            <rect x="142" y="174" width="116" height="20" rx="5" fill="var(--lf-ink)" />
            <rect x="188" y="182.5" width="24" height="3" rx="1.5" fill="var(--card)" />
          </g>
          <EmphasisRing
            track="wider-button-ring"
            x={142}
            y={174}
            width={116}
            height={20}
            radius={5}
            color="var(--lf-preview)"
            strokeWidth={1.8}
          />
          <g style={filmTrack("app-draft-field")}>
            <rect
              x="142"
              y="121"
              width="116"
              height="18"
              rx="4"
              fill="none"
              stroke="var(--lf-link)"
              strokeWidth="1.4"
            />
            <g style={filmTrack("app-field-typing", "0 50%")}>
              <rect x="150" y="128.5" width="46" height="3" rx="1.5" fill="var(--lf-quiet)" />
            </g>
          </g>
          <g transform="translate(62,104) scale(1.0)">
            <g style={filmTrack("app-person-1", "center")}>
              <circle r="11.5" fill="var(--card)" stroke="var(--lf-edge)" strokeWidth="1.2" />
              <circle cy="-2.6" r="3.5" fill="var(--lf-quiet)" />
              <path d="M-6.4 7.6c0-3.7 2.9-5.7 6.4-5.7s6.4 2 6.4 5.7z" fill="var(--lf-quiet)" />
            </g>
          </g>
          <g transform="translate(86,150) scale(0.9)">
            <g style={filmTrack("app-person-2", "center")}>
              <circle r="11.5" fill="var(--card)" stroke="var(--lf-edge)" strokeWidth="1.2" />
              <circle cy="-2.6" r="3.5" fill="var(--lf-quiet)" />
              <path d="M-6.4 7.6c0-3.7 2.9-5.7 6.4-5.7s6.4 2 6.4 5.7z" fill="var(--lf-quiet)" />
            </g>
          </g>
          <g transform="translate(54,196) scale(0.95)">
            <g style={filmTrack("app-person-3", "center")}>
              <circle r="11.5" fill="var(--card)" stroke="var(--lf-edge)" strokeWidth="1.2" />
              <circle cy="-2.6" r="3.5" fill="var(--lf-quiet)" />
              <path d="M-6.4 7.6c0-3.7 2.9-5.7 6.4-5.7s6.4 2 6.4 5.7z" fill="var(--lf-quiet)" />
            </g>
          </g>
          <g transform="translate(338,112) scale(1.0)">
            <g style={filmTrack("app-person-4", "center")}>
              <circle r="11.5" fill="var(--card)" stroke="var(--lf-edge)" strokeWidth="1.2" />
              <circle cy="-2.6" r="3.5" fill="var(--lf-quiet)" />
              <path d="M-6.4 7.6c0-3.7 2.9-5.7 6.4-5.7s6.4 2 6.4 5.7z" fill="var(--lf-quiet)" />
            </g>
          </g>
          <g transform="translate(354,166) scale(0.9)">
            <g style={filmTrack("app-person-5", "center")}>
              <circle r="11.5" fill="var(--card)" stroke="var(--lf-edge)" strokeWidth="1.2" />
              <circle cy="-2.6" r="3.5" fill="var(--lf-quiet)" />
              <path d="M-6.4 7.6c0-3.7 2.9-5.7 6.4-5.7s6.4 2 6.4 5.7z" fill="var(--lf-quiet)" />
            </g>
          </g>
          <g transform="translate(330,208) scale(0.92)">
            <g style={filmTrack("app-person-6", "center")}>
              <circle r="11.5" fill="var(--card)" stroke="var(--lf-edge)" strokeWidth="1.2" />
              <circle cy="-2.6" r="3.5" fill="var(--lf-quiet)" />
              <path d="M-6.4 7.6c0-3.7 2.9-5.7 6.4-5.7s6.4 2 6.4 5.7z" fill="var(--lf-quiet)" />
            </g>
          </g>
        </g>
      </g>
      <rect x="0" y="0" width="400" height="240" rx="10" fill="none" stroke="var(--lf-edge)" />
      <circle
        style={filmTrack("pointer-press-1", "center")}
        cx="370"
        cy="216"
        r="7"
        fill="none"
        stroke="var(--lf-ink)"
        strokeWidth="1.6"
      />
      <circle
        style={filmTrack("pointer-press-2", "center")}
        cx="306"
        cy="126"
        r="7"
        fill="none"
        stroke="var(--lf-ink)"
        strokeWidth="1.6"
      />
      <circle
        style={filmTrack("pointer-press-3", "center")}
        cx="204"
        cy="132"
        r="7"
        fill="none"
        stroke="var(--lf-ink)"
        strokeWidth="1.6"
      />
      <circle
        style={filmTrack("pointer-press-4", "center")}
        cx="166"
        cy="185"
        r="7"
        fill="none"
        stroke="var(--lf-ink)"
        strokeWidth="1.6"
      />
      <circle
        style={filmTrack("pointer-press-5", "center")}
        cx="16"
        cy="36"
        r="7"
        fill="none"
        stroke="var(--lf-ink)"
        strokeWidth="1.6"
      />
      <circle
        style={filmTrack("pointer-press-6", "center")}
        cx="370"
        cy="216"
        r="7"
        fill="none"
        stroke="var(--lf-ink)"
        strokeWidth="1.6"
      />
      <circle
        style={filmTrack("pointer-press-7", "center")}
        cx="356"
        cy="126"
        r="7"
        fill="none"
        stroke="var(--lf-ink)"
        strokeWidth="1.6"
      />
      <circle
        style={filmTrack("pointer-press-8", "center")}
        cx="371"
        cy="221"
        r="7"
        fill="none"
        stroke="var(--lf-preview)"
        strokeWidth="1.6"
      />
      <circle
        style={filmTrack("pointer-press-9", "center")}
        cx="213"
        cy="78"
        r="7"
        fill="none"
        stroke="var(--lf-ink)"
        strokeWidth="1.6"
      />
      <circle
        style={filmTrack("pointer-press-10", "center")}
        cx="16"
        cy="36"
        r="7"
        fill="none"
        stroke="var(--lf-ink)"
        strokeWidth="1.6"
      />
      <circle
        style={filmTrack("pointer-press-11", "center")}
        cx="371"
        cy="221"
        r="7"
        fill="none"
        stroke="var(--lf-ink)"
        strokeWidth="1.6"
      />
      <circle
        style={filmTrack("pointer-press-12", "center")}
        cx="390"
        cy="21"
        r="7"
        fill="none"
        stroke="var(--lf-ink)"
        strokeWidth="1.6"
      />
      <circle
        style={filmTrack("pointer-press-13", "center")}
        cx="340"
        cy="126"
        r="7"
        fill="none"
        stroke="var(--lf-ink)"
        strokeWidth="1.6"
      />
      <circle
        style={filmTrack("pointer-press-14", "center")}
        cx="277"
        cy="177"
        r="7"
        fill="none"
        stroke="var(--lf-production)"
        strokeWidth="1.6"
      />
      <circle
        style={filmTrack("pointer-press-15", "center")}
        cx="357"
        cy="126"
        r="7"
        fill="none"
        stroke="var(--lf-ink)"
        strokeWidth="1.6"
      />
      <circle
        style={filmTrack("pointer-press-16", "center")}
        cx="16"
        cy="36"
        r="7"
        fill="none"
        stroke="var(--lf-ink)"
        strokeWidth="1.6"
      />
      <circle
        style={filmTrack("pointer-press-17", "center")}
        cx="370"
        cy="216"
        r="7"
        fill="none"
        stroke="var(--lf-ink)"
        strokeWidth="1.6"
      />
      <g style={filmTrack("pointer-travel")}>
        <g style={filmTrack("pointer-visible")}>
          <path
            transform="scale(1.05)"
            d="M0 0l12.5 9.6-5.8 1 2.9 5.8-2.9 1-2.9-5.8-3.8 3.8z"
            fill="var(--lf-ink)"
            stroke="var(--card)"
            strokeWidth="1.1"
            strokeLinejoin="round"
          />
        </g>
      </g>
    </g>
  );
}

function Opening() {
  return (
    <g style={filmTrack("opening")}>
      <g style={filmTrack("opening-composer", "center")}>
        <rect
          x="20"
          y="96"
          width="118"
          height="48"
          rx="11"
          fill="var(--card)"
          stroke="var(--lf-edge)"
          style={{ filter: "var(--lf-small-shadow)" }}
        />
        <rect x="33" y="110" width="66" height="4" rx="2" fill="var(--lf-quiet)" />
        <circle cx="121" cy="128" r="8" fill="var(--lf-ink)" />
        <path
          d="M121 131.8v-7.4M117.8 127.6l3.2-3.2 3.2 3.2"
          fill="none"
          stroke="var(--card)"
          strokeWidth="1.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>
      <g style={filmTrack("opening-connector", "0 50%")}>
        <rect x="152" y="119.25" width="96" height="1.5" rx="0.75" fill="var(--lf-edge)" />
      </g>
      <g style={filmTrack("opening-place-1", "center")}>
        <circle cx="164" cy="120" r="7" fill="var(--card)" />
        <circle cx="164" cy="120" r="4.6" fill="var(--lf-draft)" />
      </g>
      <g style={filmTrack("opening-place-2", "center")}>
        <circle cx="188" cy="120" r="7" fill="var(--card)" />
        <circle cx="188" cy="120" r="4.6" fill="var(--lf-preview)" />
      </g>
      <g style={filmTrack("opening-place-3", "center")}>
        <circle cx="212" cy="120" r="7" fill="var(--card)" />
        <circle
          cx="212"
          cy="120"
          r="3.9"
          fill="var(--card)"
          stroke="var(--lf-quiet)"
          strokeWidth="1.2"
          strokeDasharray="2 1.7"
        />
      </g>
      <g style={filmTrack("opening-place-4", "center")}>
        <circle cx="236" cy="120" r="7" fill="var(--card)" />
        <circle cx="236" cy="120" r="4.6" fill="var(--lf-production)" />
      </g>
      <g style={filmTrack("opening-app", "center")}>
        <rect
          x="262"
          y="80"
          width="118"
          height="80"
          rx="9"
          fill="var(--card)"
          stroke="var(--lf-edge)"
          style={{ filter: "var(--lf-small-shadow)" }}
        />
        <path d="M262.6 95.5H379.4" stroke="var(--lf-rule)" fill="none" />
        <circle cx="271" cy="88" r="1.9" fill="var(--lf-dim-mark)" />
        <circle cx="277.5" cy="88" r="1.9" fill="var(--lf-dim-mark)" />
        <circle cx="284" cy="88" r="1.9" fill="var(--lf-dim-mark)" />
        <circle
          style={filmTrack("opening-live-pulse", "center")}
          cx="370"
          cy="88"
          r="3.2"
          fill="none"
          stroke="var(--lf-production)"
          strokeWidth="1.4"
        />
        <circle cx="370" cy="88" r="3.2" fill="var(--lf-production)" />
        <rect x="297" y="105" width="48" height="5" rx="2.5" fill="var(--lf-ink)" />
        <rect
          x="291"
          y="117"
          width="60"
          height="34"
          rx="5"
          fill="var(--card)"
          stroke="var(--lf-edge)"
        />
        <rect
          x="298"
          y="123"
          width="46"
          height="7"
          rx="2"
          fill="var(--card)"
          stroke="var(--lf-edge)"
        />
        <rect x="298" y="136" width="46" height="8" rx="2.5" fill="var(--lf-ink)" />
      </g>
      <g transform="translate(286,180) scale(0.8)">
        <g style={filmTrack("opening-person-1", "center")}>
          <circle r="11.5" fill="var(--card)" stroke="var(--lf-edge)" strokeWidth="1.2" />
          <circle cy="-2.6" r="3.5" fill="var(--lf-quiet)" />
          <path d="M-6.4 7.6c0-3.7 2.9-5.7 6.4-5.7s6.4 2 6.4 5.7z" fill="var(--lf-quiet)" />
        </g>
      </g>
      <g transform="translate(321,180) scale(0.8)">
        <g style={filmTrack("opening-person-2", "center")}>
          <circle r="11.5" fill="var(--card)" stroke="var(--lf-edge)" strokeWidth="1.2" />
          <circle cy="-2.6" r="3.5" fill="var(--lf-quiet)" />
          <path d="M-6.4 7.6c0-3.7 2.9-5.7 6.4-5.7s6.4 2 6.4 5.7z" fill="var(--lf-quiet)" />
        </g>
      </g>
      <g transform="translate(356,180) scale(0.8)">
        <g style={filmTrack("opening-person-3", "center")}>
          <circle r="11.5" fill="var(--card)" stroke="var(--lf-edge)" strokeWidth="1.2" />
          <circle cy="-2.6" r="3.5" fill="var(--lf-quiet)" />
          <path d="M-6.4 7.6c0-3.7 2.9-5.7 6.4-5.7s6.4 2 6.4 5.7z" fill="var(--lf-quiet)" />
        </g>
      </g>
    </g>
  );
}

function PathMap() {
  return (
    <g style={filmTrack("path-map", "200px 240px", "view-box")}>
      <g style={filmTrack("map-place-1")}>
        <rect
          x="6"
          y="52"
          width="88"
          height="76"
          rx="12"
          fill="var(--lf-draft-surface)"
          stroke="var(--lf-draft-edge)"
          strokeWidth="1.4"
        />
        <circle cx="20" cy="69" r="4.2" fill="var(--lf-draft)" />
        <text x="29" y="73" fontSize="11.5" fill="var(--lf-ink)" fontWeight="600">
          {PLACE.draft}
        </text>
        <rect
          x="32"
          y="88"
          width="36"
          height="26"
          rx="6"
          fill="none"
          stroke="var(--lf-draft-edge)"
          strokeDasharray="2.5 2.5"
        />
      </g>
      <g style={filmTrack("map-caption-1")}>
        <text x="50" y="145" fontSize="10" fill="var(--lf-muted)" textAnchor="middle">
          your Mate works
        </text>
      </g>
      <g style={filmTrack("map-place-2")}>
        <rect
          x="106"
          y="52"
          width="88"
          height="76"
          rx="12"
          fill="var(--lf-preview-surface)"
          stroke="var(--lf-preview-edge)"
          strokeWidth="1.4"
        />
        <circle cx="120" cy="69" r="4.2" fill="var(--lf-preview)" />
        <text x="129" y="73" fontSize="11.5" fill="var(--lf-ink)" fontWeight="600">
          {PLACE.preview}
        </text>
        <rect
          x="132"
          y="88"
          width="36"
          height="26"
          rx="6"
          fill="none"
          stroke="var(--lf-preview-edge)"
          strokeDasharray="2.5 2.5"
        />
      </g>
      <g style={filmTrack("map-caption-2")}>
        <text x="150" y="145" fontSize="10" fill="var(--lf-muted)" textAnchor="middle">
          what you accepted
        </text>
      </g>
      <g style={filmTrack("map-place-3")}>
        <rect
          x="206"
          y="52"
          width="88"
          height="76"
          rx="12"
          fill="var(--card)"
          stroke="var(--lf-dim-mark)"
          strokeWidth="1.2"
          strokeDasharray="3 3"
        />
        <circle
          cx="220"
          cy="69"
          r="3.6"
          fill="none"
          stroke="var(--lf-quiet)"
          strokeWidth="1.2"
          strokeDasharray="2 1.7"
        />
        <text x="229" y="73" fontSize="11.5" fill="var(--lf-muted)" fontWeight="600">
          {PLACE.stage}
        </text>
        <rect
          x="232"
          y="88"
          width="36"
          height="26"
          rx="6"
          fill="none"
          stroke="var(--lf-dim-mark)"
          strokeDasharray="2.5 2.5"
        />
      </g>
      <g style={filmTrack("map-caption-3")}>
        <text x="250" y="145" fontSize="10" fill="var(--lf-muted)" textAnchor="middle">
          all together
        </text>
      </g>
      <g style={filmTrack("map-place-4")}>
        <rect
          x="306"
          y="52"
          width="88"
          height="76"
          rx="12"
          fill="var(--lf-production-surface)"
          stroke="var(--lf-production-edge)"
          strokeWidth="1.4"
        />
        <circle
          style={filmTrack("map-live-pulse", "center")}
          cx="320"
          cy="69"
          r="4.2"
          fill="none"
          stroke="var(--lf-production)"
          strokeWidth="1.4"
        />
        <circle cx="320" cy="69" r="4.2" fill="var(--lf-production)" />
        <text x="329" y="73" fontSize="11.5" fill="var(--lf-ink)" fontWeight="600">
          {PLACE.production}
        </text>
        <rect
          x="332"
          y="88"
          width="36"
          height="26"
          rx="6"
          fill="none"
          stroke="var(--lf-production-edge)"
          strokeDasharray="2.5 2.5"
        />
      </g>
      <g style={filmTrack("map-caption-4")}>
        <text x="350" y="145" fontSize="10" fill="var(--lf-muted)" textAnchor="middle">
          your users see it
        </text>
      </g>
      <g style={filmTrack("map-stage-optional")}>
        <text x="250" y="43" fontSize="10" fill="var(--lf-muted)" textAnchor="middle">
          optional
        </text>
      </g>
      <g style={filmTrack("map-connector-1")}>
        <path
          d="M97 92l6 6-6 6"
          fill="none"
          stroke="var(--lf-quiet)"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path d="M100 110V158" stroke="var(--lf-edge)" strokeDasharray="2 3" fill="none" />
      </g>
      <g style={filmTrack("map-press-1", "center")}>
        <rect
          x="69"
          y="160"
          width="62"
          height="24"
          rx="6"
          fill="var(--lf-ink)"
          style={{ filter: "var(--lf-button-shadow)" }}
        />
        <text
          x="100"
          y="175.7"
          fontSize="11"
          fill="var(--card)"
          fontWeight="500"
          textAnchor="middle"
        >
          {PRESS.accept}
        </text>
      </g>
      <g style={filmTrack("map-connector-2")}>
        <path
          d="M197 92l6 6-6 6"
          fill="none"
          stroke="var(--lf-quiet)"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path d="M200 110V158" stroke="var(--lf-edge)" strokeDasharray="2 3" fill="none" />
      </g>
      <g style={filmTrack("map-press-2", "center")}>
        <rect
          x="169"
          y="160"
          width="62"
          height="24"
          rx="6"
          fill="var(--lf-ink)"
          style={{ filter: "var(--lf-button-shadow)" }}
        />
        <text
          x="200"
          y="175.7"
          fontSize="11"
          fill="var(--card)"
          fontWeight="500"
          textAnchor="middle"
        >
          {PRESS.merge}
        </text>
      </g>
      <g style={filmTrack("map-connector-3")}>
        <path
          d="M297 92l6 6-6 6"
          fill="none"
          stroke="var(--lf-quiet)"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path d="M300 110V158" stroke="var(--lf-edge)" strokeDasharray="2 3" fill="none" />
      </g>
      <g style={filmTrack("map-press-3", "center")}>
        <rect
          x="269"
          y="160"
          width="62"
          height="24"
          rx="6"
          fill="var(--lf-ink)"
          style={{ filter: "var(--lf-button-shadow)" }}
        />
        <text
          x="300"
          y="175.7"
          fontSize="11"
          fill="var(--card)"
          fontWeight="500"
          textAnchor="middle"
        >
          {PRESS.release}
        </text>
      </g>
      <g style={filmTrack("map-change-travels")}>
        <g style={filmTrack("map-change-arrives", "center")}>
          <rect
            x="32"
            y="88"
            width="36"
            height="26"
            rx="6"
            fill="var(--card)"
            style={{ filter: "var(--lf-small-shadow)" }}
          />
          <text x="39" y="99.5" fontSize="9" fill="var(--lf-muted)" fontWeight="600">
            #1
          </text>
          <rect x="39" y="104.5" width="22" height="3" rx="1.5" fill="var(--lf-edge)" />
          <g style={filmTrack("map-change-outline-1")}>
            <rect
              x="32"
              y="88"
              width="36"
              height="26"
              rx="6"
              fill="none"
              stroke="var(--lf-draft)"
              strokeWidth="1.5"
            />
          </g>
          <g style={filmTrack("map-change-outline-2")}>
            <rect
              x="32"
              y="88"
              width="36"
              height="26"
              rx="6"
              fill="none"
              stroke="var(--lf-preview)"
              strokeWidth="1.5"
            />
          </g>
          <g style={filmTrack("map-change-outline-4")}>
            <rect
              x="32"
              y="88"
              width="36"
              height="26"
              rx="6"
              fill="none"
              stroke="var(--lf-production)"
              strokeWidth="1.5"
            />
          </g>
        </g>
      </g>
    </g>
  );
}
