import { describe, expect, it } from "vitest";

import {
  extractWebSearchStats,
  isAllTimeDue,
  summarizeToolCalls,
  summarizeUserActivity,
  sumCreditsByEmailDomain,
} from "./advancedMetrics.js";

describe("sumCreditsByEmailDomain", () => {
  it("sums tokenCredits per email domain", () => {
    const userIdToEmail = new Map([
      ["u1", "alice@acme.com"],
      ["u2", "bob@acme.com"],
      ["u3", "carol@other.io"],
    ]);
    const balances = [
      { user: "u1", tokenCredits: 1000 },
      { user: "u2", tokenCredits: 500 },
      { user: "u3", tokenCredits: 250 },
    ];

    const byDomain = new Map(sumCreditsByEmailDomain(balances, userIdToEmail).map((r) => [r.domain, r.credits]));

    expect(byDomain.get("acme.com")).toBe(1500);
    expect(byDomain.get("other.io")).toBe(250);
  });

  it("buckets users with an unmapped id under 'unknown'", () => {
    const balances = [
      { user: "ghost1", tokenCredits: 10 },
      { user: "ghost2", tokenCredits: 5 },
    ];

    expect(sumCreditsByEmailDomain(balances, new Map())).toEqual([{ domain: "unknown", credits: 15 }]);
  });

  it("treats null or undefined tokenCredits as zero", () => {
    const userIdToEmail = new Map([["u1", "a@x.com"]]);
    const balances = [
      { user: "u1", tokenCredits: null },
      { user: "u1", tokenCredits: undefined },
    ];

    expect(sumCreditsByEmailDomain(balances, userIdToEmail)).toEqual([{ domain: "x.com", credits: 0 }]);
  });

  it("returns an empty array when there are no balances", () => {
    expect(sumCreditsByEmailDomain([], new Map())).toEqual([]);
  });
});

describe("extractWebSearchStats", () => {
  it("maps populated total and uniqueUsers branches", () => {
    const facetResult = [{ total: [{ count: 42 }], uniqueUsers: [{ count: 7 }] }];

    expect(extractWebSearchStats(facetResult)).toEqual({ total: 42, uniqueUsers: 7 });
  });

  it("returns zeros when no web search calls match (empty branches)", () => {
    expect(extractWebSearchStats([{ total: [], uniqueUsers: [] }])).toEqual({ total: 0, uniqueUsers: 0 });
  });

  it("tolerates an empty facet result array", () => {
    expect(extractWebSearchStats([])).toEqual({ total: 0, uniqueUsers: 0 });
  });

  it("tolerates missing branches and undefined input", () => {
    expect(extractWebSearchStats([{}])).toEqual({ total: 0, uniqueUsers: 0 });
    expect(extractWebSearchStats(undefined)).toEqual({ total: 0, uniqueUsers: 0 });
  });
});

describe("summarizeUserActivity", () => {
  const row = (
    id: string,
    n1: number,
    n7: number,
    n30: number,
    days7: number,
    days30: number,
    up30 = 0,
    down30 = 0,
  ) => ({ _id: id, n1, n7, n30, days7, days30, up30, down30 });

  it("derives window counts, regulars, tiers and feedback from per-user rows", () => {
    const s = summarizeUserActivity([
      row("a", 2, 5, 60, 3, 12, 1, 0),
      row("b", 0, 4, 12, 2, 5, 0, 2),
      row("c", 0, 0, 3, 0, 1),
    ]);
    expect([s.msgs1d, s.msgs7d, s.msgs30d]).toEqual([2, 9, 75]);
    expect(s.users1d).toEqual(["a"]);
    expect(s.users7d).toEqual(["a", "b"]);
    expect(s.users30d).toEqual(["a", "b", "c"]);
    expect(s.weeklyRegulars).toBe(1);
    expect(s.monthlyRegulars).toBe(2);
    expect(Object.fromEntries(s.powerTiers)).toEqual({ heavy: 1, medium: 1, light: 1 });
    expect(s.feedbackByUser30d).toEqual([
      { user: "a", rating: "thumbsUp", count: 1 },
      { user: "b", rating: "thumbsDown", count: 2 },
    ]);
  });

  it("puts tier boundaries where the old $bucket did ([1,10), [10,50), [50,∞))", () => {
    const tiers = (n30: number) => [...summarizeUserActivity([row("u", 0, 0, n30, 0, 1)]).powerTiers.keys()];
    expect(tiers(9)).toEqual(["light"]);
    expect(tiers(10)).toEqual(["medium"]);
    expect(tiers(49)).toEqual(["medium"]);
    expect(tiers(50)).toEqual(["heavy"]);
  });

  it("returns empty results for no activity", () => {
    const s = summarizeUserActivity([]);
    expect(s.users30d).toEqual([]);
    expect(s.powerTiers.size).toBe(0);
  });
});

describe("summarizeToolCalls", () => {
  it("splits MCP and web search calls and counts distinct users", () => {
    const s = summarizeToolCalls([
      { _id: { tool: "search_mcp_jira", user: "u1" }, count: 3 },
      { _id: { tool: "search_mcp_jira", user: "u2" }, count: 1 },
      { _id: { tool: "read_mcp_drive", user: "u1" }, count: 2 },
      { _id: { tool: "web_search", user: "u2" }, count: 4 },
      { _id: { tool: "execute_code", user: "u3" }, count: 5 },
      { _id: { tool: null, user: "u3" }, count: 1 },
    ]);
    expect(s.total).toBe(16);
    expect(s.mcpTotal).toBe(6);
    expect(Object.fromEntries(s.mcpByTool)).toEqual({ search_mcp_jira: 4, read_mcp_drive: 2 });
    expect(s.mcpUniqueUsers).toBe(2);
    expect(Object.fromEntries(s.mcpUniqueUsersByTool)).toEqual({ search_mcp_jira: 2, read_mcp_drive: 1 });
    expect(s.webSearchTotal).toBe(4);
    expect(s.webSearchUniqueUsers).toBe(1);
  });
});

describe("isAllTimeDue", () => {
  const MIN = 60_000;

  it("runs on the first tick", () => {
    expect(isAllTimeDue(1_000, 0, 60 * MIN, 5 * MIN)).toBe(true);
  });

  it("runs every tick when the all-time interval equals the advanced interval, despite jitter", () => {
    expect(isAllTimeDue(10 * MIN - 50, 5 * MIN, 5 * MIN, 5 * MIN)).toBe(true);
  });

  it("waits for the all-time interval otherwise", () => {
    const start = 5 * MIN;
    expect(isAllTimeDue(start + 55 * MIN, start, 60 * MIN, 5 * MIN)).toBe(false);
    expect(isAllTimeDue(start + 60 * MIN - 50, start, 60 * MIN, 5 * MIN)).toBe(true);
  });
});
