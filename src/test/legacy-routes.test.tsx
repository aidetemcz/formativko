/**
 * The old screens of the three-step goal scale (goals, stand-alone lessons,
 * the course overview, the class picker of the capture tool) are gone. Their
 * addresses may still sit in bookmarks, so each one leads to the screen that
 * replaced it instead of a 404.
 */
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("@/contexts/AuthContext", () => ({
  AuthProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  useAuth: () => ({ user: { id: "t1" }, loading: false }),
}));
vi.mock("@/pages/H01Subjects", () => ({ default: () => <p>Stránka předmětů</p> }));
vi.mock("@/pages/PlanDetail", () => ({ default: () => <p>Stránka plánu</p> }));
vi.mock("@/pages/LessonDetail", () => ({ default: () => <p>Stránka lekce</p> }));
vi.mock("@/pages/Lekce", () => ({ default: () => <p>Knihovna lekcí</p> }));

const { default: App } = await import("@/App");

async function open(path: string) {
  window.history.pushState({}, "", path);
  render(<App />);
}

describe("old addresses lead to the new screens", () => {
  it.each([
    ["/lessons", "/lekce", "Knihovna lekcí"],
    ["/lessons/create", "/lekce", "Knihovna lekcí"],
    ["/lessons/l1", "/lekce/l1", "Stránka lekce"],
    ["/lessons/l1/edit", "/lekce/l1", "Stránka lekce"],
    ["/goals", "/predmety", "Stránka předmětů"],
    ["/goals/create", "/predmety", "Stránka předmětů"],
    ["/goals/g1/edit", "/predmety", "Stránka předmětů"],
    ["/courses", "/predmety", "Stránka předmětů"],
    ["/plany/k1/prehled", "/plany/k1", "Stránka plánu"],
    ["/capture", "/predmety", "Stránka předmětů"],
  ])("%s goes to %s", async (from, to, text) => {
    await open(from);
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(window.location.pathname).toBe(to);
  });
});
