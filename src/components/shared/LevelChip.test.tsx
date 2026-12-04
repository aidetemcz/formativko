import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { LevelChip } from "./LevelChip";

describe("LevelChip", () => {
  it("shows the Czech letter for a stored ASCII code", () => {
    render(<LevelChip level="U" withLabel />);
    expect(screen.getByLabelText("Úplně osvojeno").textContent).toContain("Ú");
  });

  it("shows an Eduvia step by its scale", () => {
    render(<LevelChip level="BP" scale="eduvia" withLabel />);
    expect(screen.getByLabelText("Téměř splňuje očekávání").textContent).toContain("B+");
  });

  it("does not show a code that is not on the scale", () => {
    render(<LevelChip level="BP" />);
    expect(screen.getByLabelText("Bez úrovně")).toBeTruthy();
  });

  it("marks a missing level", () => {
    render(<LevelChip level={null} />);
    expect(screen.getByLabelText("Bez úrovně")).toBeTruthy();
  });

  it("never paints a step in traffic-light colours", () => {
    const { container } = render(
      <>
        <LevelChip level="J" />
        <LevelChip level="U" />
        <LevelChip level="D" scale="eduvia" />
        <LevelChip level="Z" scale="eduvia" />
      </>,
    );
    expect(container.innerHTML).not.toMatch(/red|green/);
  });
});
