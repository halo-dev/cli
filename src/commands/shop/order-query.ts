import { parseEnumListOption, parseInstantOption, parsePositiveInteger } from "./input.js";
import type { AdminOrderQuery } from "./types.js";

export const ORDER_STATUSES = ["OPEN", "ARCHIVED", "CANCELLED"] as const;
export const PAYMENT_STATUSES = [
  "PENDING",
  "AUTHORIZING",
  "PAID",
  "REFUNDED",
  "FAILED",
  "EXPIRED",
  "CANCELLED",
] as const;
export const FULFILLMENT_STATUSES = ["PENDING", "PROCESSING", "FULFILLED"] as const;
export const REFUND_STATUSES = ["NONE", "REQUESTED", "PARTIAL", "FULL"] as const;
export const PRODUCT_TYPES = ["PHYSICAL", "VIRTUAL", "EXTERNAL", "SUBSCRIPTION"] as const;

export interface OrderQueryOptions {
  keyword?: string;
  customer?: string;
  username?: string;
  orderCode?: string;
  status?: string;
  paymentStatus?: string;
  fulfillmentStatus?: string;
  refundStatus?: string;
  startDate?: string;
  endDate?: string;
  product?: string;
  type?: string;
}

export function buildAdminOrderQuery(
  options: OrderQueryOptions,
  includeStatuses = true,
): AdminOrderQuery {
  const query: AdminOrderQuery = {};
  const keyword = options.keyword ?? options.orderCode;

  if (keyword !== undefined) {
    query.keyword = keyword;
  }
  if (options.customer !== undefined) {
    query.customerId = parsePositiveInteger(options.customer, "--customer");
  }
  if (options.username !== undefined) {
    query.username = options.username;
  }
  if (options.orderCode !== undefined) {
    query.orderCode = options.orderCode;
  }
  if (includeStatuses) {
    const statuses = parseEnumListOption(options.status, ORDER_STATUSES, "--status");
    if (statuses !== undefined) {
      query.statuses = statuses;
    }
  }

  const paymentStatuses = parseEnumListOption(
    options.paymentStatus,
    PAYMENT_STATUSES,
    "--payment-status",
  );
  if (paymentStatuses !== undefined) {
    query.paymentStatuses = paymentStatuses;
  }

  const fulfillmentStatuses = parseEnumListOption(
    options.fulfillmentStatus,
    FULFILLMENT_STATUSES,
    "--fulfillment-status",
  );
  if (fulfillmentStatuses !== undefined) {
    query.fulfillmentStatuses = fulfillmentStatuses;
  }

  const refundStatuses = parseEnumListOption(
    options.refundStatus,
    REFUND_STATUSES,
    "--refund-status",
  );
  if (refundStatuses !== undefined) {
    query.refundStatuses = refundStatuses;
  }

  const startDate = parseInstantOption(options.startDate, "--start-date");
  if (startDate !== undefined) {
    query.startDate = startDate;
  }

  const endDate = parseInstantOption(options.endDate, "--end-date");
  if (endDate !== undefined) {
    query.endDate = endDate;
  }

  if (options.product !== undefined) {
    query.productId = parsePositiveInteger(options.product, "--product");
  }

  const productTypes = parseEnumListOption(options.type, PRODUCT_TYPES, "--type");
  if (productTypes !== undefined) {
    query.productTypes = productTypes;
  }

  return query;
}
