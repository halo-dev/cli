import { type CAC } from "cac";

import { confirmDangerousAction } from "../../utils/confirmation.js";
import { CliError } from "../../utils/errors.js";
import { printJson } from "../../utils/output.js";
import { RuntimeContext } from "../../utils/runtime.js";
import { ShopApi } from "./api.js";
import { createShopCli } from "./cli.js";
import { printProductTag, printProductTagList } from "./format.js";
import {
  parseEnumOption,
  parsePageOption,
  parsePositiveInteger,
  parseSizeOption,
  requireString,
} from "./input.js";

const TAG_USAGES = ["ALL", "USED", "UNUSED"] as const;
const TAG_NAME_MAX_LENGTH = 50;
const TAG_SLUG_MAX_LENGTH = 50;
const TAG_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

interface ShopCommandOptions {
  profile?: string;
  json?: boolean;
}

interface ProductTagListOptions extends ShopCommandOptions {
  page?: string;
  size?: string;
  keyword?: string;
  usage?: string;
  sort?: string;
}

interface ProductTagCreateOptions extends ShopCommandOptions {
  name?: string;
  slug?: string;
}

interface ProductTagUpdateOptions extends ShopCommandOptions {
  name?: string;
}

interface ProductTagDeleteOptions extends ShopCommandOptions {
  force?: boolean;
}

function parseTagName(value: string | undefined): string {
  const name = requireString(value, "Tag name is required. Use --name.");
  if (name.length > TAG_NAME_MAX_LENGTH) {
    throw new CliError(`Tag name must be at most ${TAG_NAME_MAX_LENGTH} characters.`);
  }
  return name;
}

function parseTagSlug(value: string | undefined): string {
  const slug = requireString(value, "Tag slug is required. Use --slug.");
  if (slug.length > TAG_SLUG_MAX_LENGTH) {
    throw new CliError(`Tag slug must be at most ${TAG_SLUG_MAX_LENGTH} characters.`);
  }
  if (!TAG_SLUG_PATTERN.test(slug)) {
    throw new CliError(
      "Tag slug must contain lowercase letters, digits, and single hyphens between them.",
    );
  }
  return slug;
}

export function buildProductTagCli(runtime: RuntimeContext): CAC {
  const productTagCli = createShopCli("halo shop product-tag");

  productTagCli
    .command("list", "List product tags")
    .option("--profile <name>", "Halo profile name")
    .option("--json", "Output JSON")
    .option("--page <number>", "Page number", { default: 1 })
    .option("--size <number>", "Page size", { default: 20 })
    .option("--keyword <keyword>", "Match tag name or slug")
    .option("--usage <usage>", "ALL, USED, or UNUSED")
    .option("--sort <sort>", "Sort expression, e.g. name,asc")
    .action(async (options: ProductTagListOptions) => {
      const { clients } = await runtime.getClientsForOptions(options);
      const api = new ShopApi(clients.axios);
      const page = await api.listProductTags({
        page: parsePageOption(options.page),
        size: parseSizeOption(options.size),
        keyword: options.keyword,
        usage: parseEnumOption(options.usage, TAG_USAGES, "--usage"),
        sort: options.sort,
      });
      printProductTagList(page, options.json);
    });

  productTagCli
    .command("get <id>", "Show product tag details")
    .option("--profile <name>", "Halo profile name")
    .option("--json", "Output JSON")
    .action(async (id: string, options: ShopCommandOptions) => {
      const { clients } = await runtime.getClientsForOptions(options);
      const api = new ShopApi(clients.axios);
      const tag = await api.getProductTag(parsePositiveInteger(id, "Tag ID"));
      printProductTag(tag, options.json);
    });

  productTagCli
    .command("create", "Create a product tag")
    .option("--profile <name>", "Halo profile name")
    .option("--json", "Output JSON")
    .option("--name <name>", "Tag name")
    .option("--slug <slug>", "Immutable tag slug")
    .action(async (options: ProductTagCreateOptions) => {
      const name = parseTagName(options.name);
      const slug = parseTagSlug(options.slug);
      const { clients } = await runtime.getClientsForOptions(options);
      const api = new ShopApi(clients.axios);
      const tag = await api.createProductTag({ name, slug });

      if (options.json) {
        printJson(tag);
        return;
      }

      process.stdout.write(`Created product tag ${tag.id} (${tag.name}).\n`);
    });

  productTagCli
    .command("update <id>", "Rename a product tag")
    .option("--profile <name>", "Halo profile name")
    .option("--json", "Output JSON")
    .option("--name <name>", "New tag name")
    .action(async (id: string, options: ProductTagUpdateOptions) => {
      const tagId = parsePositiveInteger(id, "Tag ID");
      const name = parseTagName(options.name);
      const { clients } = await runtime.getClientsForOptions(options);
      const api = new ShopApi(clients.axios);
      const tag = await api.updateProductTag(tagId, { name });

      if (options.json) {
        printJson(tag);
        return;
      }

      process.stdout.write(`Updated product tag ${tag.id} (${tag.name}).\n`);
    });

  productTagCli
    .command("delete <id>", "Delete a product tag")
    .option("--profile <name>", "Halo profile name")
    .option("--json", "Output JSON")
    .option("--force", "Delete without confirmation")
    .action(async (id: string, options: ProductTagDeleteOptions) => {
      const tagId = parsePositiveInteger(id, "Tag ID");

      if (
        !(await confirmDangerousAction(
          {
            commandPath: "halo shop product-tag delete",
            actionLabel: "Delete",
            resourceLabel: "product tag",
            resourceName: String(tagId),
            cancellationVerb: "deleting",
          },
          options,
        ))
      ) {
        return;
      }

      const { clients } = await runtime.getClientsForOptions(options);
      const api = new ShopApi(clients.axios);
      await api.deleteProductTag(tagId);

      if (options.json) {
        printJson({ deleted: true, id: tagId });
        return;
      }

      process.stdout.write(`Deleted product tag ${tagId}.\n`);
    });

  productTagCli.usage("<command> [flags]");
  productTagCli.example((bin) => `${bin} list --usage USED`);
  productTagCli.example((bin) => `${bin} create --name Featured --slug featured`);
  productTagCli.example((bin) => `${bin} update 1 --name "Editor's picks"`);
  productTagCli.example((bin) => `${bin} delete 1 --force`);
  productTagCli.help();

  return productTagCli;
}
