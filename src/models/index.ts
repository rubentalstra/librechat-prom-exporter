import { createModels } from "@librechat/data-schemas";
import mongoose from "mongoose";

import { tenantScopePlugin } from "../metrics/tenantHooks.js";

// Everything below must run before createModels(): Mongoose starts creating
// collections/indexes and freezes each schema's hooks when a model is compiled.

// The exporter only reads LibreChat's database. By default Mongoose would
// create every collection and index known to the schemas on connect.
mongoose.set("autoCreate", false);
mongoose.set("autoIndex", false);
mongoose.plugin(tenantScopePlugin);

// Create all models using the data-schemas package
const models = createModels(mongoose);

// Export all models used by the application
export const Action = models.Action;
export const Agent = models.Agent;
export const Assistant = models.Assistant;
export const Balance = models.Balance;
export const Banner = models.Banner;
export const ConversationTag = models.ConversationTag;
export const Conversation = models.Conversation;
export const File = models.File;
export const Key = models.Key;
export const Message = models.Message;
export const PluginAuth = models.PluginAuth;
export const Preset = models.Preset;
export const PromptGroup = models.PromptGroup;
export const Prompt = models.Prompt;
export const Session = models.Session;
export const SharedLink = models.SharedLink;
export const Token = models.Token;
export const ToolCall = models.ToolCall;
export const Transaction = models.Transaction;
export const User = models.User;
