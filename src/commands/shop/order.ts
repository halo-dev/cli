import { writeFile } from "node:fs/promises";

import { type CAC } from "cac";

import { confirmDangerousAction } from "../../utils/confirmation.js";
import { CliError } from "../../utils/errors.js";
import { parseBooleanOption } from "../../utils/options.js";
import { printJson } from "../../utils/output.js";
import { RuntimeContext } from "../../utils/runtime.js";
import { ShopApi } from "./api.js";
import { createShopCli } from "./cli.js";
import {
  printCarrierList,
  printFulfillmentList,
  printOrder,
  printOrderExportOptions,
  printOrderList,
  printOrderLogistics,
  printOrderTimeline,
  printPaymentSessionDiagnostic,
  printPaymentSessionList,
  printRefundList,
  printShipmentTracking,
} from "./format.js";
import {
  parseEnumOption,
  parseInstantOption,
  parseMoneyOption,
  parseNumberListOption,
  parsePageOption,
  parsePositiveInteger,
  parseSizeOption,
  readJsonPayload,
  requireString,
  toStringArray,
  type JsonInputOptions,
} from "./input.js";
import { buildAdminOrderQuery, type OrderQueryOptions } from "./order-query.js";
import type {
  FulfillmentReportItem,
  FulfillmentReportRequest,
  FulfillmentItemRequest,
  FulfillmentRequest,
  Order,
  OrderCreateItem,
  OrderCreateRequest,
  OrderExportRequest,
  OrderExportScope,
  OrderExportSort,
  TrackingEventCreateRequest,
} from "./types.js";

const FULFILLMENT_PROVIDERS = ["MANUAL"] as const;
const MANUAL_PAYMENT_METHODS = ["MANUAL", "CASH_ON_DELIVERY"] as const;
const TRACKING_STATUSES = ["PENDING", "PICKED_UP", "IN_TRANSIT", "DELIVERED", "EXCEPTION"] as const;
const ORDER_EXPORT_SORTS = ["id,desc", "createdAt,asc", "createdAt,desc"] as const;
const ORDER_EXPORT_MAX_BYTES = 16 * 1024 * 1024;

interface ShopCommandOptions {
  profile?: string;
  json?: boolean;
}

interface OrderListOptions extends ShopCommandOptions, OrderQueryOptions {
  page?: string;
  size?: string;
  sort?: string;
}

interface OrderCreateOptions extends ShopCommandOptions, JsonInputOptions {
  username?: string;
  item?: string | string[];
  note?: string;
  trackInventory?: string;
}

interface OrderActionOptions extends ShopCommandOptions {
  force?: boolean;
}

interface OrderMarkPaidOptions extends OrderActionOptions {
  paymentMethod?: string;
}

interface OrderFulfillOptions extends ShopCommandOptions, JsonInputOptions {
  item?: string | string[];
  all?: boolean;
  provider?: string;
  carrier?: string;
  carrierCode?: string;
  trackingNumber?: string;
  trackingUrl?: string;
  labelUrl?: string;
  force?: boolean;
}

interface OrderNoteOptions extends ShopCommandOptions {
  message?: string;
  payload?: string;
}

interface OrderRefundActionOptions extends OrderActionOptions {
  notes?: string;
  reason?: string;
}

interface OrderReportFulfillmentOptions extends ShopCommandOptions, JsonInputOptions {
  item?: string | string[];
  externalReference?: string;
  deliveryMessage?: string;
  internalNote?: string;
  force?: boolean;
}

interface OrderTrackingEventOptions extends OrderActionOptions {
  status?: string;
  description?: string;
  location?: string;
  occurredAt?: string;
}

interface OrderExportCommandOptions extends OrderQueryOptions {
  profile?: string;
  json?: boolean;
  output?: string;
  scope?: string;
  ids?: string;
  fields?: string;
  timeZone?: string;
  sort?: string;
}

function parseOrderItem(value: string): OrderCreateItem {
  const parts = value.split(":");
  if (parts.length !== 3) {
    throw new CliError(`Invalid --item "${value}". Expected <variantId>:<quantity>:<unitPrice>.`);
  }

  const [variantId, quantity, price] = parts as [string, string, string];
  const productVariantId = parsePositiveInteger(variantId, "Variant ID");
  const parsedQuantity = parsePositiveInteger(quantity, "Quantity");

  if (price.trim().length === 0) {
    throw new CliError(`Unit price is required in --item "${value}".`);
  }

  const customPrice = Number(price);

  if (!Number.isFinite(customPrice) || customPrice < 0) {
    throw new CliError(`Invalid unit price "${price}" in --item "${value}".`);
  }

  return {
    productVariantId,
    quantity: parsedQuantity,
    customPrice,
  };
}

function requireNumericInput(value: unknown, label: string): string | number {
  if (value === undefined || value === null) {
    throw new CliError(`${label} is required.`);
  }

  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }

  if (typeof value === "string" && value.trim().length > 0) {
    return value;
  }

  throw new CliError(`${label} must be a number.`);
}

function normalizeOrderCreateItems(items: unknown): OrderCreateItem[] {
  if (!Array.isArray(items) || items.length === 0) {
    throw new CliError(
      "At least one order item is required. Use --item <variantId>:<quantity>:<price> or --file.",
    );
  }

  return items.map((value, index) => {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      throw new CliError(`Order item ${index + 1} must be an object.`);
    }

    const item = value as Record<string, unknown>;
    const productVariantId = parsePositiveInteger(
      requireNumericInput(item.productVariantId, `items[${index}].productVariantId`),
      `items[${index}].productVariantId`,
    );
    const quantity = parsePositiveInteger(
      requireNumericInput(item.quantity, `items[${index}].quantity`),
      `items[${index}].quantity`,
    );
    const customPrice = parseMoneyOption(
      requireNumericInput(item.customPrice, `items[${index}].customPrice`),
      `items[${index}].customPrice`,
    );

    if (customPrice === undefined) {
      throw new CliError(`items[${index}].customPrice is required.`);
    }

    let subscriptionTrial: boolean | undefined;
    if (item.subscriptionTrial !== undefined && item.subscriptionTrial !== null) {
      subscriptionTrial = parseBooleanOption(item.subscriptionTrial);
      if (subscriptionTrial === undefined) {
        throw new CliError(`items[${index}].subscriptionTrial must be a boolean.`);
      }
    }

    return {
      productVariantId,
      quantity,
      customPrice,
      ...(subscriptionTrial === undefined ? {} : { subscriptionTrial }),
    };
  });
}

async function buildOrderCreateRequest(options: OrderCreateOptions): Promise<OrderCreateRequest> {
  const payload: Record<string, unknown> = {
    ...(await readJsonPayload(options)),
  };

  if (options.username !== undefined) payload.username = options.username;
  if (options.note !== undefined) payload.customerNotes = options.note;
  if (options.trackInventory !== undefined) {
    payload.trackInventory = parseBooleanOption(options.trackInventory);
  }

  const itemFlags = toStringArray(options.item).map(parseOrderItem);
  if (itemFlags.length > 0) {
    payload.items = itemFlags;
  }

  const request = payload as unknown as OrderCreateRequest;
  request.username = requireString(
    request.username,
    "Buyer username is required. Use --username or --file.",
  );
  request.items = normalizeOrderCreateItems(request.items);

  return request;
}

function resolveFulfillmentItems(order: Order): FulfillmentItemRequest[] {
  return (order.items ?? [])
    .filter((item) => item.subscriptionMetadata === undefined || item.subscriptionMetadata === null)
    .map((item) => ({
      orderItemId: item.id,
      quantity: item.quantity - (item.fulfilledQuantity ?? 0),
    }))
    .filter((item) => item.quantity > 0);
}

async function buildFulfillmentRequest(
  api: ShopApi,
  orderId: number,
  options: OrderFulfillOptions,
): Promise<FulfillmentRequest> {
  const filePayload = (await readJsonPayload(options)) ?? {};
  const payload: Record<string, unknown> = { items: [], ...filePayload };

  const itemFlags = toStringArray(options.item);
  if (itemFlags.length > 0) {
    payload.items = itemFlags.map((value) => {
      const parts = value.split(":");
      if (parts.length !== 2) {
        throw new CliError(`Invalid --item "${value}". Expected <orderItemId>:<quantity>.`);
      }
      const [orderItemId, quantity] = parts as [string, string];
      return {
        orderItemId: parsePositiveInteger(orderItemId, "Order item ID"),
        quantity: parsePositiveInteger(quantity, "Quantity"),
      };
    });
  } else if (options.all) {
    const order = await api.getOrder(orderId);
    const items = resolveFulfillmentItems(order);
    payload.items = items;
    if (items.length === 0) {
      const hasSubscriptionLine = (order.items ?? []).some(
        (item) => item.subscriptionMetadata !== undefined && item.subscriptionMetadata !== null,
      );
      throw new CliError(
        hasSubscriptionLine
          ? `Order ${orderId} has no manually fulfillable items. Subscription order lines are fulfilled by the integrator.`
          : `Order ${orderId} has no unfulfilled items.`,
      );
    }
  }

  const provider = parseEnumOption(options.provider, FULFILLMENT_PROVIDERS, "--provider");
  if (provider !== undefined) {
    payload.provider = provider;
  }

  const hasLabel = [
    options.carrier,
    options.carrierCode,
    options.trackingNumber,
    options.trackingUrl,
    options.labelUrl,
  ].some((value) => value !== undefined);
  if (hasLabel) {
    payload.labels = [
      {
        carrier: options.carrier,
        carrierCode: options.carrierCode,
        trackingNumber: options.trackingNumber,
        trackingUrl: options.trackingUrl,
        labelUrl: options.labelUrl,
      },
    ];
  }

  const request = payload as unknown as FulfillmentRequest;
  request.provider =
    request.provider == null
      ? undefined
      : parseEnumOption(request.provider as string, FULFILLMENT_PROVIDERS, "provider");
  if (!Array.isArray(request.items) || request.items.length === 0) {
    throw new CliError(
      "No fulfillment items provided. Use --item <orderItemId>:<quantity>, --all, or --file.",
    );
  }

  return request;
}

function parseReportFulfillmentItem(value: string): FulfillmentReportItem {
  const parts = value.split(":");
  if (parts.length !== 2) {
    throw new CliError(`Invalid --item "${value}". Expected <orderItemId>:<quantity>.`);
  }

  const [orderItemId, quantity] = parts as [string, string];
  return {
    orderItemId: parsePositiveInteger(orderItemId, "Order item ID"),
    quantity: parsePositiveInteger(quantity, "Quantity"),
  };
}

function parseLimitedText(
  value: string | undefined,
  label: string,
  maxLength: number,
): string | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (value.length > maxLength) {
    throw new CliError(`${label} must be at most ${maxLength} characters.`);
  }
  return value;
}

async function buildFulfillmentReportRequest(
  options: OrderReportFulfillmentOptions,
): Promise<FulfillmentReportRequest> {
  const payload: Record<string, unknown> = {
    ...(await readJsonPayload(options)),
  };

  const itemFlags = toStringArray(options.item);
  if (itemFlags.length > 0) {
    payload.items = itemFlags.map(parseReportFulfillmentItem);
  }
  if (options.externalReference !== undefined) {
    payload.externalReference = options.externalReference;
  }
  if (options.deliveryMessage !== undefined) {
    payload.deliveryMessage = options.deliveryMessage;
  }
  if (options.internalNote !== undefined) {
    payload.internalNote = options.internalNote;
  }

  if (payload.externalReference !== undefined && payload.externalReference !== null) {
    if (typeof payload.externalReference !== "string") {
      throw new CliError("externalReference must be a string.");
    }
    if (payload.externalReference.length > 128) {
      throw new CliError("External reference must be at most 128 characters.");
    }
  }

  return payload as unknown as FulfillmentReportRequest;
}

function parseOrderExportScope(value?: string): OrderExportScope {
  if (value === undefined) {
    return "FILTERED";
  }

  const normalized = String(value).trim().toUpperCase().replaceAll("-", "_");
  if (normalized === "FILTERED" || normalized === "CURRENT_PAGE") {
    return normalized;
  }

  throw new CliError(`Invalid --scope "${value}". Supported values: filtered, current-page.`);
}

function parseOrderExportIds(value?: string): number[] | undefined {
  if (value === undefined) {
    return undefined;
  }

  const ids = parseNumberListOption(value) ?? [];
  if (ids.length === 0) {
    throw new CliError("--ids requires at least one order ID.");
  }
  if (ids.length > 100) {
    throw new CliError("--ids accepts at most 100 order IDs.");
  }
  if (new Set(ids).size !== ids.length) {
    throw new CliError("--ids must not contain duplicate order IDs.");
  }
  return ids;
}

function parseOrderExportFields(value?: string): string[] | undefined {
  if (value === undefined) {
    return undefined;
  }

  const fields = String(value)
    .split(",")
    .map((field) => field.trim().toUpperCase())
    .filter(Boolean);

  if (fields.length === 0) {
    throw new CliError("--fields requires at least one field.");
  }
  if (new Set(fields).size !== fields.length) {
    throw new CliError("--fields must not contain duplicate fields.");
  }
  if (!fields.includes("ORDER_CODE")) {
    throw new CliError("--fields must include ORDER_CODE.");
  }
  return fields;
}

function parseOrderExportSort(value?: string): OrderExportSort {
  if (value === undefined) {
    return "id,desc";
  }

  const normalized = String(value).trim();
  if (!(ORDER_EXPORT_SORTS as readonly string[]).includes(normalized)) {
    throw new CliError(
      `Invalid --sort "${value}". Supported values: ${ORDER_EXPORT_SORTS.join(", ")}.`,
    );
  }
  return normalized as OrderExportSort;
}

function resolveOrderExportTimeZone(value?: string): string {
  const timeZone =
    value === undefined ? Intl.DateTimeFormat().resolvedOptions().timeZone : String(value).trim();

  if (!timeZone) {
    throw new CliError("--time-zone requires a non-empty IANA time zone.");
  }

  try {
    new Intl.DateTimeFormat("en-US", { timeZone }).format(new Date(0));
  } catch {
    throw new CliError(`Invalid --time-zone "${value}". Use an IANA time zone, e.g. UTC.`);
  }

  return timeZone;
}

async function resolveOrderExportFields(api: ShopApi, value?: string): Promise<string[]> {
  const explicitFields = parseOrderExportFields(value);
  if (explicitFields !== undefined) {
    return explicitFields;
  }

  const options = await api.getOrderExportOptions();
  const fields = options.fields.filter((field) => field.defaultSelected).map((field) => field.id);

  if (!fields.includes("ORDER_CODE")) {
    throw new CliError("The export options did not include the required ORDER_CODE field.");
  }
  return fields;
}

export function buildOrderCli(runtime: RuntimeContext): CAC {
  const orderCli = createShopCli("halo shop order");

  orderCli
    .command("list", "List orders")
    .option("--profile <name>", "Halo profile name")
    .option("--json", "Output JSON")
    .option("--page <number>", "Page number", { default: 1 })
    .option("--size <number>", "Page size", { default: 20 })
    .option("--keyword <keyword>", "Search keyword (order code)")
    .option("--customer <id>", "Filter by customer ID")
    .option("--username <username>", "Filter by buyer username")
    .option("--order-code <code>", "Filter by order code")
    .option("--status <items>", "Comma separated statuses: OPEN, ARCHIVED, CANCELLED")
    .option("--payment-status <items>", "Comma separated payment statuses")
    .option("--fulfillment-status <items>", "Comma separated fulfillment statuses")
    .option("--refund-status <items>", "Comma separated refund statuses")
    .option("--start-date <instant>", "Creation time lower bound (ISO-8601)")
    .option("--end-date <instant>", "Creation time upper bound (ISO-8601)")
    .option("--product <id>", "Filter by product ID")
    .option("--type <items>", "Comma separated product types")
    .option("--sort <sort>", "Sort expression, e.g. id,desc")
    .action(async (options: OrderListOptions) => {
      const { clients } = await runtime.getClientsForOptions(options);
      const api = new ShopApi(clients.axios);
      const page = await api.listOrders({
        ...buildAdminOrderQuery(options),
        page: parsePageOption(options.page),
        size: parseSizeOption(options.size),
        sort: options.sort,
      });
      printOrderList(page, options.json);
    });

  orderCli
    .command("get <id>", "Show order details")
    .option("--profile <name>", "Halo profile name")
    .option("--json", "Output JSON")
    .action(async (id: string, options: ShopCommandOptions) => {
      const { clients } = await runtime.getClientsForOptions(options);
      const api = new ShopApi(clients.axios);
      const order = await api.getOrder(parsePositiveInteger(id, "Order ID"));
      printOrder(order, options.json);
    });

  orderCli
    .command("create", "Create an order as an administrator")
    .option("--profile <name>", "Halo profile name")
    .option("--json", "Output JSON")
    .option("--file <path>", "Read an AdminOrderCreateRequest JSON file, use - for stdin")
    .option("--stdin", "Read an AdminOrderCreateRequest JSON payload from stdin")
    .option("--username <username>", "Buyer username")
    .option("--item <item>", "Order item as <variantId>:<quantity>:<unitPrice>, repeatable")
    .option("--note <text>", "Customer note")
    .option("--track-inventory <boolean>", "Whether to track inventory")
    .action(async (options: OrderCreateOptions) => {
      const { clients } = await runtime.getClientsForOptions(options);
      const api = new ShopApi(clients.axios);
      const request = await buildOrderCreateRequest(options);
      const order = await api.createOrder(request);

      if (options.json) {
        printJson(order);
        return;
      }

      process.stdout.write(
        `Created order ${order.id}${order.orderCode ? ` (${order.orderCode})` : ""}.\n`,
      );
    });

  orderCli
    .command("cancel <id>", "Cancel an order")
    .option("--profile <name>", "Halo profile name")
    .option("--json", "Output JSON")
    .option("--force", "Cancel without confirmation")
    .action(async (id: string, options: OrderActionOptions) => {
      const { clients } = await runtime.getClientsForOptions(options);
      const orderId = parsePositiveInteger(id, "Order ID");

      if (
        !(await confirmDangerousAction(
          {
            commandPath: "halo shop order cancel",
            actionLabel: "Cancel",
            resourceLabel: "order",
            resourceName: String(orderId),
            cancellationVerb: "cancelling",
          },
          options,
        ))
      ) {
        return;
      }

      const api = new ShopApi(clients.axios);
      await api.cancelOrder(orderId);

      if (options.json) {
        printJson({ id: orderId, cancelled: true });
        return;
      }

      process.stdout.write(`Cancelled order ${orderId}.\n`);
    });

  orderCli
    .command("mark-paid <id>", "Mark an order as paid")
    .option("--profile <name>", "Halo profile name")
    .option("--json", "Output JSON")
    .option("--payment-method <method>", "MANUAL or CASH_ON_DELIVERY")
    .option("--force", "Mark as paid without confirmation")
    .action(async (id: string, options: OrderMarkPaidOptions) => {
      const { clients } = await runtime.getClientsForOptions(options);
      const orderId = parsePositiveInteger(id, "Order ID");
      const paymentMethod = parseEnumOption(
        options.paymentMethod,
        MANUAL_PAYMENT_METHODS,
        "--payment-method",
      );

      if (
        !(await confirmDangerousAction(
          {
            commandPath: "halo shop order mark-paid",
            actionLabel: "Mark as paid",
            resourceLabel: "order",
            resourceName: String(orderId),
            cancellationVerb: "marking as paid",
          },
          options,
        ))
      ) {
        return;
      }

      const api = new ShopApi(clients.axios);
      await api.markOrderAsPaid(
        orderId,
        paymentMethod === undefined ? undefined : { paymentMethod },
      );

      if (options.json) {
        printJson({ id: orderId, markedAsPaid: true });
        return;
      }

      process.stdout.write(`Marked order ${orderId} as paid.\n`);
    });

  orderCli
    .command("fulfill <id>", "Fulfill order items")
    .option("--profile <name>", "Halo profile name")
    .option("--json", "Output JSON")
    .option("--file <path>", "Read a FulfillmentRequest JSON file, use - for stdin")
    .option("--stdin", "Read a FulfillmentRequest JSON payload from stdin")
    .option("--item <item>", "Order item as <orderItemId>:<quantity>, repeatable")
    .option("--all", "Fulfill all unfulfilled item quantities")
    .option("--provider <provider>", "Fulfillment provider (MANUAL)")
    .option("--carrier <carrier>", "Shipping carrier")
    .option("--carrier-code <code>", "Carrier code for shipment tracking")
    .option("--tracking-number <number>", "Tracking number")
    .option("--tracking-url <url>", "Tracking URL")
    .option("--label-url <url>", "Shipping label URL")
    .option("--force", "Fulfill without confirmation")
    .action(async (id: string, options: OrderFulfillOptions) => {
      const { clients } = await runtime.getClientsForOptions(options);
      const api = new ShopApi(clients.axios);
      const orderId = parsePositiveInteger(id, "Order ID");
      const request = await buildFulfillmentRequest(api, orderId, options);

      if (
        !(await confirmDangerousAction(
          {
            commandPath: "halo shop order fulfill",
            actionLabel: "Fulfill",
            resourceLabel: "order",
            resourceName: String(orderId),
            cancellationVerb: "fulfilling",
          },
          options,
        ))
      ) {
        return;
      }

      const result = await api.fulfillOrder(orderId, request);

      if (options.json) {
        printJson(result ?? { id: orderId, fulfilled: true });
        return;
      }

      process.stdout.write(`Fulfilled order ${orderId}.\n`);
    });

  orderCli
    .command("note <id>", "Add a timeline note to an order")
    .option("--profile <name>", "Halo profile name")
    .option("--json", "Output JSON")
    .option("--message <text>", "Note message")
    .option("--payload <json>", "Optional payload, preferably a JSON string")
    .action(async (id: string, options: OrderNoteOptions) => {
      const { clients } = await runtime.getClientsForOptions(options);
      const api = new ShopApi(clients.axios);
      const orderId = parsePositiveInteger(id, "Order ID");
      const message = requireString(options.message, "Note message is required. Use --message.");
      if (message.length > 1000) {
        throw new CliError("Note message must be at most 1000 characters.");
      }
      const result = await api.addOrderNote(orderId, message, options.payload);

      if (options.json) {
        printJson(result ?? { id: orderId, noteAdded: true });
        return;
      }

      process.stdout.write(`Added note to order ${orderId}.\n`);
    });

  orderCli
    .command("refunds <id>", "List refunds for an order")
    .option("--profile <name>", "Halo profile name")
    .option("--json", "Output JSON")
    .action(async (id: string, options: ShopCommandOptions) => {
      const { clients } = await runtime.getClientsForOptions(options);
      const api = new ShopApi(clients.axios);
      const refunds = await api.listOrderRefunds(parsePositiveInteger(id, "Order ID"));
      printRefundList(refunds, options.json);
    });

  orderCli
    .command("complete-refund <id> <refundId>", "Complete an offline refund")
    .option("--profile <name>", "Halo profile name")
    .option("--json", "Output JSON")
    .option("--notes <text>", "Admin notes, at most 1000 characters")
    .option("--force", "Complete the refund without confirmation")
    .action(async (id: string, refundId: string, options: OrderRefundActionOptions) => {
      const orderId = parsePositiveInteger(id, "Order ID");
      const parsedRefundId = parsePositiveInteger(refundId, "Refund ID");
      const adminNotes = parseLimitedText(options.notes, "Admin notes", 1000);

      if (
        !(await confirmDangerousAction(
          {
            commandPath: "halo shop order complete-refund",
            actionLabel: "Complete",
            resourceLabel: "refund",
            resourceName: `${parsedRefundId} for order ${orderId}`,
            cancellationVerb: "completing refund",
          },
          options,
        ))
      ) {
        return;
      }

      const { clients } = await runtime.getClientsForOptions(options);
      const api = new ShopApi(clients.axios);
      const result = await api.completeOrderRefund(orderId, parsedRefundId, adminNotes);

      if (options.json) {
        printJson(result ?? { orderId, refundId: parsedRefundId, completed: true });
        return;
      }

      process.stdout.write(`Completed refund ${parsedRefundId} for order ${orderId}.\n`);
    });

  orderCli
    .command("reject-refund <id> <refundId>", "Reject a pre-shipment refund request")
    .option("--profile <name>", "Halo profile name")
    .option("--json", "Output JSON")
    .option("--reason <text>", "Rejection reason, at most 1000 characters")
    .option("--force", "Reject the refund without confirmation")
    .action(async (id: string, refundId: string, options: OrderRefundActionOptions) => {
      const orderId = parsePositiveInteger(id, "Order ID");
      const parsedRefundId = parsePositiveInteger(refundId, "Refund ID");
      const reason = parseLimitedText(options.reason, "Rejection reason", 1000);

      if (
        !(await confirmDangerousAction(
          {
            commandPath: "halo shop order reject-refund",
            actionLabel: "Reject",
            resourceLabel: "refund",
            resourceName: `${parsedRefundId} for order ${orderId}`,
            cancellationVerb: "rejecting refund",
          },
          options,
        ))
      ) {
        return;
      }

      const { clients } = await runtime.getClientsForOptions(options);
      const api = new ShopApi(clients.axios);
      const result = await api.rejectOrderRefund(orderId, parsedRefundId, reason);

      if (options.json) {
        printJson(result ?? { orderId, refundId: parsedRefundId, rejected: true });
        return;
      }

      process.stdout.write(`Rejected refund ${parsedRefundId} for order ${orderId}.\n`);
    });

  orderCli
    .command("fulfillments <id>", "List fulfillments for an order")
    .option("--profile <name>", "Halo profile name")
    .option("--json", "Output JSON")
    .action(async (id: string, options: ShopCommandOptions) => {
      const { clients } = await runtime.getClientsForOptions(options);
      const api = new ShopApi(clients.axios);
      const fulfillments = await api.listOrderFulfillments(parsePositiveInteger(id, "Order ID"));
      printFulfillmentList(fulfillments, options.json);
    });

  orderCli
    .command("report-fulfillment <id>", "Report virtual or subscription order lines as fulfilled")
    .option("--profile <name>", "Halo profile name")
    .option("--json", "Output JSON")
    .option("--file <path>", "Read a FulfillmentReportRequest JSON file, use - for stdin")
    .option("--stdin", "Read a FulfillmentReportRequest JSON payload from stdin")
    .option("--item <item>", "Order item as <orderItemId>:<quantity>, repeatable")
    .option(
      "--external-reference <reference>",
      "External reporting reference, at most 128 characters",
    )
    .option("--delivery-message <text>", "Order-level delivery message")
    .option("--internal-note <text>", "Internal timeline note")
    .option("--force", "Report fulfillment without confirmation")
    .action(async (id: string, options: OrderReportFulfillmentOptions) => {
      const orderId = parsePositiveInteger(id, "Order ID");
      const request = await buildFulfillmentReportRequest(options);

      if (
        !(await confirmDangerousAction(
          {
            commandPath: "halo shop order report-fulfillment",
            actionLabel: "Report fulfillment for",
            resourceLabel: "order",
            resourceName: String(orderId),
            cancellationVerb: "reporting fulfillment for",
          },
          options,
        ))
      ) {
        return;
      }

      const { clients } = await runtime.getClientsForOptions(options);
      const api = new ShopApi(clients.axios);
      const result = await api.reportOrderFulfillment(orderId, request);

      if (options.json) {
        printJson(result ?? { orderId, reported: true });
        return;
      }

      process.stdout.write(`Reported fulfillment for order ${orderId}.\n`);
    });

  orderCli
    .command("request-fulfillment <id>", "Resend fulfillment requests to external systems")
    .option("--profile <name>", "Halo profile name")
    .option("--json", "Output JSON")
    .option("--force", "Send the fulfillment request without confirmation")
    .action(async (id: string, options: OrderActionOptions) => {
      const orderId = parsePositiveInteger(id, "Order ID");

      if (
        !(await confirmDangerousAction(
          {
            commandPath: "halo shop order request-fulfillment",
            actionLabel: "Request fulfillment for",
            resourceLabel: "order",
            resourceName: String(orderId),
            cancellationVerb: "requesting fulfillment for",
          },
          options,
        ))
      ) {
        return;
      }

      const { clients } = await runtime.getClientsForOptions(options);
      const api = new ShopApi(clients.axios);
      await api.requestOrderFulfillment(orderId);

      if (options.json) {
        printJson({ id: orderId, fulfillmentRequested: true });
        return;
      }

      process.stdout.write(`Requested fulfillment for order ${orderId}.\n`);
    });

  orderCli
    .command("retry-fulfillment <id>", "Retry a failed fulfillment")
    .option("--profile <name>", "Halo profile name")
    .option("--json", "Output JSON")
    .action(async (id: string, options: ShopCommandOptions) => {
      const fulfillmentId = parsePositiveInteger(id, "Fulfillment ID");
      const { clients } = await runtime.getClientsForOptions(options);
      const api = new ShopApi(clients.axios);
      const fulfillment = await api.retryFulfillment(fulfillmentId);

      if (options.json) {
        printJson(fulfillment ?? { id: fulfillmentId, retried: true });
        return;
      }

      process.stdout.write(`Retried fulfillment ${fulfillmentId}.\n`);
    });

  orderCli
    .command("refresh-tracking <id>", "Refresh tracking for a fulfillment label")
    .option("--profile <name>", "Halo profile name")
    .option("--json", "Output JSON")
    .action(async (id: string, options: ShopCommandOptions) => {
      const labelId = parsePositiveInteger(id, "Fulfillment label ID");
      const { clients } = await runtime.getClientsForOptions(options);
      const api = new ShopApi(clients.axios);
      const tracking = await api.refreshFulfillmentLabel(labelId);
      printShipmentTracking(tracking, options.json);
    });

  orderCli
    .command("add-tracking-event <id>", "Add a manual tracking event to a fulfillment label")
    .option("--profile <name>", "Halo profile name")
    .option("--json", "Output JSON")
    .option("--status <status>", "PENDING, PICKED_UP, IN_TRANSIT, DELIVERED, or EXCEPTION")
    .option("--description <text>", "Tracking description, at most 1000 characters")
    .option("--location <text>", "Tracking location, at most 255 characters")
    .option("--occurred-at <instant>", "Event time (ISO-8601)")
    .option("--force", "Add the tracking event without confirmation")
    .action(async (id: string, options: OrderTrackingEventOptions) => {
      const labelId = parsePositiveInteger(id, "Fulfillment label ID");
      const status = parseEnumOption(options.status, TRACKING_STATUSES, "--status");
      if (status === undefined) {
        throw new CliError(
          "Tracking status is required. Use --status PENDING, PICKED_UP, IN_TRANSIT, DELIVERED, or EXCEPTION.",
        );
      }
      const description = requireString(
        options.description,
        "Tracking description is required. Use --description.",
      );
      if (description.length > 1000) {
        throw new CliError("Tracking description must be at most 1000 characters.");
      }
      const location = parseLimitedText(options.location, "Tracking location", 255);
      const occurredAt = parseInstantOption(options.occurredAt, "--occurred-at");
      const payload: TrackingEventCreateRequest = {
        status,
        description,
        ...(location === undefined ? {} : { location }),
        ...(occurredAt === undefined ? {} : { occurredAt }),
      };

      if (
        !(await confirmDangerousAction(
          {
            commandPath: "halo shop order add-tracking-event",
            actionLabel: "Add tracking event to",
            resourceLabel: "label",
            resourceName: String(labelId),
            cancellationVerb: "adding a tracking event to",
          },
          options,
        ))
      ) {
        return;
      }

      const { clients } = await runtime.getClientsForOptions(options);
      const api = new ShopApi(clients.axios);
      const tracking = await api.addFulfillmentLabelTrackingEvent(labelId, payload);
      printShipmentTracking(tracking, options.json);
    });

  orderCli
    .command("logistics <id>", "Show shipment tracking for an order")
    .option("--profile <name>", "Halo profile name")
    .option("--json", "Output JSON")
    .action(async (id: string, options: ShopCommandOptions) => {
      const { clients } = await runtime.getClientsForOptions(options);
      const api = new ShopApi(clients.axios);
      const logistics = await api.getOrderLogistics(parsePositiveInteger(id, "Order ID"));
      printOrderLogistics(logistics, options.json);
    });

  orderCli
    .command("carriers", "List supported shipping carriers")
    .option("--profile <name>", "Halo profile name")
    .option("--json", "Output JSON")
    .action(async (options: ShopCommandOptions) => {
      const { clients } = await runtime.getClientsForOptions(options);
      const api = new ShopApi(clients.axios);
      const carriers = await api.listCarriers();
      printCarrierList(carriers, options.json);
    });

  orderCli
    .command("payment-sessions <id>", "List payment sessions for an order")
    .option("--profile <name>", "Halo profile name")
    .option("--json", "Output JSON")
    .action(async (id: string, options: ShopCommandOptions) => {
      const { clients } = await runtime.getClientsForOptions(options);
      const api = new ShopApi(clients.axios);
      const sessions = await api.listOrderPaymentSessions(parsePositiveInteger(id, "Order ID"));
      printPaymentSessionList(sessions, options.json);
    });

  orderCli
    .command(
      "payment-diagnostic <id> <sessionId>",
      "Show raw payment gateway diagnostics for an order session",
    )
    .option("--profile <name>", "Halo profile name")
    .option("--json", "Output JSON")
    .action(async (id: string, sessionId: string, options: ShopCommandOptions) => {
      const { clients } = await runtime.getClientsForOptions(options);
      const api = new ShopApi(clients.axios);
      const diagnostic = await api.getOrderPaymentDiagnostic(
        parsePositiveInteger(id, "Order ID"),
        parsePositiveInteger(sessionId, "Payment session ID"),
      );
      printPaymentSessionDiagnostic(diagnostic, options.json);
    });

  orderCli
    .command("timeline <id>", "List timeline entries for an order")
    .option("--profile <name>", "Halo profile name")
    .option("--json", "Output JSON")
    .action(async (id: string, options: ShopCommandOptions) => {
      const { clients } = await runtime.getClientsForOptions(options);
      const api = new ShopApi(clients.axios);
      const timeline = await api.listOrderTimeline(parsePositiveInteger(id, "Order ID"));
      printOrderTimeline(timeline, options.json);
    });

  orderCli
    .command("export-options", "Show order export fields and limits")
    .option("--profile <name>", "Halo profile name")
    .option("--json", "Output JSON")
    .action(async (options: ShopCommandOptions) => {
      const { clients } = await runtime.getClientsForOptions(options);
      const api = new ShopApi(clients.axios);
      const exportOptions = await api.getOrderExportOptions();
      printOrderExportOptions(exportOptions, options.json);
    });

  orderCli
    .command("export", "Export orders to an XLSX file")
    .option("--profile <name>", "Halo profile name")
    .option("--json", "Not supported for binary exports")
    .option("--output <path>", "Output XLSX path")
    .option("--scope <scope>", "filtered or current-page")
    .option("--ids <ids>", "Comma separated order IDs for current-page scope, at most 100")
    .option("--fields <items>", "Comma separated export field IDs, including ORDER_CODE")
    .option("--time-zone <zone>", "IANA time zone for exported dates")
    .option("--sort <sort>", "id,desc, createdAt,asc, or createdAt,desc")
    .option("--keyword <keyword>", "Search keyword (order code)")
    .option("--customer <id>", "Filter by customer ID")
    .option("--username <username>", "Filter by buyer username")
    .option("--order-code <code>", "Filter by order code")
    .option("--status <items>", "Comma separated statuses: OPEN, ARCHIVED, CANCELLED")
    .option("--payment-status <items>", "Comma separated payment statuses")
    .option("--fulfillment-status <items>", "Comma separated fulfillment statuses")
    .option("--refund-status <items>", "Comma separated refund statuses")
    .option("--start-date <instant>", "Creation time lower bound (ISO-8601)")
    .option("--end-date <instant>", "Creation time upper bound (ISO-8601)")
    .option("--product <id>", "Filter by product ID")
    .option("--type <items>", "Comma separated product types")
    .action(async (options: OrderExportCommandOptions) => {
      if (options.json) {
        throw new CliError(
          "`--json` cannot be used with order export. Use --output <path> to write the XLSX file.",
        );
      }

      const outputPath = requireString(
        options.output,
        "Output path is required. Use --output <path>.",
      );
      const scope = parseOrderExportScope(options.scope);
      const orderIds = parseOrderExportIds(options.ids);

      if (scope === "CURRENT_PAGE") {
        if (orderIds === undefined) {
          throw new CliError("--scope current-page requires --ids.");
        }
      } else if (orderIds !== undefined) {
        throw new CliError("--ids is only valid with --scope current-page.");
      }

      const sort = parseOrderExportSort(options.sort);
      const timeZone = resolveOrderExportTimeZone(options.timeZone);
      const query = buildAdminOrderQuery(options);
      const { clients } = await runtime.getClientsForOptions(options);
      const api = new ShopApi(clients.axios);
      const fields = await resolveOrderExportFields(api, options.fields);
      const request: OrderExportRequest = {
        scope,
        fields,
        ...(Object.keys(query).length === 0 ? {} : { query }),
        ...(orderIds === undefined ? {} : { orderIds }),
        sort,
        timeZone,
      };
      const data = await api.exportOrders(request);

      if (data.byteLength > ORDER_EXPORT_MAX_BYTES) {
        throw new CliError("The exported workbook exceeds the 16 MiB limit.");
      }

      await writeFile(outputPath, data);
      process.stdout.write(`Exported orders to ${outputPath}.\n`);
    });

  orderCli.usage("<command> [flags]");
  orderCli.example((bin) => `${bin} list --payment-status PAID`);
  orderCli.example((bin) => `${bin} get 1001`);
  orderCli.example((bin) => `${bin} create --username demo --item 1:1:9.9`);
  orderCli.example((bin) => `${bin} mark-paid 1001 --force`);
  orderCli.example((bin) => `${bin} fulfill 1001 --all`);
  orderCli.example((bin) => `${bin} report-fulfillment 1001 --item 2:1 --force`);
  orderCli.example((bin) => `${bin} logistics 1001`);
  orderCli.example((bin) => `${bin} export --output orders.xlsx --time-zone UTC`);
  orderCli.example((bin) => `${bin} note 1001 --message "Called the buyer"`);
  orderCli.help();

  return orderCli;
}
