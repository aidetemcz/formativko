import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";

const mutateAsync = vi.fn().mockResolvedValue("l9");
vi.mock("@/hooks/useSubjects", () => ({ useSubjects: () => ({ data: [{ id: "m", name: "Matematika" }] }) }));
vi.mock("@/hooks/useLessonLibrary", () => ({ useCreateLibraryLesson: () => ({ mutateAsync, isPending: false }) }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));

import { NewLessonDialog } from "./NewLessonDialog";
import { schoolMonthOf } from "@/constants/schoolYear";

describe("NewLessonDialog", () => {
  it("creates a library lesson and opens it", async () => {
    render(
      <MemoryRouter initialEntries={["/lekce"]}>
        <Routes>
          <Route path="/lekce" element={<NewLessonDialog open onOpenChange={() => {}} />} />
          <Route path="/lekce/:id" element={<p>detail lekce</p>} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByRole("link", { name: "Naplánovat lekce z plánu" })).toHaveAttribute("href", "/lekce/novy-plan");
    fireEvent.change(screen.getByLabelText("Název lekce"), { target: { value: " Zlomky " } });
    fireEvent.click(screen.getByRole("button", { name: "Vytvořit lekci" }));
    await waitFor(() => expect(mutateAsync).toHaveBeenCalledWith({ title: "Zlomky", subjectId: null, month: schoolMonthOf(new Date()), description: "" }));
    expect(await screen.findByText("detail lekce")).toBeInTheDocument();
  });
});
