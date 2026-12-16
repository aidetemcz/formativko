import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const link = vi.fn().mockResolvedValue(2);
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("@/hooks/useClassOverview", () => ({ useAddPupilsToClass: () => ({ mutateAsync: vi.fn(), isPending: false }) }));
vi.mock("@/hooks/useStudents", () => ({
  useStudents: () => ({
    data: [
      { id: "a", first_name: "Adam", last_name: "Bílý" },
      { id: "b", first_name: "Eva", last_name: "Černá" },
      { id: "c", first_name: "Šimon", last_name: "Žák" },
    ],
  }),
}));
vi.mock("@/hooks/useClasses", () => ({
  useClassStudents: () => ({ data: [{ id: "a" }] }),
  useLinkPupilsToClass: () => ({ mutateAsync: link, isPending: false }),
}));

import { ImportPupilsDialog } from "./ImportPupilsDialog";

describe("ImportPupilsDialog", () => {
  it("adds pupils the teacher already has, several at once", async () => {
    render(<ImportPupilsDialog classId="c1" open onOpenChange={() => {}} />);
    // Adam is already in the class, so only the other two are offered.
    expect(screen.queryByText("Adam Bílý")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Vybrat všechny" }));
    fireEvent.click(screen.getByRole("button", { name: /Přidat vybrané \(2\)/ }));
    await waitFor(() => expect(link).toHaveBeenCalledWith({ classId: "c1", studentIds: ["b", "c"] }));
  });

  it("searches without accents", () => {
    render(<ImportPupilsDialog classId="c1" open onOpenChange={() => {}} />);
    fireEvent.change(screen.getByLabelText("Hledat žáka"), { target: { value: "simon" } });
    expect(screen.getByText("Šimon Žák")).toBeInTheDocument();
    expect(screen.queryByText("Eva Černá")).not.toBeInTheDocument();
  });
});
