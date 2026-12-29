import { useEffect } from "react";

import { useSettingsProfile } from "@/features/settings/hooks";
import { useAuthStore } from "@/store/auth-store";

/**
 * Signing in with a password only returns a token: the name and the picture
 * come from the profile, so that the interface can greet the right person.
 */
export function useProfileSync(): void {
  const { data } = useSettingsProfile();
  useEffect(() => {
    const { currentUser, setCurrentUser } = useAuthStore.getState();
    if (
      !data ||
      data.id !== currentUser?.id ||
      (data.full_name === currentUser.full_name &&
        (data.avatar_url ?? null) === (currentUser.avatar_url ?? null))
    ) {
      return;
    }
    setCurrentUser({
      ...currentUser,
      avatar_url: data.avatar_url ?? null,
      full_name: data.full_name,
    });
  }, [data]);
}
