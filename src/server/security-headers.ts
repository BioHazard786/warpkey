/** Request header carrying the per-request CSP nonce from the Worker entry to the router. */
export const NONCE_HEADER = "x-csp-nonce";

const NONCE_BYTES = 16;

export const generateNonce = (): string =>
  btoa(
    String.fromCodePoint(...crypto.getRandomValues(new Uint8Array(NONCE_BYTES)))
  );

/**
 * shortcut: style-src keeps 'unsafe-inline' because React and Base UI emit
 * inline style attributes/elements; upgrade to nonces if that ever changes.
 */
export const buildCsp = (nonce: string, dev: boolean): string =>
  [
    "default-src 'self'",
    dev
      ? "script-src 'self' 'unsafe-inline' 'unsafe-eval'"
      : `script-src 'self' 'nonce-${nonce}'`,
    "style-src 'self' 'unsafe-inline'",
    // Google and GitHub profile photos.
    "img-src 'self' data: https://lh3.googleusercontent.com https://avatars.githubusercontent.com",
    "font-src 'self'",
    dev ? "connect-src 'self' ws: wss:" : "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(dev ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");

export const applySecurityHeaders = (
  response: Response,
  nonce: string,
  dev: boolean
): Response => {
  // Copy so redirects and other immutable-header responses can be modified.
  const secured = new Response(response.body, response);
  secured.headers.set("Content-Security-Policy", buildCsp(nonce, dev));
  secured.headers.set("Referrer-Policy", "no-referrer");
  secured.headers.set("X-Content-Type-Options", "nosniff");
  secured.headers.set("X-Frame-Options", "DENY");
  return secured;
};

/**
 * Runs the app handler with a fresh nonce on the request (read by the router)
 * and the matching CSP on the response. Any nonce the client sent is replaced.
 */
export const withSecurityHeaders = async (
  handle: (request: Request) => Promise<Response>,
  request: Request,
  dev: boolean
): Promise<Response> => {
  const nonce = generateNonce();
  const headers = new Headers(request.headers);
  headers.set(NONCE_HEADER, nonce);
  const response = await handle(new Request(request, { headers }));
  return applySecurityHeaders(response, nonce, dev);
};
