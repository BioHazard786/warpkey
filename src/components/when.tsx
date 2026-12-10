import { useHydrated } from "@tanstack/react-router";

// am/pm with no leading zero ("8:25 pm"); dateStyle/timeStyle can't drop it.
const CLOCK = { hour: "numeric", hour12: true, minute: "2-digit" } as const;
const DAY = { day: "numeric", month: "short", year: "numeric" } as const;

const local = new Intl.DateTimeFormat(undefined, { ...DAY, ...CLOCK });
const utc = new Intl.DateTimeFormat("en-GB", {
  ...DAY,
  ...CLOCK,
  timeZone: "UTC",
});
const localDate = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });
const utcDate = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeZone: "UTC",
});

const localTime = new Intl.DateTimeFormat(undefined, CLOCK);
const utcTime = new Intl.DateTimeFormat("en-GB", {
  ...CLOCK,
  timeZone: "UTC",
});

const FORMATS = {
  both: { local, utc, zone: " UTC" },
  date: { local: localDate, utc: utcDate, zone: "" },
  time: { local: localTime, utc: utcTime, zone: " UTC" },
};

/** Server render shows UTC (deterministic); after hydration it switches to the viewer's local time. */
export const When = ({
  dateOnly = false,
  timeOnly = false,
  value,
}: {
  dateOnly?: boolean;
  timeOnly?: boolean;
  value: Date | number;
}) => {
  const hydrated = useHydrated();
  const date = new Date(value);
  let format = FORMATS.both;
  if (dateOnly) {
    format = FORMATS.date;
  } else if (timeOnly) {
    format = FORMATS.time;
  }
  const text = hydrated
    ? format.local.format(date)
    : `${format.utc.format(date)}${format.zone}`;
  return <time dateTime={date.toISOString()}>{text}</time>;
};
