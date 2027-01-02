import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { Message, Transaction } from "../models/index.js";

import { advancedGauges, resetAllTimeScheduleForTests } from "./advancedMetrics.js";
import { updateAdvancedMetricsTimed, updateBasicMetricsTimed } from "./index.js";

let mongod: MongoMemoryServer;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
}, 120_000);

afterAll(async () => {
  await mongoose.disconnect();
  await mongod.stop();
});

beforeEach(() => {
  // Every scrape here should run the all-time queries too, as a first scrape does.
  resetAllTimeScheduleForTests();
  advancedGauges.exporterScrapeErrorsTotal.reset();
  advancedGauges.exporterLastSuccessfulScrapeTimestamp.reset();
});

afterEach(async () => {
  vi.restoreAllMocks();
  await mongoose.connection.db!.dropDatabase();
});

async function errorCount(group: string): Promise<number> {
  const { values } = await advancedGauges.exporterScrapeErrorsTotal.get();
  return values.find((v) => v.labels.metric_group === group)?.value ?? 0;
}

async function hasSuccess(group: string): Promise<boolean> {
  const { values } = await advancedGauges.exporterLastSuccessfulScrapeTimestamp.get();
  return values.some((v) => v.labels.metric_group === group);
}

/** Makes the message queries each scrape depends on fail: counts (basic) or aggregations (advanced). */
function failMessages(group: string) {
  return group === "basic"
    ? vi.spyOn(Message.collection, "countDocuments").mockRejectedValue(new Error("mongo down"))
    : vi.spyOn(Message.collection, "aggregate").mockImplementation(() => {
        throw new Error("mongo down");
      });
}

describe.each([
  ["basic", updateBasicMetricsTimed],
  ["advanced", updateAdvancedMetricsTimed],
])("%s scrape health", (group, update) => {
  it("counts a failed scrape as an error, then recovers", async () => {
    const spy = failMessages(group);
    await expect(update()).resolves.toBeUndefined();
    expect(await errorCount(group)).toBe(1);
    expect(await hasSuccess(group)).toBe(false);

    spy.mockRestore();
    resetAllTimeScheduleForTests();
    await update();
    expect(await errorCount(group)).toBe(1);
    expect(await hasSuccess(group)).toBe(true);
  });
});

describe("shared transaction cost aggregation", () => {
  // The all-time transactions $facet, which carries every cost breakdown.
  const isCostFacet = (pipeline: unknown): boolean => JSON.stringify(pipeline).includes('"byModelTypeDomain"');

  /** Fails only the shared cost aggregation; other pipelines run normally. */
  function failCostFacet(): void {
    const original = Transaction.collection.aggregate.bind(Transaction.collection);
    vi.spyOn(Transaction.collection, "aggregate").mockImplementation((...args: Parameters<typeof original>) => {
      if (isCostFacet(args[0])) {
        throw new Error("cost facet failed");
      }
      return original(...args);
    });
  }

  it("runs once per scrape", async () => {
    const aggregate = vi.spyOn(Transaction.collection, "aggregate");
    await updateAdvancedMetricsTimed();
    expect(aggregate.mock.calls.filter(([pipeline]) => isCostFacet(pipeline))).toHaveLength(1);
  });

  it("leaves no unhandled rejection when an earlier query fails first", async () => {
    const unhandled = vi.fn();
    process.on("unhandledRejection", unhandled);
    try {
      failCostFacet();
      failMessages("advanced");
      await updateAdvancedMetricsTimed();
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(unhandled).not.toHaveBeenCalled();
    } finally {
      process.off("unhandledRejection", unhandled);
    }
  });

  it("still fails the scrape when only the cost aggregation fails", async () => {
    failCostFacet();
    await updateAdvancedMetricsTimed();
    expect(await errorCount("advanced")).toBe(1);
    expect(await hasSuccess("advanced")).toBe(false);
  });
});

describe("conversation message average", () => {
  it("treats conversations without a messages array as empty", async () => {
    await mongoose.connection
      .db!.collection("conversations")
      .insertMany([
        { conversationId: "c1", messages: [new mongoose.Types.ObjectId(), new mongoose.Types.ObjectId()] },
        { conversationId: "c2" },
      ]);
    await updateAdvancedMetricsTimed();
    expect(await errorCount("advanced")).toBe(0);
    expect((await advancedGauges.conversationMessageAvg.get()).values[0]?.value).toBe(1);
  });
});
