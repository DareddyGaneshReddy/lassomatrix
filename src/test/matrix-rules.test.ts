import { describe, expect, it } from "vitest";
import { defaultConfig, normalizeUrl, validateFile } from "@/services/matrix-api";
describe("Dataset and configuration rules", () => {
  it("accepts CSV, XLSX and XLS only", () => {
    for (const name of ["data.csv", "data.xlsx", "data.xls"])
      expect(validateFile({ name, size: 20 })).toBeNull();
    expect(validateFile({ name: "data.exe", size: 20 })).not.toBeNull();
  });
  it("rejects files exceeding the configured upload limit", () => {
    expect(validateFile({ name: "data.csv", size: 50 * 1024 * 1024 + 1 })).not.toBeNull();
    expect(validateFile({ name: "data.csv", size: 50 * 1024 * 1024 })).toBeNull();
  });
  it("rejects empty files", () => {
    expect(validateFile({ name: "data.csv", size: 0 })).not.toBeNull();
  });
  it("uses five folds and 20 percent validation by default", () => {
    expect(defaultConfig.folds).toBe(5);
    expect(defaultConfig.validation_pct).toBe(20);
  });
  it("never accepts credentials or executable protocols in the Python server address", () => {
    expect(() => normalizeUrl("javascript:alert(1)")).toThrow();
    expect(() => normalizeUrl("https://user:pass@example.com")).toThrow();
    expect(normalizeUrl("https://example.com/")).toBe("https://example.com");
  });
});
