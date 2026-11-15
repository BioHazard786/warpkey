declare namespace Cloudflare {
  interface Env {
    /** Optional: if set, the first sign-up must present it (x-setup-token). */
    SETUP_TOKEN?: string;
    GITHUB_CLIENT_ID?: string;
    GITHUB_CLIENT_SECRET?: string;
    GOOGLE_CLIENT_ID?: string;
    GOOGLE_CLIENT_SECRET?: string;
  }
}
