"use client";

import { useCallback, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import { LOGIN_PATH } from "@/lib/leads/constants";

/** Client hook: sign out of Supabase, then return to the login page. */
export function useSignOut() {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [isSigningOut, setIsSigningOut] = useState(false);

  const signOut = useCallback(async () => {
    setIsSigningOut(true);
    const supabase = createClient();
    const { error } = await supabase.auth.signOut();
    if (error) {
      setIsSigningOut(false);
      toast.error("Could not sign out. Please try again.");
      return;
    }
    startTransition(() => {
      router.replace(LOGIN_PATH);
      router.refresh();
    });
  }, [router]);

  return { signOut, isSigningOut: isSigningOut || isPending };
}
