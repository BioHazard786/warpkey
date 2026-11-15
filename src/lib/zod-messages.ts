import { z } from "zod";

const REQUIRED = "This field is required.";

/** Plain-English replacements for zod's developer-facing default messages. */
z.config({
  customError: (issue) => {
    switch (issue.code) {
      case "too_small": {
        if (issue.origin === "string") {
          return Number(issue.minimum) <= 1
            ? REQUIRED
            : `Must be at least ${issue.minimum} characters.`;
        }
        return null;
      }
      case "too_big": {
        return issue.origin === "string"
          ? `Must be at most ${issue.maximum} characters.`
          : null;
      }
      case "invalid_format": {
        return issue.format === "email" ? "Enter a valid email address." : null;
      }
      case "invalid_type": {
        return issue.input === undefined ? REQUIRED : null;
      }
      default: {
        return null;
      }
    }
  },
});
