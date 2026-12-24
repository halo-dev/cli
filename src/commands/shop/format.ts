import Table from "cli-table3";
import dayjs from "dayjs";

import { printDetailObject, printJson, printPaginationFooter } from "../../utils/output.js";
import type {
  Address,
  Carrier,
  Coupon,
  Customer,
  CustomerStatistics,
  DailyStatistics,
  Discount,
  Order,
  OrderExportOptions,
  OrderFulfillment,
  OrderLogistics,
  OrderRefund,
  OrderStatistics,
  OrderTimelineEntry,
  Page,
  PaymentSession,
  PaymentSessionDiagnostic,
  Product,
  ProductCategory,
  ProductStatistics,
  ProductTag,
  ShipmentTracking,
  ShippingProfile,
  SubscriptionStatistics,
} from "./types.js";

function normalizeCell(value: string | number | boolean | undefined | null): string {
  if (value === undefined || value === null) {
    return "";
  }
  return String(value);
}

function printTable(headers: string[], rows: Array<Array<string>>, colWidths?: number[]): void {
  const table = new Table({
    head: headers,
    colWidths,
    colAligns: headers.map(() => "left"),
    style: {
      compact: true,
      head: [],
      border: [],
      "padding-left": 0,
      "padding-right": 0,
    },
    wordWrap: false,
    chars: {
      top: "",
      "top-mid": "",
      "top-left": "",
      "top-right": "",
      bottom: "",
      "bottom-mid": "",
      "bottom-left": "",
      "bottom-right": "",
      left: "",
      "left-mid": "",
      mid: "",
      "mid-mid": "",
      right: "",
      "right-mid": "",
      middle: "  ",
    },
  });

  for (const row of rows) {
    table.push(row.map(normalizeCell));
  }

  process.stdout.write(`${table.toString()}\n`);
}

function formatDate(value?: string): string {
  if (!value) {
    return "";
  }

  const parsed = dayjs(value);
  return parsed.isValid() ? parsed.format("YYYY-MM-DD HH:mm") : value;
}

function formatMoney(value?: number): string {
  if (value === undefined || value === null) {
    return "";
  }
  return value.toFixed(2);
}

function formatPriceRange(min?: number, max?: number): string {
  if (min === undefined && max === undefined) {
    return "";
  }
  if (min !== undefined && max !== undefined && min !== max) {
    return `${formatMoney(min)} ~ ${formatMoney(max)}`;
  }
  return formatMoney(min ?? max);
}

function formatCustomerName(customer?: Customer): string {
  if (!customer) {
    return "";
  }
  const name = [customer.firstName, customer.lastName].filter(Boolean).join(" ");
  return name || customer.email || customer.userId || String(customer.id);
}

function formatEnumLabel(value?: string): string {
  if (!value) {
    return "";
  }

  const normalized = value.replaceAll("_", " ").toLowerCase();
  return normalized.charAt(0).toUpperCase() + normalized.slice(1);
}

function formatStatusChange(before?: string, after?: string): string {
  const from = formatEnumLabel(before);
  const to = formatEnumLabel(after);
  if (from && to) {
    return `${from} -> ${to}`;
  }
  return from || to;
}

function formatPaymentMethod(session: PaymentSession): string {
  if (session.paymentMethod?.name) {
    return session.paymentMethod.name;
  }
  if (session.manualPaymentMethod) {
    return formatEnumLabel(session.manualPaymentMethod);
  }
  return session.paymentMethodId === undefined ? "" : String(session.paymentMethodId);
}

function printPageFooter(page: Page<unknown>, itemLabel: string): void {
  printPaginationFooter({
    page: page.number + 1,
    size: page.size,
    total: page.totalElements,
    totalPages: page.totalPages,
    hasNext: !page.last,
    hasPrevious: !page.first,
    itemLabel,
  });
}

export function printProductList(page: Page<Product>, json = false): void {
  if (json) {
    printJson(page);
    return;
  }

  printTable(
    ["ID", "TITLE", "TYPE", "STATUS", "PRICE", "CATEGORY", "UPDATED AT"],
    page.content.map((product) => [
      String(product.id),
      product.title,
      product.productType,
      product.status,
      formatPriceRange(product.minPrice, product.maxPrice),
      product.categoryId === undefined ? "" : String(product.categoryId),
      formatDate(product.updatedAt ?? product.createdAt),
    ]),
    [6, 36, 13, 10, 18, 10, 17],
  );
  printPageFooter(page, "product");
}

export function printProduct(product: Product, json = false): void {
  if (json) {
    printJson(product);
    return;
  }

  printDetailObject(product as unknown as Record<string, unknown>);
}

export function printProductTagList(page: Page<ProductTag>, json = false): void {
  if (json) {
    printJson(page);
    return;
  }

  printTable(
    ["ID", "NAME", "SLUG", "PRODUCTS", "PUBLISHED", "UPDATED AT"],
    page.content.map((tag) => [
      String(tag.id),
      tag.name,
      tag.slug,
      String(tag.productCount),
      String(tag.publishedProductCount),
      formatDate(tag.updatedAt ?? tag.createdAt),
    ]),
    [6, 30, 24, 10, 11, 17],
  );
  printPageFooter(page, "tag");
}

export function printProductTag(tag: ProductTag, json = false): void {
  if (json) {
    printJson(tag);
    return;
  }

  printDetailObject(tag as unknown as Record<string, unknown>);
}

export function printCategoryList(categories: ProductCategory[], json = false): void {
  if (json) {
    printJson(categories);
    return;
  }

  const flatten = (items: ProductCategory[], depth = 0): Array<Array<string>> =>
    items.flatMap((category) => [
      [
        String(category.id),
        `${"  ".repeat(depth)}${category.name}`,
        category.slug,
        category.parentId === undefined ? "" : String(category.parentId),
        formatDate(category.updatedAt ?? category.createdAt),
      ],
      ...flatten(category.children ?? [], depth + 1),
    ]);

  printTable(
    ["ID", "NAME", "SLUG", "PARENT", "UPDATED AT"],
    flatten(categories),
    [6, 36, 24, 8, 17],
  );
}

export function printCategory(category: ProductCategory, json = false): void {
  if (json) {
    printJson(category);
    return;
  }

  printDetailObject(category as unknown as Record<string, unknown>);
}

export function printShippingProfileList(profiles: ShippingProfile[], json = false): void {
  if (json) {
    printJson(profiles);
    return;
  }

  printTable(
    ["ID", "NAME", "DEFAULT", "PRODUCTS", "ZONES", "UPDATED AT"],
    profiles.map((profile) => [
      String(profile.id),
      profile.name,
      profile.isDefault ? "yes" : "no",
      profile.productCount === undefined ? "" : String(profile.productCount),
      String(profile.shippingZones.length),
      formatDate(profile.updatedAt ?? profile.createdAt),
    ]),
    [6, 32, 8, 10, 8, 17],
  );
}

export function printShippingProfile(profile: ShippingProfile, json = false): void {
  if (json) {
    printJson(profile);
    return;
  }

  printDetailObject(profile as unknown as Record<string, unknown>);
}

export function printOrderList(page: Page<Order>, json = false): void {
  if (json) {
    printJson(page);
    return;
  }

  printTable(
    ["ID", "CODE", "CUSTOMER", "STATUS", "PAYMENT", "FULFILLMENT", "PAYABLE", "PAID", "CREATED AT"],
    page.content.map((order) => [
      String(order.id),
      order.orderCode ?? "",
      formatCustomerName(order.customer),
      order.status,
      order.paymentStatus ?? "",
      order.fulfillmentStatus ?? "",
      formatMoney(order.payableAmount),
      formatMoney(order.paidAmount),
      formatDate(order.createdAt),
    ]),
    [6, 20, 18, 9, 12, 12, 10, 10, 17],
  );
  printPageFooter(page, "order");
}

export function printOrder(order: Order, json = false): void {
  if (json) {
    printJson(order);
    return;
  }

  printDetailObject(order as unknown as Record<string, unknown>);
}

export function printRefundList(refunds: OrderRefund[], json = false): void {
  if (json) {
    printJson(refunds);
    return;
  }

  printTable(
    ["ID", "CODE", "ORDER", "AMOUNT", "STATUS", "REQUESTED AT", "COMPLETED AT"],
    refunds.map((refund) => [
      String(refund.id),
      refund.refundCode ?? "",
      refund.orderCode ?? (refund.orderId === undefined ? "" : String(refund.orderId)),
      formatMoney(refund.totalAmount),
      formatEnumLabel(refund.status),
      formatDate(refund.requestedAt),
      formatDate(refund.completedAt),
    ]),
    [6, 20, 14, 10, 12, 17, 17],
  );
}

export function printFulfillmentList(fulfillments: OrderFulfillment[], json = false): void {
  if (json) {
    printJson(fulfillments);
    return;
  }

  printTable(
    ["ID", "TYPE", "STATUS", "ITEMS", "LABELS", "RETRY", "FAILURE", "UPDATED AT"],
    fulfillments.map((fulfillment) => [
      String(fulfillment.id),
      formatEnumLabel(fulfillment.type),
      formatEnumLabel(fulfillment.status),
      String((fulfillment.items ?? []).reduce((total, item) => total + (item.quantity ?? 0), 0)),
      String(fulfillment.labels?.length ?? 0),
      fulfillment.retryCount === undefined ? "" : String(fulfillment.retryCount),
      fulfillment.failureMessage ?? "",
      formatDate(fulfillment.updatedAt),
    ]),
    [6, 14, 11, 7, 7, 7, 28, 17],
  );
}

export function printOrderLogistics(logistics: OrderLogistics, json = false): void {
  if (json) {
    printJson(logistics);
    return;
  }

  process.stdout.write(`Order: ${logistics.orderCode ?? ""}\n`);
  process.stdout.write(`Status: ${formatEnumLabel(logistics.status) || "unknown"}\n`);
  process.stdout.write(`Degraded: ${logistics.degraded ? "yes" : "no"}\n`);
  process.stdout.write(`Updated at: ${formatDate(logistics.updatedAt)}\n`);

  const shipments = logistics.shipments ?? [];
  if (shipments.length === 0) {
    process.stdout.write("No shipments.\n");
    return;
  }

  process.stdout.write("\n");
  printTable(
    ["LABEL", "CARRIER", "TRACKING", "STATUS", "EVENTS", "LATEST EVENT", "UPDATED AT"],
    shipments.map((shipment) => [
      shipment.labelId === undefined ? "" : String(shipment.labelId),
      [shipment.carrier, shipment.carrierCode ? `(${shipment.carrierCode})` : ""]
        .filter(Boolean)
        .join(" "),
      shipment.trackingNumber ?? "",
      formatEnumLabel(shipment.status),
      String(shipment.events?.length ?? 0),
      shipment.events?.[0]?.description ?? "",
      formatDate(shipment.eventAt ?? shipment.syncedAt),
    ]),
    [7, 20, 18, 12, 7, 30, 17],
  );
}

export function printCarrierList(carriers: Carrier[], json = false): void {
  if (json) {
    printJson(carriers);
    return;
  }

  printTable(
    ["CODE", "NAME", "TRACKING URL"],
    carriers.map((carrier) => [carrier.code, carrier.name, carrier.trackingUrlTemplate ?? ""]),
    [12, 24, 56],
  );
}

export function printPaymentSessionList(sessions: PaymentSession[], json = false): void {
  if (json) {
    printJson(sessions);
    return;
  }

  printTable(
    ["ID", "CODE", "AMOUNT", "STATUS", "METHOD", "TRADE NO", "PAID AT", "CREATED AT"],
    sessions.map((session) => [
      String(session.id),
      session.sessionCode ?? "",
      formatMoney(session.amount),
      formatEnumLabel(session.status),
      formatPaymentMethod(session),
      session.gatewayTradeNo ?? "",
      formatDate(session.paidAt),
      formatDate(session.createdAt),
    ]),
    [6, 24, 10, 12, 20, 24, 17, 17],
  );
}

export function printPaymentSessionDiagnostic(
  diagnostic: PaymentSessionDiagnostic,
  json = false,
): void {
  if (json) {
    printJson(diagnostic);
    return;
  }

  printDetailObject(diagnostic as unknown as Record<string, unknown>);
}

export function printOrderTimeline(entries: OrderTimelineEntry[], json = false): void {
  if (json) {
    printJson(entries);
    return;
  }

  printTable(
    ["ID", "TIME", "ACTION", "CATEGORY", "CHANGE", "MESSAGE", "OPERATOR"],
    entries.map((entry) => [
      String(entry.id),
      formatDate(entry.createdAt),
      formatEnumLabel(entry.action),
      formatEnumLabel(entry.category),
      formatStatusChange(entry.statusBefore, entry.statusAfter),
      entry.message ?? "",
      entry.operator ?? "",
    ]),
    [6, 17, 20, 12, 22, 40, 14],
  );
}

export function printShipmentTracking(tracking: ShipmentTracking, json = false): void {
  if (json) {
    printJson(tracking);
    return;
  }

  process.stdout.write(`Tracking: ${tracking.trackingNumber ?? ""}\n`);
  process.stdout.write(
    `Carrier: ${[tracking.carrier, tracking.carrierCode ? `(${tracking.carrierCode})` : ""]
      .filter(Boolean)
      .join(" ")}\n`,
  );
  process.stdout.write(`Status: ${formatEnumLabel(tracking.status) || "unknown"}\n`);
  process.stdout.write(`Label status: ${formatEnumLabel(tracking.labelStatus) || "unknown"}\n`);
  process.stdout.write(`Degraded: ${tracking.degraded ? "yes" : "no"}\n`);
  process.stdout.write(`Synced at: ${formatDate(tracking.syncedAt)}\n`);

  const events = tracking.events ?? [];
  if (events.length === 0) {
    process.stdout.write("No tracking events.\n");
    return;
  }

  process.stdout.write("\n");
  printTable(
    ["OCCURRED AT", "STATUS", "LOCATION", "DESCRIPTION"],
    events.map((event) => [
      formatDate(event.occurredAt),
      formatEnumLabel(event.status),
      event.location ?? "",
      event.description,
    ]),
    [17, 12, 20, 56],
  );
}

export function printOrderExportOptions(options: OrderExportOptions, json = false): void {
  if (json) {
    printJson(options);
    return;
  }

  process.stdout.write(`Maximum orders: ${options.maxOrders}\n`);
  printTable(
    ["FIELD", "GROUP", "DEFAULT", "REQUIRED"],
    options.fields.map((field) => [
      field.id,
      field.group,
      field.defaultSelected ? "yes" : "no",
      field.required ? "yes" : "no",
    ]),
    [28, 12, 8, 9],
  );
}

export function printCustomerList(page: Page<Customer>, json = false): void {
  if (json) {
    printJson(page);
    return;
  }

  printTable(
    ["ID", "NAME", "EMAIL", "TYPE", "STATUS", "ORDERS", "SPENT", "CREATED AT"],
    page.content.map((customer) => [
      String(customer.id),
      formatCustomerName(customer),
      customer.email ?? "",
      customer.type ?? "",
      customer.status ?? "",
      customer.ordersCount === undefined ? "" : String(customer.ordersCount),
      formatMoney(customer.totalSpent),
      formatDate(customer.createdAt),
    ]),
    [6, 22, 26, 7, 9, 7, 10, 17],
  );
  printPageFooter(page, "customer");
}

export function printCustomer(customer: Customer, json = false): void {
  if (json) {
    printJson(customer);
    return;
  }

  printDetailObject(customer as unknown as Record<string, unknown>);
}

export function printAddressList(addresses: Address[], json = false): void {
  if (json) {
    printJson(addresses);
    return;
  }

  printTable(
    ["ID", "NAME", "PHONE", "REGION", "STREET", "DEFAULT"],
    addresses.map((address) => [
      String(address.id),
      [address.firstName, address.lastName].filter(Boolean).join(" "),
      address.contactPhone ?? "",
      [address.province, address.city, address.district].filter(Boolean).join(" "),
      address.streetAddress ?? "",
      address.isDefault ? "yes" : "no",
    ]),
    [6, 16, 16, 24, 32, 7],
  );
}

function tryParseJson(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return undefined;
  }
}

export function printEntitlements(value: unknown, json = false): void {
  const parsed = typeof value === "string" ? tryParseJson(value) : value;
  const normalized = parsed === undefined ? value : parsed;

  if (json) {
    printJson(normalized);
    return;
  }

  if (typeof normalized !== "object" || normalized === null) {
    process.stdout.write(`${String(normalized)}\n`);
    return;
  }

  printDetailObject(normalized as Record<string, unknown>);
}

function formatDiscountValue(calculationType: Coupon["calculationType"], value: number): string {
  return calculationType === "PERCENTAGE" ? `${value}%` : formatMoney(value);
}

export function printCouponList(page: Page<Coupon>, json = false): void {
  if (json) {
    printJson(page);
    return;
  }

  printTable(
    ["ID", "NAME", "TYPE", "VALUE", "SCOPE", "ENABLED", "ISSUED", "CREATED AT"],
    page.content.map((coupon) => [
      String(coupon.id),
      coupon.name,
      coupon.calculationType,
      formatDiscountValue(coupon.calculationType, coupon.discountValue),
      coupon.scope,
      coupon.isEnabled ? "yes" : "no",
      coupon.totalCount === undefined
        ? String(coupon.issuedCount ?? "")
        : `${coupon.issuedCount ?? 0}/${coupon.totalCount}`,
      formatDate(coupon.createdAt),
    ]),
    [6, 26, 12, 10, 18, 8, 10, 17],
  );
  printPageFooter(page, "coupon");
}

export function printCoupon(coupon: Coupon, json = false): void {
  if (json) {
    printJson(coupon);
    return;
  }

  printDetailObject(coupon as unknown as Record<string, unknown>);
}

export function printDiscountList(page: Page<Discount>, json = false): void {
  if (json) {
    printJson(page);
    return;
  }

  printTable(
    ["ID", "NAME", "APPLICATION", "TYPE", "VALUE", "SCOPE", "ENABLED", "USAGE", "CREATED AT"],
    page.content.map((discount) => [
      String(discount.id),
      discount.name,
      discount.application,
      discount.calculationType,
      formatDiscountValue(discount.calculationType, discount.discountValue),
      discount.scope,
      discount.isEnabled ? "yes" : "no",
      String(discount.usageCount ?? 0),
      formatDate(discount.createdAt),
    ]),
    [6, 24, 12, 12, 10, 18, 8, 8, 17],
  );
  printPageFooter(page, "discount");
}

export function printDiscount(discount: Discount, json = false): void {
  if (json) {
    printJson(discount);
    return;
  }

  printDetailObject(discount as unknown as Record<string, unknown>);
}

export function printDailyStatistics(statistics: DailyStatistics[], json = false): void {
  if (json) {
    printJson(statistics);
    return;
  }

  printTable(
    ["DATE", "ORDERS", "SALES", "PRODUCTS SOLD", "NEW CUSTOMERS"],
    statistics.map((item) => [
      item.date,
      String(item.orders),
      formatMoney(item.sales),
      String(item.productsSold),
      String(item.customers),
    ]),
    [12, 10, 12, 14, 14],
  );
}

function printCountSummary(rows: Array<[string, number]>): void {
  printTable(
    ["METRIC", "COUNT"],
    rows.map(([label, value]) => [label, String(value)]),
    [18, 10],
  );
}

export function printOrderStatistics(statistics: OrderStatistics, json = false): void {
  if (json) {
    printJson(statistics);
    return;
  }

  printCountSummary([
    ["Total", statistics.total],
    ["Open", statistics.open],
    ["Archived", statistics.archived],
    ["Cancelled", statistics.cancelled],
  ]);
}

export function printProductStatistics(statistics: ProductStatistics, json = false): void {
  if (json) {
    printJson(statistics);
    return;
  }

  printCountSummary([
    ["Total", statistics.total],
    ["Published", statistics.published],
    ["Draft", statistics.draft],
    ["Archived", statistics.archived],
  ]);
}

export function printCustomerStatistics(statistics: CustomerStatistics, json = false): void {
  if (json) {
    printJson(statistics);
    return;
  }

  printCountSummary([
    ["Total", statistics.total],
    ["Active", statistics.active],
    ["Blocked", statistics.blocked],
  ]);
}

export function printSubscriptionStatistics(
  statistics: SubscriptionStatistics,
  json = false,
): void {
  if (json) {
    printJson(statistics);
    return;
  }

  printCountSummary([
    ["Total", statistics.total],
    ["Trialing", statistics.trialing],
    ["Active", statistics.active],
    ["Past due", statistics.pastDue],
    ["Cancelled", statistics.cancelled],
    ["Expired", statistics.expired],
  ]);
}

export function printConfig(value: unknown, json = false): void {
  if (json) {
    printJson(value);
    return;
  }

  if (typeof value === "string") {
    process.stdout.write(`${value}\n`);
    return;
  }

  if (!value || typeof value !== "object") {
    process.stdout.write(`${String(value)}\n`);
    return;
  }

  printDetailObject(value as Record<string, unknown>);
}
