import { describe, expect, it } from "vitest";

import {
  methodLabel,
  normalizeMethod,
  parseLastMethod,
} from "./sign-in-methods";

describe("sign-in methods", () => {
  it("calls email+password 'password' and labels providers for people", () => {
    expect(normalizeMethod("credential")).toBe("password");
    expect(normalizeMethod("google")).toBe("google");
    expect(methodLabel("github")).toBe("GitHub");
    expect(methodLabel("mystery")).toBe("mystery");
  });

  it("only trusts known values from the last-login cookie", () => {
    expect(parseLastMethod("google")).toBe("google");
    expect(parseLastMethod("github")).toBe("github");
    expect(parseLastMethod("email")).toBe("email");
    expect(parseLastMethod("<script>")).toBeNull();
    expect(parseLastMethod(undefined)).toBeNull();
  });

  it("knows passkeys", () => {
    expect(methodLabel("passkey")).toBe("Passkey");
    expect(parseLastMethod("passkey")).toBe("passkey");
  });
});
