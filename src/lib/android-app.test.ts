import { describe, expect, it } from "vitest";

import {
  apkKeyHashOrigin,
  assetLinks,
  parseCertFingerprints,
} from "./android-app";

const CERT =
  "00:11:22:33:44:55:66:77:88:99:AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99:AA:BB:CC:DD:EE:FF";

describe("android app identity", () => {
  it("reads the fingerprints keytool prints, in any case, skipping junk", () => {
    expect(
      parseCertFingerprints(` ${CERT.toLowerCase()}, nonsense ,AA:BB,${CERT}`)
    ).toStrictEqual([CERT, CERT]);
    expect(parseCertFingerprints("")).toStrictEqual([]);
    expect(parseCertFingerprints()).toStrictEqual([]);
  });

  it("derives the origin Android signs passkey requests with", () => {
    expect(apkKeyHashOrigin(CERT)).toBe(
      "android:apk-key-hash:ABEiM0RVZneImaq7zN3u_wARIjNEVWZ3iJmqu8zd7v8"
    );
  });

  it("vouches for the app only when a certificate is configured", () => {
    expect(assetLinks([])).toStrictEqual([]);
    expect(assetLinks([CERT])).toStrictEqual([
      {
        relation: [
          "delegate_permission/common.handle_all_urls",
          "delegate_permission/common.get_login_creds",
        ],
        target: {
          namespace: "android_app",
          package_name: "com.biohazard786.warpkey",
          sha256_cert_fingerprints: [CERT],
        },
      },
    ]);
  });
});
