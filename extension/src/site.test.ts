import { describe, expect, it } from "vitest";

import { hostOf, siteMatches } from "./site";

describe(siteMatches, () => {
  it("matches the same site and its subdomains", () => {
    expect(
      siteMatches("https://example.com/login", "example.com")
    ).toBeTruthy();
    expect(
      siteMatches("https://www.example.com/", "https://example.com")
    ).toBeTruthy();
    expect(
      siteMatches("https://app.example.com/", "www.example.com")
    ).toBeTruthy();
  });

  it("refuses look-alikes and non-web pages", () => {
    expect(siteMatches("https://evil-example.com/", "example.com")).toBeFalsy();
    expect(
      siteMatches("https://example.com.evil.io/", "example.com")
    ).toBeFalsy();
    expect(siteMatches("chrome://settings", "settings")).toBeFalsy();
    expect(siteMatches("https://example.com/", null)).toBeFalsy();
  });

  it("refuses an http page unless the login was saved for http", () => {
    expect(siteMatches("http://example.com/", "example.com")).toBeFalsy();
    expect(
      siteMatches("http://example.com/", "https://example.com")
    ).toBeFalsy();
    expect(siteMatches("http://router.lan/", "http://router.lan")).toBeTruthy();
  });

  it("reads bare hosts and ignores what isn't an address", () => {
    expect(hostOf("panel.acme.io:8443/admin")).toBe("panel.acme.io");
    expect(hostOf("ssh://deploy@host")).toBeNull();
    expect(hostOf("  ")).toBeNull();
  });
});
