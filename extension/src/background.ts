/// <reference types="chrome" />
import { ALL_SITES, api, CLIENT_ID, reveal, totpCode } from "./api";
import type { SearchCredential } from "./api";
import { hostOf, siteMatches } from "./site";
import { wipeClipboard } from "./wipe-clipboard";

const CLEAR_ALARM = "clear-clipboard";
const CLIPBOARD_SECONDS = 30;

interface DeviceCode {
  device_code: string;
  expires_in: number;
  interval: number;
  user_code: string;
  verification_uri_complete: string;
}

const post = (url: string, body: object) =>
  fetch(url, {
    body: JSON.stringify(body),
    // The browser's own Warpkey cookies would make the server demand a trusted Origin.
    credentials: "omit",
    headers: { "content-type": "application/json" },
    method: "POST",
  });

const sleep = (ms: number) =>
  // oxlint-disable-next-line promise/avoid-new -- setTimeout has no promise form in a browser
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

const setPending = (pending: object | null) =>
  pending
    ? chrome.storage.session.set({ pending })
    : chrome.storage.session.remove("pending");

/** One poll of the device flow: the token, "wait", or an error to show. */
const redeem = async (server: string, code: DeviceCode) => {
  const response = await post(`${server}/api/auth/device/token`, {
    client_id: CLIENT_ID,
    device_code: code.device_code,
    grant_type: "urn:ietf:params:oauth:grant-type:device_code",
  });
  const body = (await response.json().catch(() => ({}))) as {
    access_token?: string;
    error?: string;
    error_description?: string;
  };
  const token = body.access_token;
  if (response.ok && token) {
    return { token };
  }
  if (body.error === "authorization_pending" || body.error === "slow_down") {
    return { wait: body.error === "slow_down" };
  }
  return { error: body.error_description ?? "The sign-in was refused." };
};

/** Asks every `interval` ms until someone approves the code, refuses it, or it expires. */
const poll = async (
  server: string,
  code: DeviceCode,
  deadline: number,
  interval: number
): Promise<string> => {
  if (Date.now() > deadline) {
    throw new Error("The code expired. Try again.");
  }
  await sleep(interval);
  const result = await redeem(server, code);
  if (result.token) {
    return result.token;
  }
  if (result.error) {
    throw new Error(result.error);
  }
  // Touching storage each round keeps the service worker from being stopped mid-flow.
  await setPending({ checkedAt: Date.now(), server, userCode: code.user_code });
  return poll(server, code, deadline, result.wait ? interval + 5000 : interval);
};

/**
 * The device flow, the same one the Android app uses: show a code, open the
 * approval page in a tab, and poll until someone approves it there.
 * It runs here because the popup closes as soon as that tab takes focus.
 */
const signIn = async (server: string) => {
  try {
    const response = await post(`${server}/api/auth/device/code`, {
      client_id: CLIENT_ID,
    });
    if (!response.ok) {
      throw new Error(`That server answered ${response.status}.`);
    }
    const code = (await response.json()) as DeviceCode;
    await setPending({ server, userCode: code.user_code });
    await chrome.tabs.create({ url: code.verification_uri_complete });
    const token = await poll(
      server,
      code,
      Date.now() + code.expires_in * 1000,
      code.interval * 1000
    );
    await chrome.storage.local.set({ session: { server, token } });
    await setPending(null);
  } catch (error) {
    await setPending({
      error: error instanceof Error ? error.message : String(error),
    });
  }
};

/** Service workers have no clipboard; Chromium lends an offscreen page for it. */
const clearClipboard = async () => {
  if (typeof document !== "undefined") {
    wipeClipboard();
    return;
  }
  if (!(await chrome.offscreen.hasDocument())) {
    await chrome.offscreen.createDocument({
      justification: "Clear a copied password after 30 seconds.",
      reasons: [chrome.offscreen.Reason.CLIPBOARD],
      url: "offscreen.html",
    });
  }
  await chrome.runtime.sendMessage({ type: "wipe-clipboard" });
  await chrome.offscreen.closeDocument();
};

const INLINE_SCRIPT = "inline";
const INDEX_SECONDS = 60;

/** The login-field icon runs on every page exactly while access to every site is granted. */
const syncInline = async () => {
  const [wanted, [registered]] = await Promise.all([
    chrome.permissions.contains({ origins: ALL_SITES }),
    chrome.scripting.getRegisteredContentScripts({ ids: [INLINE_SCRIPT] }),
  ]);
  if (wanted && !registered) {
    await chrome.scripting.registerContentScripts([
      {
        allFrames: true,
        id: INLINE_SCRIPT,
        js: ["inline.js"],
        matches: ALL_SITES,
        runAt: "document_idle",
      },
    ]);
  }
  if (!wanted && registered) {
    await chrome.scripting.unregisterContentScripts({ ids: [INLINE_SCRIPT] });
  }
};

// One at a time, so two quick changes can't both register the script.
let syncing: Promise<unknown> = Promise.resolve();
const queueSync = () => {
  syncing = syncing.then(syncInline).catch(() => null);
};

// Every page with a login field asks, so the vault's list is reused for a minute.
let index: { at: number; credentials: Promise<SearchCredential[]> } | null =
  null;
const searchIndex = () => {
  if (!index || Date.now() - index.at > INDEX_SECONDS * 1000) {
    const credentials = api<{ credentials: SearchCredential[] }>(
      "search-index"
    ).then((r) => r.credentials);
    credentials.catch(() => {
      index = null;
    });
    index = { at: Date.now(), credentials };
  }
  return index.credentials;
};

/** Logins saved for the frame asking; nothing secret, just enough to choose one. */
const matchesFor = async (frameUrl: string | undefined) => {
  const credentials = await searchIndex();
  return credentials.filter((c) => !c.archived && siteMatches(frameUrl, c.url));
};

const inlineMatches = async (frameUrl: string | undefined) => {
  const found = await matchesFor(frameUrl);
  return found.map((c) => ({
    id: c.id,
    projectName: c.projectName,
    title: c.title,
    username: c.username,
  }));
};

/** Reveals a login for the field icon, but only one saved for the frame that asks. */
const inlineFill = async (frameUrl: string | undefined, id: unknown) => {
  const found = await matchesFor(frameUrl);
  const credential = found.find((c) => c.id === id);
  if (!credential) {
    throw new Error("That login isn't saved for this site.");
  }
  const secret = await reveal(credential.id);
  if (!secret.password) {
    throw new Error("This login has no password saved.");
  }
  const totp = secret.totpSecret ? await totpCode(credential.id) : undefined;
  return {
    code: totp?.code,
    host: hostOf(credential.url),
    password: secret.password,
    username: credential.username ?? "",
  };
};

const errorText = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

// One listener that answers through sendResponse: Firefox takes the first
// listener's returned promise as the reply, so an async listener would answer for us.
chrome.runtime.onMessage.addListener(
  (
    message: { id?: unknown; server?: string; type: string },
    sender,
    sendResponse
  ) => {
    const reply = (work: Promise<unknown>) => {
      const answer = async () => {
        try {
          sendResponse(await work);
        } catch (error) {
          sendResponse({ error: errorText(error) });
        }
      };
      answer();
      return true;
    };
    if (message.type === "sign-in" && message.server) {
      signIn(message.server);
    }
    if (message.type === "clear-clipboard-later") {
      chrome.alarms.create(CLEAR_ALARM, {
        delayInMinutes: CLIPBOARD_SECONDS / 60,
      });
    }
    if (message.type === "inline-matches") {
      return reply(inlineMatches(sender.url));
    }
    if (message.type === "inline-fill") {
      return reply(inlineFill(sender.url, message.id));
    }
    return false;
  }
);

chrome.storage.onChanged.addListener((changes) => {
  if ("session" in changes) {
    index = null;
  }
});
chrome.permissions.onAdded.addListener(queueSync);
chrome.permissions.onRemoved.addListener(queueSync);
queueSync();

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === CLEAR_ALARM) {
    await clearClipboard();
  }
});
