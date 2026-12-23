import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { resetConfigForTests } from "../config.js";
import * as exportedModels from "../models/index.js";

import { advancedGauges, updateAdvancedMetrics } from "./advancedMetrics.js";

const models = Object.entries(exportedModels) as unknown as Array<[string, mongoose.Model<unknown>]>;
let mongod: MongoMemoryServer;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  const createdAt = new Date();
  // Tenant "a" owns one document per collection, tenant "b" owns two.
  for (const [, model] of models) {
    await model.collection.insertMany(
      ["a", "b", "b"].map((tenantId, n) => ({ tenantId, user: `user-${n}`, createdAt })),
    );
  }
}, 120_000);

afterAll(async () => {
  await mongoose.disconnect();
  await mongod.stop();
});

afterEach(() => {
  vi.unstubAllEnvs();
  resetConfigForTests();
});

function useTenant(tenantId: string | undefined): void {
  vi.stubEnv("TENANT_ID", tenantId);
  resetConfigForTests();
}

const expectedCounts: Array<[string | undefined, number]> = [
  ["a", 1],
  ["b", 2],
  [undefined, 3],
];

describe("tenant scoping", () => {
  describe.each(models)("%s", (_name, model) => {
    it.each(expectedCounts)("countDocuments with tenant %s", async (tenantId, expected) => {
      useTenant(tenantId);
      expect(await model.countDocuments({})).toBe(expected);
    });

    it.each(expectedCounts)("find with tenant %s", async (tenantId, expected) => {
      useTenant(tenantId);
      expect(await model.find({}).lean()).toHaveLength(expected);
    });

    it.each(expectedCounts)("aggregate with tenant %s", async (tenantId, expected) => {
      useTenant(tenantId);
      expect(await model.aggregate([{ $project: { _id: 1 } }])).toHaveLength(expected);
    });

    it.each(expectedCounts)("distinct with tenant %s", async (tenantId, expected) => {
      useTenant(tenantId);
      expect(await model.distinct("_id")).toHaveLength(expected);
    });
  });

  it("keeps the caller's own filter", async () => {
    useTenant("b");
    expect(await exportedModels.Message.distinct("user", { user: { $in: ["user-0", "user-1"] } })).toEqual(["user-1"]);
  });

  it("scopes the advanced metrics to the tenant", async () => {
    useTenant("a");
    await updateAdvancedMetrics();
    const value = async (gauge: { get(): Promise<{ values: Array<{ value: number }> }> }) =>
      (await gauge.get()).values[0]?.value;
    expect(await value(advancedGauges.uniqueUserCount)).toBe(1);
    expect(await value(advancedGauges.uniqueUserCount1d)).toBe(1);
    expect(await value(advancedGauges.uniqueUserCount30d)).toBe(1);
    expect(await value(advancedGauges.messagesTotal24h)).toBe(1);
    expect(await value(advancedGauges.activeUserCount)).toBe(1);
  });
});
