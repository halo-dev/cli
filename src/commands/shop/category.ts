import { type CAC } from "cac";

import { confirmDangerousAction } from "../../utils/confirmation.js";
import { CliError } from "../../utils/errors.js";
import { parseBooleanOption } from "../../utils/options.js";
import { printJson } from "../../utils/output.js";
import { RuntimeContext } from "../../utils/runtime.js";
import { ShopApi } from "./api.js";
import { createShopCli } from "./cli.js";
import { printCategory, printCategoryList } from "./format.js";
import {
  mergeDefined,
  parsePositiveInteger,
  readJsonPayload,
  requireString,
  type JsonInputOptions,
} from "./input.js";
import type {
  ProductCategory,
  ProductCategoryPositionRequest,
  ProductCategoryRequest,
} from "./types.js";

interface ShopCommandOptions {
  profile?: string;
  json?: boolean;
}

interface CategoryListOptions extends ShopCommandOptions {
  tree?: boolean | string;
}

interface CategoryMutationOptions extends ShopCommandOptions, JsonInputOptions {
  name?: string;
  slug?: string;
  description?: string;
  image?: string;
  parent?: string;
}

interface CategoryDeleteOptions extends ShopCommandOptions {
  force?: boolean;
}

interface CategoryMoveOptions extends ShopCommandOptions {
  parent?: string;
  root?: boolean;
  before?: string;
}

interface CategoryShippingProfileOptions extends ShopCommandOptions {
  shippingProfile?: string;
  default?: boolean;
  force?: boolean;
}

function categoryToRequest(category: ProductCategory): ProductCategoryRequest {
  return {
    name: category.name,
    slug: category.slug,
    description: category.description,
    image: category.image,
    parentId: category.parentId,
  };
}

function buildCategoryFlagPatch(options: CategoryMutationOptions): Record<string, unknown> {
  const patch: Record<string, unknown> = {};

  if (options.name !== undefined) patch.name = options.name;
  if (options.slug !== undefined) patch.slug = options.slug;
  if (options.description !== undefined) patch.description = options.description;
  if (options.image !== undefined) patch.image = options.image;
  if (options.parent !== undefined) {
    patch.parentId = parsePositiveInteger(options.parent, "--parent");
  }

  return patch;
}

function validateCategoryRequest(request: ProductCategoryRequest): void {
  request.name = requireString(request.name, "Category name is required. Use --name or --file.");
  request.slug = requireString(request.slug, "Category slug is required. Use --slug or --file.");
}

export function buildCategoryCli(runtime: RuntimeContext): CAC {
  const categoryCli = createShopCli("halo shop category");

  categoryCli
    .command("list", "List product categories")
    .option("--profile <name>", "Halo profile name")
    .option("--json", "Output JSON")
    .option("--tree", "Return categories as a tree")
    .action(async (options: CategoryListOptions) => {
      const { clients } = await runtime.getClientsForOptions(options);
      const api = new ShopApi(clients.axios);
      const categories = await api.listCategories(parseBooleanOption(options.tree) ?? false);
      printCategoryList(categories, options.json);
    });

  categoryCli
    .command("get <id>", "Show category details")
    .option("--profile <name>", "Halo profile name")
    .option("--json", "Output JSON")
    .action(async (id: string, options: ShopCommandOptions) => {
      const { clients } = await runtime.getClientsForOptions(options);
      const api = new ShopApi(clients.axios);
      const category = await api.getCategory(parsePositiveInteger(id, "Category ID"));
      printCategory(category, options.json);
    });

  categoryCli
    .command("create", "Create a product category")
    .option("--profile <name>", "Halo profile name")
    .option("--json", "Output JSON")
    .option("--file <path>", "Read a ProductCategoryRequest JSON file, use - for stdin")
    .option("--stdin", "Read a ProductCategoryRequest JSON payload from stdin")
    .option("--name <name>", "Category name")
    .option("--slug <slug>", "Category slug")
    .option("--description <text>", "Category description")
    .option("--image <url>", "Category image URL")
    .option("--parent <id>", "Parent category ID")
    .action(async (options: CategoryMutationOptions) => {
      const { clients } = await runtime.getClientsForOptions(options);
      const api = new ShopApi(clients.axios);
      const payload: Record<string, unknown> = {
        ...(await readJsonPayload(options)),
        ...buildCategoryFlagPatch(options),
      };
      const request = payload as unknown as ProductCategoryRequest;
      validateCategoryRequest(request);

      const category = await api.createCategory(request);

      if (options.json) {
        printJson(category);
        return;
      }

      process.stdout.write(`Created category ${category.id} (${category.name}).\n`);
    });

  categoryCli
    .command("update <id>", "Update a product category")
    .option("--profile <name>", "Halo profile name")
    .option("--json", "Output JSON")
    .option("--file <path>", "Read a partial ProductCategoryRequest JSON file, use - for stdin")
    .option("--stdin", "Read a partial ProductCategoryRequest JSON payload from stdin")
    .option("--name <name>", "Category name")
    .option("--slug <slug>", "Category slug")
    .option("--description <text>", "Category description")
    .option("--image <url>", "Category image URL")
    .option("--parent <id>", "Parent category ID")
    .action(async (id: string, options: CategoryMutationOptions) => {
      const { clients } = await runtime.getClientsForOptions(options);
      const api = new ShopApi(clients.axios);
      const categoryId = parsePositiveInteger(id, "Category ID");
      const current = await api.getCategory(categoryId);
      const payload = mergeDefined(
        categoryToRequest(current) as unknown as Record<string, unknown>,
        {
          ...(await readJsonPayload(options)),
          ...buildCategoryFlagPatch(options),
        },
      );
      const request = payload as unknown as ProductCategoryRequest;
      validateCategoryRequest(request);

      const category = await api.updateCategory(categoryId, request);

      if (options.json) {
        printJson(category);
        return;
      }

      process.stdout.write(`Updated category ${category.id} (${category.name}).\n`);
    });

  categoryCli
    .command("delete <id>", "Delete a product category")
    .option("--profile <name>", "Halo profile name")
    .option("--json", "Output JSON")
    .option("--force", "Delete without confirmation")
    .action(async (id: string, options: CategoryDeleteOptions) => {
      const { clients } = await runtime.getClientsForOptions(options);
      const categoryId = parsePositiveInteger(id, "Category ID");

      if (
        !(await confirmDangerousAction(
          {
            commandPath: "halo shop category delete",
            actionLabel: "Delete",
            resourceLabel: "category",
            resourceName: String(categoryId),
            cancellationVerb: "deleting",
          },
          options,
        ))
      ) {
        return;
      }

      const api = new ShopApi(clients.axios);
      await api.deleteCategory(categoryId);

      if (options.json) {
        printJson({ deleted: true, id: categoryId });
        return;
      }

      process.stdout.write(`Deleted category ${categoryId}.\n`);
    });

  categoryCli
    .command("move <id>", "Move or reorder a product category")
    .option("--profile <name>", "Halo profile name")
    .option("--json", "Output JSON")
    .option("--parent <id>", "Target parent category ID")
    .option("--root", "Move the category to the root level")
    .option("--before <id>", "Place the category before this sibling; omit to append")
    .action(async (id: string, options: CategoryMoveOptions) => {
      if (options.parent !== undefined && options.root === true) {
        throw new CliError("Use either --parent or --root, not both.");
      }

      const categoryId = parsePositiveInteger(id, "Category ID");
      const explicitParentId =
        options.parent === undefined ? undefined : parsePositiveInteger(options.parent, "--parent");
      if (explicitParentId === categoryId) {
        throw new CliError("A category cannot be its own parent.");
      }
      const beforeId =
        options.before === undefined ? undefined : parsePositiveInteger(options.before, "--before");
      if (beforeId === categoryId) {
        throw new CliError("A category cannot be positioned before itself.");
      }

      const { clients } = await runtime.getClientsForOptions(options);
      const api = new ShopApi(clients.axios);
      let parentId: number | null;
      if (explicitParentId !== undefined) {
        parentId = explicitParentId;
      } else if (options.root === true) {
        parentId = null;
      } else {
        const current = await api.getCategory(categoryId);
        parentId = current.parentId ?? null;
      }

      const positionRequest: ProductCategoryPositionRequest = { parentId };
      if (beforeId !== undefined) {
        positionRequest.beforeId = beforeId;
      }
      const tree = await api.updateCategoryPosition(categoryId, positionRequest);

      if (options.json) {
        printJson(tree);
        return;
      }

      process.stdout.write(`Moved category ${categoryId}.\n`);
    });

  categoryCli
    .command("set-shipping-profile <id>", "Apply a shipping profile to a category subtree")
    .option("--profile <name>", "Halo profile name")
    .option("--json", "Output JSON")
    .option("--shipping-profile <id>", "Shipping profile ID")
    .option("--default", "Use the default shipping profile")
    .option("--force", "Update without confirmation")
    .action(async (id: string, options: CategoryShippingProfileOptions) => {
      if (options.shippingProfile !== undefined && options.default === true) {
        throw new CliError("Use either --shipping-profile or --default, not both.");
      }
      if (options.shippingProfile === undefined && options.default !== true) {
        throw new CliError("Provide --shipping-profile or --default.");
      }

      const categoryId = parsePositiveInteger(id, "Category ID");
      const shippingProfileId =
        options.default === true
          ? null
          : parsePositiveInteger(
              requireString(options.shippingProfile, "--shipping-profile is required."),
              "--shipping-profile",
            );

      if (
        !(await confirmDangerousAction(
          {
            commandPath: "halo shop category set-shipping-profile",
            actionLabel: "Apply shipping profile to",
            resourceLabel: "category subtree",
            resourceName: String(categoryId),
            cancellationVerb: "updating shipping profile for",
          },
          options,
        ))
      ) {
        return;
      }

      const { clients } = await runtime.getClientsForOptions(options);
      const api = new ShopApi(clients.axios);
      const result = await api.updateCategoryShippingProfile(categoryId, shippingProfileId);

      if (options.json) {
        printJson(result);
        return;
      }

      process.stdout.write(`Updated shipping profile for ${result.affectedCount} product(s).\n`);
    });

  categoryCli.usage("<command> [flags]");
  categoryCli.example((bin) => `${bin} list --tree`);
  categoryCli.example((bin) => `${bin} create --name "Digital goods" --slug digital-goods`);
  categoryCli.example((bin) => `${bin} update 1 --name "New name"`);
  categoryCli.example((bin) => `${bin} move 2 --parent 1 --before 3`);
  categoryCli.example((bin) => `${bin} set-shipping-profile 1 --shipping-profile 2 --force`);
  categoryCli.example((bin) => `${bin} delete 1 --force`);
  categoryCli.help();

  return categoryCli;
}
