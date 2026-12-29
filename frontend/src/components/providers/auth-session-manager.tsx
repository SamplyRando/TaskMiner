import { useEffect, type PropsWithChildren } from "react";
import { useLocation, useNavigate } from "react-router-dom";

import { Spinner } from "@/components/ui/spinner";
import { authStateWithDestination } from "@/features/auth/redirect";
import { AUTH_UNAUTHORIZED_EVENT } from "@/lib/auth-events";
import { useAuthStore } from "@/store/auth-store";

export function AuthSessionManager({ children }: PropsWithChildren) {
  const hydrate = useAuthStore((state) => state.hydrate);
  const isHydrated = useAuthStore((state) => state.isHydrated);
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  useEffect(() => {
    const handleUnauthorized = () => {
      // Keep the current page so that signing in again returns to it.
      void navigate("/login", {
        replace: true,
        state: authStateWithDestination(location),
      });
    };

    window.addEventListener(AUTH_UNAUTHORIZED_EVENT, handleUnauthorized);
    return () => {
      window.removeEventListener(AUTH_UNAUTHORIZED_EVENT, handleUnauthorized);
    };
  }, [location, navigate]);

  if (!isHydrated) {
    return (
      <main className="bg-background flex min-h-screen items-center justify-center">
        <Spinner
          className="text-primary size-7"
          label="Chargement de la session"
        />
      </main>
    );
  }

  return children;
}
