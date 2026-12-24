import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo } from "react";
import { parse, href, type Route, type Location } from "./route";

export { href, parse, type Route, type Location };

type Nav = { push(h: string, o?: { scroll?: boolean }): void; replace(h: string, o?: { scroll?: boolean }): void };
const KEEP = { scroll: false }; // the shell scrolls to top itself on page changes
let nav: Nav | null = null;
let settle: (() => void) | null = null;

/** The current location, read from the address bar (Next updates it before effects run). */
export const currentLocation = (): Location => parse(location.pathname, location.search);

export function useLocation(): Location {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  return useMemo(() => parse(pathname, search), [pathname, search]);
}

/** Mount once inside the shell: wires imperative `go` to the Next router and announces word opens. */
export function useRouterBridge() {
  const router = useRouter();
  const pathname = usePathname();
  const { word } = useLocation();
  useEffect(() => {
    nav = router;
    return () => {
      nav = null;
    };
  }, [router]);
  useEffect(() => {
    settle?.();
    settle = null;
  }, [pathname]);
  useEffect(() => {
    if (word) window.dispatchEvent(new Event("stella:dictionary"));
  }, [word]);
}

type VTDocument = Document & { startViewTransition?: (cb: () => Promise<void>) => unknown };

export function go(route: Route, word?: string | null, replace = false) {
  const h = href(route, word);
  // Same page: every view reads the address, so only the URL has to change. A router push would first wait for a server render.
  if (route.page === currentLocation().route.page)
    return history[replace || h === location.pathname + location.search ? "replaceState" : "pushState"](null, "", h);
  if (!nav) return;
  if (replace) return nav.replace(h, KEEP);
  const d = document as VTDocument;
  if (word || !d.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) return nav.push(h, KEEP);
  // Crossfade between pages: the transition ends once the new route has committed.
  const n = nav;
  d.startViewTransition(
    () =>
      new Promise<void>((done) => {
        settle = done;
        setTimeout(done, 600);
        n.push(h, KEEP);
      }),
  );
}

export const openWord = (id: string) => go(currentLocation().route, id);
export const closeWord = () => go(currentLocation().route, null);
