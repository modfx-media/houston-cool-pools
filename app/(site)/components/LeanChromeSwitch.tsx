"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

import { isLeanChrome } from "./chrome-paths";

export function LeanChromeSwitch({ lean, standard }: { lean: ReactNode; standard: ReactNode }) {
  const pathname = usePathname() ?? "";
  return <>{isLeanChrome(pathname) ? lean : standard}</>;
}
