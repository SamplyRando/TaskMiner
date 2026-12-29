import { queryClient } from "@/lib/query-client";
import { useAIDraftStore } from "@/store/ai-draft-store";
import { useAuthStore } from "@/store/auth-store";
import { useWorkspaceStore } from "@/store/workspace-store";

const OWNER_KEY = "taskminer-session-owner";
/** Survives a sign-in on purpose: where to return, and which account it was. */
const preservedKeys = new Set([OWNER_KEY, "taskminer-auth-destination"]);

const readOwner = (): string | null => {
  try {
    return sessionStorage.getItem(OWNER_KEY);
  } catch {
    return null;
  }
};

const clearLocalWork = (): void => {
  useWorkspaceStore.getState().setActiveWorkspaceId(null);
  useAIDraftStore.getState().setDraft(null);
  try {
    Object.keys(sessionStorage)
      .filter((key) => key.startsWith("taskminer-") && !preservedKeys.has(key))
      .forEach((key) => {
        sessionStorage.removeItem(key);
      });
  } catch {
    // Storage can be unavailable: the in-memory state is already reset.
  }
};

/**
 * Nothing one account loaded may be visible to the next one in the same
 * browser. Server data is dropped as soon as a session ends. Filters and AI
 * drafts are dropped on sign-out, but survive an expired session so that the
 * same person finds their work again; another account clears them.
 */
export const installSessionDataGuard = (): (() => void) => {
  const adopt = (userId: string): void => {
    const owner = readOwner();
    if (owner !== null && owner !== userId) clearLocalWork();
    try {
      sessionStorage.setItem(OWNER_KEY, userId);
    } catch {
      // Same as above.
    }
  };

  const initialUser = useAuthStore.getState().currentUser;
  if (initialUser) adopt(initialUser.id);

  return useAuthStore.subscribe((state, previous) => {
    const userId = state.currentUser?.id ?? null;
    const previousUserId = previous.currentUser?.id ?? null;
    if (userId === previousUserId) return;
    if (previousUserId !== null) {
      queryClient.clear();
      if (!state.sessionExpired) clearLocalWork();
    }
    if (userId !== null) adopt(userId);
  });
};
