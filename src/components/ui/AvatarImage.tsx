"use client";

import { useState } from "react";
import { resolveMediaUrl } from "@/lib/media-url";

function buildThumbnailUrl(proxyUrl: string): string {
  if (proxyUrl.startsWith("/api/media/image")) {
    return `/_next/image?url=${encodeURIComponent(proxyUrl)}&w=128&q=75`;
  }
  return proxyUrl;
}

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
  const thumbSrc = resolvedSrc ? buildThumbnailUrl(resolvedSrc) : null;
  const [failedStage, setFailedStage] = useState<{
    src: string;
    stage: "thumb" | "raw";
  } | null>(null);

  const stageForCurrent =
    failedStage && thumbSrc && failedStage.src === resolvedSrc ? failedStage.stage : null;

  const activeImgSrc =
    !resolvedSrc || stageForCurrent === "raw"
      ? null
      : stageForCurrent === "thumb"
        ? resolvedSrc
        : thumbSrc;

  if (activeImgSrc) {
    return (
      /* eslint-disable-next-line @next/next/no-img-element */
      <img
        src={activeImgSrc}
        alt={alt}
        loading="lazy"
        decoding="async"
        onError={() => {
          if (!resolvedSrc) return;
          if (activeImgSrc === thumbSrc && thumbSrc !== resolvedSrc) {
            setFailedStage({ src: resolvedSrc, stage: "thumb" });
          } else {
            setFailedStage({ src: resolvedSrc, stage: "raw" });
          }
        }}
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
