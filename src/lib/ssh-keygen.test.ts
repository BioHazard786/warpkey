import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { canGenerateSshKey, generateSshKey } from "./ssh-keygen";

const hasSshKeygen = (() => {
  try {
    execFileSync("ssh-keygen", ["-?"], { stdio: "ignore" });
    return true;
  } catch (error) {
    // `-?` prints usage and exits non-zero; only a missing binary is ENOENT.
    return (error as { code?: string }).code !== "ENOENT";
  }
})();

describe(generateSshKey, () => {
  it("writes an OpenSSH private key and a matching authorized_keys line", async () => {
    await expect(canGenerateSshKey()).resolves.toBeTruthy();
    const { privateKey, publicKey } = await generateSshKey("deploy@acme");
    expect(privateKey).toMatch(
      /^-----BEGIN OPENSSH PRIVATE KEY-----\n[\s\S]+\n-----END OPENSSH PRIVATE KEY-----\n$/u
    );
    expect(publicKey).toMatch(
      /^ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAI\S+ deploy@acme$/u
    );
  });

  it.skipIf(!hasSshKeygen)(
    "is accepted by ssh-keygen, which derives the same public key",
    async () => {
      const { privateKey, publicKey } = await generateSshKey("deploy@acme");
      const dir = mkdtempSync(path.join(tmpdir(), "warpkey-ssh-"));
      try {
        const file = path.join(dir, "id");
        writeFileSync(file, privateKey, { mode: 0o600 });
        const derived = execFileSync("ssh-keygen", ["-y", "-f", file], {
          encoding: "utf-8",
        }).trim();
        expect(derived).toBe(publicKey);
      } finally {
        rmSync(dir, { force: true, recursive: true });
      }
    }
  );
});
