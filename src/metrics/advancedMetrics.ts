import client from "@prometheus-io/client";
import type { PipelineStage } from "mongoose";

import { getConfig } from "../config.js";
import { logger } from "../logger.js";
import {
  Message,
  Balance,
  Banner,
  File,
  Agent,
  User,
  Session,
  PromptGroup,
  Prompt,
  ToolCall,
  Conversation,
  ConversationTag,
  SharedLink,
  Transaction,
  Action,
} from "../models/index.js";

import { extractEmailDomain } from "./util.js";

// Per-user `email`-labeled metrics live in `cardinalityGauges` (see
// ./cardinalityMetrics.ts) and are emitted by their own scrape loop on
// `CARDINALITY_REFRESH_INTERVAL`. The advanced scrape no longer touches
// them. Domain-level (`*_by_email_domain`) metrics defined below remain
// on regardless and are safe by default.

export const advancedGauges = {
  // Message metrics
  messageTokenSum: new client.Gauge({
    name: "librechat_message_token_sum",
    help: "Sum of tokenCount for all messages",
  }),
  messageTokenAvg: new client.Gauge({
    name: "librechat_message_token_avg",
    help: "Average tokenCount for messages",
  }),
  errorMessageCount: new client.Gauge({
    name: "librechat_error_message_count",
    help: "Count of messages with error",
  }),
  messageWithAttachmentsCount: new client.Gauge({
    name: "librechat_message_with_attachments_count",
    help: "Count of messages with attachments",
  }),
  messagePluginUsagePercent: new client.Gauge({
    name: "librechat_message_plugin_usage_percent",
    help: "Percentage of messages that use a plugin",
  }),

  // Feedback metrics
  messageFeedbackThumbsUpCount: new client.Gauge({
    name: "librechat_message_feedback_thumbs_up_count",
    help: "Count of messages with thumbs up feedback",
    labelNames: ["tag", "model"],
  }),
  messageFeedbackThumbsDownCount: new client.Gauge({
    name: "librechat_message_feedback_thumbs_down_count",
    help: "Count of messages with thumbs down feedback",
    labelNames: ["tag", "model"],
  }),
  messageFeedbackThumbsUpTotal: new client.Gauge({
    name: "librechat_message_feedback_thumbs_up_total",
    help: "Total count of messages with thumbs up feedback",
  }),
  messageFeedbackThumbsDownTotal: new client.Gauge({
    name: "librechat_message_feedback_thumbs_down_total",
    help: "Total count of messages with thumbs down feedback",
  }),
  feedbackThumbsUpPercentByModel30d: new client.Gauge({
    name: "librechat_feedback_thumbs_up_percent_by_model_30d",
    help: "Percentage of messages with thumbs up feedback per model (last 30 days)",
    labelNames: ["model"],
  }),
  feedbackThumbsDownPercentByModel30d: new client.Gauge({
    name: "librechat_feedback_thumbs_down_percent_by_model_30d",
    help: "Percentage of messages with thumbs down feedback per model (last 30 days)",
    labelNames: ["model"],
  }),
  feedbackThumbsUpPercentByAgent30d: new client.Gauge({
    name: "librechat_feedback_thumbs_up_percent_by_agent_30d",
    help: "Percentage of messages with thumbs up feedback per agent (last 30 days)",
    labelNames: ["agent"],
  }),
  feedbackThumbsDownPercentByAgent30d: new client.Gauge({
    name: "librechat_feedback_thumbs_down_percent_by_agent_30d",
    help: "Percentage of messages with thumbs down feedback per agent (last 30 days)",
    labelNames: ["agent"],
  }),
  feedbackEngagementRate30d: new client.Gauge({
    name: "librechat_feedback_engagement_rate_30d",
    help: "Percentage of assistant messages (last 30 days) that received any feedback",
  }),
  netSatisfactionByModel30d: new client.Gauge({
    name: "librechat_net_satisfaction_by_model_30d",
    help: "Net satisfaction score per model (last 30 days): (thumbsUp - thumbsDown) / total * 100",
    labelNames: ["model"],
  }),
  netSatisfactionByAgent30d: new client.Gauge({
    name: "librechat_net_satisfaction_by_agent_30d",
    help: "Net satisfaction score per agent (last 30 days): (thumbsUp - thumbsDown) / total * 100",
    labelNames: ["agent"],
  }),

  // Banner metrics
  activeBannerCount: new client.Gauge({
    name: "librechat_active_banner_count",
    help: "Count of banners currently active",
  }),

  // File metrics
  fileTotalBytes: new client.Gauge({
    name: "librechat_file_total_bytes",
    help: "Total bytes of all files",
  }),
  fileAvgBytes: new client.Gauge({
    name: "librechat_file_avg_bytes",
    help: "Average file size in bytes",
  }),

  // User metrics
  userProviderCount: new client.Gauge({
    name: "librechat_user_provider_count",
    help: "Count of users by provider",
    labelNames: ["provider"],
  }),
  activeUserCount: new client.Gauge({
    name: "librechat_active_users",
    help: "Number of active users within the last 5 minutes",
  }),
  activeUserCountByDomain: new client.Gauge({
    name: "librechat_active_users_by_email_domain",
    help: "Number of active users within the last 5 minutes grouped by email domain",
    labelNames: ["email_domain"],
  }),

  userCountByDomain: new client.Gauge({
    name: "librechat_user_count_by_email_domain",
    help: "Number of users grouped by email domain",
    labelNames: ["email_domain"],
  }),
  userPercentByDomain30d: new client.Gauge({
    name: "librechat_user_percent_by_email_domain_30d",
    help: "Percentage of active users by email domain (last 30 days)",
    labelNames: ["email_domain"],
  }),

  // User in messages metrics
  uniqueUserCount: new client.Gauge({
    name: "librechat_unique_users_count",
    help: "Number of unique users across all messages",
  }),
  uniqueUserCount1d: new client.Gauge({
    name: "librechat_unique_users_count_1d",
    help: "Unique users (last 1 day)",
  }),
  uniqueUserCount7d: new client.Gauge({
    name: "librechat_unique_users_count_7d",
    help: "Unique users (last 7 days)",
  }),
  uniqueUserCount30d: new client.Gauge({
    name: "librechat_unique_users_count_30d",
    help: "Unique users (last 30 days)",
  }),
  uniqueUserCount1dByDomain: new client.Gauge({
    name: "librechat_unique_users_count_1d_by_email_domain",
    help: "Unique users (last 1 day) grouped by email domain",
    labelNames: ["email_domain"],
  }),
  uniqueUserCount7dByDomain: new client.Gauge({
    name: "librechat_unique_users_count_7d_by_email_domain",
    help: "Unique users (last 7 days) grouped by email domain",
    labelNames: ["email_domain"],
  }),
  uniqueUserCount30dByDomain: new client.Gauge({
    name: "librechat_unique_users_count_30d_by_email_domain",
    help: "Unique users (last 30 days) grouped by email domain",
    labelNames: ["email_domain"],
  }),

  // Session metrics
  sessionAvgDuration: new client.Gauge({
    name: "librechat_session_avg_duration",
    help: "Average session duration in seconds",
  }),

  // Prompt Group metrics
  promptGroupGenerationsAvg: new client.Gauge({
    name: "librechat_prompt_group_generations_avg",
    help: "Average number of generations in prompt groups",
  }),

  // Prompt metrics
  promptCountByType: new client.Gauge({
    name: "librechat_prompt_count_by_type",
    help: "Count of prompts by type",
    labelNames: ["type"],
  }),

  // Tool Call metrics
  toolCallCountByTool: new client.Gauge({
    name: "librechat_tool_call_count_by_tool",
    help: "Count of tool calls by toolId",
    labelNames: ["toolId"],
  }),

  // Conversation metrics
  conversationMessageAvg: new client.Gauge({
    name: "librechat_conversation_message_avg",
    help: "Average number of messages per conversation",
  }),

  // Transaction cost metrics – recalculated using provided transaction data.
  transactionCostSum: new client.Gauge({
    name: "librechat_transaction_cost_sum",
    help: "Sum of transaction cost in USD by token type",
    labelNames: ["tokenType"],
  }),
  transactionCostAvg: new client.Gauge({
    name: "librechat_transaction_cost_avg",
    help: "Average transaction cost in USD by token type",
    labelNames: ["tokenType"],
  }),
  transactionCostTotalUSD: new client.Gauge({
    name: "librechat_transaction_cost_total_usd",
    help: "Total transaction cost in USD (aggregated over all token types)",
  }),
  transactionCostPerUser: new client.Gauge({
    name: "librechat_transaction_cost_per_user",
    help: "Average transaction cost in USD per user",
  }),
  transactionCostPerModel: new client.Gauge({
    name: "librechat_transaction_cost_per_model",
    help: "Total transaction cost in USD per deployed model",
    labelNames: ["model"],
  }),

  // Transaction token metrics – sum and average of tokens from transactions.
  transactionTokenSum: new client.Gauge({
    name: "librechat_transaction_token_sum",
    help: "Sum of tokens (absolute rawAmount) from all transactions",
  }),
  transactionTokenAvg: new client.Gauge({
    name: "librechat_transaction_token_avg",
    help: "Average tokens (absolute rawAmount) per transaction",
  }),
  transactionTokenSumByModelDomain: new client.Gauge({
    name: "librechat_transaction_token_sum_by_model_email_domain",
    help: "Sum of tokens (absolute rawAmount) per model and user email domain",
    labelNames: ["model", "tokenType", "email_domain"],
  }),
  // `transactionTokenSumByModelUser` moved to cardinalityGauges.

  // Action metrics
  actionCountByType: new client.Gauge({
    name: "librechat_action_count_by_type",
    help: "Count of actions by type",
    labelNames: ["type"],
  }),

  // Deployed models, agents, and assistants metrics
  deployedModelUsageCount: new client.Gauge({
    name: "librechat_model_usage_count",
    help: "Usage count for each deployed model",
    labelNames: ["model"],
  }),
  agentUsageCount: new client.Gauge({
    name: "librechat_agent_usage_count",
    help: "Usage count for each agent",
    labelNames: ["agent"],
  }),
  agentUsageByDomainCount: new client.Gauge({
    name: "librechat_agent_usage_by_email_domain_count",
    help: "Usage count for each agent grouped by user email domain",
    labelNames: ["agent", "email_domain"],
  }),
  // `agentUsageByUserCount` moved to cardinalityGauges.
  assistantUsageCount: new client.Gauge({
    name: "librechat_assistant_usage_count",
    help: "Usage count for each assistant",
    labelNames: ["assistant"],
  }),
  deployedModelNamesCount: new client.Gauge({
    name: "librechat_deployed_model_names_count",
    help: "Total number of distinct deployed model names found in messages",
  }),

  // Adoption rate metrics (1d omitted — equivalent to periodicityDaily)
  adoptionRate7d: new client.Gauge({
    name: "librechat_adoption_rate_7d",
    help: "Percentage of active users (last 7 days) vs total registered users",
  }),
  adoptionRate30d: new client.Gauge({
    name: "librechat_adoption_rate_30d",
    help: "Percentage of active users (last 30 days) vs total registered users",
  }),

  // Usage periodicity metrics
  periodicityDaily: new client.Gauge({
    name: "librechat_periodicity_daily",
    help: "Percentage of registered users active today (last 24h)",
  }),
  periodicityWeekly: new client.Gauge({
    name: "librechat_periodicity_weekly",
    help: "Percentage of registered users active 3+ days in the last 7 days",
  }),
  periodicityMonthly: new client.Gauge({
    name: "librechat_periodicity_monthly",
    help: "Percentage of registered users active 5+ days in the last 30 days",
  }),

  // MCP utilization metrics (30 days)
  mcpToolCallCount30d: new client.Gauge({
    name: "librechat_mcp_tool_call_count_30d",
    help: "Total MCP tool calls in the last 30 days",
  }),
  mcpToolCallCountByTool30d: new client.Gauge({
    name: "librechat_mcp_tool_call_count_by_tool_30d",
    help: "MCP tool calls in the last 30 days by toolId",
    labelNames: ["toolId"],
  }),
  mcpUniqueUserCount30d: new client.Gauge({
    name: "librechat_mcp_unique_users_30d",
    help: "Unique users using MCP tools in the last 30 days",
  }),
  mcpUtilizationPercent30d: new client.Gauge({
    name: "librechat_mcp_utilization_percent_30d",
    help: "Percentage of tool calls that are MCP in the last 30 days",
  }),

  // Web search tool usage (LibreChat `web_search` tool invocations recorded in
  // message content parts). Excludes provider-native server-side search
  // (Anthropic/OpenAI addParams), which is opaque to the database.
  webSearchCallCount: new client.Gauge({
    name: "librechat_web_search_call_count",
    help: "Total web search tool calls (all time)",
  }),
  webSearchUniqueUsers: new client.Gauge({
    name: "librechat_web_search_unique_users",
    help: "Unique users who used the web search tool (all time)",
  }),
  webSearchCallCount30d: new client.Gauge({
    name: "librechat_web_search_call_count_30d",
    help: "Web search tool calls in the last 30 days",
  }),
  webSearchUniqueUsers30d: new client.Gauge({
    name: "librechat_web_search_unique_users_30d",
    help: "Unique users who used the web search tool in the last 30 days",
  }),

  // --- Activity & engagement ---
  messagesTotal24h: new client.Gauge({
    name: "librechat_messages_total_24h",
    help: "Total messages created in the last 24 hours",
  }),
  messagesTotal7d: new client.Gauge({
    name: "librechat_messages_total_7d",
    help: "Total messages created in the last 7 days",
  }),
  messagesTotal30d: new client.Gauge({
    name: "librechat_messages_total_30d",
    help: "Total messages created in the last 30 days",
  }),
  messagesByHourOfDay: new client.Gauge({
    name: "librechat_messages_by_hour_of_day",
    help: "Count of messages bucketed by hour of day (UTC) over the last 30 days",
    labelNames: ["hour"],
  }),
  messagesByWeekday: new client.Gauge({
    name: "librechat_messages_by_weekday",
    help: "Count of messages by weekday (1=Sunday..7=Saturday) over the last 30 days",
    labelNames: ["weekday"],
  }),
  newUsers30d: new client.Gauge({
    name: "librechat_new_users_30d",
    help: "Number of users created in the last 30 days",
  }),
  newConversations24h: new client.Gauge({
    name: "librechat_new_conversations_24h",
    help: "Number of conversations created in the last 24 hours",
  }),
  newConversations7d: new client.Gauge({
    name: "librechat_new_conversations_7d",
    help: "Number of conversations created in the last 7 days",
  }),
  newConversations30d: new client.Gauge({
    name: "librechat_new_conversations_30d",
    help: "Number of conversations created in the last 30 days",
  }),
  userRetentionD7Percent: new client.Gauge({
    name: "librechat_user_retention_d7_percent",
    help: "Percent of registered (>=7d ago) users who were active in the last 7 days",
  }),
  userRetentionD30Percent: new client.Gauge({
    name: "librechat_user_retention_d30_percent",
    help: "Percent of registered (>=30d ago) users who were active in the last 30 days",
  }),
  avgMessagesPerUser30d: new client.Gauge({
    name: "librechat_avg_messages_per_user_30d",
    help: "Average messages per active user in the last 30 days",
  }),
  powerUsersCount30d: new client.Gauge({
    name: "librechat_power_users_count_30d",
    help: "Distribution of users by usage intensity in the last 30 days",
    labelNames: ["tier"],
  }),

  // --- Conversation quality ---
  conversationLengthP50: new client.Gauge({
    name: "librechat_conversation_length_p50",
    help: "P50 of messages per conversation",
  }),
  conversationLengthP90: new client.Gauge({
    name: "librechat_conversation_length_p90",
    help: "P90 of messages per conversation",
  }),
  conversationLengthP95: new client.Gauge({
    name: "librechat_conversation_length_p95",
    help: "P95 of messages per conversation",
  }),
  conversationDurationSecondsAvg: new client.Gauge({
    name: "librechat_conversation_duration_seconds_avg",
    help: "Average conversation duration in seconds (last message - first message)",
  }),
  conversationUnfinishedCount: new client.Gauge({
    name: "librechat_conversation_unfinished_count",
    help: "Count of messages with unfinished=true",
  }),
  messageErrorRateByModel: new client.Gauge({
    name: "librechat_message_error_rate_by_model",
    help: "Percent of messages with error=true per model",
    labelNames: ["model"],
  }),
  messageErrorRate30d: new client.Gauge({
    name: "librechat_message_error_rate_30d",
    help: "Percent of messages (last 30 days) with error=true",
  }),

  // --- Tokens & cost (deeper slicing) ---
  transactionCostByEmailDomain: new client.Gauge({
    name: "librechat_transaction_cost_by_email_domain",
    help: "Total transaction cost in USD grouped by user email domain",
    labelNames: ["email_domain"],
  }),
  balanceCreditsByEmailDomain: new client.Gauge({
    name: "librechat_balance_credits_by_email_domain",
    help: "Total current balance in raw tokenCredits summed per user email domain (1e6 tokenCredits = $1 USD)",
    labelNames: ["email_domain"],
  }),
  // `transactionCostByUser` moved to cardinalityGauges.
  transactionCostByAgent: new client.Gauge({
    name: "librechat_transaction_cost_by_agent",
    help: "Total transaction cost in USD grouped by agent (derived from conversations using the agent)",
    labelNames: ["agent"],
  }),
  transactionCost24h: new client.Gauge({
    name: "librechat_transaction_cost_24h",
    help: "Total transaction cost in USD over the last 24 hours",
  }),
  transactionCost7d: new client.Gauge({
    name: "librechat_transaction_cost_7d",
    help: "Total transaction cost in USD over the last 7 days",
  }),
  transactionCost30d: new client.Gauge({
    name: "librechat_transaction_cost_30d",
    help: "Total transaction cost in USD over the last 30 days",
  }),
  transactionTokenAvgPerMessageByModel: new client.Gauge({
    name: "librechat_transaction_token_avg_per_message_by_model",
    help: "Average tokens (abs rawAmount) per message per model",
    labelNames: ["model"],
  }),
  transactionPromptCompletionRatioByModel: new client.Gauge({
    name: "librechat_transaction_prompt_completion_ratio_by_model",
    help: "Ratio of completion to prompt tokens per model",
    labelNames: ["model"],
  }),
  costPerConversationAvg: new client.Gauge({
    name: "librechat_cost_per_conversation_avg",
    help: "Average transaction cost in USD per conversation",
  }),

  // --- Agents & assistants ---
  agentUniqueUsersCount: new client.Gauge({
    name: "librechat_agent_unique_users_count",
    help: "Distinct users that used each agent (all time)",
    labelNames: ["agent"],
  }),
  agentUniqueUsers30d: new client.Gauge({
    name: "librechat_agent_unique_users_30d",
    help: "Distinct users that used each agent in the last 30 days",
    labelNames: ["agent"],
  }),
  agentCreationCountByDomain: new client.Gauge({
    name: "librechat_agent_creation_count_by_user_domain",
    help: "Number of agents created, grouped by the author user email domain",
    labelNames: ["email_domain"],
  }),
  agentAvgMessagesPerUse: new client.Gauge({
    name: "librechat_agent_avg_messages_per_use",
    help: "Average messages per conversation that used the agent",
    labelNames: ["agent"],
  }),
  agentLastUsedAgeSeconds: new client.Gauge({
    name: "librechat_agent_last_used_age_seconds",
    help: "Seconds since the agent was last used",
    labelNames: ["agent"],
  }),

  // --- Tools & MCP ---
  mcpToolCallByUserDomain30d: new client.Gauge({
    name: "librechat_mcp_tool_call_count_by_user_domain_30d",
    help: "MCP tool calls (30d) grouped by toolId and user email domain",
    labelNames: ["toolId", "email_domain"],
  }),
  mcpUniqueUsersByTool30d: new client.Gauge({
    name: "librechat_mcp_unique_users_by_tool_30d",
    help: "Distinct users per MCP toolId in the last 30 days",
    labelNames: ["toolId"],
  }),
  toolCallAvgLatencySeconds: new client.Gauge({
    name: "librechat_tool_call_avg_latency_seconds",
    help: "Average tool call latency (updatedAt - createdAt) in seconds, per toolId",
    labelNames: ["toolId"],
  }),

  // --- Files & attachments ---
  fileCountByType: new client.Gauge({
    name: "librechat_file_count_by_type",
    help: "Count of files grouped by MIME type",
    labelNames: ["type"],
  }),
  fileBytesByUserDomain: new client.Gauge({
    name: "librechat_file_bytes_by_user_domain",
    help: "Total file bytes grouped by user email domain",
    labelNames: ["email_domain"],
  }),
  fileUploadCount24h: new client.Gauge({
    name: "librechat_file_upload_count_24h",
    help: "Files uploaded in the last 24 hours",
  }),
  fileUploadCount7d: new client.Gauge({
    name: "librechat_file_upload_count_7d",
    help: "Files uploaded in the last 7 days",
  }),
  fileSizeP50: new client.Gauge({
    name: "librechat_file_size_p50_bytes",
    help: "P50 of file size in bytes",
  }),
  fileSizeP95: new client.Gauge({
    name: "librechat_file_size_p95_bytes",
    help: "P95 of file size in bytes",
  }),

  // --- Feedback extensions ---
  feedbackCountByTag: new client.Gauge({
    name: "librechat_feedback_count_by_tag",
    help: "Count of feedback ratings grouped by tag and rating",
    labelNames: ["tag", "rating"],
  }),
  feedbackCountByDomain30d: new client.Gauge({
    name: "librechat_feedback_count_by_domain_30d",
    help: "Count of feedback ratings (30d) grouped by user email domain and rating",
    labelNames: ["email_domain", "rating"],
  }),

  // --- Sessions & auth ---
  sessionActiveCount: new client.Gauge({
    name: "librechat_session_active_count",
    help: "Number of sessions whose expiration is in the future",
  }),
  sessionExpiredCount24h: new client.Gauge({
    name: "librechat_session_expired_count_24h",
    help: "Number of sessions that expired in the last 24 hours",
  }),
  userEmailVerifiedPercent: new client.Gauge({
    name: "librechat_user_email_verified_percent",
    help: "Percent of users with emailVerified=true",
  }),
  userCountByRole: new client.Gauge({
    name: "librechat_user_count_by_role",
    help: "Number of users grouped by role",
    labelNames: ["role"],
  }),

  // --- Prompts library & conversation tags ---
  promptGroupCountByCategory: new client.Gauge({
    name: "librechat_prompt_group_count_by_category",
    help: "Count of prompt groups by category",
    labelNames: ["category"],
  }),
  sharedLinkCount24h: new client.Gauge({
    name: "librechat_shared_link_count_24h",
    help: "Shared links created in the last 24 hours",
  }),
  conversationTagUsageCount: new client.Gauge({
    name: "librechat_conversation_tag_usage_count",
    help: "Usage count per conversation tag (sum of ConversationTag.count grouped by tag)",
    labelNames: ["tag"],
  }),

  // --- Exporter operational ---
  exporterScrapeDurationSeconds: new client.Gauge({
    name: "librechat_exporter_scrape_duration_seconds",
    help: "Duration of the most recent scrape per metric group",
    labelNames: ["metric_group"],
  }),
  exporterScrapeErrorsTotal: new client.Counter({
    name: "librechat_exporter_scrape_errors_total",
    help: "Total number of scrape errors per metric group",
    labelNames: ["metric_group"],
  }),
  exporterLastSuccessfulScrapeTimestamp: new client.Gauge({
    name: "librechat_exporter_last_successful_scrape_timestamp",
    help: "Unix timestamp (seconds) of the last successful scrape per metric group",
    labelNames: ["metric_group"],
  }),
  exporterMongoConnected: new client.Gauge({
    name: "librechat_exporter_mongo_connected",
    help: "1 when mongoose reports a connected state (readyState=1), 0 otherwise",
  }),
  exporterMissingIndexes: new client.Gauge({
    name: "librechat_exporter_missing_indexes",
    help: "1 per recommended MongoDB index that is NOT present on startup (informational; does not block scrapes)",
    labelNames: ["collection", "key"],
  }),
  exporterSectionDurationSeconds: new client.Histogram({
    name: "librechat_exporter_section_duration_seconds",
    help: "Duration of each advanced-scrape section, observed every tick",
    labelNames: ["section"],
    buckets: [0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10, 30, 60, 120],
  }),
};

/**
 * Returns the percentage of `numerator` over `denominator`.
 * Returns 0 when denominator is 0 to avoid division-by-zero.
 */
function toPercent(numerator: number, denominator: number): number {
  return denominator > 0 ? (numerator / denominator) * 100 : 0;
}

export function sumCreditsByEmailDomain(
  balances: Array<{ user: unknown; tokenCredits?: number | null }>,
  userIdToEmail: Map<string, string>,
): Array<{ domain: string; credits: number }> {
  const credits: Map<string, number> = new Map();
  for (const balance of balances) {
    const email = userIdToEmail.get(String(balance.user)) || "unknown";
    const domain = extractEmailDomain(email);
    credits.set(domain, (credits.get(domain) || 0) + (balance.tokenCredits ?? 0));
  }
  return Array.from(credits.entries()).map(([domain, sum]) => ({ domain, credits: sum }));
}

/**
 * Maps one `$facet` result with `total: [{ $count }]` and
 * `uniqueUsers: [{ $group: "$user" }, { $count }]` branches into a plain
 * `{ total, uniqueUsers }` pair. Tolerates an empty/missing facet result
 * (no matching tool calls) by returning zeros. Used for the web search
 * gauges from both the all-time and 30-day aggregations.
 */
export function extractWebSearchStats(facetResult: unknown): { total: number; uniqueUsers: number } {
  const row = (facetResult as Array<Record<string, Array<{ count?: number }>>> | undefined)?.[0];
  return {
    total: row?.total?.[0]?.count ?? 0,
    uniqueUsers: row?.uniqueUsers?.[0]?.count ?? 0,
  };
}

// ---------------------------------------------------------------------------
// Query shapes
//
// The advanced scrape used to run ~30 independent aggregations against
// `messages`, a dozen of them over the whole collection, every
// ADVANCED_REFRESH_INTERVAL. On a large deployment (100M+ messages) that kept
// MongoDB busy permanently. The queries are now grouped by what they read:
//
//   - windowed (every tick): three aggregations over the last 30 days of
//     `messages` (indexed on createdAt) plus one over 30 days of
//     `transactions`. Every 5min/1d/7d/30d metric is derived from those.
//   - all-time (every ALLTIME_REFRESH_INTERVAL): one `$facet` pass over
//     `messages`, one over `transactions`, and the agent / cost-by-agent /
//     conversation / file / tool-call scans. Between runs their gauges keep
//     their last values.
// ---------------------------------------------------------------------------

const AGENT_MODEL = /^agent_/;
const MCP_TOOL = /_mcp_/;

const TOOL_NAME_EXPR = {
  $ifNull: ["$content.tool_call.name", { $ifNull: ["$content.tool_call.function.name", "unknown"] }],
};

/** Stages that turn a transaction into `{ user, conversationId, createdAt, model, tokenType, rawAmount, costUSD }`. */
const PRICED_TRANSACTION_STAGES: PipelineStage.FacetPipelineStage[] = [
  { $match: { model: { $nin: [null, "unknown", "UNKNOWN"] } } },
  {
    $project: {
      user: 1,
      conversationId: 1,
      createdAt: 1,
      model: 1,
      tokenType: { $ifNull: ["$tokenType", "unknown"] },
      rawAmount: 1,
      tokenValue: {
        $cond: {
          if: { $ifNull: ["$tokenValue", false] },
          then: "$tokenValue",
          else: { $multiply: [{ $abs: "$rawAmount" }, { $ifNull: ["$rate", 1] }] },
        },
      },
    },
  },
  { $addFields: { costUSD: { $divide: [{ $abs: "$tokenValue" }, 1e6] } } },
];

function countIf(condition: unknown): { $sum: { $cond: [unknown, 1, 0] } } {
  return { $sum: { $cond: [condition, 1, 0] } };
}

/**
 * One row per user active in the last 30 days, with message counts per
 * rolling window, active calendar days (UTC) and 30-day feedback given.
 */
export function userActivityPipeline(thirtyDaysAgo: Date, sevenDaysAgo: Date, oneDayAgo: Date): PipelineStage[] {
  return [
    { $match: { createdAt: { $gte: thirtyDaysAgo } } },
    {
      $group: {
        _id: {
          user: "$user",
          day: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt" } },
        },
        n30: { $sum: 1 },
        n7: countIf({ $gte: ["$createdAt", sevenDaysAgo] }),
        n1: countIf({ $gte: ["$createdAt", oneDayAgo] }),
        up30: countIf({ $eq: ["$feedback.rating", "thumbsUp"] }),
        down30: countIf({ $eq: ["$feedback.rating", "thumbsDown"] }),
      },
    },
    {
      $group: {
        _id: "$_id.user",
        n30: { $sum: "$n30" },
        n7: { $sum: "$n7" },
        n1: { $sum: "$n1" },
        up30: { $sum: "$up30" },
        down30: { $sum: "$down30" },
        days30: { $sum: 1 },
        days7: countIf({ $gt: ["$n7", 0] }),
      },
    },
  ];
}

export type UserActivityRow = {
  _id: unknown;
  n1: number;
  n7: number;
  n30: number;
  days7: number;
  days30: number;
  up30: number;
  down30: number;
};

export type UserActivitySummary = {
  msgs1d: number;
  msgs7d: number;
  msgs30d: number;
  users1d: unknown[];
  users7d: unknown[];
  users30d: unknown[];
  /** Users with 3+ active calendar days in the last 7 days. */
  weeklyRegulars: number;
  /** Users with 5+ active calendar days in the last 30 days. */
  monthlyRegulars: number;
  /** light: 1-9 messages in 30d, medium: 10-49, heavy: 50+. Only non-empty tiers. */
  powerTiers: Map<string, number>;
  feedbackByUser30d: Array<{ user: unknown; rating: string; count: number }>;
};

export function summarizeUserActivity(rows: UserActivityRow[]): UserActivitySummary {
  const summary: UserActivitySummary = {
    msgs1d: 0,
    msgs7d: 0,
    msgs30d: 0,
    users1d: [],
    users7d: [],
    users30d: [],
    weeklyRegulars: 0,
    monthlyRegulars: 0,
    powerTiers: new Map(),
    feedbackByUser30d: [],
  };
  for (const row of rows) {
    summary.msgs1d += row.n1;
    summary.msgs7d += row.n7;
    summary.msgs30d += row.n30;
    if (row.n1 > 0) {
      summary.users1d.push(row._id);
    }
    if (row.n7 > 0) {
      summary.users7d.push(row._id);
    }
    summary.users30d.push(row._id);
    if (row.days7 >= 3) {
      summary.weeklyRegulars += 1;
    }
    if (row.days30 >= 5) {
      summary.monthlyRegulars += 1;
    }
    const tier = row.n30 < 10 ? "light" : row.n30 < 50 ? "medium" : "heavy";
    summary.powerTiers.set(tier, (summary.powerTiers.get(tier) || 0) + 1);
    if (row.up30 > 0) {
      summary.feedbackByUser30d.push({ user: row._id, rating: "thumbsUp", count: row.up30 });
    }
    if (row.down30 > 0) {
      summary.feedbackByUser30d.push({ user: row._id, rating: "thumbsDown", count: row.down30 });
    }
  }
  return summary;
}

/** Small-output breakdowns of the last 30 days of messages, in one pass. */
function window30dFacetPipeline(thirtyDaysAgo: Date): PipelineStage[] {
  const isAssistant = { $eq: ["$isCreatedByUser", false] };
  return [
    { $match: { createdAt: { $gte: thirtyDaysAgo } } },
    {
      $facet: {
        byHour: [{ $group: { _id: { $hour: "$createdAt" }, count: { $sum: 1 } } }],
        byWeekday: [{ $group: { _id: { $dayOfWeek: "$createdAt" }, count: { $sum: 1 } } }],
        byModel: [
          {
            $group: {
              _id: "$model",
              total: { $sum: 1 },
              errors: countIf({ $eq: ["$error", true] }),
              assistant: countIf(isAssistant),
              assistantUp: countIf({ $and: [isAssistant, { $eq: ["$feedback.rating", "thumbsUp"] }] }),
              assistantDown: countIf({ $and: [isAssistant, { $eq: ["$feedback.rating", "thumbsDown"] }] }),
            },
          },
        ],
        agentUsers: [
          { $match: { model: { $regex: AGENT_MODEL } } },
          { $group: { _id: { model: "$model", user: "$user" } } },
          { $group: { _id: "$_id.model", users: { $sum: 1 } } },
        ],
      },
    },
  ];
}

type Window30dFacet = {
  byHour: Array<{ _id: number; count: number }>;
  byWeekday: Array<{ _id: number; count: number }>;
  byModel: Array<{
    _id: string | null;
    total: number;
    errors: number;
    assistant: number;
    assistantUp: number;
    assistantDown: number;
  }>;
  agentUsers: Array<{ _id: string; users: number }>;
};

/** One row per (tool, user) for tool calls made in the last 30 days. */
function toolCalls30dPipeline(thirtyDaysAgo: Date): PipelineStage[] {
  return [
    { $match: { createdAt: { $gte: thirtyDaysAgo }, "content.type": "tool_call" } },
    { $unwind: "$content" },
    { $match: { "content.type": "tool_call" } },
    { $group: { _id: { tool: TOOL_NAME_EXPR, user: "$user" }, count: { $sum: 1 } } },
  ];
}

export type ToolCallRow = { _id: { tool: unknown; user: unknown }; count: number };

export type ToolCallSummary = {
  total: number;
  mcpTotal: number;
  mcpByTool: Map<string, number>;
  mcpUniqueUsers: number;
  mcpUniqueUsersByTool: Map<string, number>;
  mcpByToolUser: Array<{ tool: string; user: unknown; count: number }>;
  webSearchTotal: number;
  webSearchUniqueUsers: number;
};

export function summarizeToolCalls(rows: ToolCallRow[]): ToolCallSummary {
  const summary: ToolCallSummary = {
    total: 0,
    mcpTotal: 0,
    mcpByTool: new Map(),
    mcpUniqueUsers: 0,
    mcpUniqueUsersByTool: new Map(),
    mcpByToolUser: [],
    webSearchTotal: 0,
    webSearchUniqueUsers: 0,
  };
  const mcpUsers = new Set<string>();
  const webSearchUsers = new Set<string>();
  for (const row of rows) {
    const tool = row._id.tool;
    summary.total += row.count;
    if (typeof tool !== "string") {
      continue;
    }
    if (MCP_TOOL.test(tool)) {
      summary.mcpTotal += row.count;
      summary.mcpByTool.set(tool, (summary.mcpByTool.get(tool) || 0) + row.count);
      summary.mcpUniqueUsersByTool.set(tool, (summary.mcpUniqueUsersByTool.get(tool) || 0) + 1);
      summary.mcpByToolUser.push({ tool, user: row._id.user, count: row.count });
      mcpUsers.add(String(row._id.user));
    }
    if (tool === "web_search") {
      summary.webSearchTotal += row.count;
      webSearchUsers.add(String(row._id.user));
    }
  }
  summary.mcpUniqueUsers = mcpUsers.size;
  summary.webSearchUniqueUsers = webSearchUsers.size;
  return summary;
}

/**
 * Server-side twin of `extractEmailDomain` (./util.ts): the lower-cased text
 * after the first "@", or "unknown" when there is none, it is first or last,
 * or the value is not a string.
 */
export function emailDomainExpr(email: unknown): Record<string, unknown> {
  return {
    $let: {
      vars: { e: { $cond: [{ $eq: [{ $type: email }, "string"] }, email, ""] } },
      in: {
        $let: {
          vars: { at: { $indexOfCP: ["$$e", "@"] }, len: { $strLenCP: "$$e" } },
          in: {
            $cond: [
              { $and: [{ $gt: ["$$at", 0] }, { $lt: ["$$at", { $subtract: ["$$len", 1] }] }] },
              { $toLower: { $substrCP: ["$$e", { $add: ["$$at", 1] }, "$$len"] } },
              "unknown",
            ],
          },
        },
      },
    },
  };
}

/**
 * Adds `domain` to grouped rows whose `_id.user` holds a user id (ObjectId, or
 * its hex string as in `messages`), looked up by `_id` in `users`. Run after
 * grouping, so there is one lookup per user rather than per document, and the
 * branch returns per-domain totals instead of per-user rows: small enough to
 * stay inside a `$facet`, which caps its output at 100 MB.
 */
function userDomainStages(usersCollection: string): PipelineStage.FacetPipelineStage[] {
  return [
    {
      $lookup: {
        from: usersCollection,
        let: { u: "$_id.user" },
        pipeline: [
          {
            $match: {
              $expr: { $eq: ["$_id", { $convert: { input: "$$u", to: "objectId", onError: null, onNull: null } }] },
            },
          },
          { $project: { _id: 0, email: 1 } },
        ],
        as: "u",
      },
    },
    { $addFields: { domain: emailDomainExpr({ $ifNull: [{ $first: "$u.email" }, "unknown"] }) } },
  ];
}

/** Every all-time message metric from a single pass over `messages`. */
function allTimeMessagesFacetPipeline(usersCollection: string): PipelineStage[] {
  const agentOnly = { $match: { model: { $regex: AGENT_MODEL } } };
  return [
    {
      $facet: {
        totals: [
          {
            $group: {
              _id: null,
              count: { $sum: 1 },
              tokenSum: { $sum: "$tokenCount" },
              tokenAvg: { $avg: "$tokenCount" },
              errors: countIf({ $eq: ["$error", true] }),
              withAttachments: countIf({
                $and: [{ $ne: [{ $type: "$attachments" }, "missing"] }, { $ne: ["$attachments", []] }],
              }),
              withPlugin: countIf({ $ne: [{ $ifNull: ["$plugin", null] }, null] }),
              unfinished: countIf({ $eq: ["$unfinished", true] }),
            },
          },
        ],
        uniqueUsers: [{ $group: { _id: "$user" } }, { $count: "count" }],
        byModel: [{ $match: { model: { $ne: null } } }, { $group: { _id: "$model", count: { $sum: 1 } } }],
        feedback: [
          { $match: { "feedback.rating": { $in: ["thumbsUp", "thumbsDown"] } } },
          {
            $group: {
              _id: {
                tag: { $ifNull: ["$feedback.tag", "no_tag"] },
                model: { $ifNull: ["$model", "unknown"] },
                rating: "$feedback.rating",
              },
              count: { $sum: 1 },
            },
          },
        ],
        agentByDomain: [
          agentOnly,
          { $group: { _id: { model: "$model", user: "$user" }, count: { $sum: 1 } } },
          ...userDomainStages(usersCollection),
          {
            $group: {
              _id: { model: "$_id.model", domain: "$domain" },
              count: { $sum: "$count" },
              users: { $sum: 1 },
            },
          },
        ],
        agentLastUsed: [agentOnly, { $group: { _id: "$model", last: { $max: "$createdAt" } } }],
        agentMsgsPerConv: [
          agentOnly,
          { $group: { _id: { model: "$model", conv: "$conversationId" }, msgs: { $sum: 1 } } },
          { $group: { _id: "$_id.model", avgMsgs: { $avg: "$msgs" } } },
        ],
        webSearch: [
          { $match: { "content.type": "tool_call" } },
          { $unwind: "$content" },
          { $match: { "content.type": "tool_call" } },
          { $match: { $expr: { $eq: [TOOL_NAME_EXPR, "web_search"] } } },
          { $group: { _id: "$user", count: { $sum: 1 } } },
          { $group: { _id: null, total: { $sum: "$count" }, uniqueUsers: { $sum: 1 } } },
        ],
        convDuration: [
          { $group: { _id: "$conversationId", firstAt: { $min: "$createdAt" }, lastAt: { $max: "$createdAt" } } },
          { $group: { _id: null, avg: { $avg: { $divide: [{ $subtract: ["$lastAt", "$firstAt"] }, 1000] } } } },
        ],
      },
    },
  ];
}

type AllTimeMessagesFacet = {
  totals: Array<{
    count: number;
    tokenSum: number;
    tokenAvg: number | null;
    errors: number;
    withAttachments: number;
    withPlugin: number;
    unfinished: number;
  }>;
  uniqueUsers: Array<{ count: number }>;
  byModel: Array<{ _id: string; count: number }>;
  feedback: Array<{ _id: { tag: string; model: string; rating: string }; count: number }>;
  agentByDomain: Array<{ _id: { model: string; domain: string }; count: number; users: number }>;
  agentLastUsed: Array<{ _id: string; last: Date }>;
  agentMsgsPerConv: Array<{ _id: string; avgMsgs: number }>;
  webSearch: Array<{ total: number; uniqueUsers: number }>;
  convDuration: Array<{ avg: number | null }>;
};

/** Every all-time transaction metric from a single pass over `transactions`. */
function allTimeTransactionsFacetPipeline(usersCollection: string, conversationsCollection: string): PipelineStage[] {
  return [
    {
      $facet: {
        tokenTotals: [{ $group: { _id: null, tokensSum: { $sum: { $abs: "$rawAmount" } }, txnCount: { $sum: 1 } } }],
        costByType: [
          ...PRICED_TRANSACTION_STAGES,
          { $group: { _id: "$tokenType", totalCost: { $sum: "$costUSD" }, count: { $sum: 1 } } },
        ],
        costByModel: [
          ...PRICED_TRANSACTION_STAGES,
          { $group: { _id: "$model", totalCost: { $sum: "$costUSD" }, count: { $sum: 1 } } },
        ],
        totalCost: [...PRICED_TRANSACTION_STAGES, { $group: { _id: null, totalCost: { $sum: "$costUSD" } } }],
        byModelType: [
          ...PRICED_TRANSACTION_STAGES,
          {
            $group: {
              _id: { model: "$model", tokenType: "$tokenType", conv: "$conversationId" },
              tokens: { $sum: { $abs: "$rawAmount" } },
            },
          },
          {
            $group: {
              _id: { model: "$_id.model", tokenType: "$_id.tokenType" },
              tokens: { $sum: "$tokens" },
              convs: { $sum: 1 },
            },
          },
          { $project: { _id: 0, model: "$_id.model", tokenType: "$_id.tokenType", tokens: 1, convs: 1 } },
        ],
        byModelTypeDomain: [
          ...PRICED_TRANSACTION_STAGES,
          {
            $group: {
              _id: { model: "$model", user: "$user", tokenType: "$tokenType" },
              tokens: { $sum: { $abs: "$rawAmount" } },
              cost: { $sum: "$costUSD" },
            },
          },
          ...userDomainStages(usersCollection),
          {
            $group: {
              _id: { model: "$_id.model", tokenType: "$_id.tokenType", domain: "$domain" },
              tokens: { $sum: "$tokens" },
              cost: { $sum: "$cost" },
            },
          },
        ],
        // Cost per agent, joined through the unique conversations.conversationId index.
        costByAgent: [
          ...PRICED_TRANSACTION_STAGES,
          { $group: { _id: "$conversationId", cost: { $sum: "$costUSD" } } },
          {
            $lookup: {
              from: conversationsCollection,
              localField: "_id",
              foreignField: "conversationId",
              pipeline: [{ $match: { agent_id: { $nin: [null, ""] } } }, { $project: { _id: 0, agent_id: 1 } }],
              as: "conv",
            },
          },
          { $unwind: "$conv" },
          { $group: { _id: "$conv.agent_id", cost: { $sum: "$cost" } } },
        ],
      },
    },
  ];
}

type AllTimeTransactionsFacet = {
  tokenTotals: Array<{ tokensSum: number; txnCount: number }>;
  costByType: Array<{ _id: string; totalCost: number; count: number }>;
  costByModel: Array<{ _id: string; totalCost: number; count: number }>;
  totalCost: Array<{ totalCost: number }>;
  byModelType: Array<{ model: string; tokenType: string; tokens: number; convs: number }>;
  byModelTypeDomain: Array<{ _id: { model: string; tokenType: string; domain: string }; tokens: number; cost: number }>;
  costByAgent: Array<{ _id: string; cost: number }>;
};

let lastAllTimeRunStart = 0;

/**
 * Whether the all-time queries are due on this tick. Half an advanced interval
 * of slack absorbs timer jitter, so an ALLTIME_REFRESH_INTERVAL equal to the
 * advanced interval runs every tick.
 */
export function isAllTimeDue(
  nowMs: number,
  lastStartMs: number,
  allTimeIntervalMs: number,
  advancedIntervalMs: number,
): boolean {
  if (lastStartMs === 0) {
    return true;
  }
  return nowMs - lastStartMs + advancedIntervalMs / 2 >= allTimeIntervalMs;
}

export function resetAllTimeScheduleForTests(): void {
  lastAllTimeRunStart = 0;
}

function sumByDomain<T>(
  rows: Iterable<T>,
  userOf: (row: T) => unknown,
  valueOf: (row: T) => number,
  domainOf: (user: unknown) => string,
): Map<string, number> {
  const acc: Map<string, number> = new Map();
  for (const row of rows) {
    const domain = domainOf(userOf(row));
    acc.set(domain, (acc.get(domain) || 0) + valueOf(row));
  }
  return acc;
}

function setByDomain(gauge: client.Gauge<"email_domain">, values: Map<string, number>): void {
  gauge.reset();
  for (const [email_domain, value] of values.entries()) {
    gauge.set({ email_domain }, value);
  }
}

export async function updateAdvancedMetrics(): Promise<void> {
  const log = logger();
  const cfg = getConfig();
  const logTimings = cfg.LOG_TIMINGS;
  let __lastMark = Date.now();
  const __startMark = __lastMark;
  const __mark = (label: string): void => {
    const now = Date.now();
    const durationSec = (now - __lastMark) / 1000;
    // Strip trailing parentheticals so dynamic counts in labels
    // (e.g. "(1020 users)") don't explode histogram cardinality.
    const section = label.replace(/\s*\([^)]*\)\s*$/, "");
    advancedGauges.exporterSectionDurationSeconds.observe({ section }, durationSec);
    if (logTimings) {
      const cumulativeSec = (now - __startMark) / 1000;
      log.debug({ section, label, durationSec, cumulativeSec }, "adv-section");
    }
    __lastMark = now;
  };
  const now = new Date();
  const fiveMinutesAgo = new Date(now.getTime() - 5 * 60 * 1000);
  const oneDayAgo = new Date(now.getTime() - 1 * 24 * 60 * 60 * 1000);
  const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  const runAllTime = isAllTimeDue(
    now.getTime(),
    lastAllTimeRunStart,
    cfg.ALLTIME_REFRESH_INTERVAL,
    cfg.ADVANCED_REFRESH_INTERVAL,
  );

  // --- Lookups: user emails and agent names, joined in JS below ---
  const [userDocs, agentDocs, totalUserCount] = await Promise.all([
    User.find({}, { email: 1 }).lean(),
    Agent.find({}, { id: 1, name: 1, author: 1 }).lean(),
    User.countDocuments({}),
  ]);
  const userIdToEmail: Map<string, string> = new Map();
  for (const u of userDocs) {
    if (u && u._id) {
      userIdToEmail.set(String(u._id), (u.email as string) || "unknown");
    }
  }
  const agentMap: Map<string, string> = new Map();
  for (const a of agentDocs as Array<{ id?: string; name?: string }>) {
    if (a && a.id) {
      agentMap.set(a.id, a.name ? a.name : a.id);
    }
  }
  const domainOf = (user: unknown): string => extractEmailDomain(userIdToEmail.get(String(user)) || "unknown");
  __mark(`Lookups loaded (${userIdToEmail.size} users, ${agentMap.size} agents)`);

  // =====================================================================
  // Windowed metrics (every tick)
  // =====================================================================

  __mark("Windowed message scans (5min, 30d)");

  const [active5minAgg, userActivityRows, window30dAgg, toolCallRows] = await Promise.all([
    Message.aggregate<{ _id: unknown }>([
      { $match: { createdAt: { $gte: fiveMinutesAgo } } },
      { $group: { _id: "$user" } },
    ]),
    Message.aggregate<UserActivityRow>(userActivityPipeline(thirtyDaysAgo, sevenDaysAgo, oneDayAgo), {
      allowDiskUse: true,
    }),
    Message.aggregate<Window30dFacet>(window30dFacetPipeline(thirtyDaysAgo), { allowDiskUse: true }),
    Message.aggregate<ToolCallRow>(toolCalls30dPipeline(thirtyDaysAgo), { allowDiskUse: true }),
  ]);
  const activity = summarizeUserActivity(userActivityRows);
  const window30d: Window30dFacet = window30dAgg[0] || { byHour: [], byWeekday: [], byModel: [], agentUsers: [] };
  const toolCalls = summarizeToolCalls(toolCallRows);

  __mark("Active and unique users (5min, 1d, 7d, 30d)");

  advancedGauges.activeUserCount.set(active5minAgg.length);
  advancedGauges.uniqueUserCount1d.set(activity.users1d.length);
  advancedGauges.uniqueUserCount7d.set(activity.users7d.length);
  advancedGauges.uniqueUserCount30d.set(activity.users30d.length);
  advancedGauges.adoptionRate7d.set(toPercent(activity.users7d.length, totalUserCount));
  advancedGauges.adoptionRate30d.set(toPercent(activity.users30d.length, totalUserCount));
  advancedGauges.periodicityDaily.set(toPercent(activity.users1d.length, totalUserCount));
  advancedGauges.periodicityWeekly.set(toPercent(activity.weeklyRegulars, totalUserCount));
  advancedGauges.periodicityMonthly.set(toPercent(activity.monthlyRegulars, totalUserCount));

  const countUsersByDomain = (users: unknown[]): Map<string, number> =>
    sumByDomain(
      users,
      (u) => u,
      () => 1,
      domainOf,
    );
  const users30dByDomain = countUsersByDomain(activity.users30d);
  setByDomain(
    advancedGauges.activeUserCountByDomain,
    countUsersByDomain(active5minAgg.map((r: { _id: unknown }) => r._id)),
  );
  setByDomain(advancedGauges.uniqueUserCount1dByDomain, countUsersByDomain(activity.users1d));
  setByDomain(advancedGauges.uniqueUserCount7dByDomain, countUsersByDomain(activity.users7d));
  setByDomain(advancedGauges.uniqueUserCount30dByDomain, users30dByDomain);
  advancedGauges.userPercentByDomain30d.reset();
  for (const [email_domain, count] of users30dByDomain.entries()) {
    advancedGauges.userPercentByDomain30d.set({ email_domain }, toPercent(count, activity.users30d.length));
  }

  __mark("Activity & engagement");

  const [newUsers30dCount, newConv24h, newConv7d, newConv30d, registered7dPlus, registered30dPlus] = await Promise.all([
    User.countDocuments({ createdAt: { $gte: thirtyDaysAgo } }),
    Conversation.countDocuments({ createdAt: { $gte: oneDayAgo } }),
    Conversation.countDocuments({ createdAt: { $gte: sevenDaysAgo } }),
    Conversation.countDocuments({ createdAt: { $gte: thirtyDaysAgo } }),
    User.countDocuments({ createdAt: { $lte: sevenDaysAgo } }),
    User.countDocuments({ createdAt: { $lte: thirtyDaysAgo } }),
  ]);

  advancedGauges.messagesTotal24h.set(activity.msgs1d);
  advancedGauges.messagesTotal7d.set(activity.msgs7d);
  advancedGauges.messagesTotal30d.set(activity.msgs30d);
  advancedGauges.newUsers30d.set(newUsers30dCount);
  advancedGauges.newConversations24h.set(newConv24h);
  advancedGauges.newConversations7d.set(newConv7d);
  advancedGauges.newConversations30d.set(newConv30d);

  advancedGauges.messagesByHourOfDay.reset();
  for (let h = 0; h < 24; h++) {
    advancedGauges.messagesByHourOfDay.set({ hour: String(h) }, 0);
  }
  for (const row of window30d.byHour) {
    advancedGauges.messagesByHourOfDay.set({ hour: String(row._id) }, row.count);
  }
  advancedGauges.messagesByWeekday.reset();
  for (let w = 1; w <= 7; w++) {
    advancedGauges.messagesByWeekday.set({ weekday: String(w) }, 0);
  }
  for (const row of window30d.byWeekday) {
    advancedGauges.messagesByWeekday.set({ weekday: String(row._id) }, row.count);
  }

  // Retention: % registered N days ago who were active in the last N days
  advancedGauges.userRetentionD7Percent.set(toPercent(activity.users7d.length, registered7dPlus));
  advancedGauges.userRetentionD30Percent.set(toPercent(activity.users30d.length, registered30dPlus));
  advancedGauges.avgMessagesPerUser30d.set(
    activity.users30d.length > 0 ? activity.msgs30d / activity.users30d.length : 0,
  );
  advancedGauges.powerUsersCount30d.reset();
  for (const [tier, count] of activity.powerTiers.entries()) {
    advancedGauges.powerUsersCount30d.set({ tier }, count);
  }

  __mark("Feedback and error rate by model / agent (30 days)");

  advancedGauges.feedbackThumbsUpPercentByModel30d.reset();
  advancedGauges.feedbackThumbsDownPercentByModel30d.reset();
  advancedGauges.feedbackThumbsUpPercentByAgent30d.reset();
  advancedGauges.feedbackThumbsDownPercentByAgent30d.reset();
  advancedGauges.netSatisfactionByModel30d.reset();
  advancedGauges.netSatisfactionByAgent30d.reset();
  advancedGauges.messageErrorRateByModel.reset();

  let totalAssistantMessages30d = 0;
  let totalFeedbackMessages30d = 0;
  let errors30d = 0;
  for (const row of window30d.byModel) {
    errors30d += row.errors;
    if (row._id === null || row._id === undefined) {
      continue;
    }
    const id: string = row._id;
    advancedGauges.messageErrorRateByModel.set({ model: id }, toPercent(row.errors, row.total));
    if (row.assistant === 0) {
      continue;
    }
    totalAssistantMessages30d += row.assistant;
    totalFeedbackMessages30d += row.assistantUp + row.assistantDown;

    const upPct = toPercent(row.assistantUp, row.assistant);
    const downPct = toPercent(row.assistantDown, row.assistant);
    const netSatisfaction = toPercent(row.assistantUp - row.assistantDown, row.assistant);
    const entityType = id.split("_")[0];
    switch (entityType) {
      case "agent": {
        const displayName = agentMap.get(id) || id;
        advancedGauges.feedbackThumbsUpPercentByAgent30d.set({ agent: displayName }, upPct);
        advancedGauges.feedbackThumbsDownPercentByAgent30d.set({ agent: displayName }, downPct);
        advancedGauges.netSatisfactionByAgent30d.set({ agent: displayName }, netSatisfaction);
        break;
      }
      case "assistant":
        // add for future assistant metrics
        break;
      // had to be defaults as model have different naming conventions and we want to capture all models even if they don't follow a strict pattern
      default:
        advancedGauges.feedbackThumbsUpPercentByModel30d.set({ model: id }, upPct);
        advancedGauges.feedbackThumbsDownPercentByModel30d.set({ model: id }, downPct);
        advancedGauges.netSatisfactionByModel30d.set({ model: id }, netSatisfaction);
        break;
    }
  }
  // Feedback engagement rate: % of assistant messages that received any feedback
  advancedGauges.feedbackEngagementRate30d.set(toPercent(totalFeedbackMessages30d, totalAssistantMessages30d));
  advancedGauges.messageErrorRate30d.set(toPercent(errors30d, activity.msgs30d));

  const feedbackDomainAcc: Map<string, number> = new Map();
  for (const row of activity.feedbackByUser30d) {
    const key = `${domainOf(row.user)}\u0000${row.rating}`;
    feedbackDomainAcc.set(key, (feedbackDomainAcc.get(key) || 0) + row.count);
  }
  advancedGauges.feedbackCountByDomain30d.reset();
  for (const [key, count] of feedbackDomainAcc.entries()) {
    const [email_domain = "unknown", rating = "unknown"] = key.split("\u0000");
    advancedGauges.feedbackCountByDomain30d.set({ email_domain, rating }, count);
  }

  advancedGauges.agentUniqueUsers30d.reset();
  for (const row of window30d.agentUsers) {
    const name = agentMap.get(row._id);
    if (name) {
      advancedGauges.agentUniqueUsers30d.set({ agent: name }, row.users);
    }
  }

  __mark("MCP and web search (30 days)");

  advancedGauges.mcpToolCallCount30d.set(toolCalls.mcpTotal);
  advancedGauges.mcpToolCallCountByTool30d.reset();
  for (const [toolId, count] of toolCalls.mcpByTool.entries()) {
    advancedGauges.mcpToolCallCountByTool30d.set({ toolId }, count);
  }
  advancedGauges.mcpUniqueUserCount30d.set(toolCalls.mcpUniqueUsers);
  advancedGauges.mcpUtilizationPercent30d.set(toPercent(toolCalls.mcpTotal, toolCalls.total));
  advancedGauges.mcpUniqueUsersByTool30d.reset();
  for (const [toolId, users] of toolCalls.mcpUniqueUsersByTool.entries()) {
    advancedGauges.mcpUniqueUsersByTool30d.set({ toolId }, users);
  }
  const mcpDomainAcc: Map<string, number> = new Map();
  for (const row of toolCalls.mcpByToolUser) {
    const key = `${row.tool}\u0000${domainOf(row.user)}`;
    mcpDomainAcc.set(key, (mcpDomainAcc.get(key) || 0) + row.count);
  }
  advancedGauges.mcpToolCallByUserDomain30d.reset();
  for (const [key, count] of mcpDomainAcc.entries()) {
    const [toolId = "unknown", email_domain = "unknown"] = key.split("\u0000");
    advancedGauges.mcpToolCallByUserDomain30d.set({ toolId, email_domain }, count);
  }
  advancedGauges.webSearchCallCount30d.set(toolCalls.webSearchTotal);
  advancedGauges.webSearchUniqueUsers30d.set(toolCalls.webSearchUniqueUsers);

  __mark("Cost windows (24h, 7d, 30d)");

  const costWindowAgg = await Transaction.aggregate<{ c24h: number; c7d: number; c30d: number }>(
    [
      { $match: { createdAt: { $gte: thirtyDaysAgo } } },
      ...PRICED_TRANSACTION_STAGES,
      {
        $group: {
          _id: null,
          c24h: { $sum: { $cond: [{ $gte: ["$createdAt", oneDayAgo] }, "$costUSD", 0] } },
          c7d: { $sum: { $cond: [{ $gte: ["$createdAt", sevenDaysAgo] }, "$costUSD", 0] } },
          c30d: { $sum: "$costUSD" },
        },
      },
    ],
    { allowDiskUse: true },
  );
  advancedGauges.transactionCost24h.set(costWindowAgg[0]?.c24h || 0);
  advancedGauges.transactionCost7d.set(costWindowAgg[0]?.c7d || 0);
  advancedGauges.transactionCost30d.set(costWindowAgg[0]?.c30d || 0);

  __mark("Small collections (banners, users, sessions, prompts, actions, tags, balances)");

  const [
    activeBanners,
    userProviderAgg,
    sessionAgg,
    promptGroupAgg,
    promptAgg,
    actionAgg,
    sessionActive,
    sessionExpired24h,
    verifiedCount,
    userRoleAgg,
    promptGroupByCategoryAgg,
    sharedLinks24h,
    convTagUsageAgg,
    balanceDocs,
    fileUploads24h,
    fileUploads7d,
  ] = await Promise.all([
    Banner.countDocuments({
      displayFrom: { $lte: now },
      $or: [{ displayTo: null }, { displayTo: { $gte: now } }],
    }),
    User.aggregate([{ $group: { _id: "$provider", count: { $sum: 1 } } }]),
    Session.aggregate([
      { $project: { duration: { $subtract: ["$expiration", "$createdAt"] } } },
      { $group: { _id: null, avgDuration: { $avg: "$duration" } } },
    ]),
    PromptGroup.aggregate([{ $group: { _id: null, avgGenerations: { $avg: "$numberOfGenerations" } } }]),
    Prompt.aggregate([{ $group: { _id: "$type", count: { $sum: 1 } } }]),
    Action.aggregate([{ $group: { _id: "$type", count: { $sum: 1 } } }]),
    Session.countDocuments({ expiration: { $gt: now } }),
    Session.countDocuments({ expiration: { $gte: oneDayAgo, $lte: now } }),
    User.countDocuments({ emailVerified: true }),
    User.aggregate([{ $group: { _id: "$role", count: { $sum: 1 } } }]),
    PromptGroup.aggregate([{ $group: { _id: "$category", count: { $sum: 1 } } }]),
    SharedLink.countDocuments({ createdAt: { $gte: oneDayAgo } }),
    ConversationTag.aggregate([{ $group: { _id: "$tag", total: { $sum: { $ifNull: ["$count", 0] } } } }]),
    Balance.find({}, { user: 1, tokenCredits: 1 }).lean(),
    File.countDocuments({ createdAt: { $gte: oneDayAgo } }),
    File.countDocuments({ createdAt: { $gte: sevenDaysAgo } }),
  ]);

  advancedGauges.activeBannerCount.set(activeBanners);
  advancedGauges.userProviderCount.reset();
  for (const result of userProviderAgg) {
    advancedGauges.userProviderCount.set({ provider: result._id || "unknown" }, result.count);
  }
  const usersByDomain = sumByDomain(
    userIdToEmail.values(),
    (email) => email,
    () => 1,
    (email) => extractEmailDomain(email as string),
  );
  usersByDomain.delete("unknown");
  setByDomain(advancedGauges.userCountByDomain, usersByDomain);
  advancedGauges.sessionAvgDuration.set((sessionAgg[0]?.avgDuration || 0) / 1000);
  advancedGauges.promptGroupGenerationsAvg.set(promptGroupAgg[0]?.avgGenerations || 0);
  advancedGauges.promptCountByType.reset();
  for (const result of promptAgg) {
    advancedGauges.promptCountByType.set({ type: result._id || "unknown" }, result.count);
  }
  advancedGauges.actionCountByType.reset();
  for (const result of actionAgg) {
    advancedGauges.actionCountByType.set({ type: result._id || "unknown" }, result.count);
  }
  advancedGauges.sessionActiveCount.set(sessionActive);
  advancedGauges.sessionExpiredCount24h.set(sessionExpired24h);
  advancedGauges.userEmailVerifiedPercent.set(toPercent(verifiedCount, totalUserCount));
  advancedGauges.userCountByRole.reset();
  for (const row of userRoleAgg) {
    advancedGauges.userCountByRole.set({ role: row._id || "unknown" }, row.count);
  }
  advancedGauges.promptGroupCountByCategory.reset();
  for (const row of promptGroupByCategoryAgg) {
    advancedGauges.promptGroupCountByCategory.set({ category: row._id || "uncategorized" }, row.count);
  }
  advancedGauges.sharedLinkCount24h.set(sharedLinks24h);
  advancedGauges.conversationTagUsageCount.reset();
  for (const row of convTagUsageAgg) {
    advancedGauges.conversationTagUsageCount.set({ tag: row._id || "untagged" }, row.total);
  }
  advancedGauges.balanceCreditsByEmailDomain.reset();
  for (const { domain, credits } of sumCreditsByEmailDomain(balanceDocs, userIdToEmail)) {
    advancedGauges.balanceCreditsByEmailDomain.set({ email_domain: domain }, credits);
  }
  advancedGauges.fileUploadCount24h.set(fileUploads24h);
  advancedGauges.fileUploadCount7d.set(fileUploads7d);

  // Agent creation per author domain (agents collection, already loaded).
  const agentAuthors = agentDocs as Array<{ author?: unknown }>;
  setByDomain(
    advancedGauges.agentCreationCountByDomain,
    sumByDomain(
      agentAuthors,
      (a) => a.author,
      () => 1,
      domainOf,
    ),
  );

  if (!runAllTime) {
    __mark("END");
    return;
  }

  // =====================================================================
  // All-time metrics (every ALLTIME_REFRESH_INTERVAL)
  // =====================================================================

  __mark("All-time scans (messages, transactions, conversations, files, tool calls)");

  const [
    messagesFacetAgg,
    transactionsFacetAgg,
    totalConvCount,
    convAgg,
    convLengthPercAgg,
    fileBytesAgg,
    fileTypeAgg,
    fileByUserAgg,
    fileSizePercAgg,
    toolCallAgg,
    toolLatencyAgg,
  ] = await Promise.all([
    // One pass over each large collection; every branch returns small, aggregated rows.
    Message.aggregate<AllTimeMessagesFacet>(allTimeMessagesFacetPipeline(User.collection.collectionName), {
      allowDiskUse: true,
    }),
    Transaction.aggregate<AllTimeTransactionsFacet>(
      allTimeTransactionsFacetPipeline(User.collection.collectionName, Conversation.collection.collectionName),
      { allowDiskUse: true },
    ),
    Conversation.countDocuments({}),
    Conversation.aggregate([
      { $project: { msgCount: { $size: { $ifNull: ["$messages", []] } } } },
      { $group: { _id: null, avgMessages: { $avg: "$msgCount" } } },
    ]),
    Conversation.aggregate([
      { $project: { msgCount: { $size: { $ifNull: ["$messages", []] } } } },
      {
        $group: {
          _id: null,
          p: { $percentile: { p: [0.5, 0.9, 0.95], input: "$msgCount", method: "approximate" } },
        },
      } as PipelineStage.Group, // MongoDB supports $percentile; Mongoose 8's group type omits it.
    ]).catch(() => [] as Array<{ p: number[] }>),
    File.aggregate([{ $group: { _id: null, totalBytes: { $sum: "$bytes" }, avgBytes: { $avg: "$bytes" } } }]),
    File.aggregate([{ $group: { _id: "$type", count: { $sum: 1 } } }]),
    File.aggregate([{ $group: { _id: "$user", totalBytes: { $sum: "$bytes" } } }], { allowDiskUse: true }),
    File.aggregate([
      {
        $group: {
          _id: null,
          p: { $percentile: { p: [0.5, 0.95], input: "$bytes", method: "approximate" } },
        },
      } as PipelineStage.Group,
    ]).catch(() => [] as Array<{ p: number[] }>),
    ToolCall.aggregate([{ $group: { _id: "$toolId", count: { $sum: 1 } } }]),
    ToolCall.aggregate([
      { $project: { toolId: 1, latencyMs: { $subtract: ["$updatedAt", "$createdAt"] } } },
      { $group: { _id: "$toolId", avgLatencyMs: { $avg: "$latencyMs" } } },
    ]),
  ]);

  __mark("All-time message metrics");

  const msgFacet: AllTimeMessagesFacet = messagesFacetAgg[0] || {
    totals: [],
    uniqueUsers: [],
    byModel: [],
    feedback: [],
    agentByDomain: [],
    agentLastUsed: [],
    agentMsgsPerConv: [],
    webSearch: [],
    convDuration: [],
  };
  const totals = msgFacet.totals[0];
  advancedGauges.messageTokenSum.set(totals?.tokenSum || 0);
  advancedGauges.messageTokenAvg.set(totals?.tokenAvg || 0);
  advancedGauges.errorMessageCount.set(totals?.errors || 0);
  advancedGauges.messageWithAttachmentsCount.set(totals?.withAttachments || 0);
  advancedGauges.messagePluginUsagePercent.set(toPercent(totals?.withPlugin || 0, totals?.count || 0));
  advancedGauges.conversationUnfinishedCount.set(totals?.unfinished || 0);
  advancedGauges.uniqueUserCount.set(msgFacet.uniqueUsers[0]?.count || 0);
  advancedGauges.conversationDurationSecondsAvg.set(msgFacet.convDuration[0]?.avg || 0);

  advancedGauges.messageFeedbackThumbsUpCount.reset();
  advancedGauges.messageFeedbackThumbsDownCount.reset();
  advancedGauges.feedbackCountByTag.reset();
  let thumbsUpTotal = 0;
  let thumbsDownTotal = 0;
  const feedbackByTag: Map<string, number> = new Map();
  for (const row of msgFacet.feedback) {
    const tag: string = row._id?.tag || "no_tag";
    const model: string = row._id?.model || "unknown";
    const rating: string = row._id?.rating || "unknown";
    if (rating === "thumbsUp") {
      thumbsUpTotal += row.count;
      advancedGauges.messageFeedbackThumbsUpCount.set({ tag, model }, row.count);
    } else {
      thumbsDownTotal += row.count;
      advancedGauges.messageFeedbackThumbsDownCount.set({ tag, model }, row.count);
    }
    const key = `${tag}\u0000${rating}`;
    feedbackByTag.set(key, (feedbackByTag.get(key) || 0) + row.count);
  }
  advancedGauges.messageFeedbackThumbsUpTotal.set(thumbsUpTotal);
  advancedGauges.messageFeedbackThumbsDownTotal.set(thumbsDownTotal);
  for (const [key, count] of feedbackByTag.entries()) {
    const [tag = "no_tag", rating = "unknown"] = key.split("\u0000");
    advancedGauges.feedbackCountByTag.set({ tag, rating }, count);
  }

  advancedGauges.deployedModelUsageCount.reset();
  advancedGauges.agentUsageCount.reset();
  advancedGauges.assistantUsageCount.reset();
  let deployedModelNames = 0;
  for (const result of msgFacet.byModel) {
    const id: string = result._id;
    if (id.startsWith("agent_")) {
      const displayName = agentMap.get(id);
      if (displayName) {
        advancedGauges.agentUsageCount.set({ agent: displayName }, result.count);
      }
    } else if (id.startsWith("assistant_")) {
      const displayName = agentMap.get(id);
      if (displayName) {
        advancedGauges.assistantUsageCount.set({ assistant: displayName }, result.count);
      }
    } else {
      deployedModelNames += 1;
      advancedGauges.deployedModelUsageCount.set({ model: id }, result.count);
    }
  }
  advancedGauges.deployedModelNamesCount.set(deployedModelNames);

  const webSearchAllTime = msgFacet.webSearch[0];
  advancedGauges.webSearchCallCount.set(webSearchAllTime?.total || 0);
  advancedGauges.webSearchUniqueUsers.set(webSearchAllTime?.uniqueUsers || 0);

  __mark("All-time agent metrics");

  const agentDomainCounts: Map<string, number> = new Map();
  const agentUniqueUsers: Map<string, number> = new Map();
  for (const row of msgFacet.agentByDomain) {
    const agent = agentMap.get(row._id.model);
    if (!agent) {
      continue;
    }
    // Each user has one email domain, so per-domain user counts add up to the agent's unique users.
    agentUniqueUsers.set(agent, (agentUniqueUsers.get(agent) || 0) + row.users);
    const key = `${agent}\u0000${row._id.domain}`;
    agentDomainCounts.set(key, (agentDomainCounts.get(key) || 0) + row.count);
  }
  advancedGauges.agentUsageByDomainCount.reset();
  for (const [key, count] of agentDomainCounts.entries()) {
    const [agent = "unknown", email_domain = "unknown"] = key.split("\u0000");
    advancedGauges.agentUsageByDomainCount.set({ agent, email_domain }, count);
  }
  advancedGauges.agentUniqueUsersCount.reset();
  for (const [agent, users] of agentUniqueUsers.entries()) {
    advancedGauges.agentUniqueUsersCount.set({ agent }, users);
  }
  advancedGauges.agentLastUsedAgeSeconds.reset();
  for (const row of msgFacet.agentLastUsed) {
    const name = agentMap.get(row._id);
    if (name) {
      const ageSec = (now.getTime() - new Date(row.last).getTime()) / 1000;
      advancedGauges.agentLastUsedAgeSeconds.set({ agent: name }, ageSec);
    }
  }
  advancedGauges.agentAvgMessagesPerUse.reset();
  for (const row of msgFacet.agentMsgsPerConv) {
    const name = agentMap.get(row._id);
    if (name) {
      advancedGauges.agentAvgMessagesPerUse.set({ agent: name }, row.avgMsgs);
    }
  }

  __mark("All-time transaction metrics");

  const txnFacet: AllTimeTransactionsFacet = transactionsFacetAgg[0] || {
    tokenTotals: [],
    costByType: [],
    costByModel: [],
    totalCost: [],
    byModelType: [],
    byModelTypeDomain: [],
    costByAgent: [],
  };
  const tokensSum = txnFacet.tokenTotals[0]?.tokensSum || 0;
  const txnCount = txnFacet.tokenTotals[0]?.txnCount || 0;
  advancedGauges.transactionTokenSum.set(tokensSum);
  advancedGauges.transactionTokenAvg.set(txnCount > 0 ? tokensSum / txnCount : 0);

  const totalCost = txnFacet.totalCost[0]?.totalCost || 0;
  advancedGauges.transactionCostSum.reset();
  advancedGauges.transactionCostAvg.reset();
  for (const ct of txnFacet.costByType) {
    advancedGauges.transactionCostSum.set({ tokenType: ct._id }, ct.totalCost);
    advancedGauges.transactionCostAvg.set({ tokenType: ct._id }, ct.count > 0 ? ct.totalCost / ct.count : 0);
  }
  advancedGauges.transactionCostTotalUSD.set(totalCost);
  advancedGauges.transactionCostPerUser.set(totalUserCount > 0 ? totalCost / totalUserCount : 0);
  advancedGauges.transactionCostPerModel.reset();
  for (const cm of txnFacet.costByModel) {
    advancedGauges.transactionCostPerModel.set({ model: cm._id }, cm.totalCost);
  }
  advancedGauges.costPerConversationAvg.set(totalConvCount > 0 ? totalCost / totalConvCount : 0);

  const costByDomain: Map<string, number> = new Map();
  const tokensByModelDomain: Map<string, number> = new Map();
  for (const row of txnFacet.byModelTypeDomain) {
    const { model, tokenType, domain } = row._id;
    costByDomain.set(domain, (costByDomain.get(domain) || 0) + row.cost);
    const key = `${model}\u0000${tokenType}\u0000${domain}`;
    tokensByModelDomain.set(key, (tokensByModelDomain.get(key) || 0) + row.tokens);
  }
  setByDomain(advancedGauges.transactionCostByEmailDomain, costByDomain);
  advancedGauges.transactionTokenSumByModelDomain.reset();
  for (const [key, tokens] of tokensByModelDomain.entries()) {
    const [model = "unknown", tokenType = "unknown", email_domain = "unknown"] = key.split("\u0000");
    advancedGauges.transactionTokenSumByModelDomain.set({ model, tokenType, email_domain }, tokens);
  }

  // Tokens per message + prompt/completion ratio per model
  const tokensByModelTotal: Map<string, number> = new Map();
  const tokensByModelType: Map<string, Record<string, number>> = new Map();
  const convsByModel: Map<string, number> = new Map();
  for (const row of txnFacet.byModelType) {
    const m: string = row.model;
    tokensByModelTotal.set(m, (tokensByModelTotal.get(m) || 0) + row.tokens);
    const byType = tokensByModelType.get(m) || {};
    byType[row.tokenType] = (byType[row.tokenType] || 0) + row.tokens;
    tokensByModelType.set(m, byType);
    convsByModel.set(m, Math.max(convsByModel.get(m) || 0, row.convs));
  }
  advancedGauges.transactionTokenAvgPerMessageByModel.reset();
  advancedGauges.transactionPromptCompletionRatioByModel.reset();
  for (const [m, total] of tokensByModelTotal.entries()) {
    const convs = convsByModel.get(m) || 0;
    advancedGauges.transactionTokenAvgPerMessageByModel.set({ model: m }, convs > 0 ? total / convs : 0);
    const byType = tokensByModelType.get(m) || {};
    const prompt = byType.prompt || 0;
    const completion = byType.completion || 0;
    advancedGauges.transactionPromptCompletionRatioByModel.set({ model: m }, prompt > 0 ? completion / prompt : 0);
  }

  advancedGauges.transactionCostByAgent.reset();
  for (const row of txnFacet.costByAgent) {
    const agentId = String(row._id);
    advancedGauges.transactionCostByAgent.set({ agent: agentMap.get(agentId) || agentId }, row.cost);
  }

  __mark("All-time conversation, file and tool call metrics");

  advancedGauges.conversationMessageAvg.set(convAgg[0]?.avgMessages || 0);
  const convPerc = convLengthPercAgg[0]?.p as number[] | undefined;
  advancedGauges.conversationLengthP50.set(convPerc?.[0] || 0);
  advancedGauges.conversationLengthP90.set(convPerc?.[1] || 0);
  advancedGauges.conversationLengthP95.set(convPerc?.[2] || 0);

  advancedGauges.fileTotalBytes.set(fileBytesAgg[0]?.totalBytes || 0);
  advancedGauges.fileAvgBytes.set(fileBytesAgg[0]?.avgBytes || 0);
  advancedGauges.fileCountByType.reset();
  for (const row of fileTypeAgg) {
    advancedGauges.fileCountByType.set({ type: row._id || "unknown" }, row.count);
  }
  setByDomain(
    advancedGauges.fileBytesByUserDomain,
    sumByDomain(
      fileByUserAgg as Array<{ _id: unknown; totalBytes: number }>,
      (row) => row._id,
      (row) => row.totalBytes,
      domainOf,
    ),
  );
  const fileSizeP = fileSizePercAgg[0]?.p as number[] | undefined;
  advancedGauges.fileSizeP50.set(fileSizeP?.[0] || 0);
  advancedGauges.fileSizeP95.set(fileSizeP?.[1] || 0);

  advancedGauges.toolCallCountByTool.reset();
  for (const result of toolCallAgg) {
    advancedGauges.toolCallCountByTool.set({ toolId: result._id || "unknown" }, result.count);
  }
  advancedGauges.toolCallAvgLatencySeconds.reset();
  for (const row of toolLatencyAgg) {
    const ms: number = row.avgLatencyMs || 0;
    advancedGauges.toolCallAvgLatencySeconds.set({ toolId: row._id || "unknown" }, ms / 1000);
  }

  lastAllTimeRunStart = now.getTime();
  __mark("END");
  // advanced scrape duration is reported via the [timing] log when
  // LOG_TIMINGS=true; no per-cycle "updated" line by default.
}
