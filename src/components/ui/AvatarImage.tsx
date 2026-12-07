"use client";

import { useState } from "react";
import { resolveMediaUrl } from "@/lib/media-url";

export function AvatarImage({
  src,
  alt,
  fallback,
  className = "h-9 w-9 shrink-0 rounded-full border border-slate-200 object-cover",
  fallbackClassName = "flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-[11px] font-bold text-slate-500",
  fallbackStyle,
}: {
  src?: string | null;
  alt: string;
  fallback: string;
  className?: string;
  fallbackClassName?: string;
  fallbackStyle?: React.CSSProperties;
}) {
  const resolvedSrc = resolveMediaUrl(src);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  if (resolvedSrc && failedSrc !== resolvedSrc) {
    return (
      /* eslint-disable-next-line @next/next/no-img-element */
      <img
        src={resolvedSrc}
        alt={alt}
        loading="lazy"
        decoding="async"
        onError={() => setFailedSrc(resolvedSrc)}
        className={className}
      />
    );
  }

  return (
    <span className={fallbackClassName} style={fallbackStyle} aria-label={alt}>
      {fallback}
    </span>
  );
}
