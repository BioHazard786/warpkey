declare namespace Cloudflare {
  interface Env {
    /** Optional: if set, the first sign-up must present it (x-setup-token). */
    SETUP_TOKEN?: string;
    /** Optional: SHA-256 signing certificates of the Android app, comma-separated. */
    ANDROID_APP_CERT_SHA256?: string;
    GITHUB_CLIENT_ID?: string;
    GITHUB_CLIENT_SECRET?: string;
    GOOGLE_CLIENT_ID?: string;
    GOOGLE_CLIENT_SECRET?: string;
  }
}
