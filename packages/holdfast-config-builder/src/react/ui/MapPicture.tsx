import { useState } from "react";

import { cx } from "./cx";
import { ICONS } from "./Icon";

interface MapPictureProps {
  /** The address of the picture. Without one, or when it can't be loaded, a plain panel is there. */
  image: string | undefined;
  /** Gives it a place and a size, such as `cx("th")`. Most places size every picture in them. */
  className?: string;
}

/** The picture of a map, next to its name. It is only loaded when it comes into view. */
export function MapPicture({ image, className }: MapPictureProps) {
  const [broken, setBroken] = useState<string>();
  if (!image || image === broken) {
    return (
      <svg
        className={cx("pic", className)}
        viewBox="-14 -14 52 52"
        aria-hidden="true"
        focusable="false"
      >
        {ICONS.map}
      </svg>
    );
  }
  // `loading` has to be there before `src`, or Firefox starts at once.
  return (
    <img
      className={cx("pic", className)}
      loading="lazy"
      decoding="async"
      src={image}
      alt=""
      draggable={false}
      onError={() => setBroken(image)}
    />
  );
}
