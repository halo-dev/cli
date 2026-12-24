import { type CAC } from "cac";

import { CliError } from "../../utils/errors.js";
import { RuntimeContext } from "../../utils/runtime.js";
import { ShopApi } from "./api.js";
import { createShopCli } from "./cli.js";
import {
  printCustomerStatistics,
  printDailyStatistics,
  printOrderStatistics,
  printProductStatistics,
  printSubscriptionStatistics,
} from "./format.js";
import {
  parseEnumListOption,
  parseEnumOption,
  parsePositiveInteger,
  parseNumberListOption,
} from "./input.js";
import { buildAdminOrderQuery, PRODUCT_TYPES, type OrderQueryOptions } from "./order-query.js";

const CUSTOMER_TYPES = ["USER", "GUEST"] as const;

interface StatsCommandOptions {
  profile?: string;
  json?: boolean;
}

interface StatsDailyOptions extends StatsCommandOptions {
  start?: string;
  end?: string;
}

interface StatsOrdersOptions extends StatsCommandOptions, OrderQueryOptions {}

interface StatsProductsOptions extends StatsCommandOptions {
  keyword?: string;
  category?: string;
  type?: string;
  tag?: string;
}

interface StatsCustomersOptions extends StatsCommandOptions {
  keyword?: string;
  type?: string;
}

interface StatsSubscriptionsOptions extends StatsCommandOptions {
  product?: string;
  keyword?: string;
}

function validateDateOption(value: string | undefined, optionName: string): string | undefined {
  if (value === undefined) {
    return undefined;
  }

  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  const parsed = match === null ? new Date(Number.NaN) : new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new CliError(`${optionName} must be a valid date in yyyy-MM-dd format, got "${value}".`);
  }

  return value;
}

export function buildStatsCli(runtime: RuntimeContext): CAC {
  const statsCli = createShopCli("halo shop stats");

  statsCli
    .command("daily", "Show daily order statistics")
    .option("--profile <name>", "Halo profile name")
    .option("--json", "Output JSON")
    .option("--start <date>", "Start date, defaults to 30 days ago (yyyy-MM-dd)")
    .option("--end <date>", "End date, defaults to today (yyyy-MM-dd)")
    .action(async (options: StatsDailyOptions) => {
      const { clients } = await runtime.getClientsForOptions(options);
      const api = new ShopApi(clients.axios);
      const statistics = await api.getDailyStatistics(
        validateDateOption(options.start, "--start"),
        validateDateOption(options.end, "--end"),
      );
      printDailyStatistics(statistics, options.json);
    });

  statsCli
    .command("orders", "Show order counts by status")
    .option("--profile <name>", "Halo profile name")
    .option("--json", "Output JSON")
    .option("--keyword <keyword>", "Search keyword (order code)")
    .option("--customer <id>", "Filter by customer ID")
    .option("--username <username>", "Filter by buyer username")
    .option("--order-code <code>", "Filter by order code")
    .option("--payment-status <items>", "Comma separated payment statuses")
    .option("--fulfillment-status <items>", "Comma separated fulfillment statuses")
    .option("--refund-status <items>", "Comma separated refund statuses")
    .option("--start-date <instant>", "Creation time lower bound (ISO-8601)")
    .option("--end-date <instant>", "Creation time upper bound (ISO-8601)")
    .option("--product <id>", "Filter by product ID")
    .option("--type <items>", "Comma separated product types")
    .action(async (options: StatsOrdersOptions) => {
      const { clients } = await runtime.getClientsForOptions(options);
      const api = new ShopApi(clients.axios);
      const statistics = await api.getOrderStatistics(buildAdminOrderQuery(options, false));
      printOrderStatistics(statistics, options.json);
    });

  statsCli
    .command("products", "Show product counts by status")
    .option("--profile <name>", "Halo profile name")
    .option("--json", "Output JSON")
    .option("--keyword <keyword>", "Filter by keyword")
    .option("--category <id>", "Filter by category ID")
    .option("--type <items>", "Comma separated product types")
    .option("--tag <ids>", "Comma separated product tag IDs")
    .action(async (options: StatsProductsOptions) => {
      const { clients } = await runtime.getClientsForOptions(options);
      const api = new ShopApi(clients.axios);
      const statistics = await api.getProductStatistics({
        keyword: options.keyword,
        categoryId:
          options.category === undefined
            ? undefined
            : parsePositiveInteger(options.category, "--category"),
        types: parseEnumListOption(options.type, PRODUCT_TYPES, "--type"),
        tagIds: parseNumberListOption(options.tag),
      });
      printProductStatistics(statistics, options.json);
    });

  statsCli
    .command("customers", "Show customer counts by status")
    .option("--profile <name>", "Halo profile name")
    .option("--json", "Output JSON")
    .option("--keyword <keyword>", "Filter by keyword")
    .option("--type <type>", "USER or GUEST")
    .action(async (options: StatsCustomersOptions) => {
      const { clients } = await runtime.getClientsForOptions(options);
      const api = new ShopApi(clients.axios);
      const statistics = await api.getCustomerStatistics({
        keyword: options.keyword,
        type: parseEnumOption(options.type, CUSTOMER_TYPES, "--type"),
      });
      printCustomerStatistics(statistics, options.json);
    });

  statsCli
    .command("subscriptions", "Show subscription counts by status")
    .option("--profile <name>", "Halo profile name")
    .option("--json", "Output JSON")
    .option("--product <id>", "Filter by product ID")
    .option("--keyword <keyword>", "Match subscription, customer, product, or plan")
    .action(async (options: StatsSubscriptionsOptions) => {
      const { clients } = await runtime.getClientsForOptions(options);
      const api = new ShopApi(clients.axios);
      const statistics = await api.getSubscriptionStatistics({
        productId:
          options.product === undefined
            ? undefined
            : parsePositiveInteger(options.product, "--product"),
        keyword: options.keyword,
      });
      printSubscriptionStatistics(statistics, options.json);
    });

  statsCli.usage("<command> [flags]");
  statsCli.example((bin) => `${bin} daily`);
  statsCli.example((bin) => `${bin} daily --start 2026-01-01 --end 2026-01-31`);
  statsCli.example((bin) => `${bin} orders --payment-status PAID`);
  statsCli.example((bin) => `${bin} products --type PHYSICAL`);
  statsCli.example((bin) => `${bin} customers --type USER`);
  statsCli.example((bin) => `${bin} subscriptions --product 2`);
  statsCli.help();

  return statsCli;
}
