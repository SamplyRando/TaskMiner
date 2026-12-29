import { describe, expect, it } from "vitest";

import { GENERIC_ERROR_MESSAGE, translateApiMessage } from "@/lib/api-messages";

describe("translateApiMessage", () => {
  it("never shows an unknown English message", () => {
    expect(translateApiMessage("Something odd happened.", null, 418)).toBe(
      GENERIC_ERROR_MESSAGE,
    );
    expect(translateApiMessage("Forbidden thing.", null, 403)).toBe(
      "Votre rôle ne permet pas cette action.",
    );
    expect(translateApiMessage(null, null, undefined)).toBe(
      GENERIC_ERROR_MESSAGE,
    );
  });

  it("lets French messages from the API through", () => {
    expect(
      translateApiMessage("Ce délai n’est pas réalisable.", null, 422),
    ).toBe("Ce délai n’est pas réalisable.");
  });

  it("prefers the exact translation of a known message", () => {
    expect(
      translateApiMessage("Could not validate credentials.", null, 401),
    ).toBe("Votre session a expiré. Reconnectez-vous pour continuer.");
  });
});
