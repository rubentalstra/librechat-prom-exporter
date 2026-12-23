import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { updateAdvancedMetrics } from "../metrics/advancedMetrics.js";
import { basicGauges, updateBasicMetrics } from "../metrics/basicMetrics.js";

import { Prompt } from "./index.js";

let mongod: MongoMemoryServer;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
}, 120_000);

afterAll(async () => {
  await mongoose.disconnect();
  await mongod.stop();
});

async function collectionNames(): Promise<string[]> {
  const collections = await mongoose.connection.db!.listCollections().toArray();
  return collections.map((c) => c.name);
}

describe("models", () => {
  it("creates no collections or indexes on connect or while scraping", async () => {
    const models = Object.values(mongoose.models);
    expect(models.length).toBeGreaterThan(0);
    // init() resolves once Mongoose has finished any automatic setup.
    await Promise.all(models.map((model) => model.init()));
    expect(await collectionNames()).toEqual([]);

    await updateBasicMetrics();
    await updateAdvancedMetrics();
    expect(await collectionNames()).toEqual([]);
  });

  it("counts prompts, not roles, for librechat_prompt_count", async () => {
    const db = mongoose.connection.db!;
    await db.collection("roles").insertMany([{ name: "ADMIN" }, { name: "USER" }]);
    await db.collection("prompts").insertMany([{ type: "text" }, { type: "chat" }, { type: "chat" }]);

    expect(Prompt.collection.name).toBe("prompts");
    await updateBasicMetrics();
    expect((await basicGauges.prompts.get()).values[0]?.value).toBe(3);
  });
});
