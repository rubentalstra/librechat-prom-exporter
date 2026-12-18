import client from "@prometheus-io/client";
import type { Model } from "mongoose";

import { getConfig } from "../config.js";
import { logger } from "../logger.js";
import {
  User,
  Action,
  Agent,
  Assistant,
  Balance,
  Banner,
  ConversationTag,
  Conversation,
  File,
  Key,
  Message,
  PluginAuth,
  Preset,
  PromptGroup,
  Prompt,
  Session,
  SharedLink,
  Token,
  ToolCall,
  Transaction,
} from "../models/index.js";

export const basicGauges = {
  users: new client.Gauge({
    name: "librechat_user_count",
    help: "Total number of users",
  }),
  actions: new client.Gauge({
    name: "librechat_action_count",
    help: "Total number of actions",
  }),
  agents: new client.Gauge({
    name: "librechat_agent_count",
    help: "Total number of agents",
  }),
  assistants: new client.Gauge({
    name: "librechat_assistant_count",
    help: "Total number of assistants",
  }),
  balances: new client.Gauge({
    name: "librechat_balance_count",
    help: "Total number of balance records",
  }),
  banners: new client.Gauge({
    name: "librechat_banner_count",
    help: "Total number of banners",
  }),
  conversationTags: new client.Gauge({
    name: "librechat_conversation_tag_count",
    help: "Total number of conversation tags",
  }),
  conversations: new client.Gauge({
    name: "librechat_conversation_count",
    help: "Total number of conversations",
  }),
  files: new client.Gauge({
    name: "librechat_file_count",
    help: "Total number of files",
  }),
  keys: new client.Gauge({
    name: "librechat_key_count",
    help: "Total number of keys",
  }),
  messages: new client.Gauge({
    name: "librechat_message_count",
    help: "Total number of messages",
  }),
  pluginAuth: new client.Gauge({
    name: "librechat_plugin_auth_count",
    help: "Total number of plugin auth records",
  }),
  presets: new client.Gauge({
    name: "librechat_preset_count",
    help: "Total number of presets",
  }),
  promptGroups: new client.Gauge({
    name: "librechat_prompt_group_count",
    help: "Total number of prompt groups",
  }),
  prompts: new client.Gauge({
    name: "librechat_prompt_count",
    help: "Total number of prompts",
  }),
  sessions: new client.Gauge({
    name: "librechat_session_count",
    help: "Total number of sessions",
  }),
  sharedLinks: new client.Gauge({
    name: "librechat_shared_link_count",
    help: "Total number of shared links",
  }),
  tokens: new client.Gauge({
    name: "librechat_token_count",
    help: "Total number of tokens",
  }),
  toolCalls: new client.Gauge({
    name: "librechat_tool_call_count",
    help: "Total number of tool calls",
  }),
  transactions: new client.Gauge({
    name: "librechat_transaction_count",
    help: "Total number of transactions",
  }),
};

function countBasic<T>(model: Model<T>) {
  const { TENANT_ID, ESTIMATE_BASIC_COUNTS } = getConfig();
  // Metadata cannot be scoped. Leave index selection to MongoDB for tenant queries.
  if (TENANT_ID) {
    return model.countDocuments({ tenantId: TENANT_ID });
  }
  if (ESTIMATE_BASIC_COUNTS) {
    return model.estimatedDocumentCount();
  }
  // An empty filter otherwise allows a full collection scan.
  return model.countDocuments({}).hint("_id_");
}

export async function updateBasicMetrics(): Promise<void> {
  try {
    const [
      userCount,
      actionCount,
      agentCount,
      assistantCount,
      balanceCount,
      bannerCount,
      conversationTagCount,
      conversationCount,
      fileCount,
      keyCount,
      messageCount,
      pluginAuthCount,
      presetCount,
      promptGroupCount,
      promptCount,
      sessionCount,
      sharedLinkCount,
      tokenCount,
      toolCallCount,
      transactionCount,
    ] = await Promise.all([
      countBasic(User),
      countBasic(Action),
      countBasic(Agent),
      countBasic(Assistant),
      countBasic(Balance),
      countBasic(Banner),
      countBasic(ConversationTag),
      countBasic(Conversation),
      countBasic(File),
      countBasic(Key),
      countBasic(Message),
      countBasic(PluginAuth),
      countBasic(Preset),
      countBasic(PromptGroup),
      countBasic(Prompt),
      countBasic(Session),
      countBasic(SharedLink),
      countBasic(Token),
      countBasic(ToolCall),
      countBasic(Transaction),
    ]);
    basicGauges.users.set(userCount);
    basicGauges.actions.set(actionCount);
    basicGauges.agents.set(agentCount);
    basicGauges.assistants.set(assistantCount);
    basicGauges.balances.set(balanceCount);
    basicGauges.banners.set(bannerCount);
    basicGauges.conversationTags.set(conversationTagCount);
    basicGauges.conversations.set(conversationCount);
    basicGauges.files.set(fileCount);
    basicGauges.keys.set(keyCount);
    basicGauges.messages.set(messageCount);
    basicGauges.pluginAuth.set(pluginAuthCount);
    basicGauges.presets.set(presetCount);
    basicGauges.promptGroups.set(promptGroupCount);
    basicGauges.prompts.set(promptCount);
    basicGauges.sessions.set(sessionCount);
    basicGauges.sharedLinks.set(sharedLinkCount);
    basicGauges.tokens.set(tokenCount);
    basicGauges.toolCalls.set(toolCallCount);
    basicGauges.transactions.set(transactionCount);

    // basic scrape duration is reported via the [timing] log when
    // LOG_TIMINGS=true; no per-cycle "updated" line by default.
  } catch (error) {
    logger().error({ err: error }, "error updating basic metrics");
  }
}
