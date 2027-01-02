import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { resetConfigForTests } from "../config.js";
import { Agent, Conversation, Message, Transaction, User } from "../models/index.js";

import {
  advancedGauges,
  emailDomainExpr,
  resetAllTimeScheduleForTests,
  updateAdvancedMetrics,
} from "./advancedMetrics.js";
import { extractEmailDomain } from "./util.js";

let mongod: MongoMemoryServer;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
}, 120_000);

afterAll(async () => {
  await mongoose.disconnect();
  await mongod.stop();
});

const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

const alice = new mongoose.Types.ObjectId();
const bob = new mongoose.Types.ObjectId();
const carol = new mongoose.Types.ObjectId();

function toolCall(name: string) {
  return { type: "tool_call", tool_call: { name } };
}

beforeEach(async () => {
  const now = Date.now();
  const ago = (ms: number) => new Date(now - ms);

  // Raw inserts so explicit createdAt values are kept (Mongoose timestamps
  // would overwrite them).
  await User.collection.insertMany([
    { _id: alice, email: "alice@acme.com", provider: "openid", createdAt: ago(90 * DAY) },
    { _id: bob, email: "bob@acme.com", provider: "openid", createdAt: ago(90 * DAY) },
    { _id: carol, email: "carol@other.io", provider: "local", createdAt: ago(2 * DAY) },
  ]);
  await Agent.collection.insertOne({ id: "agent_abc", name: "Helper", author: alice });
  await Conversation.collection.insertMany([
    { conversationId: "c1", user: String(alice), messages: [], createdAt: ago(2 * HOUR) },
    { conversationId: "c2", user: String(bob), agent_id: "agent_abc", messages: [], createdAt: ago(3 * DAY) },
  ]);
  await Message.collection.insertMany([
    {
      messageId: "m1",
      conversationId: "c1",
      user: String(alice),
      model: "gpt-4o",
      isCreatedByUser: false,
      tokenCount: 10,
      feedback: { rating: "thumbsUp" },
      createdAt: ago(1 * MIN),
    },
    {
      messageId: "m2",
      conversationId: "c1",
      user: String(alice),
      isCreatedByUser: true,
      tokenCount: 5,
      createdAt: ago(2 * HOUR),
    },
    {
      messageId: "m3",
      conversationId: "c2",
      user: String(bob),
      model: "agent_abc",
      isCreatedByUser: false,
      error: true,
      tokenCount: 20,
      content: [toolCall("search_mcp_jira"), { type: "text", text: "hi" }],
      createdAt: ago(3 * DAY),
    },
    {
      messageId: "m4",
      conversationId: "c3",
      user: String(bob),
      model: "gpt-4o",
      isCreatedByUser: false,
      feedback: { rating: "thumbsDown" },
      content: [toolCall("web_search")],
      createdAt: ago(10 * DAY),
    },
    {
      messageId: "m5",
      conversationId: "c4",
      user: String(carol),
      model: "agent_abc",
      isCreatedByUser: false,
      feedback: { rating: "thumbsUp", tag: "accurate" },
      content: [toolCall("web_search")],
      createdAt: ago(60 * DAY),
    },
  ]);
  await Transaction.collection.insertMany([
    {
      user: alice,
      conversationId: "c2",
      model: "gpt-4o",
      tokenType: "prompt",
      rawAmount: -1000,
      rate: 2,
      createdAt: ago(1 * HOUR),
    },
    {
      user: bob,
      conversationId: "c1",
      model: "gpt-4o",
      tokenType: "completion",
      rawAmount: -500,
      tokenValue: -3000,
      createdAt: ago(40 * DAY),
    },
  ]);
  resetAllTimeScheduleForTests();
});

afterEach(async () => {
  await Promise.all(
    [User, Agent, Conversation, Message, Transaction].map((m) => (m as mongoose.Model<unknown>).deleteMany({})),
  );
  delete process.env.ALLTIME_REFRESH_INTERVAL;
  delete process.env.ADVANCED_REFRESH_INTERVAL;
  resetConfigForTests();
});

type Readable = { get(): Promise<{ values: Array<{ labels: Record<string, unknown>; value: number }> }> };

async function value(gauge: Readable, labels: Record<string, string> = {}): Promise<number | undefined> {
  const snapshot = await gauge.get();
  const entries = Object.entries(labels);
  return snapshot.values.find((v) => entries.every(([k, val]) => v.labels[k] === val))?.value;
}

describe("updateAdvancedMetrics", () => {
  it("derives windowed message metrics from the 30-day scans", async () => {
    await updateAdvancedMetrics();

    expect(await value(advancedGauges.activeUserCount)).toBe(1);
    expect(await value(advancedGauges.uniqueUserCount1d)).toBe(1);
    expect(await value(advancedGauges.uniqueUserCount7d)).toBe(2);
    expect(await value(advancedGauges.uniqueUserCount30d)).toBe(2);
    expect(await value(advancedGauges.messagesTotal24h)).toBe(2);
    expect(await value(advancedGauges.messagesTotal7d)).toBe(3);
    expect(await value(advancedGauges.messagesTotal30d)).toBe(4);
    expect(await value(advancedGauges.uniqueUserCount30dByDomain, { email_domain: "acme.com" })).toBe(2);
    expect(await value(advancedGauges.messageErrorRateByModel, { model: "agent_abc" })).toBe(100);
    expect(await value(advancedGauges.messageErrorRate30d)).toBe(25);
    expect(await value(advancedGauges.feedbackThumbsUpPercentByModel30d, { model: "gpt-4o" })).toBe(50);
    expect(await value(advancedGauges.agentUniqueUsers30d, { agent: "Helper" })).toBe(1);
    expect(await value(advancedGauges.mcpToolCallCount30d)).toBe(1);
    expect(await value(advancedGauges.mcpUtilizationPercent30d)).toBe(50);
    expect(await value(advancedGauges.webSearchCallCount30d)).toBe(1);
    const thumbsDownAcme = { email_domain: "acme.com", rating: "thumbsDown" };
    expect(await value(advancedGauges.feedbackCountByDomain30d, thumbsDownAcme)).toBe(1);
    expect(await value(advancedGauges.transactionCost24h)).toBeCloseTo(0.002);
    expect(await value(advancedGauges.transactionCost30d)).toBeCloseTo(0.002);
    expect(await value(advancedGauges.userCountByDomain, { email_domain: "acme.com" })).toBe(2);
  });

  it("derives all-time metrics from the single-pass facets", async () => {
    await updateAdvancedMetrics();

    expect(await value(advancedGauges.uniqueUserCount)).toBe(3);
    expect(await value(advancedGauges.errorMessageCount)).toBe(1);
    expect(await value(advancedGauges.messageTokenSum)).toBe(35);
    expect(await value(advancedGauges.messageFeedbackThumbsUpTotal)).toBe(2);
    expect(await value(advancedGauges.messageFeedbackThumbsDownTotal)).toBe(1);
    expect(await value(advancedGauges.feedbackCountByTag, { tag: "accurate", rating: "thumbsUp" })).toBe(1);
    expect(await value(advancedGauges.webSearchCallCount)).toBe(2);
    expect(await value(advancedGauges.webSearchUniqueUsers)).toBe(2);
    expect(await value(advancedGauges.agentUsageCount, { agent: "Helper" })).toBe(2);
    expect(await value(advancedGauges.agentUniqueUsersCount, { agent: "Helper" })).toBe(2);
    expect(await value(advancedGauges.deployedModelUsageCount, { model: "gpt-4o" })).toBe(2);
    expect(await value(advancedGauges.deployedModelNamesCount)).toBe(1);
    expect(await value(advancedGauges.transactionTokenSum)).toBe(1500);
    expect(await value(advancedGauges.transactionCostTotalUSD)).toBeCloseTo(0.005);
    expect(await value(advancedGauges.transactionCostByAgent, { agent: "Helper" })).toBeCloseTo(0.002);
    expect(await value(advancedGauges.transactionCostByEmailDomain, { email_domain: "acme.com" })).toBeCloseTo(0.005);
  });

  it("keeps all-time gauges between ALLTIME_REFRESH_INTERVAL runs while windowed ones refresh", async () => {
    process.env.ADVANCED_REFRESH_INTERVAL = String(5 * MIN);
    process.env.ALLTIME_REFRESH_INTERVAL = String(HOUR);
    resetConfigForTests();

    await updateAdvancedMetrics();
    expect(await value(advancedGauges.errorMessageCount)).toBe(1);

    await Message.collection.insertOne({
      messageId: "m6",
      conversationId: "c1",
      user: String(alice),
      error: true,
      createdAt: new Date(),
    });
    await updateAdvancedMetrics();

    expect(await value(advancedGauges.messagesTotal24h)).toBe(3);
    expect(await value(advancedGauges.errorMessageCount)).toBe(1);
  });
});

describe("emailDomainExpr", () => {
  it("matches extractEmailDomain on edge cases", async () => {
    const cases: unknown[] = [
      "alice@acme.com",
      "Bob@ACME.Com",
      "@acme.com",
      "alice@",
      "no-at-sign",
      "",
      "a@b@c.com",
      "x@y",
      null,
      42,
    ];
    const rows = await mongoose.connection
      .db!.aggregate([
        { $documents: cases.map((e, i) => ({ i, e })) },
        { $project: { i: 1, d: emailDomainExpr("$e") } },
      ])
      .toArray();
    const byIndex = new Map(rows.map((r) => [r.i as number, r.d as string]));
    cases.forEach((e, i) => {
      expect(byIndex.get(i), JSON.stringify(e)).toBe(extractEmailDomain(e as string));
    });
  });
});
