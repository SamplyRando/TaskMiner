import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import type { AIPlanReviewValues } from "@/features/ai/schemas";
import type { AIPlanSchedule, AIProjectPlanResponse } from "@/types/ai";

export type AIDraft = {
  /** Fixed for the life of the draft: a retried creation is never doubled. */
  idempotencyKey: string;
  plan: AIProjectPlanResponse;
  projectId: string | null;
  projectName: string | null;
  prompt: string;
  reviewValues: AIPlanReviewValues | null;
  startDate: string;
  targetDate: string;
  workspaceId: string;
};

type AIDraftState = {
  draft: AIDraft | null;
  setDraft: (draft: AIDraft | null) => void;
  saveReview: (reviewValues: AIPlanReviewValues) => void;
  saveSchedule: (schedule: AIPlanSchedule) => void;
};

/**
 * The proposal being reviewed. Kept for the tab session so that a refresh or a
 * detour through another page does not cost a second generation.
 */
export const useAIDraftStore = create<AIDraftState>()(
  persist(
    (set) => ({
      draft: null,
      setDraft: (draft) => {
        set({ draft });
      },
      saveReview: (reviewValues) => {
        set(({ draft }) => ({
          draft: draft ? { ...draft, reviewValues } : null,
        }));
      },
      saveSchedule: (schedule) => {
        set(({ draft }) => ({
          draft: draft ? { ...draft, plan: { ...draft.plan, schedule } } : null,
        }));
      },
    }),
    {
      name: "taskminer-ai-draft",
      partialize: ({ draft }) => ({ draft }),
      storage: createJSONStorage(() => sessionStorage),
      version: 2,
      // A draft from an earlier format cannot be applied reliably.
      migrate: () => ({ draft: null }),
    },
  ),
);
