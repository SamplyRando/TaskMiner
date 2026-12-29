import type { PropsWithChildren } from "react";
import { Navigate, Outlet, useLocation } from "react-router-dom";

import {
  getRememberedAuthDestination,
  getSafeAuthDestination,
  type AuthLocationState,
} from "@/features/auth/redirect";
import { useAuthStore } from "@/store/auth-store";

export function PublicRoute({ children }: PropsWithChildren) {
  const isAuthenticated = useAuthStore((state) => Boolean(state.accessToken));

  const location = useLocation();

  if (isAuthenticated) {
    // Same destination as the login page itself: whichever navigation runs
    // first, the user lands where they were going.
    const state = location.state as AuthLocationState | null;
    return (
      <Navigate
        replace
        to={getSafeAuthDestination(
          state?.from ?? getRememberedAuthDestination(),
        )}
      />
    );
  }

  return children ?? <Outlet />;
}
