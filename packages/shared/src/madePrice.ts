/**
 * What a video made on a key costs before it is made, as HQ holds a make to it (mate-hq
 * `spec/media.md`, Makes: `seconds × perSecondUsd`, compared within a millionth). The figure is
 * sent unrounded; only its words round it (`usdWords`).
 */
export const videoPrice = (perSecondUsd: number, seconds: number): number => perSecondUsd * seconds;
