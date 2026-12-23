import { type CAC } from "cac";

import { confirmDangerousAction } from "../../utils/confirmation.js";
import { CliError } from "../../utils/errors.js";
import { parseBooleanOption } from "../../utils/options.js";
import { printJson } from "../../utils/output.js";
import { RuntimeContext } from "../../utils/runtime.js";
import { ShopApi } from "./api.js";
import { createShopCli } from "./cli.js";
import { printShippingProfile, printShippingProfileList } from "./format.js";
import {
  mergeDefined,
  parsePositiveInteger,
  readJsonPayload,
  requireString,
  type JsonInputOptions,
} from "./input.js";
import type {
  ShippingBillingType,
  ShippingProfile,
  ShippingProfileRequest,
  ShippingZone,
} from "./types.js";

const BILLING_TYPES = ["FLAT", "BY_ITEM", "BY_WEIGHT"] as const;
const PROFILE_NAME_MAX_LENGTH = 100;
const PROFILE_DESCRIPTION_MAX_LENGTH = 255;

interface ShopCommandOptions {
  profile?: string;
  json?: boolean;
}

interface ShippingProfileMutationOptions extends ShopCommandOptions, JsonInputOptions {
  name?: string;
  description?: string;
  default?: string;
}

interface ShippingProfileDeleteOptions extends ShopCommandOptions {
  force?: boolean;
}

function parseNonNegativeNumber(value: unknown, label: string): number {
  const parsed =
    typeof value === "string" && value.trim().length > 0
      ? Number(value)
      : typeof value === "number"
        ? value
        : Number.NaN;
  if (!Number.isFinite(parsed) || parsed < 0) {
    throw new CliError(`${label} must be a non-negative number.`);
  }
  return parsed;
}

function parsePositiveIntegerValue(value: unknown, label: string): number {
  const parsed =
    typeof value === "string" && value.trim().length > 0
      ? Number(value)
      : typeof value === "number"
        ? value
        : Number.NaN;
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new CliError(`${label} must be a positive integer.`);
  }
  return parsed;
}

function parseNonNegativeIntegerValue(value: unknown, label: string): number {
  const parsed =
    typeof value === "string" && value.trim().length > 0
      ? Number(value)
      : typeof value === "number"
        ? value
        : Number.NaN;
  if (!Number.isInteger(parsed) || parsed < 0) {
    throw new CliError(`${label} must be a non-negative integer.`);
  }
  return parsed;
}

function parseOptionalBoolean(value: unknown, label: string): boolean | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }
  const parsed = parseBooleanOption(value);
  if (parsed === undefined) {
    throw new CliError(`${label} must be a boolean.`);
  }
  return parsed;
}

function normalizeShippingZone(value: unknown, index: number): ShippingZone {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new CliError(`Shipping zone ${index + 1} must be an object.`);
  }
  const raw = value as Record<string, unknown>;
  const name = requireString(
    raw.name as string | undefined,
    `Shipping zone ${index + 1} name is required.`,
  );
  if (
    raw.description !== undefined &&
    raw.description !== null &&
    typeof raw.description !== "string"
  ) {
    throw new CliError(`Shipping zone ${index + 1} description must be a string.`);
  }
  if (
    raw.provinceCodes !== undefined &&
    raw.provinceCodes !== null &&
    !Array.isArray(raw.provinceCodes)
  ) {
    throw new CliError(`Shipping zone ${index + 1} provinceCodes must be an array.`);
  }
  const provinceCodes = ((raw.provinceCodes as unknown[] | undefined) ?? []).map((code) => {
    if (typeof code !== "string" || code.trim().length === 0) {
      throw new CliError(`Shipping zone ${index + 1} province codes must be non-empty strings.`);
    }
    return code.trim();
  });

  if (typeof raw.billingType !== "string") {
    throw new CliError(
      `Shipping zone ${index + 1} billingType must be one of ${BILLING_TYPES.join(", ")}.`,
    );
  }
  const billingType = raw.billingType.trim().toUpperCase() as ShippingBillingType;
  if (!BILLING_TYPES.includes(billingType)) {
    throw new CliError(
      `Shipping zone ${index + 1} billingType must be one of ${BILLING_TYPES.join(", ")}.`,
    );
  }

  const zone: ShippingZone = {
    id:
      raw.id === undefined || raw.id === null
        ? undefined
        : parsePositiveIntegerValue(raw.id, `Shipping zone ${index + 1} ID`),
    name,
    description: raw.description === null ? undefined : (raw.description as string | undefined),
    provinceCodes,
    billingType,
    firstPrice: parseNonNegativeNumber(raw.firstPrice, `Shipping zone ${index + 1} firstPrice`),
  };

  if (billingType === "FLAT") {
    if (raw.firstUnit !== undefined && raw.firstUnit !== null) {
      zone.firstUnit = parseNonNegativeIntegerValue(
        raw.firstUnit,
        `Shipping zone ${index + 1} firstUnit`,
      );
    }
    if (raw.additionalUnit !== undefined && raw.additionalUnit !== null) {
      zone.additionalUnit = parseNonNegativeIntegerValue(
        raw.additionalUnit,
        `Shipping zone ${index + 1} additionalUnit`,
      );
    }
    if (raw.additionalPrice !== undefined && raw.additionalPrice !== null) {
      zone.additionalPrice = parseNonNegativeNumber(
        raw.additionalPrice,
        `Shipping zone ${index + 1} additionalPrice`,
      );
    }
    return zone;
  }

  zone.firstUnit = parsePositiveIntegerValue(raw.firstUnit, `Shipping zone ${index + 1} firstUnit`);
  zone.additionalUnit = parsePositiveIntegerValue(
    raw.additionalUnit,
    `Shipping zone ${index + 1} additionalUnit`,
  );
  zone.additionalPrice = parseNonNegativeNumber(
    raw.additionalPrice,
    `Shipping zone ${index + 1} additionalPrice`,
  );
  return zone;
}

function normalizeShippingProfileRequest(payload: Record<string, unknown>): ShippingProfileRequest {
  const name = requireString(
    payload.name as string | undefined,
    "Shipping profile name is required.",
  );
  if (name.length > PROFILE_NAME_MAX_LENGTH) {
    throw new CliError(
      `Shipping profile name must be at most ${PROFILE_NAME_MAX_LENGTH} characters.`,
    );
  }
  if (
    payload.description !== undefined &&
    payload.description !== null &&
    typeof payload.description !== "string"
  ) {
    throw new CliError("Shipping profile description must be a string.");
  }
  const description = payload.description as string | null | undefined;
  if (description && description.length > PROFILE_DESCRIPTION_MAX_LENGTH) {
    throw new CliError(
      `Shipping profile description must be at most ${PROFILE_DESCRIPTION_MAX_LENGTH} characters.`,
    );
  }
  if (!Array.isArray(payload.shippingZones) || payload.shippingZones.length === 0) {
    throw new CliError("Shipping profile shippingZones must contain at least one zone.");
  }

  const shippingZones = payload.shippingZones.map((zone, index) =>
    normalizeShippingZone(zone, index),
  );
  const fallbackZones = shippingZones.filter((zone) => (zone.provinceCodes?.length ?? 0) === 0);
  if (fallbackZones.length !== 1) {
    throw new CliError("A shipping profile must have exactly one fallback zone.");
  }
  const seenCodes = new Set<string>();
  for (const zone of shippingZones) {
    for (const code of zone.provinceCodes ?? []) {
      if (seenCodes.has(code)) {
        throw new CliError(`Province code ${code} can only appear in one shipping zone.`);
      }
      seenCodes.add(code);
    }
  }

  return {
    name,
    description: description ?? undefined,
    isDefault: parseOptionalBoolean(payload.isDefault, "Shipping profile isDefault"),
    shippingZones,
  };
}

function shippingProfileToRequest(profile: ShippingProfile): ShippingProfileRequest {
  return {
    name: profile.name,
    description: profile.description,
    isDefault: profile.isDefault,
    shippingZones: (profile.shippingZones ?? []).map((zone) => ({ ...zone })),
  };
}

function buildShippingProfilePatch(
  options: ShippingProfileMutationOptions,
): Record<string, unknown> {
  const patch: Record<string, unknown> = {};
  if (options.name !== undefined) patch.name = options.name;
  if (options.description !== undefined) patch.description = options.description;
  if (options.default !== undefined) patch.isDefault = options.default;
  return patch;
}

export function buildShippingProfileCli(runtime: RuntimeContext): CAC {
  const shippingProfileCli = createShopCli("halo shop shipping-profile");

  shippingProfileCli
    .command("list", "List shipping profiles")
    .option("--profile <name>", "Halo profile name")
    .option("--json", "Output JSON")
    .action(async (options: ShopCommandOptions) => {
      const { clients } = await runtime.getClientsForOptions(options);
      const api = new ShopApi(clients.axios);
      const profiles = await api.listShippingProfiles();
      printShippingProfileList(profiles, options.json);
    });

  shippingProfileCli
    .command("get <id>", "Show shipping profile details")
    .option("--profile <name>", "Halo profile name")
    .option("--json", "Output JSON")
    .action(async (id: string, options: ShopCommandOptions) => {
      const { clients } = await runtime.getClientsForOptions(options);
      const api = new ShopApi(clients.axios);
      const profile = await api.getShippingProfile(parsePositiveInteger(id, "Shipping profile ID"));
      printShippingProfile(profile, options.json);
    });

  shippingProfileCli
    .command("create", "Create a shipping profile")
    .option("--profile <name>", "Halo profile name")
    .option("--json", "Output JSON")
    .option("--file <path>", "Read a ShippingProfileRequest JSON file, use - for stdin")
    .option("--stdin", "Read a ShippingProfileRequest JSON payload from stdin")
    .option("--name <name>", "Shipping profile name")
    .option("--description <text>", "Shipping profile description")
    .option("--default <boolean>", "Mark as the default shipping profile")
    .action(async (options: ShippingProfileMutationOptions) => {
      const payload: Record<string, unknown> = {
        ...(await readJsonPayload(options)),
        ...buildShippingProfilePatch(options),
      };
      const request = normalizeShippingProfileRequest(payload);
      const { clients } = await runtime.getClientsForOptions(options);
      const api = new ShopApi(clients.axios);
      const profile = await api.createShippingProfile(request);

      if (options.json) {
        printJson(profile);
        return;
      }

      process.stdout.write(`Created shipping profile ${profile.id} (${profile.name}).\n`);
    });

  shippingProfileCli
    .command("update <id>", "Update a shipping profile")
    .option("--profile <name>", "Halo profile name")
    .option("--json", "Output JSON")
    .option("--file <path>", "Read a ShippingProfileRequest JSON file, use - for stdin")
    .option("--stdin", "Read a ShippingProfileRequest JSON payload from stdin")
    .option("--name <name>", "Shipping profile name")
    .option("--description <text>", "Shipping profile description")
    .option("--default <boolean>", "Mark as the default shipping profile")
    .action(async (id: string, options: ShippingProfileMutationOptions) => {
      const profileId = parsePositiveInteger(id, "Shipping profile ID");
      const { clients } = await runtime.getClientsForOptions(options);
      const api = new ShopApi(clients.axios);
      const current = await api.getShippingProfile(profileId);
      const payload = mergeDefined(
        shippingProfileToRequest(current) as unknown as Record<string, unknown>,
        {
          ...(await readJsonPayload(options)),
          ...buildShippingProfilePatch(options),
        },
      );
      const request = normalizeShippingProfileRequest(payload);
      await api.updateShippingProfile(profileId, request);

      if (options.json) {
        printJson({ updated: true, id: profileId });
        return;
      }

      process.stdout.write(`Updated shipping profile ${profileId}.\n`);
    });

  shippingProfileCli
    .command("delete <id>", "Delete a shipping profile")
    .option("--profile <name>", "Halo profile name")
    .option("--json", "Output JSON")
    .option("--force", "Delete without confirmation")
    .action(async (id: string, options: ShippingProfileDeleteOptions) => {
      const profileId = parsePositiveInteger(id, "Shipping profile ID");

      if (
        !(await confirmDangerousAction(
          {
            commandPath: "halo shop shipping-profile delete",
            actionLabel: "Delete",
            resourceLabel: "shipping profile",
            resourceName: String(profileId),
            cancellationVerb: "deleting",
          },
          options,
        ))
      ) {
        return;
      }

      const { clients } = await runtime.getClientsForOptions(options);
      const api = new ShopApi(clients.axios);
      await api.deleteShippingProfile(profileId);

      if (options.json) {
        printJson({ deleted: true, id: profileId });
        return;
      }

      process.stdout.write(`Deleted shipping profile ${profileId}.\n`);
    });

  shippingProfileCli.usage("<command> [flags]");
  shippingProfileCli.example((bin) => `${bin} list`);
  shippingProfileCli.example((bin) => `${bin} create --file shipping-profile.json`);
  shippingProfileCli.example((bin) => `${bin} update 1 --default true`);
  shippingProfileCli.example((bin) => `${bin} delete 1 --force`);
  shippingProfileCli.help();

  return shippingProfileCli;
}
