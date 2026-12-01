/** Lists show real people's items first and at most ONE practice-trader item. */
import { describe, it, expect } from "vitest";
import { realPeopleFirst } from "../../src/lib/practice";

const item = (id: string, practice: boolean) => ({ id, practice });
const isPractice = (i: { practice: boolean }) => i.practice;

describe("realPeopleFirst", () => {
  it("shows just one practice item when nobody real has posted yet", () => {
    const list = [item("m1", true), item("m2", true), item("m3", true)];
    expect(realPeopleFirst(list, isPractice).map((i) => i.id)).toEqual(["m1"]);
  });

  it("puts real people first and still only one practice item", () => {
    const list = [item("m1", true), item("a", false), item("m2", true), item("b", false)];
    expect(realPeopleFirst(list, isPractice).map((i) => i.id)).toEqual(["a", "b", "m1"]);
  });

  it("can hide practice items completely, and cap real ones", () => {
    const list = [item("a", false), item("m1", true), item("b", false), item("c", false)];
    expect(realPeopleFirst(list, isPractice, 2, 0).map((i) => i.id)).toEqual(["a", "b"]);
  });
});
