/** The host a saved address points at, without "www.". Null if it isn't a web address. */
export const hostOf = (address: string | null | undefined): string | null => {
  const text = address?.trim();
  if (!text) {
    return null;
  }
  try {
    const url = new URL(text.includes("://") ? text : `https://${text}`);
    if (url.protocol !== "https:" && url.protocol !== "http:") {
      return null;
    }
    return url.hostname.replace(/^www\./u, "") || null;
  } catch {
    return null;
  }
};

/** Passwords travel to this address, so it must be https, or this very machine. */
export const isSafeServer = ({ hostname, protocol }: URL): boolean =>
  protocol === "https:" ||
  (protocol === "http:" && ["127.0.0.1", "localhost"].includes(hostname));

/**
 * Whether a page may be filled with a credential saved for `saved`: the same
 * host, or a subdomain of it, so a look-alike domain never matches. A plain
 * http page only matches a login saved with http:// spelled out, so a
 * downgraded connection never receives a password meant for https.
 * shortcut: no public suffix list, so a login saved for app.example.com won't
 * offer itself on example.com; add one if people ask for that.
 */
export const siteMatches = (
  pageUrl: string | undefined,
  saved: string | null | undefined
): boolean => {
  const page = hostOf(pageUrl);
  const host = hostOf(saved);
  const downgraded =
    pageUrl?.startsWith("http://") && !saved?.trim().startsWith("http://");
  return (
    !downgraded &&
    page !== null &&
    host !== null &&
    (page === host || page.endsWith(`.${host}`))
  );
};
