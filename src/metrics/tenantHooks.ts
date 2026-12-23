import type { Aggregate, Query, Schema } from "mongoose";

import { getConfig } from "../config.js";

/**
 * Schema plugin that scopes every aggregate, find*, count* and distinct call
 * to `TENANT_ID`. A no-op when `TENANT_ID` is unset.
 *
 * It must be registered with `mongoose.plugin()` BEFORE the models are
 * compiled (see ../models/index.ts): Mongoose copies a schema's hooks into the
 * model at compile time, so hooks added afterwards are silently ignored.
 *
 * Caveat: Model.estimatedDocumentCount() is an O(1) collection metadata
 * call that does not accept a filter, so it stays tenant-blind. The
 * basic collector only enables estimates when TENANT_ID is unset.
 */
export function tenantScopePlugin(schema: Schema): void {
  schema.pre("aggregate", function (this: Aggregate<unknown>) {
    const { TENANT_ID } = getConfig();
    if (TENANT_ID) {
      this.pipeline().unshift({ $match: { tenantId: TENANT_ID } });
    }
  });
  schema.pre(/^(find|count|distinct)/, function (this: Query<unknown, unknown>) {
    const { TENANT_ID } = getConfig();
    if (TENANT_ID) {
      this.where({ tenantId: TENANT_ID });
    }
  });
}
