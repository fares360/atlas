/** Keeps `?next=` inside this site, so a login link cannot send people elsewhere. */
export function safeNext(next: string | null | undefined, fallback: string) {
  if (!next || !next.startsWith("/")) return fallback;
  try {
    const url = new URL(next, "http://site.local");
    return url.origin === "http://site.local"
      ? url.pathname + url.search + url.hash
      : fallback;
  } catch {
    return fallback;
  }
}
