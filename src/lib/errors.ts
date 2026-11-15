import { toast } from "@/components/ui/toast";

const FALLBACK = "Something went wrong. Please try again.";

/** Server-function validation failures arrive as a JSON array of zod issues. */
const issueMessages = (message: string): string | null => {
  if (!message.startsWith("[")) {
    return null;
  }
  try {
    const issues: unknown = JSON.parse(message);
    if (!Array.isArray(issues)) {
      return null;
    }
    const messages = issues.flatMap((issue: { message?: unknown }) =>
      typeof issue?.message === "string" ? [issue.message] : []
    );
    return messages.length > 0 ? messages.join(" ") : null;
  } catch {
    return null;
  }
};

export const errorMessage = (error: unknown): string => {
  if (!(error instanceof Error && error.message)) {
    return FALLBACK;
  }
  return issueMessages(error.message) ?? error.message;
};

export const notifyError = (error: unknown) =>
  toast.add({
    description: errorMessage(error),
    title: "Error",
    type: "error",
  });

export const notifySuccess = (title: string, description?: string) =>
  toast.add({ description, title, type: "success" });
