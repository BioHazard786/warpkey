/// <reference types="chrome" />
/**
 * The Warpkey icon inside login fields. Registered on every page only after
 * someone turns it on in the popup. It asks the background for the logins
 * saved for this frame's site and shows the icon only when there are some;
 * nothing secret reaches the page until a real click picks one.
 */
import { pageLogin } from "./page";

interface Match {
  id: string;
  projectName: string;
  title: string;
  username: string | null;
}

interface Filled {
  code?: string;
  error?: string;
  host?: string | null;
  password?: string;
  username?: string;
}

const ICON = 22;
const TEXT_TYPES = new Set(["", "email", "password", "tel", "text"]);

const KEY_GLYPH =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='white' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M16.555 3.843l3.602 3.602a2.877 2.877 0 0 1 0 4.069l-2.643 2.643a2.877 2.877 0 0 1 -4.069 0l-.301 -.301l-6.558 6.558a2 2 0 0 1 -1.239 .578l-.175 .008h-1.172a1 1 0 0 1 -.993 -.883l-.007 -.117v-1.172a2 2 0 0 1 .467 -1.284l.119 -.13l.414 -.414h2v-2h2v-2l2.144 -2.144l-.301 -.301a2.877 2.877 0 0 1 0 -4.069l2.643 -2.643a2.877 2.877 0 0 1 4.069 0z'/%3E%3Cpath d='M15 9h.01'/%3E%3C/svg%3E\")";

const CSS = `
:host { all: initial; color-scheme: light dark; }
* { box-sizing: border-box; }
.icon {
  position: fixed; width: ${ICON}px; height: ${ICON}px; padding: 0;
  border: 0; border-radius: 6px; cursor: pointer;
  background: #171717 ${KEY_GLYPH} center / 13px no-repeat;
  box-shadow: 0 0 0 1px rgb(255 255 255 / 0.18), 0 1px 3px rgb(0 0 0 / 0.25);
}
.icon:hover { background-color: #333; }
.menu {
  position: fixed; width: 280px; max-height: 280px; overflow-y: auto;
  padding: 4px; border-radius: 12px;
  border: 1px solid light-dark(oklch(0.922 0 0), oklch(1 0 0 / 10%));
  background: light-dark(#fff, oklch(0.205 0 0));
  color: light-dark(oklch(0.145 0 0), oklch(0.985 0 0));
  box-shadow: 0 10px 30px rgb(0 0 0 / 0.18);
  font: 13px/1.4 ui-sans-serif, system-ui, sans-serif;
}
.label {
  display: flex; align-items: center; gap: 6px; padding: 6px 8px 4px;
  color: light-dark(oklch(0.556 0 0), oklch(0.708 0 0));
  font: 10px ui-monospace, monospace; letter-spacing: 0.06em; text-transform: uppercase;
}
.label::before { content: ""; width: 6px; height: 6px; border-radius: 50%; background: #10b981; }
.item {
  display: flex; flex-direction: column; width: 100%; padding: 7px 8px;
  border: 0; border-radius: 8px; background: transparent; color: inherit;
  font: inherit; text-align: left; cursor: pointer;
}
.item:hover, .item:focus-visible { background: light-dark(oklch(0.97 0 0), oklch(0.269 0 0)); outline: none; }
.item strong, .item span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.item strong { font-weight: 500; }
.item span { color: light-dark(oklch(0.556 0 0), oklch(0.708 0 0)); font: 11px ui-monospace, monospace; }
.note { margin: 0; padding: 8px; color: light-dark(oklch(0.556 0 0), oklch(0.708 0 0)); }
.note[data-tone="error"] { color: light-dark(oklch(0.577 0.245 27.325), oklch(0.704 0.191 22.216)); }
`;

let matches: Promise<Match[]> | null = null;
/** Asked once per page, the first time a login field gets focus. */
const loadMatches = () => {
  matches ??= chrome.runtime
    .sendMessage({ type: "inline-matches" })
    .then((reply: unknown) => (Array.isArray(reply) ? (reply as Match[]) : []))
    .catch(() => []);
  return matches;
};

const isLoginField = (target: EventTarget | null): target is HTMLInputElement =>
  target instanceof HTMLInputElement &&
  TEXT_TYPES.has(target.type) &&
  !target.disabled &&
  !target.readOnly &&
  (target.type === "password" ||
    /username|email/u.test(target.autocomplete) ||
    document.querySelector("input[type=password]") !== null);

const host = document.createElement("warpkey-field");
// Closed, so the page's scripts can't read which logins are offered.
const root = host.attachShadow({ mode: "closed" });
const style = document.createElement("style");
style.textContent = CSS;
const icon = document.createElement("button");
icon.className = "icon";
icon.type = "button";
icon.title = "Fill from Warpkey";
icon.setAttribute("aria-label", "Fill from Warpkey");
const menu = document.createElement("div");
menu.className = "menu";
root.append(style, icon, menu);

let field: HTMLInputElement | null = null;

const hide = () => {
  field = null;
  host.remove();
};

const place = () => {
  if (!field) {
    return;
  }
  if (!field.isConnected) {
    hide();
    return;
  }
  const rect = field.getBoundingClientRect();
  icon.style.top = `${rect.top + (rect.height - ICON) / 2}px`;
  icon.style.left = `${rect.right - ICON - 6}px`;
  menu.style.top = `${rect.bottom + 4}px`;
  menu.style.left = `${Math.max(4, Math.min(rect.left, innerWidth - 284))}px`;
};

const note = (text: string, tone: "error" | "info" = "info") => {
  const p = document.createElement("p");
  p.className = "note";
  p.dataset.tone = tone;
  p.textContent = text;
  menu.replaceChildren(p);
};

const fill = async (id: string) => {
  note("Filling…");
  const reply = (await chrome.runtime.sendMessage({
    id,
    type: "inline-fill",
  })) as Filled | undefined;
  if (!reply?.password || !reply.host) {
    note(reply?.error ?? "Couldn't fill this login.", "error");
    return;
  }
  pageLogin(reply.host, {
    password: reply.password,
    username: reply.username ?? "",
  });
  if (!reply.code) {
    hide();
    return;
  }
  await navigator.clipboard.writeText(reply.code);
  await chrome.runtime.sendMessage({ type: "clear-clipboard-later" });
  note("Filled. 2FA code copied.");
  setTimeout(hide, 1500);
};

const pick = async (id: string) => {
  try {
    await fill(id);
  } catch (error) {
    note(error instanceof Error ? error.message : String(error), "error");
  }
};

const openMenu = async () => {
  const label = document.createElement("div");
  label.className = "label";
  label.textContent = "Warpkey · this site";
  const found = await loadMatches();
  const items = found.map((m) => {
    const item = document.createElement("button");
    item.className = "item";
    item.type = "button";
    const title = document.createElement("strong");
    title.textContent = m.title;
    const meta = document.createElement("span");
    meta.textContent = [m.username, m.projectName].filter(Boolean).join(" · ");
    item.append(title, meta);
    item.addEventListener("click", (e) => {
      // Only a real click reveals anything; the page can't script one.
      if (e.isTrusted) {
        pick(m.id);
      }
    });
    return item;
  });
  menu.replaceChildren(label, ...items);
  menu.hidden = false;
};

const show = async (input: HTMLInputElement) => {
  const found = await loadMatches();
  if (found.length === 0 || document.activeElement !== input) {
    return;
  }
  // Already on this field: a second focus mustn't close a menu that's open.
  if (field === input) {
    place();
    return;
  }
  field = input;
  menu.hidden = true;
  document.documentElement.append(host);
  place();
};

// Clicking the icon or menu mustn't take focus from the field, or it would close.
root.addEventListener("mousedown", (e) => e.preventDefault());
icon.addEventListener("click", (e) => {
  if (!e.isTrusted) {
    return;
  }
  if (menu.hidden) {
    openMenu();
  } else {
    menu.hidden = true;
  }
});
// Moves to each login field that gets focus, and goes away when focus moves elsewhere.
document.addEventListener(
  "focusin",
  (e) => {
    if (isLoginField(e.target)) {
      show(e.target);
    } else if (e.target !== host) {
      hide();
    }
  },
  true
);
// Closed by a press anywhere else, not on blur: pressing the icon can blur the field first.
document.addEventListener(
  "pointerdown",
  (e) => {
    if (field && e.target !== host && e.target !== field) {
      hide();
    }
  },
  true
);
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && field) {
    menu.hidden = true;
  }
});
addEventListener("scroll", place, { capture: true, passive: true });
addEventListener("resize", place, { passive: true });
