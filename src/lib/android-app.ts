/** How a server recognises its Android app, for passkeys and "Approve from web". */
const ANDROID_PACKAGE = "com.biohazard786.warpkey";

export const ANDROID_CLIENT_ID = "warpkey-android";

const FINGERPRINT = /^(?:[0-9A-F]{2}:){31}[0-9A-F]{2}$/u;

/**
 * `ANDROID_APP_CERT_SHA256`: the signing certificates of the APKs this server
 * trusts, comma-separated, as `keytool` prints them. Anything else is skipped,
 * so a typo can't take the whole sign-in page down.
 */
export const parseCertFingerprints = (value = ""): string[] =>
  value
    .split(",")
    .map((part) => part.trim().toUpperCase())
    .filter((part) => FINGERPRINT.test(part));

/** The origin Android reports in passkey requests from an app with this certificate. */
export const apkKeyHashOrigin = (fingerprint: string): string => {
  const bytes = fingerprint.split(":").map((hex) => Number.parseInt(hex, 16));
  const base64 = btoa(String.fromCodePoint(...bytes));
  return `android:apk-key-hash:${base64.replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "")}`;
};

/** /.well-known/assetlinks.json: Android checks it before sharing passkeys and passwords. */
export const assetLinks = (fingerprints: string[]) =>
  fingerprints.length === 0
    ? []
    : [
        {
          relation: [
            "delegate_permission/common.handle_all_urls",
            "delegate_permission/common.get_login_creds",
          ],
          target: {
            namespace: "android_app",
            package_name: ANDROID_PACKAGE,
            sha256_cert_fingerprints: fingerprints,
          },
        },
      ];
