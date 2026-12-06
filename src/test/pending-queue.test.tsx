/**
 * The "Ke schválení" queue: proposals are corrected in place and only then
 * approved, one by one or all selected at once.
 */
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { PendingQueue } from "@/components/paper/PendingQueue";

const approve = vi.fn(async (_v: unknown) => [] as unknown[]);
const discard = vi.fn();
const lesson = {
  id: "l1",
  title: "Rostliny",
  goal_id: "g1",
  criteria: [{ id: "c1", text: "Ukážu kořen.", level_scale: "jctu" }],
};
const item = (id: string, student: string | null, level: string | null) => ({
  id,
  kind: "propustka",
  source: "self_paper",
  payload: { levels: { c1: level }, pupil_comment: "", unclear: "", ...(student ? {} : { read_name: "Mod vydra" }) },
  file_path: null,
  student_id: student,
  lesson_id: "l1",
  class_id: "k1",
  sheet_code: student ? "abc123def456" : null,
  needs_review: !student,
  created_at: "",
  students: null,
});

// Stable like React Query's data, so effects do not loop.
const DATA = { items: [item("a", "s1", "T"), item("b", null, null)], lessons: new Map([["l1", lesson]]) };
const PUPILS = [
  { id: "s1", first_name: "Adam", last_name: "Bílý", nickname: "Modrá vydra" },
  { id: "s2", first_name: "Eva", last_name: "Malá", nickname: "Zelená sova" },
];

vi.mock("@/hooks/usePendingItems", () => ({
  usePendingItems: () => ({ data: DATA, isLoading: false }),
  useApprovePending: () => ({ mutateAsync: approve, isPending: false }),
  useDiscardPending: () => ({ mutate: discard, isPending: false }),
}));
vi.mock("@/hooks/usePrint", () => ({
  useClassPupils: () => ({ data: PUPILS }),
}));
vi.mock("@/hooks/useSignedUrl", () => ({ useSignedUrl: () => ({ data: null }) }));
vi.mock("@/components/paper/PaperUploadDialog", () => ({ PaperUploadDialog: () => null }));

describe("Ke schválení", () => {
  it("approves the selected items with the teacher's corrections, skipping those without a pupil", async () => {
    render(<PendingQueue />);
    expect(screen.getAllByTestId("pending-item")).toHaveLength(2);
    expect(screen.getByText("bez QR kódu: zkontrolujte žáka")).toBeInTheDocument();
    expect(screen.getByText("Na listu: „Mod vydra“")).toBeInTheDocument();

    // The teacher corrects the first item's step from T to Ú.
    fireEvent.click(screen.getAllByRole("radio", { name: "Úplně osvojeno" })[0]);
    fireEvent.click(screen.getByLabelText(/Vybrat vše/));
    fireEvent.click(screen.getByRole("button", { name: /Schválit vše vybrané \(1\)/ }));

    await waitFor(() => expect(approve).toHaveBeenCalledTimes(1));
    const { items } = approve.mock.calls[0][0] as { items: { id: string; payload: { levels: Record<string, string> } }[] };
    expect(items.map((i) => i.id)).toEqual(["a"]);
    expect(items[0].payload.levels.c1).toBe("U");
  });

  it("approves everything read through a QR code with one click", async () => {
    approve.mockClear();
    render(<PendingQueue />);
    fireEvent.click(screen.getByRole("button", { name: /Schválit vše s QR \(1\)/ }));
    await waitFor(() => expect(approve).toHaveBeenCalledTimes(1));
    expect((approve.mock.calls[0][0] as { items: { id: string }[] }).items.map((i) => i.id)).toEqual(["a"]);
  });

  it("discards an item", () => {
    render(<PendingQueue />);
    fireEvent.click(screen.getAllByRole("button", { name: /Zahodit/ })[1]);
    expect(discard).toHaveBeenCalledWith(["b"]);
  });
});
