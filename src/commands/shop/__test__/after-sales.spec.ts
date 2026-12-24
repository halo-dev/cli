import { access, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, expect, test, vi } from "vite-plus/test";

import { tryRunShopCommand } from "../index.js";

const SHOP_API = "/apis/console.api.ecommerce.halo.run/v1alpha1";
const tempDirectories: string[] = [];

afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(
    tempDirectories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })),
  );
});

function silenceStdout() {
  return vi.spyOn(process.stdout, "write").mockImplementation(() => true);
}

function readStdout(spy: { mock: { calls: unknown[][] } }): string {
  return spy.mock.calls.map((call) => String(call[0] as string | undefined)).join("");
}

function createRuntimeMock(request: unknown) {
  return {
    getClientsForOptions: vi.fn().mockResolvedValue({
      profile: {
        name: "local",
        baseUrl: "https://example.com",
      },
      clients: {
        axios: { request },
      },
    }),
  };
}

async function createTempPath(filename = "orders.xlsx"): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), "halo-shop-order-"));
  tempDirectories.push(directory);
  return join(directory, filename);
}

async function writeJsonFile(content: unknown): Promise<string> {
  const file = await createTempPath("payload.json");
  await writeFile(file, JSON.stringify(content), "utf8");
  return file;
}

test("shop order help exposes after-sales, tracking, and export commands", async () => {
  const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});

  await expect(tryRunShopCommand(["shop", "order"], {} as never)).resolves.toBe(true);

  const output = infoSpy.mock.calls.flat().map(String).join("\n");
  for (const command of [
    "complete-refund",
    "report-fulfillment",
    "request-fulfillment",
    "refresh-tracking",
    "add-tracking-event",
    "payment-diagnostic",
    "export-options",
    "export",
  ]) {
    expect(output).toContain(command);
  }
});

test("shop stats help exposes status summaries for every resource", async () => {
  const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});

  await expect(tryRunShopCommand(["shop", "stats"], {} as never)).resolves.toBe(true);

  const output = infoSpy.mock.calls.flat().map(String).join("\n");
  for (const command of ["orders", "products", "customers", "subscriptions"]) {
    expect(output).toContain(command);
  }
});

test("shop order read commands call the expected after-sales endpoints", async () => {
  silenceStdout();

  const cases = [
    {
      args: ["refunds", "1001"],
      path: "/orders/1001/refunds",
      data: [{ id: 55, status: "REQUESTED", totalAmount: 12.5 }],
    },
    {
      args: ["fulfillments", "1001"],
      path: "/orders/1001/fulfillments",
      data: [{ id: 66, orderId: 1001, status: "PENDING" }],
    },
    {
      args: ["logistics", "1001"],
      path: "/orders/1001/logistics",
      data: { orderCode: "ORD-1", degraded: false, shipments: [] },
    },
    {
      args: ["carriers"],
      path: "/carriers",
      data: [{ code: "SF", name: "SF Express" }],
    },
    {
      args: ["payment-sessions", "1001"],
      path: "/orders/1001/payment-sessions",
      data: [{ id: 77, status: "SUCCESS", amount: 88 }],
    },
    {
      args: ["payment-diagnostic", "1001", "77"],
      path: "/orders/1001/payment-diagnostics/77",
      data: { id: 77, gatewayPayload: "{}" },
    },
    {
      args: ["timeline", "1001"],
      path: "/orders/1001/timeline",
      data: [{ id: 88, action: "ORDER_CREATED" }],
    },
  ];

  for (const item of cases) {
    const request = vi.fn().mockResolvedValue({ data: item.data });
    const runtime = createRuntimeMock(request);

    await expect(
      tryRunShopCommand(["shop", "order", ...item.args, "--json"], runtime as never),
    ).resolves.toBe(true);

    expect(request).toHaveBeenCalledWith(
      expect.objectContaining({
        method: "GET",
        url: `${SHOP_API}${item.path}`,
      }),
    );
  }
});

test("shop order refund mutations require confirmation and send notes or reason", async () => {
  silenceStdout();

  const request = vi.fn().mockResolvedValue({ data: { id: 55, status: "COMPLETED" } });
  const runtime = createRuntimeMock(request);

  await expect(
    tryRunShopCommand(
      ["shop", "order", "complete-refund", "1001", "55", "--json"],
      runtime as never,
    ),
  ).rejects.toThrow("requires confirmation in interactive mode or use --force");
  expect(request).not.toHaveBeenCalled();

  await expect(
    tryRunShopCommand(
      [
        "shop",
        "order",
        "complete-refund",
        "1001",
        "55",
        "--notes",
        "Paid offline",
        "--force",
        "--json",
      ],
      runtime as never,
    ),
  ).resolves.toBe(true);
  expect(request).toHaveBeenLastCalledWith(
    expect.objectContaining({
      method: "POST",
      url: `${SHOP_API}/orders/1001/refunds/55/complete`,
      data: { adminNotes: "Paid offline" },
    }),
  );

  await expect(
    tryRunShopCommand(
      [
        "shop",
        "order",
        "reject-refund",
        "1001",
        "55",
        "--reason",
        "Already shipped",
        "--force",
        "--json",
      ],
      runtime as never,
    ),
  ).resolves.toBe(true);
  expect(request).toHaveBeenLastCalledWith(
    expect.objectContaining({
      method: "POST",
      url: `${SHOP_API}/orders/1001/refunds/55/reject`,
      data: { reason: "Already shipped" },
    }),
  );
});

test("shop order refund mutations send empty JSON requests when optional fields are omitted", async () => {
  silenceStdout();

  const request = vi.fn().mockResolvedValue({ data: { id: 55, status: "COMPLETED" } });
  const runtime = createRuntimeMock(request);

  await expect(
    tryRunShopCommand(
      ["shop", "order", "complete-refund", "1001", "55", "--force", "--json"],
      runtime as never,
    ),
  ).resolves.toBe(true);
  expect(request).toHaveBeenLastCalledWith(
    expect.objectContaining({
      method: "POST",
      url: `${SHOP_API}/orders/1001/refunds/55/complete`,
      headers: { "Content-Type": "application/json" },
    }),
  );
  const completeConfig = request.mock.calls.at(-1)?.[0] as { data?: unknown };
  expect(completeConfig.data).toBeUndefined();

  await expect(
    tryRunShopCommand(
      ["shop", "order", "reject-refund", "1001", "55", "--force", "--json"],
      runtime as never,
    ),
  ).resolves.toBe(true);
  expect(request).toHaveBeenLastCalledWith(
    expect.objectContaining({
      method: "POST",
      url: `${SHOP_API}/orders/1001/refunds/55/reject`,
      headers: { "Content-Type": "application/json" },
    }),
  );
  const rejectConfig = request.mock.calls.at(-1)?.[0] as { data?: unknown };
  expect(rejectConfig.data).toBeUndefined();
});

test("shop order report-fulfillment requires confirmation and sends repeated items", async () => {
  silenceStdout();

  const request = vi
    .fn()
    .mockResolvedValue({ data: { orderId: 1001, fulfillmentStatus: "FULFILLED" } });
  const runtime = createRuntimeMock(request);

  await expect(
    tryRunShopCommand(
      ["shop", "order", "report-fulfillment", "1001", "--item", "2:1", "--json"],
      runtime as never,
    ),
  ).rejects.toThrow("requires confirmation in interactive mode or use --force");
  expect(request).not.toHaveBeenCalled();

  await expect(
    tryRunShopCommand(
      [
        "shop",
        "order",
        "report-fulfillment",
        "1001",
        "--item",
        "2:1",
        "--item",
        "3:2",
        "--external-reference",
        "ext-1",
        "--delivery-message",
        "Delivered",
        "--internal-note",
        "Manual report",
        "--force",
        "--json",
      ],
      runtime as never,
    ),
  ).resolves.toBe(true);

  expect(request).toHaveBeenCalledWith(
    expect.objectContaining({
      method: "POST",
      url: `${SHOP_API}/orders/1001/fulfillment-reports`,
      data: {
        items: [
          { orderItemId: 2, quantity: 1 },
          { orderItemId: 3, quantity: 2 },
        ],
        externalReference: "ext-1",
        deliveryMessage: "Delivered",
        internalNote: "Manual report",
      },
    }),
  );
});

test("shop order report-fulfillment accepts file payloads with per-item messages", async () => {
  silenceStdout();

  const file = await writeJsonFile({
    items: [{ orderItemId: 2, quantity: 1, deliveryMessage: "License key sent" }],
    externalReference: "webhook-1",
  });
  const request = vi
    .fn()
    .mockResolvedValue({ data: { orderId: 1001, fulfillmentStatus: "FULFILLED" } });
  const runtime = createRuntimeMock(request);

  await expect(
    tryRunShopCommand(
      ["shop", "order", "report-fulfillment", "1001", "--file", file, "--force", "--json"],
      runtime as never,
    ),
  ).resolves.toBe(true);

  expect(request).toHaveBeenCalledWith(
    expect.objectContaining({
      method: "POST",
      url: `${SHOP_API}/orders/1001/fulfillment-reports`,
      data: {
        items: [{ orderItemId: 2, quantity: 1, deliveryMessage: "License key sent" }],
        externalReference: "webhook-1",
      },
    }),
  );
});

test("shop order request-fulfillment requires confirmation and accepts an empty response", async () => {
  const stdoutSpy = silenceStdout();

  const request = vi.fn().mockResolvedValue({ data: "" });
  const runtime = createRuntimeMock(request);

  await expect(
    tryRunShopCommand(["shop", "order", "request-fulfillment", "1001", "--json"], runtime as never),
  ).rejects.toThrow("requires confirmation in interactive mode or use --force");
  expect(request).not.toHaveBeenCalled();

  await expect(
    tryRunShopCommand(
      ["shop", "order", "request-fulfillment", "1001", "--force", "--json"],
      runtime as never,
    ),
  ).resolves.toBe(true);

  expect(JSON.parse(readStdout(stdoutSpy))).toEqual({
    id: 1001,
    fulfillmentRequested: true,
  });
  expect(request).toHaveBeenCalledWith(
    expect.objectContaining({
      method: "POST",
      url: `${SHOP_API}/orders/1001/fulfillment-requests`,
    }),
  );
});

test("shop order retry and tracking commands use fulfillment endpoints", async () => {
  silenceStdout();

  const retryRequest = vi.fn().mockResolvedValue({
    data: { id: 66, orderId: 1001, status: "PENDING" },
  });
  await expect(
    tryRunShopCommand(
      ["shop", "order", "retry-fulfillment", "66", "--json"],
      createRuntimeMock(retryRequest) as never,
    ),
  ).resolves.toBe(true);
  expect(retryRequest).toHaveBeenCalledWith(
    expect.objectContaining({
      method: "POST",
      url: `${SHOP_API}/fulfillments/66/retry`,
    }),
  );

  const refreshRequest = vi.fn().mockResolvedValue({
    data: { labelId: 77, degraded: false, events: [] },
  });
  await expect(
    tryRunShopCommand(
      ["shop", "order", "refresh-tracking", "77", "--json"],
      createRuntimeMock(refreshRequest) as never,
    ),
  ).resolves.toBe(true);
  expect(refreshRequest).toHaveBeenCalledWith(
    expect.objectContaining({
      method: "POST",
      url: `${SHOP_API}/fulfillment-labels/77/refresh`,
    }),
  );
});

test("shop order add-tracking-event validates input and sends the event payload", async () => {
  silenceStdout();

  const request = vi.fn().mockResolvedValue({
    data: { labelId: 77, degraded: false, events: [] },
  });
  const runtime = createRuntimeMock(request);

  await expect(
    tryRunShopCommand(
      [
        "shop",
        "order",
        "add-tracking-event",
        "77",
        "--status",
        "IN_TRANSIT",
        "--description",
        "Arrived",
        "--json",
      ],
      runtime as never,
    ),
  ).rejects.toThrow("requires confirmation in interactive mode or use --force");
  expect(request).not.toHaveBeenCalled();

  await expect(
    tryRunShopCommand(
      [
        "shop",
        "order",
        "add-tracking-event",
        "77",
        "--status",
        "IN_TRANSIT",
        "--description",
        "x".repeat(1001),
        "--force",
        "--json",
      ],
      runtime as never,
    ),
  ).rejects.toThrow("at most 1000 characters");
  expect(request).not.toHaveBeenCalled();

  await expect(
    tryRunShopCommand(
      [
        "shop",
        "order",
        "add-tracking-event",
        "77",
        "--status",
        "in_transit",
        "--description",
        "Arrived at hub",
        "--location",
        "Shenzhen Hub",
        "--occurred-at",
        "2026-12-23T10:00:00Z",
        "--force",
        "--json",
      ],
      runtime as never,
    ),
  ).resolves.toBe(true);

  expect(request).toHaveBeenCalledWith(
    expect.objectContaining({
      method: "POST",
      url: `${SHOP_API}/fulfillment-labels/77/tracking-events`,
      data: {
        status: "IN_TRANSIT",
        description: "Arrived at hub",
        location: "Shenzhen Hub",
        occurredAt: "2026-12-23T10:00:00Z",
      },
    }),
  );
});

test("shop stats orders reuses order filters without status filters", async () => {
  silenceStdout();

  const request = vi.fn().mockResolvedValue({
    data: { total: 10, open: 4, archived: 5, cancelled: 1 },
  });
  const runtime = createRuntimeMock(request);

  await expect(
    tryRunShopCommand(
      [
        "shop",
        "stats",
        "orders",
        "--customer",
        "9",
        "--payment-status",
        "PAID",
        "--refund-status",
        "REQUESTED",
        "--json",
      ],
      runtime as never,
    ),
  ).resolves.toBe(true);

  expect(request).toHaveBeenCalledWith(
    expect.objectContaining({
      method: "GET",
      url: `${SHOP_API}/orders/stats`,
      params: {
        customerId: 9,
        paymentStatuses: ["PAID"],
        refundStatuses: ["REQUESTED"],
      },
    }),
  );
});

test("shop stats orders renders readable labels in human output", async () => {
  const stdoutSpy = silenceStdout();

  const request = vi.fn().mockResolvedValue({
    data: { total: 10, open: 4, archived: 5, cancelled: 1 },
  });

  await expect(
    tryRunShopCommand(["shop", "stats", "orders"], createRuntimeMock(request) as never),
  ).resolves.toBe(true);

  const output = readStdout(stdoutSpy);
  expect(output).toContain("Total");
  expect(output).toContain("Open");
  expect(output).toContain("Archived");
  expect(output).toContain("Cancelled");
});

test("shop stats product, customer, and subscription commands forward filters", async () => {
  silenceStdout();

  const cases = [
    {
      args: [
        "products",
        "--keyword",
        "plan",
        "--category",
        "3",
        "--type",
        "PHYSICAL,VIRTUAL",
        "--tag",
        "4,5",
      ],
      path: "/products/stats",
      params: {
        keyword: "plan",
        categoryId: 3,
        types: ["PHYSICAL", "VIRTUAL"],
        tagIds: [4, 5],
      },
      data: { total: 3, published: 2, draft: 1, archived: 0 },
    },
    {
      args: ["customers", "--keyword", "alice", "--type", "USER"],
      path: "/customers/stats",
      params: { keyword: "alice", type: "USER" },
      data: { total: 2, active: 1, blocked: 1 },
    },
    {
      args: ["subscriptions", "--product", "2", "--keyword", "pro"],
      path: "/subscriptions/stats",
      params: { productId: 2, keyword: "pro" },
      data: { total: 4, trialing: 1, active: 2, pastDue: 1, cancelled: 0, expired: 0 },
    },
  ];

  for (const item of cases) {
    const request = vi.fn().mockResolvedValue({ data: item.data });
    const runtime = createRuntimeMock(request);

    await expect(
      tryRunShopCommand(["shop", "stats", ...item.args, "--json"], runtime as never),
    ).resolves.toBe(true);

    expect(request).toHaveBeenCalledWith(
      expect.objectContaining({
        method: "GET",
        url: `${SHOP_API}${item.path}`,
        params: expect.objectContaining(item.params),
      }),
    );
  }
});

test("shop order export-options reads the available fields", async () => {
  const stdoutSpy = silenceStdout();
  const options = {
    maxOrders: 10000,
    fields: [
      {
        id: "ORDER_CODE",
        group: "order",
        defaultSelected: true,
        required: true,
      },
      {
        id: "PAID_AMOUNT",
        group: "amount",
        defaultSelected: false,
        required: false,
      },
    ],
  };
  const request = vi.fn().mockResolvedValue({ data: options });

  await expect(
    tryRunShopCommand(
      ["shop", "order", "export-options", "--json"],
      createRuntimeMock(request) as never,
    ),
  ).resolves.toBe(true);

  expect(JSON.parse(readStdout(stdoutSpy))).toEqual(options);
  expect(request).toHaveBeenCalledWith(
    expect.objectContaining({
      method: "GET",
      url: `${SHOP_API}/order-export-options`,
    }),
  );
});

test("shop order export loads defaults, reuses filters, and writes the XLSX file", async () => {
  const stdoutSpy = silenceStdout();
  const outputPath = await createTempPath();
  const request = vi
    .fn()
    .mockResolvedValueOnce({
      data: {
        maxOrders: 10000,
        fields: [
          {
            id: "ORDER_CODE",
            group: "order",
            defaultSelected: true,
            required: true,
          },
          {
            id: "PAID_AMOUNT",
            group: "amount",
            defaultSelected: true,
            required: false,
          },
          {
            id: "STATUS",
            group: "order",
            defaultSelected: false,
            required: false,
          },
        ],
      },
    })
    .mockResolvedValueOnce({ data: Buffer.from("xlsx-data") });

  await expect(
    tryRunShopCommand(
      [
        "shop",
        "order",
        "export",
        "--output",
        outputPath,
        "--payment-status",
        "PAID",
        "--refund-status",
        "REQUESTED",
        "--time-zone",
        "UTC",
      ],
      createRuntimeMock(request) as never,
    ),
  ).resolves.toBe(true);

  expect(request).toHaveBeenNthCalledWith(
    1,
    expect.objectContaining({
      method: "GET",
      url: `${SHOP_API}/order-export-options`,
    }),
  );
  expect(request).toHaveBeenNthCalledWith(
    2,
    expect.objectContaining({
      method: "POST",
      url: `${SHOP_API}/order-exports`,
      responseType: "arraybuffer",
      data: {
        scope: "FILTERED",
        fields: ["ORDER_CODE", "PAID_AMOUNT"],
        query: {
          paymentStatuses: ["PAID"],
          refundStatuses: ["REQUESTED"],
        },
        sort: "id,desc",
        timeZone: "UTC",
      },
    }),
  );
  expect(await readFile(outputPath, "utf8")).toBe("xlsx-data");
  expect(readStdout(stdoutSpy)).toContain(outputPath);
});

test("shop order export supports current-page scope with explicit fields", async () => {
  silenceStdout();

  const outputPath = await createTempPath();
  const request = vi.fn().mockResolvedValue({ data: Buffer.from("xlsx") });

  await expect(
    tryRunShopCommand(
      [
        "shop",
        "order",
        "export",
        "--output",
        outputPath,
        "--scope",
        "current-page",
        "--ids",
        "5,4",
        "--fields",
        "order_code,paid_amount",
        "--time-zone",
        "UTC",
        "--sort",
        "createdAt,asc",
      ],
      createRuntimeMock(request) as never,
    ),
  ).resolves.toBe(true);

  expect(request).toHaveBeenCalledTimes(1);
  expect(request).toHaveBeenCalledWith(
    expect.objectContaining({
      method: "POST",
      url: `${SHOP_API}/order-exports`,
      responseType: "arraybuffer",
      data: {
        scope: "CURRENT_PAGE",
        fields: ["ORDER_CODE", "PAID_AMOUNT"],
        orderIds: [5, 4],
        sort: "createdAt,asc",
        timeZone: "UTC",
      },
    }),
  );
});

test("shop order export rejects JSON output and invalid options before requesting", async () => {
  silenceStdout();

  const request = vi.fn();
  const runtime = createRuntimeMock(request);

  await expect(
    tryRunShopCommand(
      ["shop", "order", "export", "--json", "--output", "orders.xlsx"],
      runtime as never,
    ),
  ).rejects.toThrow("--json");
  await expect(tryRunShopCommand(["shop", "order", "export"], runtime as never)).rejects.toThrow(
    "Output path is required",
  );
  await expect(
    tryRunShopCommand(
      ["shop", "order", "export", "--output", "orders.xlsx", "--scope", "filtered", "--ids", "1"],
      runtime as never,
    ),
  ).rejects.toThrow("only valid with --scope current-page");
  await expect(
    tryRunShopCommand(
      [
        "shop",
        "order",
        "export",
        "--output",
        "orders.xlsx",
        "--scope",
        "current-page",
        "--fields",
        "ORDER_CODE",
      ],
      runtime as never,
    ),
  ).rejects.toThrow("requires --ids");
  await expect(
    tryRunShopCommand(
      [
        "shop",
        "order",
        "export",
        "--output",
        "orders.xlsx",
        "--scope",
        "current-page",
        "--ids",
        "1,1",
        "--fields",
        "ORDER_CODE",
      ],
      runtime as never,
    ),
  ).rejects.toThrow("duplicate order IDs");
  await expect(
    tryRunShopCommand(
      ["shop", "order", "export", "--output", "orders.xlsx", "--fields", "STATUS"],
      runtime as never,
    ),
  ).rejects.toThrow("ORDER_CODE");
  await expect(
    tryRunShopCommand(
      ["shop", "order", "export", "--output", "orders.xlsx", "--time-zone", "Invalid/Zone"],
      runtime as never,
    ),
  ).rejects.toThrow("IANA time zone");

  expect(request).not.toHaveBeenCalled();
});

test("shop order export rejects workbooks larger than 16 MiB before writing", async () => {
  silenceStdout();

  const outputPath = await createTempPath();
  const request = vi.fn().mockResolvedValue({ data: Buffer.alloc(16 * 1024 * 1024 + 1) });

  await expect(
    tryRunShopCommand(
      [
        "shop",
        "order",
        "export",
        "--output",
        outputPath,
        "--fields",
        "ORDER_CODE",
        "--time-zone",
        "UTC",
      ],
      createRuntimeMock(request) as never,
    ),
  ).rejects.toThrow("16 MiB");

  await expect(access(outputPath)).rejects.toThrow();
});
