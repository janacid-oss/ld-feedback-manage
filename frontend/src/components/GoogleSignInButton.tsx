import { useEffect, useRef } from "react";
import { useSignIn } from "../hooks/useAuth";

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (config: { client_id: string; callback: (resp: { credential: string }) => void }) => void;
          renderButton: (parent: HTMLElement, options: { theme: string; size: string }) => void;
        };
      };
    };
  }
}

export function GoogleSignInButton() {
  const ref = useRef<HTMLDivElement>(null);
  const signIn = useSignIn();
  // signIn.mutate is a stable function identity from React Query — safe to
  // close over once here rather than re-running this effect (and re-adding
  // duplicate buttons) on every render.
  const mutateRef = useRef(signIn.mutate);
  mutateRef.current = signIn.mutate;

  useEffect(() => {
    const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;
    if (!window.google || !ref.current || !clientId) return;
    window.google.accounts.id.initialize({
      client_id: clientId,
      callback: (resp) => mutateRef.current(resp.credential),
    });
    window.google.accounts.id.renderButton(ref.current, { theme: "outline", size: "large" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return <div ref={ref} />;
}
