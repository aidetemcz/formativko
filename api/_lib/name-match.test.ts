import { describe, expect, it } from "vitest";
import { matchPupil } from "./name-match.js";

const pupils = [
  { id: "a", first_name: "Adam", last_name: "Bílý" },
  { id: "b", first_name: "Adam", last_name: "Novák" },
  { id: "e", first_name: "Eva", last_name: "Černá" },
];

describe("matching a name read from an exit ticket", () => {
  it.each([
    ["Adam Bílý", "a"],
    ["BILY ADAM", "a"],
    ["eva černá", "e"],
    ["Adam N.", "b"],
  ])("%s → %s", (read, id) => expect(matchPupil(read, pupils)).toBe(id));

  it("gives up when the name is ambiguous or unknown", () => {
    expect(matchPupil("Adam", pupils)).toBeNull();
    expect(matchPupil("Petr Svoboda", pupils)).toBeNull();
    expect(matchPupil("", pupils)).toBeNull();
  });
});

describe("nickname on a printed propustka", () => {
  const pupils = [
    { id: "a", first_name: "Adam", last_name: "Bílý", nickname: "Modrá vydra" },
    { id: "b", first_name: "Eva", last_name: "Malá", nickname: "Zelená sova" },
  ];
  it("matches the whole nickname, with or without accents", () => {
    expect(matchPupil("Modrá vydra", pupils)).toBe("a");
    expect(matchPupil("ZELENA SOVA", pupils)).toBe("b");
    expect(matchPupil("Modrá", pupils)).toBeNull();
  });
});

describe("pupil codes used as nicknames", () => {
  const pupils = Array.from({ length: 13 }, (_, i) => ({
    id: `p${i + 1}`,
    first_name: `Jméno${i}`,
    last_name: `Příjmení${i}`,
    nickname: `B${String(i + 1).padStart(2, "0")}`,
  }));
  it("tells B01 from B11 and finds the code among other words on the sheet", () => {
    expect(matchPupil("B01", pupils)).toBe("p1");
    expect(matchPupil("B11", pupils)).toBe("p11");
    expect(matchPupil("ŽLUTÁ TŘÍDA B02", pupils)).toBe("p2");
    expect(matchPupil("Kód B.2", pupils)).toBe("p2");
    expect(matchPupil("B 1", pupils)).toBe("p1");
    expect(matchPupil("B", pupils)).toBeNull();
    expect(matchPupil("b1", pupils)).toBe("p1");
  });
});
