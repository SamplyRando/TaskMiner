import {
  sendProductEvent,
  sendPublicProductEvent,
  type PublicProductEvent,
} from "@/api/product-events";

const sent = new Set<PublicProductEvent>();

const isReload = (): boolean => {
  const [entry] = performance.getEntriesByType("navigation");
  return (entry as PerformanceNavigationTiming | undefined)?.type === "reload";
};

/**
 * Anonymous audience counters: no identifier, no cookie, nothing written on
 * the device. A page refresh or a second render is not counted again; the
 * count is therefore of visits, not of people.
 */
export const countPublicEvent = (name: PublicProductEvent): void => {
  if (sent.has(name)) return;
  sent.add(name);
  if (name === "landing_page_view" && isReload()) return;
  void sendPublicProductEvent(name).catch(() => undefined);
};

/** An intent, not a purchase: activation is only recorded by the server. */
export const countUpgradeClick = (): void => {
  void sendProductEvent("upgrade_clicked").catch(() => undefined);
};

export const resetProductEventsForTests = (): void => {
  sent.clear();
};
