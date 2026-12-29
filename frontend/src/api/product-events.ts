import { apiClient } from "@/api/client";

/** Names only: these endpoints accept no identifier and no free text. */
export type PublicProductEvent = "landing_page_view" | "signup_started";
export type ClientProductEvent = "upgrade_clicked";

export const sendPublicProductEvent = async (
  name: PublicProductEvent,
): Promise<void> => {
  await apiClient.post("/product-events/public", { name });
};

export const sendProductEvent = async (
  name: ClientProductEvent,
): Promise<void> => {
  await apiClient.post("/product-events", { name });
};
