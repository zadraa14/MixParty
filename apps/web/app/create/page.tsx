"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import MixPartyLoader from "../../components/MixPartyLoader";

/**
 * Ancienne page de test (« VERSION TEST BENJI »).
 * La création d'une soirée se fait depuis l'accueil : on y redirige.
 */
export default function CreatePage() {
  const router = useRouter();

  useEffect(() => {
    router.replace("/");
  }, [router]);

  return <MixPartyLoader />;
}
