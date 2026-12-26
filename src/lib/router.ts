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

/** How many entries of the history, up to this one, are word cards and note sheets lying over the page. */
const layers = (): number => history.state?.layers ?? 0;

export function go(route: Route, word?: string | null, replace = false) {
  const h = href(route, word);
  // Same page: every view reads the address, so only the URL has to change. A router push would first wait for a server render.
  if (route.page === currentLocation().route.page) {
    if (replace || h === location.pathname + location.search) return history.replaceState({ layers: layers() }, "", h);
    return history.pushState({ layers: word ? layers() + 1 : 0 }, "", h);
  }
  if (!nav) return;
  if (replace) return nav.replace(h, KEEP);
  if (word || !document.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) return nav.push(h, KEEP);
  // Crossfade between pages: the transition ends once the new route has committed.
  const n = nav;
  document.startViewTransition(
    () =>
      new Promise<void>((done) => {
        settle = done;
        setTimeout(done, 600);
        n.push(h, KEEP);
      }),
  );
}

export const openWord = (id: string) => go(currentLocation().route, id);

/** Puts the note sheet over the page, in place of a word card. Back takes it away again. */
export const coverWithNote = () => history.pushState({ layers: layers() + 1, note: true }, "", href(currentLocation().route));

let left: unknown = null;
/** Back to the page under all cards and sheets, so that Back does not bring them up again. */
export function uncover() {
  const n = layers();
  // The card was the first thing opened: there is no page under it.
  if (!n) return go(currentLocation().route, null, true);
  // Going back takes a moment, and a second Escape must not leave the page.
  if (left === history.state) return;
  left = history.state;
  history.go(-n);
}
