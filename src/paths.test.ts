import { describe, expect, it } from "vitest";
import { tabTitle } from "./paths";

describe("tabTitle", () => {
  it("shows Untitled for tabs without a path", () => {
    expect(tabTitle("")).toBe("Untitled");
  });

  it("cuts the directory on both separators", () => {
    expect(tabTitle("/home/user/note.md")).toBe("note.md");
    expect(tabTitle("C:\\Users\\note.md")).toBe("note.md");
  });

  it("keeps the whole path when no separator is present", () => {
    expect(tabTitle("note.md")).toBe("note.md");
  });

  it("prefers the last separator over earlier ones", () => {
    expect(tabTitle("a/b\\c.md")).toBe("c.md");
  });
});
