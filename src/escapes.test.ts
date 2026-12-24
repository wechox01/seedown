import { describe, expect, it } from "vitest";
import { unescapeExtended } from "./escapes";

describe("unescapeExtended", () => {
  it("passes plain text through", () => {
    expect(unescapeExtended("hello world")).toBe("hello world");
  });

  it("interprets the simple escapes", () => {
    expect(unescapeExtended("\\t\\n\\r\\f\\v\\0\\\\")).toBe(
      "\t\n\r\f\v\0\\",
    );
  });

  it("interprets \\xHH", () => {
    expect(unescapeExtended("\\x41")).toBe("A");
    expect(unescapeExtended("\\xZZ")).toBe("\\xZZ");
    expect(unescapeExtended("\\x4")).toBe("\\x4");
  });

  it("interprets \\uHHHH", () => {
    expect(unescapeExtended("\\u0041")).toBe("A");
    expect(unescapeExtended("\\uD83D\\uDE00")).toBe("😀");
  });

  it("interprets \\u{...}", () => {
    expect(unescapeExtended("\\u{1F600}")).toBe("😀");
    expect(unescapeExtended("\\u{110000}")).toBe("\\u{110000}");
    expect(unescapeExtended("\\u{}")).toBe("\\u{}");
  });

  it("keeps unknown escapes as typed", () => {
    expect(unescapeExtended("\\q")).toBe("\\q");
    expect(unescapeExtended("\\")).toBe("\\");
  });
});
