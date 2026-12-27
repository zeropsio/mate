/**
 * Pictures encoded off the page's own thread (`pictureEncoder.ts`): pieces of pictures drawn onto
 * one canvas, on a ground where one is given, and the canvas written as WebP. Answers the bytes,
 * or null where the browser cannot write them.
 */
export interface EncodePiece {
  readonly bitmap: ImageBitmap;
  /** The part of the bitmap drawn, in its pixels. */
  readonly from: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  };
  /** Where it is drawn, in the canvas's pixels. */
  readonly to: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  };
}

export interface EncodeAsk {
  readonly id: number;
  readonly width: number;
  readonly height: number;
  /** A CSS colour under the pieces; none for a canvas left clear. */
  readonly ground: string | null;
  readonly pieces: ReadonlyArray<EncodePiece>;
}
export interface EncodeTold {
  readonly id: number;
  readonly picture: Blob | null;
}

const port = globalThis as unknown as {
  addEventListener(type: "message", listener: (event: MessageEvent<EncodeAsk>) => void): void;
  postMessage(message: EncodeTold): void;
};

port.addEventListener("message", (event) => {
  const ask = event.data;
  void (async (): Promise<Blob | null> => {
    try {
      const canvas = new OffscreenCanvas(Math.max(1, ask.width), Math.max(1, ask.height));
      const draw = canvas.getContext("2d");
      if (draw === null) return null;
      if (ask.ground !== null) {
        draw.fillStyle = ask.ground;
        draw.fillRect(0, 0, canvas.width, canvas.height);
      }
      draw.imageSmoothingQuality = "high";
      for (const { bitmap, from, to } of ask.pieces)
        draw.drawImage(
          bitmap,
          from.x,
          from.y,
          from.width,
          from.height,
          to.x,
          to.y,
          to.width,
          to.height,
        );
      return await canvas.convertToBlob({ type: "image/webp", quality: 0.85 });
    } catch {
      return null;
    } finally {
      for (const { bitmap } of ask.pieces) bitmap.close();
    }
  })().then((picture) => port.postMessage({ id: ask.id, picture }));
});
