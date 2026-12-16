import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

const create = vi.fn();
const update = vi.fn();
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("@/hooks/useStudentGroups", () => ({
  useStudentGroups: () => ({ data: [{ id: "g1", name: "Lišky", member_ids: ["a", "gone"] }] }),
  useCreateStudentGroup: () => ({ mutate: create, isPending: false }),
  useUpdateStudentGroup: () => ({ mutate: update, isPending: false }),
  useDeleteStudentGroup: () => ({ mutate: vi.fn(), isPending: false }),
}));

import { ClassGroups } from "./ClassGroups";

const pupils = [
  { id: "a", first_name: "Adam", last_name: "Bílý" },
  { id: "b", first_name: "Eva", last_name: "Černá" },
];

describe("ClassGroups", () => {
  beforeEach(() => {
    create.mockReset();
    update.mockReset();
  });

  it("shows a group with the class's pupils only", () => {
    render(<ClassGroups classId="c1" pupils={pupils} />);
    expect(screen.getByText("Lišky")).toBeInTheDocument();
    expect(screen.getByText("1 žák")).toBeInTheDocument();
    expect(screen.getByText("Adam Bílý")).toBeInTheDocument();
  });

  it("edits members by clicking pupils and saves them", () => {
    render(<ClassGroups classId="c1" pupils={pupils} />);
    fireEvent.click(screen.getByRole("button", { name: "Upravit skupinu Lišky" }));
    fireEvent.click(screen.getByRole("button", { name: "Eva Černá" }));
    fireEvent.click(screen.getByRole("button", { name: "Uložit skupinu" }));
    expect(update.mock.calls[0][0]).toEqual({ groupId: "g1", classId: "c1", name: "Lišky", memberIds: ["a", "b"] });
  });

  it("creates a group by name", () => {
    render(<ClassGroups classId="c1" pupils={pupils} />);
    fireEvent.change(screen.getByLabelText("Název nové skupiny"), { target: { value: "Sovy" } });
    fireEvent.click(screen.getByRole("button", { name: /Přidat skupinu/ }));
    expect(create.mock.calls[0][0]).toEqual({ classId: "c1", name: "Sovy", memberIds: [] });
  });
});
