import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AIGenerationStatus } from "@/features/ai/ai-generation-status";

describe("AIGenerationStatus", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("moves through planning stages without a percentage and stops at the last", () => {
    vi.useFakeTimers();
    vi.spyOn(window, "matchMedia").mockImplementation(
      () => ({ matches: false }) as MediaQueryList,
    );
    const { container } = render(<AIGenerationStatus mode="plan" />);

    expect(screen.getAllByText("Analyse du brief")).toHaveLength(2);
    expect(screen.queryByText(/\d+%/)).toBeNull();
    expect(container.querySelector(".bg-linear-to-br")).toBeNull();
    expect(container.querySelector(".animate-pulse")).toBeNull();
    act(() => {
      vi.advanceTimersByTime(3_000);
    });
    expect(screen.getAllByText("Structuration du projet")).toHaveLength(2);
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(screen.getAllByText("Préparation du plan")).toHaveLength(2);
  });

  it("keeps a stable complete loading state with reduced motion", () => {
    vi.useFakeTimers();
    vi.spyOn(window, "matchMedia").mockImplementation(
      () => ({ matches: true }) as MediaQueryList,
    );
    render(<AIGenerationStatus mode="change" />);

    act(() => {
      vi.advanceTimersByTime(10_000);
    });
    expect(screen.getAllByText("Lecture du projet")).toHaveLength(2);
    expect(
      screen.getByText("Les modifications se préparent"),
    ).toBeInTheDocument();
  });
});
