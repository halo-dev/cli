import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, expect, test, vi } from "vite-plus/test";

import { tryRunShopCommand } from "../index.js";

const SHOP_API = "/apis/console.api.ecommerce.halo.run/v1alpha1";

afterEach(() => {
  vi.restoreAllMocks();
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

async function writeJsonFile(
  content: unknown,
): Promise<{ file: string; cleanup: () => Promise<void> }> {
  const directory = await mkdtemp(join(tmpdir(), "halo-shop-catalog-"));
  const file = join(directory, "payload.json");
  await writeFile(file, JSON.stringify(content), "utf8");
  return { file, cleanup: () => rm(directory, { recursive: true, force: true }) };
}

test("shop dispatches product-tag and shipping-profile groups", async () => {
  const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});

  await expect(tryRunShopCommand(["shop", "product-tag"], {} as never)).resolves.toBe(true);
  await expect(tryRunShopCommand(["shop", "shipping-profile"], {} as never)).resolves.toBe(true);

  const output = infoSpy.mock.calls.flat().map(String).join("\n");
  expect(output).toContain("halo shop product-tag");
  expect(output).toContain("halo shop shipping-profile");
});

test("shop product-tag list forwards filters", async () => {
  const stdoutSpy = silenceStdout();
  const page = {
    content: [
      {
        id: 3,
        name: "Featured",
        slug: "featured",
        productCount: 2,
        publishedProductCount: 1,
      },
    ],
    totalElements: 1,
    totalPages: 1,
    number: 1,
    size: 5,
    first: false,
    last: true,
  };
  const request = vi.fn().mockResolvedValue({ data: page });
  const runtime = createRuntimeMock(request);

  await expect(
    tryRunShopCommand(
      [
        "shop",
        "product-tag",
        "list",
        "--keyword",
        "feat",
        "--usage",
        "used",
        "--page",
        "2",
        "--size",
        "5",
        "--sort",
        "name,asc",
        "--json",
      ],
      runtime as never,
    ),
  ).resolves.toBe(true);

  expect(JSON.parse(readStdout(stdoutSpy))).toEqual(page);
  expect(request).toHaveBeenCalledWith(
    expect.objectContaining({
      method: "GET",
      url: `${SHOP_API}/product-tags`,
      params: {
        page: 2,
        size: 5,
        keyword: "feat",
        usage: "USED",
        sort: "name,asc",
      },
    }),
  );
});

test("shop product-tag create posts a trimmed name and slug", async () => {
  const stdoutSpy = silenceStdout();
  const tag = {
    id: 3,
    name: "Featured",
    slug: "featured",
    productCount: 0,
    publishedProductCount: 0,
  };
  const request = vi.fn().mockResolvedValue({ data: tag });
  const runtime = createRuntimeMock(request);

  await expect(
    tryRunShopCommand(
      ["shop", "product-tag", "create", "--name", " Featured ", "--slug", "featured", "--json"],
      runtime as never,
    ),
  ).resolves.toBe(true);

  expect(JSON.parse(readStdout(stdoutSpy))).toEqual(tag);
  expect(request).toHaveBeenCalledWith(
    expect.objectContaining({
      method: "POST",
      url: `${SHOP_API}/product-tags`,
      data: { name: "Featured", slug: "featured" },
    }),
  );
});

test("shop product-tag create rejects an invalid slug", async () => {
  silenceStdout();
  const request = vi.fn();
  const runtime = createRuntimeMock(request);

  await expect(
    tryRunShopCommand(
      ["shop", "product-tag", "create", "--name", "Featured", "--slug", "Not Valid", "--json"],
      runtime as never,
    ),
  ).rejects.toThrow("lowercase letters");

  expect(request).not.toHaveBeenCalled();
});

test("shop product-tag update renames a tag", async () => {
  silenceStdout();
  const request = vi.fn().mockResolvedValue({
    data: { id: 3, name: "Editor's picks", slug: "featured", productCount: 2 },
  });
  const runtime = createRuntimeMock(request);

  await expect(
    tryRunShopCommand(
      ["shop", "product-tag", "update", "3", "--name", "Editor's picks", "--json"],
      runtime as never,
    ),
  ).resolves.toBe(true);

  expect(request).toHaveBeenCalledWith(
    expect.objectContaining({
      method: "PUT",
      url: `${SHOP_API}/product-tags/3`,
      data: { name: "Editor's picks" },
    }),
  );
});

test("shop product-tag delete requires confirmation", async () => {
  silenceStdout();
  const request = vi.fn().mockResolvedValue({ data: "" });
  const runtime = createRuntimeMock(request);

  await expect(
    tryRunShopCommand(["shop", "product-tag", "delete", "3", "--json"], runtime as never),
  ).rejects.toThrow("requires confirmation");
  expect(request).not.toHaveBeenCalled();

  await expect(
    tryRunShopCommand(
      ["shop", "product-tag", "delete", "3", "--force", "--json"],
      runtime as never,
    ),
  ).resolves.toBe(true);
  expect(request).toHaveBeenCalledWith(
    expect.objectContaining({
      method: "DELETE",
      url: `${SHOP_API}/product-tags/3`,
    }),
  );
});

test("shop product set-tags replaces and deduplicates tag IDs", async () => {
  silenceStdout();
  const product = { id: 7, title: "Example", productType: "PHYSICAL", status: "DRAFT" };
  const request = vi.fn().mockResolvedValue({ data: product });
  const runtime = createRuntimeMock(request);

  await expect(
    tryRunShopCommand(
      ["shop", "product", "set-tags", "7", "--tags", "2,3,2", "--json"],
      runtime as never,
    ),
  ).resolves.toBe(true);

  expect(request).toHaveBeenCalledWith(
    expect.objectContaining({
      method: "PUT",
      url: `${SHOP_API}/products/7/tags`,
      data: { tagIds: [2, 3] },
    }),
  );
});

test("shop product set-tags enforces the 50-tag limit", async () => {
  silenceStdout();
  const request = vi.fn();
  const runtime = createRuntimeMock(request);
  const tags = Array.from({ length: 51 }, (_, index) => index + 1).join(",");

  await expect(
    tryRunShopCommand(
      ["shop", "product", "set-tags", "7", "--tags", tags, "--json"],
      runtime as never,
    ),
  ).rejects.toThrow("at most 50");

  expect(request).not.toHaveBeenCalled();
});

test("shop product set-related supports bidirectional assignments", async () => {
  silenceStdout();
  const product = { id: 7, title: "Example", productType: "PHYSICAL", status: "DRAFT" };
  const request = vi.fn().mockResolvedValue({ data: product });
  const runtime = createRuntimeMock(request);

  await expect(
    tryRunShopCommand(
      ["shop", "product", "set-related", "7", "--products", "8,9", "--bidirectional", "--json"],
      runtime as never,
    ),
  ).resolves.toBe(true);

  expect(request).toHaveBeenCalledWith(
    expect.objectContaining({
      method: "PUT",
      url: `${SHOP_API}/products/7/related-products`,
      data: { productIds: [8, 9], bidirectional: true },
    }),
  );
});

test("shop product set-related rejects self references", async () => {
  silenceStdout();
  const request = vi.fn();
  const runtime = createRuntimeMock(request);

  await expect(
    tryRunShopCommand(
      ["shop", "product", "set-related", "7", "--products", "7,8", "--json"],
      runtime as never,
    ),
  ).rejects.toThrow("cannot be related to itself");

  expect(request).not.toHaveBeenCalled();
});

test("shop product set-shipping-profile supports explicit and default profiles", async () => {
  silenceStdout();
  const product = { id: 7, title: "Example", productType: "PHYSICAL", status: "DRAFT" };
  const request = vi.fn().mockResolvedValue({ data: product });
  const runtime = createRuntimeMock(request);

  await expect(
    tryRunShopCommand(
      ["shop", "product", "set-shipping-profile", "7", "--shipping-profile", "4", "--json"],
      runtime as never,
    ),
  ).resolves.toBe(true);
  expect(request).toHaveBeenLastCalledWith(
    expect.objectContaining({
      method: "PUT",
      url: `${SHOP_API}/products/7/shipping-profile`,
      data: { shippingProfileId: 4 },
    }),
  );

  await expect(
    tryRunShopCommand(
      ["shop", "product", "set-shipping-profile", "7", "--default", "--json"],
      runtime as never,
    ),
  ).resolves.toBe(true);
  expect(request).toHaveBeenLastCalledWith(
    expect.objectContaining({
      method: "PUT",
      url: `${SHOP_API}/products/7/shipping-profile`,
      data: { shippingProfileId: null },
    }),
  );
});

test("shop product bulk-status requires confirmation and reports partial failures", async () => {
  const stdoutSpy = silenceStdout();
  const result = { succeeded: [1], failed: [{ id: 2, reason: "productNotFound" }] };
  const request = vi.fn().mockResolvedValue({ data: result });
  const runtime = createRuntimeMock(request);

  await expect(
    tryRunShopCommand(
      ["shop", "product", "bulk-status", "1,2", "--status", "ARCHIVED", "--json"],
      runtime as never,
    ),
  ).rejects.toThrow("requires confirmation");
  expect(request).not.toHaveBeenCalled();

  await expect(
    tryRunShopCommand(
      ["shop", "product", "bulk-status", "1,2,2", "--status", "ARCHIVED", "--force", "--json"],
      runtime as never,
    ),
  ).resolves.toBe(true);

  expect(JSON.parse(readStdout(stdoutSpy))).toEqual(result);
  expect(request).toHaveBeenCalledWith(
    expect.objectContaining({
      method: "PUT",
      url: `${SHOP_API}/products/-/bulk-status`,
      data: { ids: [1, 2], status: "ARCHIVED" },
    }),
  );
});

test("shop product bulk-delete enforces the 100-ID limit and confirmation", async () => {
  silenceStdout();
  const request = vi.fn().mockResolvedValue({ data: { succeeded: [1, 2], failed: [] } });
  const runtime = createRuntimeMock(request);
  const tooMany = Array.from({ length: 101 }, (_, index) => index + 1).join(",");

  await expect(
    tryRunShopCommand(
      ["shop", "product", "bulk-delete", tooMany, "--force", "--json"],
      runtime as never,
    ),
  ).rejects.toThrow("at most 100");
  expect(request).not.toHaveBeenCalled();

  await expect(
    tryRunShopCommand(
      ["shop", "product", "bulk-delete", "1,2", "--force", "--json"],
      runtime as never,
    ),
  ).resolves.toBe(true);
  expect(request).toHaveBeenCalledWith(
    expect.objectContaining({
      method: "DELETE",
      url: `${SHOP_API}/products/-/bulk`,
      data: { ids: [1, 2] },
    }),
  );
});

test("shop category move preserves the current parent when reordering", async () => {
  const stdoutSpy = silenceStdout();
  const tree = [{ id: 2, name: "Parent", slug: "parent", children: [{ id: 5 }] }];
  const request = vi
    .fn()
    .mockResolvedValueOnce({
      data: { id: 5, name: "Child", slug: "child", parentId: 2 },
    })
    .mockResolvedValueOnce({ data: tree });
  const runtime = createRuntimeMock(request);

  await expect(
    tryRunShopCommand(
      ["shop", "category", "move", "5", "--before", "6", "--json"],
      runtime as never,
    ),
  ).resolves.toBe(true);

  expect(JSON.parse(readStdout(stdoutSpy))).toEqual(tree);
  expect(request).toHaveBeenNthCalledWith(
    1,
    expect.objectContaining({
      method: "GET",
      url: `${SHOP_API}/product-categories/5`,
    }),
  );
  expect(request).toHaveBeenNthCalledWith(
    2,
    expect.objectContaining({
      method: "PUT",
      url: `${SHOP_API}/product-categories/5/position`,
      data: { parentId: 2, beforeId: 6 },
    }),
  );
});

test("shop category move --root sends a null parent without reading the category", async () => {
  silenceStdout();
  const tree = [{ id: 5, name: "Child", slug: "child" }];
  const request = vi.fn().mockResolvedValue({ data: tree });
  const runtime = createRuntimeMock(request);

  await expect(
    tryRunShopCommand(["shop", "category", "move", "5", "--root", "--json"], runtime as never),
  ).resolves.toBe(true);

  expect(request).toHaveBeenCalledTimes(1);
  expect(request).toHaveBeenCalledWith(
    expect.objectContaining({
      method: "PUT",
      url: `${SHOP_API}/product-categories/5/position`,
      data: { parentId: null },
    }),
  );
});

test("shop category set-shipping-profile confirms subtree updates", async () => {
  const stdoutSpy = silenceStdout();
  const request = vi.fn().mockResolvedValue({ data: { affectedCount: 3 } });
  const runtime = createRuntimeMock(request);

  await expect(
    tryRunShopCommand(
      ["shop", "category", "set-shipping-profile", "5", "--shipping-profile", "4", "--json"],
      runtime as never,
    ),
  ).rejects.toThrow("requires confirmation");
  expect(request).not.toHaveBeenCalled();

  await expect(
    tryRunShopCommand(
      [
        "shop",
        "category",
        "set-shipping-profile",
        "5",
        "--shipping-profile",
        "4",
        "--force",
        "--json",
      ],
      runtime as never,
    ),
  ).resolves.toBe(true);

  expect(JSON.parse(readStdout(stdoutSpy))).toEqual({ affectedCount: 3 });
  expect(request).toHaveBeenCalledWith(
    expect.objectContaining({
      method: "PUT",
      url: `${SHOP_API}/product-categories/5/shipping-profile`,
      data: { shippingProfileId: 4 },
    }),
  );
});

test("shop shipping-profile list and get print JSON", async () => {
  const stdoutSpy = silenceStdout();
  const profile = {
    id: 4,
    name: "Standard",
    description: "Default zone",
    isDefault: true,
    productCount: 2,
    shippingZones: [
      {
        id: 9,
        name: "Fallback",
        provinceCodes: [],
        billingType: "FLAT",
        firstPrice: 10,
      },
    ],
  };
  const request = vi
    .fn()
    .mockResolvedValueOnce({ data: [profile] })
    .mockResolvedValueOnce({ data: profile });
  const runtime = createRuntimeMock(request);

  await expect(
    tryRunShopCommand(["shop", "shipping-profile", "list", "--json"], runtime as never),
  ).resolves.toBe(true);
  expect(JSON.parse(readStdout(stdoutSpy))).toEqual([profile]);

  stdoutSpy.mockClear();
  await expect(
    tryRunShopCommand(["shop", "shipping-profile", "get", "4", "--json"], runtime as never),
  ).resolves.toBe(true);
  expect(JSON.parse(readStdout(stdoutSpy))).toEqual(profile);
});

test("shop shipping-profile create posts normalized zones from a file", async () => {
  const stdoutSpy = silenceStdout();
  const payload = {
    name: "Standard",
    description: "Default zone",
    isDefault: true,
    shippingZones: [
      {
        name: "Fallback",
        provinceCodes: [],
        billingType: "FLAT",
        firstPrice: 10,
      },
      {
        name: "Beijing",
        provinceCodes: ["11"],
        billingType: "BY_ITEM",
        firstUnit: 1,
        firstPrice: 8,
        additionalUnit: 1,
        additionalPrice: 2,
      },
    ],
  };
  const { file, cleanup } = await writeJsonFile(payload);

  try {
    const profile = { id: 12, ...payload };
    const request = vi.fn().mockResolvedValue({ data: profile });
    const runtime = createRuntimeMock(request);

    await expect(
      tryRunShopCommand(
        ["shop", "shipping-profile", "create", "--file", file, "--json"],
        runtime as never,
      ),
    ).resolves.toBe(true);

    expect(JSON.parse(readStdout(stdoutSpy))).toEqual(profile);
    expect(request).toHaveBeenCalledWith(
      expect.objectContaining({
        method: "POST",
        url: `${SHOP_API}/shipping-profiles`,
        data: expect.objectContaining({
          name: "Standard",
          description: "Default zone",
          isDefault: true,
          shippingZones: [
            expect.objectContaining({
              name: "Fallback",
              provinceCodes: [],
              billingType: "FLAT",
              firstPrice: 10,
            }),
            expect.objectContaining({
              name: "Beijing",
              provinceCodes: ["11"],
              billingType: "BY_ITEM",
              firstUnit: 1,
              firstPrice: 8,
              additionalUnit: 1,
              additionalPrice: 2,
            }),
          ],
        }),
      }),
    );
  } finally {
    await cleanup();
  }
});

test("shop shipping-profile create requires exactly one fallback zone", async () => {
  silenceStdout();
  const { file, cleanup } = await writeJsonFile({
    name: "Invalid",
    shippingZones: [
      {
        name: "Beijing",
        provinceCodes: ["11"],
        billingType: "FLAT",
        firstPrice: 10,
      },
    ],
  });

  try {
    const request = vi.fn();
    const runtime = createRuntimeMock(request);

    await expect(
      tryRunShopCommand(
        ["shop", "shipping-profile", "create", "--file", file, "--json"],
        runtime as never,
      ),
    ).rejects.toThrow("exactly one fallback zone");

    expect(request).not.toHaveBeenCalled();
  } finally {
    await cleanup();
  }
});

test("shop shipping-profile update merges flags with the current profile", async () => {
  const stdoutSpy = silenceStdout();
  const current = {
    id: 5,
    name: "Standard",
    description: "Default zone",
    isDefault: false,
    productCount: 3,
    shippingZones: [
      {
        id: 9,
        name: "Fallback",
        provinceCodes: [],
        billingType: "FLAT",
        firstPrice: 10,
      },
    ],
  };
  const request = vi
    .fn()
    .mockResolvedValueOnce({ data: current })
    .mockResolvedValueOnce({ data: "" });
  const runtime = createRuntimeMock(request);

  await expect(
    tryRunShopCommand(
      [
        "shop",
        "shipping-profile",
        "update",
        "5",
        "--name",
        "Priority",
        "--default",
        "true",
        "--json",
      ],
      runtime as never,
    ),
  ).resolves.toBe(true);

  expect(JSON.parse(readStdout(stdoutSpy))).toEqual({ updated: true, id: 5 });
  expect(request).toHaveBeenLastCalledWith(
    expect.objectContaining({
      method: "PUT",
      url: `${SHOP_API}/shipping-profiles/5`,
      data: expect.objectContaining({
        name: "Priority",
        description: "Default zone",
        isDefault: true,
        shippingZones: [
          expect.objectContaining({
            id: 9,
            name: "Fallback",
            provinceCodes: [],
            billingType: "FLAT",
            firstPrice: 10,
          }),
        ],
      }),
    }),
  );
});

test("shop shipping-profile delete requires confirmation", async () => {
  silenceStdout();
  const request = vi.fn().mockResolvedValue({ data: "" });
  const runtime = createRuntimeMock(request);

  await expect(
    tryRunShopCommand(["shop", "shipping-profile", "delete", "5", "--json"], runtime as never),
  ).rejects.toThrow("requires confirmation");
  expect(request).not.toHaveBeenCalled();

  await expect(
    tryRunShopCommand(
      ["shop", "shipping-profile", "delete", "5", "--force", "--json"],
      runtime as never,
    ),
  ).resolves.toBe(true);
  expect(request).toHaveBeenCalledWith(
    expect.objectContaining({
      method: "DELETE",
      url: `${SHOP_API}/shipping-profiles/5`,
    }),
  );
});
