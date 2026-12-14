"use client";

import { Suspense, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import MixPartyLoader from "../../components/MixPartyLoader";

function JoinRedirect() {
  const router = useRouter();
  const searchParams = useSearchParams();

  useEffect(() => {
    // /join?code=ABC123 → la soirée ; sans code → l'accueil (au lieu de rester bloqué).
    const code = String(searchParams.get("code") || "")
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, "");

    router.replace(code ? `/party/${code}` : "/");
  }, [router, searchParams]);

  return <MixPartyLoader />;
}

export default function JoinPage() {
  return (
    <Suspense fallback={<MixPartyLoader />}>
      <JoinRedirect />
    </Suspense>
  );
}
