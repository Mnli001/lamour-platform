import { useCallback, useEffect, useState } from "react";
import { demoToken, forgetDemoToken, rememberDemoToken } from "@/lib/demo-storage";

/**
 * The edit token of this demo if this browser made it: null while finding out, "" for a guest.
 * A token that came in the address is stored here and taken out of it, so a copied address only shows the demo.
 */
export function useDemoOwner(id: string, viewKey: string, oldToken: string) {
  const [token, setToken] = useState<string | null>(null);

  useEffect(() => {
    const inHash = new URLSearchParams(window.location.hash.slice(1)).get("t") || "";
    const given = oldToken || inHash;
    if (given) {
      // a browser that stores nothing keeps it after the #, which is never sent to a server
      const kept = rememberDemoToken(id, given);
      window.history.replaceState(null, "", `/demo/${encodeURIComponent(id)}?v=${viewKey}${kept ? "" : `#t=${encodeURIComponent(given)}`}`);
    }
    setToken((cur) => given || demoToken(id) || cur || "");
  }, [id, viewKey, oldToken]);

  const disown = useCallback(() => {
    forgetDemoToken(id);
    setToken("");
  }, [id]);

  return { token, disown };
}
