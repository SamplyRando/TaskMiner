import { describe, expect, it } from "vitest";

import { ApiError } from "@/api/client";
import { getAIGenerationErrorMessage } from "@/features/ai/error-message";

describe("getAIGenerationErrorMessage", () => {
  it("maps quota, local rate, and provider failures to stable French copy", () => {
    expect(
      getAIGenerationErrorMessage(
        new ApiError("Trop de demandes.", 429, {
          detail: "AI monthly quota exceeded.",
        }),
      ),
    ).toMatch(/requêtes IA du mois/i);
    expect(
      getAIGenerationErrorMessage(
        new ApiError("AI request limit reached for the Free plan.", 429, {
          detail: {
            code: "ai_quota_reached",
            limit: 25,
            message: "AI request limit reached for the Free plan.",
            plan: "free",
          },
        }),
      ),
    ).toMatch(/requêtes IA du mois/i);
    expect(
      getAIGenerationErrorMessage(
        new ApiError("AI generation rate limit exceeded.", 429),
      ),
    ).toMatch(/Trop de générations/);
    expect(
      getAIGenerationErrorMessage(new ApiError("private upstream detail", 503)),
    ).toBe(
      "TaskMiner AI est temporairement indisponible. Réessayez dans quelques instants.",
    );
  });

  it("explains that email verification is required", () => {
    expect(
      getAIGenerationErrorMessage(
        new ApiError("private backend message", 403, {
          detail: {
            code: "email_verification_required",
            message: "private backend message",
          },
        }),
      ),
    ).toBe("Vérifiez votre adresse e-mail avant d’utiliser TaskMiner AI.");
  });

  it("leaves ordinary validation and authorization errors unchanged", () => {
    expect(
      getAIGenerationErrorMessage(new ApiError("Workspace not found.", 404)),
    ).toBeUndefined();
  });
});
