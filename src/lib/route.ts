export type Route =
  | { page: "today" }
  | { page: "atlas"; topic?: string; level?: string; q?: string; view?: string }
  | { page: "learn" }
  | { page: "practice" }
  | { page: "reading" }
  | { page: "me" }
  | { page: "about" };

export interface Location {
  route: Route;
  /** Word sheet open on top of the route. */
  word: string | null;
}

const PAGES = ["atlas", "learn", "practice", "reading", "me", "about"] as const;

export function parse(pathname: string, search: string): Location {
  const params = new URLSearchParams(search);
  const word = params.get("w");
  const [first] = pathname.split("/").filter(Boolean);
  let route: Route = { page: "today" };
  if (first === "atlas")
    route = { page: "atlas", topic: params.get("topic") || undefined, level: params.get("level") || undefined, q: params.get("q") || undefined, view: params.get("view") || undefined };
  else if (PAGES.includes(first as (typeof PAGES)[number])) route = { page: first } as Route;
  return { route, word };
}

export function href(route: Route, word?: string | null) {
  const params = new URLSearchParams();
  if (route.page === "atlas") {
    if (route.topic) params.set("topic", route.topic);
    if (route.level) params.set("level", route.level);
    if (route.q) params.set("q", route.q);
    if (route.view) params.set("view", route.view);
  }
  if (word) params.set("w", word);
  const q = params.toString();
  return `/${route.page === "today" ? "" : route.page}${q ? `?${q}` : ""}`;
}

