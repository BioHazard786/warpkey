import { ClientOnly } from "@tanstack/react-router";

import { formatDate, formatDateTime } from "@/lib/credential-labels";

/**
 * A date in the reader's locale and timezone. Formatted only in the browser:
 * the server would render its own timezone (UTC) and the text would flip on hydration.
 */
export const LocalTime = ({
  date,
  dateOnly = false,
}: {
  date: Date | string | number;
  dateOnly?: boolean;
}) => (
  <time dateTime={new Date(date).toISOString()}>
    <ClientOnly>
      {dateOnly ? formatDate(date) : formatDateTime(date)}
    </ClientOnly>
  </time>
);
