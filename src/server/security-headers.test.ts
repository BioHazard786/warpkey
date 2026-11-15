import { describe, expect, it } from "vitest";

import {
  applySecurityHeaders,
  buildCsp,
  generateNonce,
  NONCE_HEADER,
  withSecurityHeaders,
} from "./security-headers";

const directive = (csp: string, name: string) =>
  csp
    .split(";")
    .map((d) => d.trim())
    .find((d) => d.startsWith(`${name} `) || d === name);

describe(buildCsp, () => {
  const csp = buildCsp("abc123", false);

  it("allows profile photos from Google and GitHub only", () => {
    expect(directive(csp, "img-src")).toBe(
      "img-src 'self' data: https://lh3.googleusercontent.com https://avatars.githubusercontent.com"
    );
  });

  it("only allows scripts from self or carrying this request's nonce", () => {
    expect(directive(csp, "script-src")).toBe(
      "script-src 'self' 'nonce-abc123'"
    );
  });

  it("locks down everything that can load or embed content", () => {
    expect(directive(csp, "default-src")).toBe("default-src 'self'");
    expect(directive(csp, "object-src")).toBe("object-src 'none'");
    expect(directive(csp, "base-uri")).toBe("base-uri 'self'");
    expect(directive(csp, "form-action")).toBe("form-action 'self'");
  });

  it("blocks framing and limits network connections", () => {
    expect(directive(csp, "frame-ancestors")).toBe("frame-ancestors 'none'");
    expect(directive(csp, "connect-src")).toBe("connect-src 'self'");
  });

  it("upgrades insecure requests in production only", () => {
    expect(csp).toContain("upgrade-insecure-requests");
    expect(buildCsp("n", true)).not.toContain("upgrade-insecure-requests");
  });

  it("relaxes script and connect rules for the Vite dev server", () => {
    const dev = buildCsp("n", true);
    expect(directive(dev, "script-src")).toContain("'unsafe-inline'");
    expect(directive(dev, "connect-src")).toContain("ws:");
  });

  it("never allows inline or eval scripts in production", () => {
    expect(directive(csp, "script-src")).not.toContain("unsafe");
  });
});

describe(generateNonce, () => {
  it("returns a fresh base64 value each call", () => {
    const [a, b] = [generateNonce(), generateNonce()];
    expect(a).not.toBe(b);
    expect(a).toMatch(/^[A-Za-z0-9+/]{22}==$/u);
  });
});

describe(applySecurityHeaders, () => {
  it("adds the headers and keeps status and body", async () => {
    const res = applySecurityHeaders(
      new Response("hi", { headers: { "x-keep": "1" }, status: 201 }),
      "nn",
      false
    );
    expect(res.status).toBe(201);
    await expect(res.text()).resolves.toBe("hi");
    expect(res.headers.get("x-keep")).toBe("1");
  });

  it("sets the full header set", () => {
    const res = applySecurityHeaders(new Response("hi"), "nn", false);
    expect(res.headers.get("Content-Security-Policy")).toContain("'nonce-nn'");
    expect(res.headers.get("Referrer-Policy")).toBe("no-referrer");
    expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(res.headers.get("X-Frame-Options")).toBe("DENY");
  });

  it("works on responses with immutable headers", () => {
    const res = applySecurityHeaders(
      Response.redirect("http://x.test/"),
      "n",
      false
    );
    expect(res.status).toBe(302);
    expect(res.headers.get("Content-Security-Policy")).toBeTruthy();
  });
});

const run = (request: Request) => {
  let seen: string | null = null;
  const handle = (r: Request) => {
    seen = r.headers.get(NONCE_HEADER);
    return Promise.resolve(new Response("ok"));
  };
  return withSecurityHeaders(handle, request, false).then((response) => ({
    response,
    seen,
  }));
};

describe(withSecurityHeaders, () => {
  it("gives the app and the CSP header the same nonce", async () => {
    const { response, seen } = await run(new Request("http://x.test/"));
    expect(seen).toBeTruthy();
    expect(response.headers.get("Content-Security-Policy")).toContain(
      `'nonce-${seen}'`
    );
  });

  it("ignores a nonce sent by the client", async () => {
    const { seen } = await run(
      new Request("http://x.test/", { headers: { [NONCE_HEADER]: "evil" } })
    );
    expect(seen).not.toBe("evil");
  });

  it("uses a new nonce for every request", async () => {
    const [a, b] = await Promise.all([
      run(new Request("http://x.test/")),
      run(new Request("http://x.test/")),
    ]);
    expect(a.seen).not.toBe(b.seen);
  });

  it("passes a POST body through to the handler", async () => {
    let body = "";
    await withSecurityHeaders(
      async (r) => {
        body = await r.text();
        return new Response("ok");
      },
      new Request("http://x.test/", { body: "payload", method: "POST" }),
      false
    );
    expect(body).toBe("payload");
  });
});
