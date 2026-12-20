/// <reference types="chrome" />
import { AVATAR_COLORS } from "../../src/lib/avatar-colors";
import { ALL_SITES, api, getSession, reveal, totpCode } from "./api";
import type { Project, SearchCredential } from "./api";
import { pageLogin } from "./page";
import { hostOf, isSafeServer, siteMatches } from "./site";

const MAX_ROWS = 50;

const app = document.querySelector("#app") as HTMLElement;

const el = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> = {},
  ...children: (Node | string)[]
) => {
  const node: HTMLElementTagNameMap[K] = Object.assign(
    document.createElement(tag),
    props
  );
  (node as HTMLElement).append(...children);
  return node;
};

const status = el("p", { className: "status", role: "status" });

/** Pixel wordmark with the live dot; the open site, if any, on the right. */
const bar = (site?: string | null) =>
  el(
    "header",
    { className: "bar" },
    el(
      "span",
      { className: "wordmark" },
      el("span", { ariaHidden: "true", className: "dot" }),
      "warpkey"
    ),
    el("span", { className: "site" }, site ?? "")
  );

/** Mono caps label over a hairline, with a count on the right. */
const section = (title: string, count: number, body: Node) =>
  el(
    "section",
    { className: "section" },
    el(
      "div",
      { className: "marker" },
      el("span", {}, title),
      el("span", {}, String(count))
    ),
    body
  );

const dashed = (...children: (Node | string)[]) =>
  el("div", { className: "dashed" }, ...children);

/** A project's marble tile: two palette colours picked from its id, like the web app's avatars. */
const tile = (projectId: string) => {
  let hash = 0;
  for (const ch of projectId) {
    hash = (hash * 31 + (ch.codePointAt(0) ?? 0)) % 1_000_003;
  }
  const n = AVATAR_COLORS.length;
  const first = hash % n;
  // Never the same colour twice, so every tile shows a swirl.
  const second = (first + 1 + (Math.floor(hash / n) % (n - 1))) % n;
  const [a, b] = [AVATAR_COLORS[first], AVATAR_COLORS[second]];
  const node = el("span", { ariaHidden: "true", className: "tile" });
  node.style.background = `radial-gradient(circle at 30% 25%, ${b} 0 30%, transparent 62%), radial-gradient(circle at 80% 85%, ${b} 0 18%, transparent 55%), ${a}`;
  return node;
};

const say = (text: string, tone: "error" | "info" = "info") => {
  status.textContent = text;
  status.dataset.tone = tone;
};

const errorText = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/** Runs a click handler, showing any failure instead of dropping it. */
const guarded = (action: () => Promise<void>) => async () => {
  try {
    await action();
  } catch (error) {
    say(errorText(error), "error");
  }
};

const copy = async (text: string, label: string, secret: boolean) => {
  await navigator.clipboard.writeText(text);
  if (secret) {
    await chrome.runtime.sendMessage({ type: "clear-clipboard-later" });
  }
  say(secret ? `${label} copied. Cleared in 30 seconds.` : `${label} copied.`);
};

const activeTab = async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
};

const readPage = async (tabId: number) => {
  const [frame] = await chrome.scripting.executeScript({
    args: [""],
    func: pageLogin,
    target: { tabId },
  });
  return frame?.result;
};

const fill = async (tab: chrome.tabs.Tab, c: SearchCredential) => {
  const host = hostOf(c.url);
  if (!(tab.id && host)) {
    return;
  }
  const secret = await reveal(c.id);
  if (!secret.password) {
    say("This credential has no password saved.", "error");
    return;
  }
  const [frame] = await chrome.scripting.executeScript({
    args: [host, { password: secret.password, username: c.username ?? "" }],
    func: pageLogin,
    target: { tabId: tab.id },
  });
  if (!frame?.result?.filled) {
    say("No login form found on this page.", "error");
    return;
  }
  if (secret.totpSecret) {
    const { code } = await totpCode(c.id);
    await copy(code, "Filled. 2FA code", true);
    return;
  }
  window.close();
};

const row = (tab: chrome.tabs.Tab, c: SearchCredential, matches: boolean) => {
  const actions = el("div", { className: "actions" });
  if (matches) {
    actions.append(
      el(
        "button",
        { className: "primary", onclick: guarded(() => fill(tab, c)) },
        "Fill"
      )
    );
  }
  if (c.username) {
    const { username } = c;
    actions.append(
      el("button", {
        ariaLabel: "Copy username",
        className: "ghost icon user",
        onclick: guarded(() => copy(username, "Username", false)),
        title: "Copy username",
      })
    );
  }
  actions.append(
    el("button", {
      ariaLabel: "Copy password",
      className: "ghost icon key",
      onclick: guarded(async () => {
        const { password } = await reveal(c.id);
        if (!password) {
          throw new Error("This credential has no password saved.");
        }
        await copy(password, "Password", true);
      }),
      title: "Copy password",
    })
  );
  const meta = [c.username, c.projectName].filter(Boolean).join(" · ");
  return el(
    "li",
    { className: "row" },
    tile(c.projectId),
    el(
      "div",
      { className: "info" },
      el("strong", {}, c.title),
      el("span", {}, meta)
    ),
    actions
  );
};

const saveForm = async (tab: chrome.tabs.Tab) => {
  const login = tab.id ? await readPage(tab.id) : undefined;
  if (!login?.password) {
    say("Type the username and password into this page first.", "error");
    return;
  }
  const { password } = login;
  const { projects } = await api<{ projects: Project[] }>("projects");
  const writable = projects.filter(
    (p) =>
      p.archivedAt === null &&
      (p.permission === "editor" || p.permission === "manager")
  );
  if (writable.length === 0) {
    say("You can't add credentials to any project.", "error");
    return;
  }
  const url = new URL(login.url);
  const title = el("input", {
    name: "title",
    required: true,
    value: url.hostname,
  });
  const username = el("input", {
    name: "username",
    value: login.username ?? "",
  });
  const project = el(
    "select",
    { name: "project" },
    ...writable.map((p) => el("option", { value: p.id }, p.name))
  );
  const form = el(
    "form",
    { className: "stack" },
    el("h1", {}, "Save this login"),
    el("p", { className: "lede" }, "The password is taken from the page."),
    el("label", {}, "Title", title),
    el("label", {}, "Username", username),
    el("label", {}, "Project", project),
    el("button", { className: "primary", type: "submit" }, "Save to Warpkey"),
    status,
    el(
      "footer",
      {},
      el(
        "button",
        { className: "ghost", onclick: () => show(), type: "button" },
        "Back"
      )
    )
  );
  const save = guarded(async () => {
    await api(`projects/${project.value}/credentials`, {
      input: {
        secret: { password },
        title: title.value,
        type: "login",
        url: url.origin,
        username: username.value,
      },
    });
    say(`Saved to ${project.selectedOptions[0]?.textContent ?? "Warpkey"}.`);
  });
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    save();
  });
  app.replaceChildren(bar(url.hostname), form);
};

const signOut = async () => {
  const session = await getSession();
  await chrome.storage.local.remove("session");
  if (session) {
    // Best effort: the token stops working on the server too.
    await fetch(`${session.server}/api/auth/sign-out`, {
      credentials: "omit",
      headers: { authorization: `Bearer ${session.token}` },
      method: "POST",
    }).catch(() => null);
  }
};

/** Opt-in, because the field icon needs to run on every site: on exactly while that access is granted. */
const fieldIconSwitch = async () => {
  const box = el("input", {
    checked: await chrome.permissions.contains({ origins: ALL_SITES }),
    type: "checkbox",
  });
  box.addEventListener(
    "change",
    guarded(async () => {
      // Straight from the click: the browser only allows the request then.
      const on = box.checked
        ? await chrome.permissions.request({ origins: ALL_SITES })
        : !(await chrome.permissions.remove({ origins: ALL_SITES }));
      box.checked = on;
      say(on ? "On. Reload open tabs to see it." : "Off.");
    })
  );
  return el(
    "label",
    { className: "switch" },
    box,
    "Show the Warpkey icon in login fields"
  );
};

const vault = async () => {
  const tab = await activeTab();
  const search = el("input", {
    ariaLabel: "Search credentials",
    autofocus: true,
    placeholder: "Search credentials",
    type: "search",
  });
  const results = el("div", { className: "scroll" });
  app.replaceChildren(
    bar(hostOf(tab?.url ?? null)),
    el("label", { className: "search" }, search),
    results,
    await fieldIconSwitch(),
    status,
    el(
      "footer",
      {},
      el("button", { onclick: guarded(() => saveForm(tab)) }, "Save login"),
      el(
        "button",
        { className: "ghost", onclick: guarded(signOut) },
        "Sign out"
      )
    )
  );

  const { credentials } = await api<{ credentials: SearchCredential[] }>(
    "search-index"
  );
  const ranked: { c: SearchCredential; matches: boolean }[] = [];
  for (const c of credentials) {
    if (!c.archived) {
      ranked.push({ c, matches: siteMatches(tab?.url, c.url) });
    }
  }
  // Logins for the open site first.
  ranked.sort((a, b) => Number(b.matches) - Number(a.matches));

  const render = () => {
    const query = search.value.trim().toLowerCase();
    const shown = ranked
      .filter(({ c }) =>
        [c.title, c.username, c.url, c.projectName].some((text) =>
          text?.toLowerCase().includes(query)
        )
      )
      .slice(0, MAX_ROWS);
    const here = shown.filter(({ matches }) => matches);
    const rest = shown.filter(({ matches }) => !matches);
    const group = (title: string, items: typeof shown) =>
      section(
        title,
        items.length,
        el(
          "ul",
          { className: "list" },
          ...items.map(({ c, matches }) => row(tab, c, matches))
        )
      );
    results.replaceChildren(
      ...(here.length > 0 ? [group("This site", here)] : []),
      ...(rest.length > 0
        ? [group(here.length > 0 ? "Everything else" : "Vault", rest)]
        : [])
    );
    if (shown.length === 0) {
      results.replaceChildren(
        dashed(query ? "Nothing matches." : "No credentials yet.")
      );
    }
  };
  search.addEventListener("input", render);
  render();
};

const signInForm = async () => {
  const { lastServer = "" } = await chrome.storage.local.get("lastServer");
  const { pending } = (await chrome.storage.session.get("pending")) as {
    pending?: { error?: string; userCode?: string };
  };
  const address = el("input", {
    name: "server",
    placeholder: "https://vault.example.com",
    required: true,
    type: "url",
    value: String(lastServer),
  });
  const form = el(
    "form",
    { className: "stack" },
    el("h1", {}, "Sign in"),
    el("p", { className: "lede" }, "You approve it in a tab from your vault."),
    el("label", {}, "Warpkey address", address),
    el("button", { className: "primary", type: "submit" }, "Sign in"),
    status
  );
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    let url: URL;
    try {
      url = new URL(address.value);
    } catch {
      say("That isn't a web address.", "error");
      return;
    }
    if (!isSafeServer(url)) {
      say("The address must start with https://.", "error");
      return;
    }
    const { origin } = url;
    // Asked first: the browser only allows it straight after a click.
    const granted = await chrome.permissions.request({
      origins: [`${origin}/*`],
    });
    if (!granted) {
      say("Warpkey needs access to that address to sign in.", "error");
      return;
    }
    await chrome.storage.local.set({ lastServer: origin });
    await chrome.runtime.sendMessage({ server: origin, type: "sign-in" });
  });
  app.replaceChildren(bar(), form);

  if (pending?.error) {
    say(pending.error, "error");
  } else if (pending?.userCode) {
    const code = `${pending.userCode.slice(0, 4)}-${pending.userCode.slice(4)}`;
    form.after(
      dashed(
        el("span", { className: "marker-text" }, "Approve this code"),
        el("span", { className: "code" }, code),
        "in the tab that opened."
      )
    );
  }
};

const show = async () => {
  say("");
  try {
    await ((await getSession()) ? vault() : signInForm());
  } catch (error) {
    say(errorText(error), "error");
  }
};

chrome.storage.onChanged.addListener((changes) => {
  if ("session" in changes || "pending" in changes) {
    show();
  }
});

show();
