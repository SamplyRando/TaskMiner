import { describe, expect, it } from "vitest";

import { reaches, resolveDependencies, withoutLoops } from "@/lib/dependencies";

// 3 waits for 2, which waits for 1.
const chain = new Map([
  [1, []],
  [2, [1]],
  [3, [2]],
]);

describe("dependencies", () => {
  it("follows indirect prerequisites, even through a loop", () => {
    expect(reaches(chain, 3, 1)).toBe(true);
    expect(reaches(chain, 1, 3)).toBe(false);
    const loop = new Map([
      [1, [2]],
      [2, [1]],
    ]);
    expect(reaches(loop, 1, 9)).toBe(false);
  });

  it("never offers a prerequisite that would create a loop", () => {
    expect(withoutLoops(chain, 1, [1, 2, 3])).toEqual([]);
    expect(withoutLoops(chain, 3, [1, 2, 3])).toEqual([1, 2]);
  });

  it("keeps the order of a chain when its middle is removed", () => {
    expect(resolveDependencies(chain, 3, (id) => id !== 2)).toEqual([1]);
    expect(resolveDependencies(chain, 3, () => false)).toEqual([]);
  });
});
