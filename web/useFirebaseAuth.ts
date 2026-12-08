import { useEffect, useState } from "react";
import type { Auth, User } from "firebase/auth";
import { api } from "./api.js";

type Client = { auth: Auth; sdk: typeof import("firebase/auth") };

export function useFirebaseAuth() {
  const [client, setClient] = useState<Client | null>(null);
  const [user, setUser] = useState<User | null>(null);
  useEffect(() => {
    let disposed = false;
    let unsubscribe: (() => void) | undefined;
    async function connect() {
      const { firebase } = await api<{
        firebase: Record<string, string> | null;
      }>("/config");
      if (!firebase || disposed) return;
      const [{ initializeApp }, sdk] = await Promise.all([
        import("firebase/app"),
        import("firebase/auth"),
      ]);
      if (disposed) return;
      const auth = sdk.getAuth(initializeApp(firebase));
      setClient({ auth, sdk });
      unsubscribe = sdk.onAuthStateChanged(auth, setUser);
    }
    // Authentication is optional for the evaluator demo and local test server.
    void connect().catch(() => {
      if (!disposed) setClient(null);
    });
    return () => {
      disposed = true;
      unsubscribe?.();
    };
  }, []);
  return { client, user };
}
