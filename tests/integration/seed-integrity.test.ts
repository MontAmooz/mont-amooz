// Integration test — seed integrity (P13)
// Guards future seed regressions: if the seed's footprint ever shrinks below
// the beta thresholds, this fails loudly instead of a silent demo-looking app.
import { describe, test, expect } from "vitest";
import fs from "node:fs";
import { api, getSeedCounts } from "../helpers/server";
import { isPamphletFormat } from "@/lib/constants";
import { validateContent } from "../../src/lib/server/pamphlet-engine";

const baseUrl = () => fs.readFileSync("/tmp/oeg-test-url.txt", "utf8").trim();

describe("Seed integrity (P13)", () => {
  test("seed produces the beta-scale minimum counts", async () => {
    const counts = await getSeedCounts(baseUrl());
    expect(counts.pamphlets).toBeGreaterThanOrEqual(40);
    expect(counts.exams).toBeGreaterThanOrEqual(10);
    expect(counts.courses).toBeGreaterThanOrEqual(15);
    expect(counts.slots).toBeGreaterThanOrEqual(50);
    expect(counts.users).toBeGreaterThanOrEqual(7);
  });

  test("seed includes a demo sample for every pamphlet format (P93.12)", async () => {
    const res = await api<{ items: Array<{ id: string; title: string }> }>(
      baseUrl(),
      `/api/v1/pamphlets?query=${encodeURIComponent("جزوهٔ نمونه")}&pageSize=48`
    );
    expect(res.status).toBe(200);
    const expected = [
      ["markdown", "جزوهٔ نمونه — قالب Markdown"],
      ["html", "جزوهٔ نمونه — قالب HTML"],
      ["latex", "جزوهٔ نمونه — قالب LaTeX"],
      ["typst", "جزوهٔ نمونه — قالب Typst"],
    ] as const;
    for (const [format, title] of expected) {
      const item = res.data.items.find((p) => p.title === title);
      expect(item, title).toBeTruthy();
      const detail = await api<{ format: string; content: string; renderedHtml: string | null }>(
        baseUrl(),
        `/api/v1/pamphlets/${item!.id}`
      );
      expect(detail.status).toBe(200);
      expect(detail.data.format).toBe(format);
      expect(isPamphletFormat(detail.data.format)).toBe(true);
      if (!isPamphletFormat(detail.data.format)) continue;
      expect(validateContent(detail.data.format, detail.data.content)).toBeNull();
      if (format === "html") expect(detail.data.renderedHtml).toBeTruthy();
    }
  });
});
