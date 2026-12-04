import { describe, expect, it } from "vitest";

import { actionTone } from "@/lib/audit-tone";

describe(actionTone, () => {
  it("marks additions green", () => {
    expect(actionTone("credential.create")).toBe("up");
    expect(actionTone("credential.import")).toBe("up");
    expect(actionTone("access.credential.grant")).toBe("up");
    expect(actionTone("member.invite")).toBe("up");
    expect(actionTone("project.unarchive")).toBe("up");
  });

  it("marks removals red", () => {
    expect(actionTone("credential.delete")).toBe("down");
    expect(actionTone("member.link_revoke")).toBe("down");
    expect(actionTone("member.offboard")).toBe("down");
    expect(actionTone("access.project.remove")).toBe("down");
  });

  it("marks secret reads indigo", () => {
    expect(actionTone("credential.reveal")).toBe("maintenance");
    expect(actionTone("credential.totp")).toBe("maintenance");
    expect(actionTone("share.view")).toBe("maintenance");
  });

  it("marks other changes amber", () => {
    expect(actionTone("credential.update")).toBe("degraded");
    expect(actionTone("member.role_change")).toBe("degraded");
    expect(actionTone("something.new")).toBe("degraded");
  });
});
