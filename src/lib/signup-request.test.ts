import { describe, expect, it } from "vitest";

import { readSignupCredentials } from "./signup-request";

describe(readSignupCredentials, () => {
  it("reads the invite token from the x-invite-token header", () => {
    const headers = new Headers({ "x-invite-token": "abc" });
    expect(readSignupCredentials({ headers }, "A@x.com")).toStrictEqual({
      email: "A@x.com",
      inviteToken: "abc",
      setupToken: null,
    });
  });

  it("falls back to the wk_invite cookie (OAuth callback path)", () => {
    const headers = new Headers({ cookie: "a=1; wk_invite=tok123; b=2" });
    expect(readSignupCredentials({ headers }, "a@x.com").inviteToken).toBe(
      "tok123"
    );
  });

  it("reads the setup token header and tolerates a missing context", () => {
    const headers = new Headers({ "x-setup-token": "s" });
    expect(readSignupCredentials({ headers }, "a@x.com").setupToken).toBe("s");
    expect(readSignupCredentials(null, "a@x.com")).toStrictEqual({
      email: "a@x.com",
      inviteToken: null,
      setupToken: null,
    });
  });

  it("falls back to the wk_setup cookie (OAuth owner sign-up)", () => {
    const headers = new Headers({ cookie: "wk_setup=secret%20value" });
    expect(readSignupCredentials({ headers }, "a@x.com").setupToken).toBe(
      "secret value"
    );
  });
});
