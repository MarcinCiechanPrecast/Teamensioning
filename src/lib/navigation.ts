/** The top-menu sections. A page outside every section (auth, share link, dev) maps to `null`. */
export type NavSection = "home" | "leagues" | "new-league";

export interface NavItem {
  href: string;
  label: string;
  section: NavSection;
}

/** One breadcrumb step. The last crumb (the current page) has no `href`. */
export interface Crumb {
  label: string;
  href?: string;
}

const HOME: NavItem = { href: "/", label: "Home", section: "home" };
const MY_LEAGUES: NavItem = { href: "/dashboard", label: "My leagues", section: "leagues" };
const NEW_LEAGUE: NavItem = { href: "/leagues/new", label: "New league", section: "new-league" };

/** Links of the top menu. Organizer sections are only listed for a signed-in user. */
export function primaryNav(signedIn: boolean): NavItem[] {
  return signedIn ? [HOME, MY_LEAGUES, NEW_LEAGUE] : [HOME];
}

/** The menu section a path belongs to, so the header can mark it with `aria-current="page"`. */
export function sectionForPath(pathname: string): NavSection | null {
  const path = pathname.replace(/\/+$/, "") || "/";
  if (path === "/") return "home";
  if (path === "/dashboard") return "leagues";
  if (path === "/leagues/new") return "new-league";
  if (path.startsWith("/leagues/")) return "leagues";
  return null;
}

/**
 * The `aria-current` value of a menu link: "page" only when the link IS the current page, "true" when the
 * page sits inside its section (a league page under "My leagues", whose breadcrumb owns "page"), else none.
 */
export function ariaCurrentFor(pathname: string, item: NavItem): "page" | "true" | undefined {
  const path = pathname.replace(/\/+$/, "") || "/";
  if (path === item.href) return "page";
  return sectionForPath(path) === item.section ? "true" : undefined;
}

/** Breadcrumbs for the organizer league pages: `My leagues › <league>[ › Edit settings | Delete]`. */
export function leagueCrumbs(league: { id: string; name: string } | null, page?: "edit" | "delete"): Crumb[] {
  const root: Crumb = { label: MY_LEAGUES.label, href: MY_LEAGUES.href };
  if (!league) return [root, { label: "Not found" }];
  if (!page) return [root, { label: league.name }];
  return [
    root,
    { label: league.name, href: `/leagues/${league.id}` },
    { label: page === "edit" ? "Edit settings" : "Delete" },
  ];
}
