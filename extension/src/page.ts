export interface PageLogin {
  filled: number;
  password?: string;
  url: string;
  username?: string;
}

/**
 * Runs inside the page through scripting.executeScript, so it must stay
 * self-contained: no imports and nothing from outside the function.
 * With `fill` it types the login into the form, but only if the page is still
 * on `host`; without it, it reads what someone typed so it can be saved.
 * Field detection follows the Android app's LoginForm heuristics.
 */
export const pageLogin = (
  host: string,
  fill?: { password: string; username: string }
): PageLogin => {
  const empty = { filled: 0, url: location.href };
  const page = location.hostname.replace(/^www\./u, "");
  if (fill && page !== host && !page.endsWith(`.${host}`)) {
    return empty;
  }

  // oxlint-disable-next-line unicorn/consistent-function-scoping -- injected alone, so it can't live outside
  const kindOf = (input: HTMLInputElement) => {
    // The autocomplete hint and the input type both name the field outright.
    const declared = `${input.autocomplete} ${input.type}`.toLowerCase();
    if (declared.includes("password")) {
      return "password";
    }
    if (declared.includes("username") || declared.includes("email")) {
      return "username";
    }
    const words =
      `${input.name} ${input.id} ${input.placeholder} ${input.ariaLabel}`.toLowerCase();
    if (words.includes("pass")) {
      return "password";
    }
    return ["user", "email", "login"].some((w) => words.includes(w))
      ? "username"
      : null;
  };

  const textTypes = new Set(["", "email", "password", "tel", "text"]);
  const fields: { input: HTMLInputElement; kind: string | null }[] = [];
  for (const input of document.querySelectorAll("input")) {
    if (
      textTypes.has(input.type) &&
      !input.disabled &&
      !input.readOnly &&
      input.getClientRects().length > 0
    ) {
      fields.push({ input, kind: kindOf(input) });
    }
  }

  const passwords = fields.filter((f) => f.kind === "password");
  let usernames = fields.filter((f) => f.kind === "username");
  // A form that names no username field gets the unnamed field before the first password.
  if (usernames.length === 0 && passwords.length > 0) {
    const before = fields.slice(
      0,
      fields.findIndex((f) => f.kind === "password")
    );
    const last = before.at(-1);
    usernames = last?.kind === null ? [last] : [];
  }

  if (!fill) {
    return {
      ...empty,
      password: passwords[0]?.input.value,
      username: usernames[0]?.input.value,
    };
  }

  // The native setter, so frameworks that track input values see the change.
  const setValue = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    "value"
  )?.set;
  const type = (input: HTMLInputElement, value: string) => {
    input.focus();
    setValue?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  };
  const targets = [
    ...(fill.username ? usernames.map((f) => [f.input, fill.username]) : []),
    ...passwords.map((f) => [f.input, fill.password]),
  ] as [HTMLInputElement, string][];
  for (const [input, value] of targets) {
    type(input, value);
  }
  return { ...empty, filled: targets.length };
};
