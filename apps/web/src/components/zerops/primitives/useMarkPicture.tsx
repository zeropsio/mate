import { type ReactNode, useState } from "react";

/**
 * The picture a round mark draws over its letters, which stay under it: they show until it is
 * loaded, through Gravatar's transparent answer (`memberPicture`), and where it fails to load. A
 * new address gets its own try. The mark is its containing block and cuts it to its shape.
 */
export function useMarkPicture(picture: string | null | undefined): {
  readonly shown: boolean;
  readonly image: ReactNode;
} {
  const [failed, setFailed] = useState<string | null>(null);
  if (picture === null || picture === undefined || picture === failed)
    return { shown: false, image: null };
  return {
    shown: true,
    image: (
      <img
        alt=""
        className="absolute inset-0 size-full object-cover"
        onError={() => {
          setFailed(picture);
        }}
        src={picture}
      />
    ),
  };
}
