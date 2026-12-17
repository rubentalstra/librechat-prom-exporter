import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { resetConfigForTests } from "../config.js";
import { Message } from "../models/index.js";

import { basicGauges, updateBasicMetrics } from "./basicMetrics.js";

let mongod: MongoMemoryServer;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  await Message.collection.insertMany([{ tenantId: "a" }, { tenantId: "b" }, { tenantId: "b" }]);
}, 120_000);

afterAll(async () => {
  await mongoose.disconnect();
  await mongod.stop();
});

afterEach(() => {
  basicGauges.messages.reset();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  resetConfigForTests();
});

describe("basic collection counts", () => {
  it("uses the _id index for exact unfiltered counts by default", async () => {
    vi.stubEnv("TENANT_ID", undefined);
    vi.stubEnv("ESTIMATE_BASIC_COUNTS", undefined);
    const count = vi.spyOn(Message.collection, "countDocuments");
    await updateBasicMetrics();
    expect(count).toHaveBeenCalledWith({}, expect.objectContaining({ hint: "_id_" }));
    expect((await basicGauges.messages.get()).values[0]?.value).toBe(3);
  });

  it("uses metadata for unscoped counts only when requested", async () => {
    vi.stubEnv("TENANT_ID", undefined);
    vi.stubEnv("ESTIMATE_BASIC_COUNTS", "true");
    const estimate = vi.spyOn(Message.collection, "estimatedDocumentCount");
    const count = vi.spyOn(Message.collection, "countDocuments");
    await updateBasicMetrics();
    expect(estimate).toHaveBeenCalledOnce();
    expect(count).not.toHaveBeenCalled();
    expect((await basicGauges.messages.get()).values[0]?.value).toBe(3);
  });

  it.each(["false", "true"])("keeps tenant counts exact without a forced hint (estimates %s)", async (flag) => {
    vi.stubEnv("TENANT_ID", "a");
    vi.stubEnv("ESTIMATE_BASIC_COUNTS", flag);
    const estimate = vi.spyOn(Message.collection, "estimatedDocumentCount");
    const count = vi.spyOn(Message.collection, "countDocuments");
    await updateBasicMetrics();
    expect(estimate).not.toHaveBeenCalled();
    expect(count).toHaveBeenCalledWith({ tenantId: "a" }, expect.not.objectContaining({ hint: expect.anything() }));
    expect((await basicGauges.messages.get()).values[0]?.value).toBe(1);
  });
});
