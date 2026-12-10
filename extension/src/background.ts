/// <reference types="chrome" />
import { CLIENT_ID } from "./api";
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

chrome.runtime.onMessage.addListener(
  async (message: { server?: string; type: string }) => {
    if (message.type === "sign-in" && message.server) {
      await signIn(message.server);
    }
    if (message.type === "clear-clipboard-later") {
      await chrome.alarms.create(CLEAR_ALARM, {
        delayInMinutes: CLIPBOARD_SECONDS / 60,
      });
    }
  }
);

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === CLEAR_ALARM) {
    await clearClipboard();
  }
});
