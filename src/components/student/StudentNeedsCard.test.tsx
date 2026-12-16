import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const mutateAsync = vi.fn();
const invokeAi = vi.fn();
vi.mock("@/hooks/useStudents", () => ({
  useStudents: () => ({ data: [{ id: "s1", first_name: "Adam", last_name: "Bílý", nickname: "Modrá vydra" }] }),
  useUpdateStudent: () => ({ mutateAsync, mutate: vi.fn(), isPending: false }),
}));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("@/lib/ai", () => ({ invokeAi: (...a: unknown[]) => invokeAi(...a) }));

import { StudentNeedsCard } from "./StudentNeedsCard";

const student = { id: "s1", first_name: "Adam", last_name: "Bílý", nickname: "Modrá vydra", needs_text: "" } as never;

function type(text: string) {
  fireEvent.click(screen.getByRole("button", { name: "Upravit potřeby ve výuce" }));
  fireEvent.change(screen.getByLabelText("Potřeby ve výuce"), { target: { value: text } });
  fireEvent.click(screen.getByRole("button", { name: /Uložit/ }));
}

describe("StudentNeedsCard", () => {
  beforeEach(() => {
    mutateAsync.mockReset();
    invokeAi.mockReset();
  });

  it("stops a diagnosis at once and does not save", async () => {
    render(<StudentNeedsCard student={student} />);
    type("Adam má ADHD.");
    expect(await screen.findByRole("alert")).toHaveTextContent("ADHD");
    expect(invokeAi).not.toHaveBeenCalled();
    expect(mutateAsync).not.toHaveBeenCalled();
  });

  it("sends the text pseudonymised, shows the model's guidance and offers its rewrite", async () => {
    invokeAi.mockResolvedValue({ data: { ok: false, problem: "Hodnotí osobnost.", guidance: "Napište, co pomáhá.", suggestion: "Modrá vydra potřebuje kratší zadání." }, error: null });
    render(<StudentNeedsCard student={student} />);
    type("Adam je líný, potřebuje kratší zadání.");
    expect(await screen.findByRole("alert")).toHaveTextContent("Hodnotí osobnost.");
    expect(invokeAi.mock.calls[0][1].body.text).toBe("Modrá vydra je líný, potřebuje kratší zadání.");
    fireEvent.click(screen.getByRole("button", { name: "Použít návrh" }));
    expect(screen.getByLabelText("Potřeby ve výuce")).toHaveValue("Adam Bílý potřebuje kratší zadání.");
    expect(mutateAsync).not.toHaveBeenCalled();
  });

  it("saves a text the check lets through", async () => {
    invokeAi.mockResolvedValue({ data: { ok: true, problem: "", guidance: "", suggestion: "" }, error: null });
    render(<StudentNeedsCard student={student} />);
    type("Při sčítání potřebuje více času.");
    await waitFor(() => expect(mutateAsync).toHaveBeenCalledWith({ id: "s1", needs_text: "Při sčítání potřebuje více času." }));
  });
});
