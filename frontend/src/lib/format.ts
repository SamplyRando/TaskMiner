export function formatDateTime(value: string | null): string {
  if (!value) {
    return "—";
  }

  return new Intl.DateTimeFormat("fr-FR", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

export function formatDate(value: string | null): string {
  if (!value) {
    return "—";
  }
  return new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium" }).format(
    new Date(value),
  );
}

export function toDateTimeLocal(value: string | null): string {
  if (!value) {
    return "";
  }

  const date = new Date(value);
  const localDate = new Date(
    date.getTime() - date.getTimezoneOffset() * 60_000,
  );

  return localDate.toISOString().slice(0, 16);
}

export function formatRelativeDate(value: string, now = new Date()): string {
  const date = new Date(value);
  const differenceSeconds = Math.round((date.getTime() - now.getTime()) / 1000);
  const absoluteSeconds = Math.abs(differenceSeconds);
  if (absoluteSeconds < 5) {
    return "à l’instant";
  }

  const startOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
  );
  const startOfDate = new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
  );
  const calendarDayDifference = Math.round(
    (startOfDate.getTime() - startOfToday.getTime()) / 86_400_000,
  );
  if (calendarDayDifference === -1) {
    return "hier";
  }

  const formatter = new Intl.RelativeTimeFormat("fr-FR", { numeric: "always" });
  if (absoluteSeconds < 60) {
    return formatter.format(differenceSeconds, "second");
  }
  const differenceMinutes = Math.round(differenceSeconds / 60);
  if (Math.abs(differenceMinutes) < 60) {
    return formatter.format(differenceMinutes, "minute");
  }
  const differenceHours = Math.round(differenceMinutes / 60);
  if (Math.abs(differenceHours) < 24) {
    return formatter.format(differenceHours, "hour");
  }
  const differenceDays = Math.round(differenceHours / 24);
  if (Math.abs(differenceDays) < 30) {
    return formatter.format(differenceDays, "day");
  }
  return formatDateTime(value);
}

/** Local calendar day of the reader, as YYYY-MM-DD. */
export function getLocalToday(now = new Date()): string {
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${String(now.getFullYear())}-${month}-${day}`;
}

/**
 * Due dates are calendar days stored at 12:00 UTC. Reading them in UTC keeps
 * the same day everywhere, whatever the reader's time zone.
 */
export function toCalendarDay(value: string | null | undefined): string {
  return value ? value.slice(0, 10) : "";
}

export function fromCalendarDay(day: string): string | null {
  return day ? `${day}T12:00:00.000Z` : null;
}

const calendarDate = (value: string): Date =>
  new Date(`${value.slice(0, 10)}T12:00:00Z`);

export function formatCalendarDay(
  value: string | null | undefined,
  style: "long" | "medium" | "short" = "medium",
): string {
  if (!value) return "—";
  const options: Intl.DateTimeFormatOptions =
    style === "short"
      ? { day: "numeric", month: "short", timeZone: "UTC" }
      : { dateStyle: style, timeZone: "UTC" };
  return new Intl.DateTimeFormat("fr-FR", options).format(calendarDate(value));
}

/** « Aujourd’hui », « Demain », « Dans 3 jours », « En retard de 2 jours ». */
export function describeDueDay(value: string, today = getLocalToday()): string {
  const days = Math.round(
    (calendarDate(value).getTime() - calendarDate(today).getTime()) /
      86_400_000,
  );
  if (days === 0) return "Aujourd’hui";
  if (days === 1) return "Demain";
  if (days < 0) {
    return `En retard de ${String(-days)} jour${days < -1 ? "s" : ""}`;
  }
  return days <= 7
    ? `Dans ${String(days)} jours`
    : formatCalendarDay(value, "short");
}
