// Integration tests — community feedback (P99 / ADR-0026):
// «نمی‌دانم» upload → reader votes → threshold → author suggestion → resolve.
import { describe, test, expect } from "vitest";
import fs from "node:fs";
import { api, createPamphlet, registerUser } from "../helpers/server";

const baseUrl = () => fs.readFileSync("/tmp/oeg-test-url.txt", "utf8").trim();
const LONG_CONTENT = "این یک محتوای آزمایشی با طول کافی است — بیش از سی نویسه برای اعتبارسنجی.\n";
const OK_EVIDENCE = { readingSeconds: 45, scrollPercent: 20 };

function feedbackJson(questionKey: string, value: unknown, evidence = OK_EVIDENCE) {
  return { questionKey, value, evidence };
}

describe("POST /pamphlets/[id]/feedback — guards", () => {
  test("unauthenticated → 401", async () => {
    const { cookie: author } = await registerUser(baseUrl());
    const id = await createPamphlet(baseUrl(), author);
    const r = await api(baseUrl(), `/api/v1/pamphlets/${id}/feedback`, {
      method: "POST",
      json: feedbackJson("HELPFUL", "بله"),
    });
    expect(r.status).toBe(401);
  });

  test("weak reading evidence → 400 «برای رأی دادن باید جزوه را کمی بخوانی»", async () => {
    const { cookie: author } = await registerUser(baseUrl());
    const id = await createPamphlet(baseUrl(), author);
    const { cookie } = await registerUser(baseUrl());
    const r = await api<{ error: string }>(baseUrl(), `/api/v1/pamphlets/${id}/feedback`, {
      method: "POST",
      cookie,
      json: feedbackJson("HELPFUL", "بله", { readingSeconds: 3, scrollPercent: 2 }),
    });
    expect(r.status).toBe(400);
    expect(r.data.error).toBe("برای رأی دادن باید جزوه را کمی بخوانی");
  });

  test("option outside the question's list → 400", async () => {
    const { cookie: author } = await registerUser(baseUrl());
    const id = await createPamphlet(baseUrl(), author);
    const { cookie } = await registerUser(baseUrl());
    const r = await api(baseUrl(), `/api/v1/pamphlets/${id}/feedback`, {
      method: "POST",
      cookie,
      json: feedbackJson("HELPFUL", "شاید"),
    });
    expect(r.status).toBe(400);
  });

  test("unknown pamphlet id → 404", async () => {
    const { cookie } = await registerUser(baseUrl());
    const r = await api(baseUrl(), "/api/v1/pamphlets/nope123/feedback", {
      method: "POST",
      cookie,
      json: feedbackJson("HELPFUL", "بله"),
    });
    expect(r.status).toBe(404);
  });
});

describe("«نمی‌دانم» upload + list filter", () => {
  test("empty subject/method/difficulty → published with nulls", async () => {
    const { cookie: author } = await registerUser(baseUrl());
    const id = await createPamphlet(baseUrl(), author, {
      subject: "",
      teachingMethod: "",
      difficulty: "",
      title: "جزوهٔ بی‌دسته برای جامعه",
    });
    const r = await api<{
      subject: string | null;
      teachingMethod: string | null;
      difficulty: string | null;
    }>(baseUrl(), `/api/v1/pamphlets/${id}`);
    expect(r.status).toBe(200);
    expect(r.data.subject).toBe(null);
    expect(r.data.teachingMethod).toBe(null);
    expect(r.data.difficulty).toBe(null);

    // فیلتر ویژه: awaitingCommunity=1 includes it
    const list = await api<{ items: Array<{ id: string }> }>(
      baseUrl(),
      "/api/v1/pamphlets?awaitingCommunity=1&pageSize=48"
    );
    expect(list.status).toBe(200);
    expect(list.data.items.some((p) => p.id === id)).toBe(true);

    // a concrete subject filter must NOT include it
    const subjectList = await api<{ items: Array<{ id: string }> }>(
      baseUrl(),
      "/api/v1/pamphlets?subject=ریاضی&pageSize=48"
    );
    expect(subjectList.data.items.some((p) => p.id === id)).toBe(false);
  });
});

describe("threshold → suggestion → resolve (full loop)", () => {
  test("10 valid votes create a suggestion; the author accepts it", async () => {
    const { cookie: author, user: authorUser } = await registerUser(baseUrl());
    const id = await createPamphlet(baseUrl(), author, { subject: "", title: "جزوهٔ حلقهٔ کامل" });

    // 10 readers vote SUBJECT=حسابان; one of them also votes twice (editable)
    for (let i = 0; i < 10; i++) {
      const { cookie } = await registerUser(baseUrl());
      const r = await api(baseUrl(), `/api/v1/pamphlets/${id}/feedback`, {
        method: "POST",
        cookie,
        json: feedbackJson("SUBJECT", i === 0 ? "ریاضی" : "حسابان"),
      });
      expect(r.status).toBe(200);
    }

    const detail = await api<{
      feedback: {
        summary: Array<{ questionKey: string; top: string | null; topPercent: number | null; validCount: number }>;
        conflicts: string[];
      };
      feedbackDistribution: { questions: Array<{ questionKey: string; validCount: number; counts: Record<string, number> }> } | null;
      feedbackSuggestions: Array<{ field: string; proposedValue: string; validVoteCount: number; status: string }>;
    }>(baseUrl(), `/api/v1/pamphlets/${id}`, { cookie: author });
    expect(detail.status).toBe(200);

    // public aggregate visible (≥3 valid votes)
    const subjectSummary = detail.data.feedback.summary.find((s) => s.questionKey === "SUBJECT");
    expect(subjectSummary?.top).toBe("حسابان");
    expect(subjectSummary?.validCount).toBe(10);
    expect(subjectSummary?.topPercent).toBe(90);

    // author-only: full distribution + pending suggestion
    expect(detail.data.feedbackDistribution).not.toBeNull();
    const suggestion = detail.data.feedbackSuggestions.find((s) => s.field === "subject");
    expect(suggestion?.proposedValue).toBe("حسابان");
    expect(suggestion?.status).toBe("PENDING");

    // the author got the suggestion notification
    const notes = await api<{ items: Array<{ type: string; title: string }> }>(
      baseUrl(),
      "/api/v1/notifications",
      { cookie: author }
    );
    expect(notes.data.items.some((n) => n.type === "FEEDBACK_SUGGESTION")).toBe(true);
    void authorUser;

    // a non-author cannot resolve
    const { cookie: outsider } = await registerUser(baseUrl());
    const forbidden = await api(baseUrl(), `/api/v1/pamphlets/${id}/feedback/resolve`, {
      method: "POST",
      json: { field: "subject", accept: true },
      cookie: outsider,
    });
    expect(forbidden.status).toBe(403);

    // the author accepts → pamphlet.subject becomes حسابان
    const resolved = await api<{ resolved: string; value: string }>(
      baseUrl(),
      `/api/v1/pamphlets/${id}/feedback/resolve`,
      { method: "POST", json: { field: "subject", accept: true }, cookie: author }
    );
    expect(resolved.status).toBe(200);
    expect(resolved.data.resolved).toBe("APPLIED");

    const after = await api<{ subject: string | null }>(baseUrl(), `/api/v1/pamphlets/${id}`);
    expect(after.data.subject).toBe("حسابان");

    // resolving again → no pending suggestion left
    const again = await api(baseUrl(), `/api/v1/pamphlets/${id}/feedback/resolve`, {
      method: "POST",
      json: { field: "subject", accept: true },
      cookie: author,
    });
    expect(again.status).toBe(400);
  });

  test("the author declines → the stored value stays, the slot closes (review #1/#4)", async () => {
    const { cookie: author } = await registerUser(baseUrl());
    // stored value ریاضی; the community votes حسابان
    const id = await createPamphlet(baseUrl(), author, { subject: "ریاضی", title: "جزوهٔ مسیر رد" });
    for (let i = 0; i < 10; i++) {
      const { cookie } = await registerUser(baseUrl());
      await api(baseUrl(), `/api/v1/pamphlets/${id}/feedback`, {
        method: "POST",
        cookie,
        json: feedbackJson("SUBJECT", "حسابان"),
      });
    }
    const before = await api<{ subject: string | null; feedbackSuggestions: unknown[] }>(
      baseUrl(),
      `/api/v1/pamphlets/${id}`,
      { cookie: author }
    );
    expect(before.data.feedbackSuggestions.some((s) => (s as { field: string }).field === "subject")).toBe(true);

    const declined = await api<{ resolved: string }>(
      baseUrl(),
      `/api/v1/pamphlets/${id}/feedback/resolve`,
      { method: "POST", json: { field: "subject", accept: false }, cookie: author }
    );
    expect(declined.status).toBe(200);
    expect(declined.data.resolved).toBe("DISMISSED");

    // the pamphlet still says ریاضی — a dismissal never writes the proposal
    const after = await api<{ subject: string | null; feedbackSuggestions: unknown[] }>(
      baseUrl(),
      `/api/v1/pamphlets/${id}`,
      { cookie: author }
    );
    expect(after.data.subject).toBe("ریاضی");
    expect(after.data.feedbackSuggestions.find((s) => (s as { field: string }).field === "subject")).toBeUndefined();

    // few new votes (below the reopen gap) do not resurrect the slot
    for (let i = 0; i < 3; i++) {
      const { cookie } = await registerUser(baseUrl());
      await api(baseUrl(), `/api/v1/pamphlets/${id}/feedback`, {
        method: "POST",
        cookie,
        json: feedbackJson("SUBJECT", "حسابان"),
      });
    }
    const still = await api<{ feedbackSuggestions: unknown[] }>(baseUrl(), `/api/v1/pamphlets/${id}`, {
      cookie: author,
    });
    expect(still.data.feedbackSuggestions.find((s) => (s as { field: string }).field === "subject")).toBeUndefined();
  });
});

describe("daily cap (20 new feedbacks / 24h)", () => {
  test("21st new feedback row → 400 «سقف بازخورد روزانه»", async () => {
    const { cookie: author } = await registerUser(baseUrl());
    const { cookie: voter } = await registerUser(baseUrl());
    const ids: string[] = [];
    for (let i = 0; i < 20; i++) {
      ids.push(await createPamphlet(baseUrl(), author, { subject: "" }));
    }
    for (const pid of ids) {
      const r = await api(baseUrl(), `/api/v1/pamphlets/${pid}/feedback`, {
        method: "POST",
        json: feedbackJson("HELPFUL", "بله"),
        cookie: voter,
      });
      expect(r.status).toBe(200);
    }
    const over = await createPamphlet(baseUrl(), author, { subject: "" });
    const r21 = await api<{ error: string }>(baseUrl(), `/api/v1/pamphlets/${over}/feedback`, {
      method: "POST",
      json: feedbackJson("HELPFUL", "بله"),
      cookie: voter,
    });
    expect(r21.status).toBe(400);
    expect(r21.data.error).toBe("سقف بازخورد روزانه پر شده است؛ فردا دوباره");
  });
});
