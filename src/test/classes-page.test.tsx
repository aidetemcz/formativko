/** The classes page: one row per class, and one search over classes, pupils and subjects. */
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

vi.mock("@/components/layout/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock("@/components/layout/PageHeader", () => ({ PageHeader: ({ title }: { title: string }) => <h1>{title}</h1> }));
vi.mock("@/hooks/usePageTitle", () => ({ usePageTitle: () => {} }));
vi.mock("@/hooks/useClassesList", () => ({
  useClassesList: () => ({
    isLoading: false,
    data: {
      classes: [
        { id: "c1", name: "1.A" },
        { id: "c7", name: "7.B" },
      ],
      pupils: [
        { class_id: "c1", student: { id: "s1", first_name: "Tereza", last_name: "Matoušková" } },
        { class_id: "c7", student: { id: "s2", first_name: "Adam", last_name: "Bílý" } },
      ],
      subjects: ["Český jazyk", "Matematika", "Prvouka", "Hudební výchova"].map((name) => ({ class_id: "c1", name })),
      taught: [{ class_id: "c1", lesson_id: "l1", at: "2026-12-01" }],
      evidence: [{ lesson_id: "l1", student_id: "s1", at: "2026-12-02" }],
    },
  }),
}));

import F01Classes from "@/pages/F01Classes";

describe("Classes page", () => {
  it("lists classes with two subjects and the rest behind a pill, and searches pupils and subjects", () => {
    render(
      <MemoryRouter>
        <F01Classes />
      </MemoryRouter>,
    );
    expect(screen.getByText("Český jazyk, Hudební výchova")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "+2 další" })).toBeInTheDocument();
    expect(screen.getByText("Důkazy u 1 z 1 probraných lekcí")).toBeInTheDocument();
    expect(screen.getByText("Zatím žádná probraná lekce")).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText("Hledat třídu, žáka nebo předmět…"), { target: { value: "mat" } });
    expect(screen.getByText("Žáci · 1")).toBeInTheDocument();
    expect(document.querySelector('a[href="/zaci/s1"]')?.textContent).toContain("Tereza Matoušková");
    expect(screen.getByText("Třídy · 1")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "7.B" })).not.toBeInTheDocument();
  });
});
