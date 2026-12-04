import type { ReactNode } from "react";
import { AtlasPage } from "../../views/Atlas";

// The Atlas stays mounted while the word sheet opens and closes (/atlas <-> /atlas/[word]).
export default function AtlasLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <AtlasPage />
      {children}
    </>
  );
}
