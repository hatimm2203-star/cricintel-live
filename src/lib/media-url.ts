const PROXY_ALLOWED_HOSTS = new Set([
  "qrkzabkialivypqaypiz.supabase.co",
  "drive.google.com",
  "drive.usercontent.google.com",
  "lh3.googleusercontent.com",
]);

export function isProxyableMediaHost(hostname: string): boolean {
  return PROXY_ALLOWED_HOSTS.has(hostname.toLowerCase());
}

/**
 * Routes allowlisted external auction media hosts through our CDN-cached
 * same-origin endpoint so ISP DNS/throttling (e.g. supabase.co) and
 * Drive redirect CSP issues never break player photos or team logos.
 */
export function resolveMediaUrl(rawUrl: string | null | undefined): string | null {
  const trimmed = rawUrl?.trim();
  if (!trimmed) return null;

  if (
    trimmed.startsWith("/") ||
    trimmed.startsWith("data:") ||
    trimmed.startsWith("blob:")
  ) {
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return trimmed;
    if (isProxyableMediaHost(parsed.hostname)) {
      return `/api/media/image?url=${encodeURIComponent(trimmed)}`;
    }
    return trimmed;
  } catch {
    return trimmed;
  }
}
