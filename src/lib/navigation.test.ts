import { describe, expect, it } from "vitest";

import { ariaCurrentFor, leagueCrumbs, primaryNav, sectionForPath } from "@/lib/navigation";

describe("primaryNav", () => {
  it("lists Home, My leagues and New league for a signed-in user", () => {
    expect(primaryNav(true)).toEqual([
      { href: "/", label: "Home", section: "home" },
      { href: "/dashboard", label: "My leagues", section: "leagues" },
      { href: "/leagues/new", label: "New league", section: "new-league" },
    ]);
  });

  it("lists only Home for a signed-out visitor", () => {
    expect(primaryNav(false)).toEqual([{ href: "/", label: "Home", section: "home" }]);
  });
});

describe("sectionForPath", () => {
  it("maps the landing page to home", () => {
    expect(sectionForPath("/")).toBe("home");
  });

  it("maps the dashboard to leagues", () => {
    expect(sectionForPath("/dashboard")).toBe("leagues");
  });

  it("maps the new league page to new-league, not leagues", () => {
    expect(sectionForPath("/leagues/new")).toBe("new-league");
  });

  it("maps every other league page to leagues", () => {
    expect(sectionForPath("/leagues/abc")).toBe("leagues");
    expect(sectionForPath("/leagues/abc/edit")).toBe("leagues");
    expect(sectionForPath("/leagues/abc/delete")).toBe("leagues");
  });

  it("tolerates trailing slashes", () => {
    expect(sectionForPath("/dashboard/")).toBe("leagues");
    expect(sectionForPath("/leagues/new/")).toBe("new-league");
    expect(sectionForPath("/leagues/abc/")).toBe("leagues");
    expect(sectionForPath("//")).toBe("home");
  });

  it("returns null outside every section", () => {
    expect(sectionForPath("/auth/signin")).toBeNull();
    expect(sectionForPath("/t/some-token")).toBeNull();
    expect(sectionForPath("/dev/dashboard-states")).toBeNull();
    expect(sectionForPath("/leagues")).toBeNull();
    expect(sectionForPath("/dashboards")).toBeNull();
  });
});

describe("leagueCrumbs", () => {
  const league = { id: "abc", name: "Office Cup" };

  it("ends at the league name on the league page", () => {
    expect(leagueCrumbs(league)).toEqual([{ label: "My leagues", href: "/dashboard" }, { label: "Office Cup" }]);
  });

  it("links the league and ends at Edit settings on the edit page", () => {
    expect(leagueCrumbs(league, "edit")).toEqual([
      { label: "My leagues", href: "/dashboard" },
      { label: "Office Cup", href: "/leagues/abc" },
      { label: "Edit settings" },
    ]);
  });

  it("links the league and ends at Delete on the delete page", () => {
    expect(leagueCrumbs(league, "delete")).toEqual([
      { label: "My leagues", href: "/dashboard" },
      { label: "Office Cup", href: "/leagues/abc" },
      { label: "Delete" },
    ]);
  });

  it("ends at Not found when the league is missing", () => {
    expect(leagueCrumbs(null)).toEqual([{ label: "My leagues", href: "/dashboard" }, { label: "Not found" }]);
    expect(leagueCrumbs(null, "edit")).toEqual([{ label: "My leagues", href: "/dashboard" }, { label: "Not found" }]);
  });
});

describe("ariaCurrentFor", () => {
  const [home, myLeagues, newLeague] = primaryNav(true);

  it("marks the link of the current page as the page", () => {
    expect(ariaCurrentFor("/dashboard", myLeagues)).toBe("page");
    expect(ariaCurrentFor("/dashboard/", myLeagues)).toBe("page");
    expect(ariaCurrentFor("/", home)).toBe("page");
    expect(ariaCurrentFor("/leagues/new", newLeague)).toBe("page");
  });

  it("marks the section link of a page inside it as true, not page", () => {
    expect(ariaCurrentFor("/leagues/abc", myLeagues)).toBe("true");
    expect(ariaCurrentFor("/leagues/abc/edit", myLeagues)).toBe("true");
  });

  it("leaves unrelated links unmarked", () => {
    expect(ariaCurrentFor("/leagues/abc", newLeague)).toBeUndefined();
    expect(ariaCurrentFor("/leagues/new", myLeagues)).toBeUndefined();
    expect(ariaCurrentFor("/t/token", home)).toBeUndefined();
  });
});
