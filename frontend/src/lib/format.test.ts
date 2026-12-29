import { describe, expect, it } from "vitest";

import {
  describeDueDay,
  fromCalendarDay,
  getLocalToday,
  toCalendarDay,
} from "@/lib/format";

describe("calendar days", () => {
  it("round-trips a day without shifting it", () => {
    expect(fromCalendarDay("2026-03-29")).toBe("2026-03-29T12:00:00.000Z");
    expect(toCalendarDay(fromCalendarDay("2026-03-29"))).toBe("2026-03-29");
    expect(fromCalendarDay("")).toBeNull();
    expect(toCalendarDay(null)).toBe("");
  });

  it("uses the local day of the reader, not the UTC one", () => {
    expect(getLocalToday(new Date(2026, 0, 5, 0, 30))).toBe("2026-01-05");
    expect(getLocalToday(new Date(2026, 0, 5, 23, 30))).toBe("2026-01-05");
  });

  it("describes a due day in words", () => {
    const today = "2026-12-29";
    const words = (day: string) => describeDueDay(`${day}T12:00:00Z`, today);
    expect(words("2026-12-29")).toBe("Aujourd’hui");
    expect(words("2026-12-30")).toBe("Demain");
    expect(words("2027-01-01")).toBe("Dans 3 jours");
    expect(words("2026-12-28")).toBe("En retard de 1 jour");
    expect(words("2026-12-20")).toBe("En retard de 9 jours");
  });
});
