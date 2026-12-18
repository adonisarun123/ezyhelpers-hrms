import { describe, expect, it } from "vitest";
import { addToDraw, assign, draw, removeFromDraw, validate, type DrawInput, type DrawPerson, type LiveLink } from "./draw";

const person = (id: number, department: string | null = null, manager: number | null = null): DrawPerson =>
  ({ id, name: `P${id}`, employeeId: 100 + id, department, managerEmployeeId: manager });

const base = (people: DrawPerson[], over: Partial<DrawInput> = {}): DrawInput => ({
  people, rules: { department: "off", manager: "off", mutual: "off" }, exclusions: [], ...over,
});

describe("assign (Hungarian)", () => {
  it("finds the cheapest assignment", () => {
    const cols = assign([[4, 1, 3], [2, 0, 5], [3, 2, 2]]);
    const total = cols.reduce((s, c, i) => s + [[4, 1, 3], [2, 0, 5], [3, 2, 2]][i][c], 0);
    expect(total).toBe(5);
  });
});

describe("draw", () => {
  it("needs at least three people", () => {
    const r = draw(base([person(1), person(2)]));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe("TOO_FEW");
  });

  it("gives every person exactly one recipient, never themselves, for many sizes", () => {
    for (const n of [3, 4, 5, 7, 10, 31, 150]) {
      const input = base(Array.from({ length: n }, (_, i) => person(i + 1)), { rules: { department: "off", manager: "off", mutual: "require" } });
      const r = draw(input);
      expect(r.ok).toBe(true);
      if (r.ok) expect(validate(r.pairs, input)).toEqual([]);
    }
  });

  it("is random: repeated draws differ", () => {
    const input = base(Array.from({ length: 12 }, (_, i) => person(i + 1)));
    const seen = new Set<string>();
    for (let k = 0; k < 10; k++) {
      const r = draw(input);
      if (r.ok) seen.add(JSON.stringify([...r.pairs].sort((a, b) => a[0] - b[0])));
    }
    expect(seen.size).toBeGreaterThan(5);
  });

  it("keeps departments apart when required", () => {
    const people = [person(1, "Sales"), person(2, "sales "), person(3, "Ops"), person(4, "Ops"), person(5, "Tech"), person(6, "Tech")];
    const input = base(people, { rules: { department: "require", manager: "off", mutual: "off" } });
    for (let k = 0; k < 20; k++) {
      const r = draw(input);
      expect(r.ok).toBe(true);
      if (r.ok) expect(validate(r.pairs, input)).toEqual([]);
    }
  });

  it("explains an impossible department rule (3 sales, 2 design)", () => {
    const people = [person(1, "Sales"), person(2, "Sales"), person(3, "Sales"), person(4, "Design"), person(5, "Design")];
    const r = draw(base(people, { rules: { department: "require", manager: "off", mutual: "off" } }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe("NO_SOLUTION");
  });

  it("only prefers departments apart when set to prefer, and counts the misses", () => {
    const people = [person(1, "Sales"), person(2, "Sales"), person(3, "Sales"), person(4, "Design"), person(5, "Design")];
    const input = base(people, { rules: { department: "prefer", manager: "off", mutual: "off" } });
    const r = draw(input);
    expect(r.ok).toBe(true);
    // 3 sales can only give to 2 designers, so at least one sales person gives within sales.
    if (r.ok) expect(r.unmet.department).toBe(1);
  });

  it("keeps managers and their direct reports apart", () => {
    const people = [person(1), person(2, null, 101), person(3, null, 101), person(4, null, 101), person(5)];
    const input = base(people, { rules: { department: "off", manager: "require", mutual: "off" } });
    for (let k = 0; k < 20; k++) {
      const r = draw(input);
      expect(r.ok).toBe(true);
      if (r.ok) {
        expect(validate(r.pairs, input)).toEqual([]);
        expect(r.pairs.get(1)).toBe(5);
        expect(r.pairs.get(2)).not.toBe(1);
      }
    }
  });

  it("respects one-way and two-way keep-apart pairs", () => {
    const people = [1, 2, 3, 4].map((i) => person(i));
    const input = base(people, { exclusions: [{ from: 1, to: 2, both: true }, { from: 3, to: 4, both: false }] });
    for (let k = 0; k < 30; k++) {
      const r = draw(input);
      expect(r.ok).toBe(true);
      if (r.ok) {
        expect(r.pairs.get(1)).not.toBe(2);
        expect(r.pairs.get(2)).not.toBe(1);
        expect(r.pairs.get(3)).not.toBe(4);
      }
    }
  });

  it("never has two people giving to each other when required", () => {
    const input = base([1, 2, 3, 4].map((i) => person(i)), { rules: { department: "off", manager: "off", mutual: "require" } });
    for (let k = 0; k < 30; k++) {
      const r = draw(input);
      expect(r.ok).toBe(true);
      if (r.ok) for (const [g, rcp] of r.pairs) expect(r.pairs.get(rcp)).not.toBe(g);
    }
  });

  it("avoids last year's pairs where it can", () => {
    const people = [1, 2, 3, 4, 5].map((i) => person(i));
    const previous: Array<[number, number]> = [[101, 102], [102, 103], [103, 104], [104, 105], [105, 101]];
    const r = draw(base(people, { previous }));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.unmet.repeat).toBe(0);
  });

  it("draws 500 people quickly", () => {
    const people = Array.from({ length: 500 }, (_, i) => person(i + 1, `D${i % 9}`));
    const input = base(people, { rules: { department: "prefer", manager: "off", mutual: "prefer" } });
    const t = Date.now();
    const r = draw(input);
    expect(r.ok).toBe(true);
    expect(Date.now() - t).toBeLessThan(10_000);
    if (r.ok) expect(validate(r.pairs, input)).toEqual([]);
  });
});

describe("validate", () => {
  it("catches a missing recipient and a self-match", () => {
    const input = base([1, 2, 3].map((i) => person(i)));
    expect(validate(new Map([[1, 1], [2, 3], [3, 2]]), input).length).toBeGreaterThan(0);
    expect(validate(new Map([[1, 2], [2, 2], [3, 1]]), input).length).toBeGreaterThan(0);
    expect(validate(new Map([[1, 2], [2, 3], [3, 1]]), input)).toEqual([]);
  });
});

describe("changes after the draw", () => {
  const links = (pairs: Array<[number, number]>, extra: Partial<LiveLink> = {}): LiveLink[] =>
    pairs.map(([giver, recipient]) => ({ giver, recipient, opened: false, committed: false, ...extra }));

  it("removing someone joins up their Santa and their recipient", () => {
    const input = base([1, 2, 3, 4].map((i) => person(i)));
    const r = removeFromDraw(links([[1, 2], [2, 3], [3, 4], [4, 1]]), 2, input);
    expect(r).toMatchObject({ ok: true, add: [[1, 3]] });
  });

  it("won't silently move a gift that's already bought", () => {
    const input = base([1, 2, 3, 4].map((i) => person(i)));
    const l = links([[1, 2], [2, 3], [3, 4], [4, 1]]);
    l[0].committed = true;
    expect(removeFromDraw(l, 2, input).ok).toBe(false);
    expect(removeFromDraw(l, 2, input, true).ok).toBe(true);
  });

  it("won't remove someone from a two-person loop", () => {
    const input = base([1, 2, 3, 4].map((i) => person(i)));
    expect(removeFromDraw(links([[1, 2], [2, 1], [3, 4], [4, 3]]), 2, input).ok).toBe(false);
  });

  it("adds a late joiner next to a giver who hasn't opened their card", () => {
    const input = base([1, 2, 3].map((i) => person(i)));
    const l = links([[1, 2], [2, 3], [3, 1]], { opened: true });
    l[1].opened = false;
    const r = addToDraw(l, person(9), input);
    expect(r).toMatchObject({ ok: true, remove: [[2, 3]], add: [[2, 9], [9, 3]] });
  });

  it("can't add anyone when every gift is bought", () => {
    const input = base([1, 2, 3].map((i) => person(i)));
    expect(addToDraw(links([[1, 2], [2, 3], [3, 1]], { committed: true }), person(9), input).ok).toBe(false);
  });
});
