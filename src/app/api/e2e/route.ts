import {
  writeMatchingFixtures,
  writeWeeklyRecommendationFixtures,
} from "@/server/e2e-inventory-matching";
import {
  deleteIngredientAliases,
  removeInventoryItemsByName,
} from "@/server/inventory";
import { requireApiSession } from "@/lib/auth/require-session";
import {
  assertE2EWeek,
  assertRunId,
  candidateWeeks,
  e2eEnabled,
  E2EInputError,
} from "@/lib/e2e-guard";
import {
  cleanupDrinkE2E,
  cleanupE2E,
  leftoversE2E,
  seedDrinkE2E,
  seedE2E,
  writeShoppingFixtures,
} from "@/server/e2e-data";

export const runtime = "nodejs";
export async function POST(request: Request) {
  const json = (body: unknown, status = 200) =>
    Response.json(body, { status, headers: { "cache-control": "no-store" } });
  if (!e2eEnabled(process.env)) return json({ error: "Not found" }, 404);
  const denied = await requireApiSession();
  if (denied) return denied;
  try {
    const body = await request.json();
    if (!body || typeof body !== "object" || Array.isArray(body))
      throw new E2EInputError("Invalid body");
    const { action, runId } = body;
    assertRunId(runId);
    if (request.headers.get("x-e2e-run") !== runId)
      throw new E2EInputError("Run header mismatch");
    const shoppingFixture =
      action === "seed-shopping-inventory" ||
      action === "cleanup-shopping-inventory";
    const weeklyFixture =
      action === "seed-weekly-recommendations" ||
      action === "cleanup-weekly-recommendations";
    // No arbitrary data selectors: reject misspelled or injected scope fields.
    const allowed = [
      "action",
      "runId",
      ...(action === "seed"
        ? ["label", "attempt", "count", "dishCount"]
        : action === "cleanup"
          ? ["weeks"]
          : action === "cleanup-inventory-intake"
            ? ["names", "rawTexts"]
            : shoppingFixture
              ? ["week"]
              : weeklyFixture
                ? ["week", "names", "short"]
                : [
                      "cleanup-inventory",
                      "seed-inventory-matching",
                      "cleanup-inventory-matching",
                    ].includes(action)
                  ? ["names"]
                  : []),
    ];
    if (Object.keys(body).some((key) => !allowed.includes(key)))
      throw new E2EInputError("Unknown field");
    if (shoppingFixture) {
      assertE2EWeek(body.week);
      await writeShoppingFixtures(
        runId,
        body.week,
        action === "seed-shopping-inventory",
      );
      return json({ ok: true });
    }
    if (action === "seed") {
      if (typeof body.label !== "string")
        throw new E2EInputError("Missing label");
      const weeks = candidateWeeks(
        runId,
        body.label,
        body.attempt ?? 0,
        body.count ?? 2,
      );
      const world = await seedE2E(
        runId,
        weeks,
        body.dishCount ?? 6,
        body.label,
      );
      return world ? json(world) : json({ error: "Week claimed" }, 409);
    }
    if (action === "cleanup") {
      if (body.weeks !== undefined) {
        if (!Array.isArray(body.weeks) || body.weeks.length > 4)
          throw new E2EInputError("Invalid weeks");
        body.weeks.forEach(assertE2EWeek);
      }
      await cleanupE2E(runId, body.weeks);
      return json({ ok: true });
    }
    if (action === "leftovers") return json(await leftoversE2E(runId));
    if (action === "seed-drink") return json(await seedDrinkE2E(runId));
    if (action === "cleanup-drink") {
      await cleanupDrinkE2E(runId);
      return json({ ok: true });
    }
    if (
      action === "seed-inventory-matching" ||
      action === "cleanup-inventory-matching"
    ) {
      const { names } = body;
      const suffix =
        typeof names?.[0] === "string"
          ? names[0].match(/[a-f0-9]{16}(?=\]$)/)?.[0]
          : undefined;
      if (
        !suffix ||
        !Array.isArray(names) ||
        names.length !== 2 ||
        names[0] !== `菠菜 [e2e:${runId}:${suffix}]` ||
        names[1] !== `鸡蛋 [e2e:${runId}:${suffix}]`
      ) {
        throw new E2EInputError("Invalid inventory fixture names");
      }
      const seed = action === "seed-inventory-matching";
      try {
        await writeMatchingFixtures(runId, names, seed);
      } finally {
        if (!seed) await removeInventoryItemsByName(names);
      }
      return json({ ok: true });
    }
    if (weeklyFixture) {
      const { names } = body;
      const suffix =
        Array.isArray(names) && typeof names[0] === "string"
          ? names[0].match(/[a-f0-9]{16}(?=\]$)/)?.[0]
          : undefined;
      if (
        !suffix ||
        names.length !== 1 ||
        names[0] !== `菠菜 [e2e:${runId}:${suffix}]`
      )
        throw new E2EInputError("Invalid weekly recommendation fixture name");
      assertE2EWeek(body.week);
      const seed = action === "seed-weekly-recommendations";
      try {
        await writeWeeklyRecommendationFixtures(
          runId,
          body.week,
          suffix,
          names[0],
          seed,
          body.short === true,
        );
      } finally {
        if (!seed) await removeInventoryItemsByName(names);
      }
      return json({ ok: true });
    }
    if (action === "cleanup-inventory-intake") {
      const scope = new RegExp(` \\(e2e:${runId}:[a-f0-9]{16}\\)$`);
      const scoped = (values: unknown): values is string[] =>
        Array.isArray(values) &&
        values.length > 0 &&
        values.length <= 8 &&
        values.every(
          (value: unknown) =>
            typeof value === "string" &&
            value.length <= 200 &&
            scope.test(value),
        );
      const { names, rawTexts } = body;
      if (!scoped(names) || !scoped(rawTexts))
        throw new E2EInputError("Invalid intake fixture names");
      await deleteIngredientAliases(rawTexts, names);
      await removeInventoryItemsByName(names);
      return json({ ok: true });
    }
    if (action === "cleanup-inventory") {
      const { names } = body;
      const scope = new RegExp(
        `^(菠菜|鸡精|牛肋排|虾|肉包|in-n-out leftover|苹果|牛奶|大米|酱油|未知食材) \\(e2e:${runId}:[a-f0-9]{16}\\)$`,
      );
      if (
        !Array.isArray(names) ||
        names.length < 1 ||
        names.length > 2 ||
        !names.every((name) => typeof name === "string" && scope.test(name))
      ) {
        throw new E2EInputError("Invalid inventory names");
      }
      await removeInventoryItemsByName(names);
      return json({ ok: true });
    }
    throw new E2EInputError("Unknown action");
  } catch (error) {
    if (error instanceof E2EInputError || error instanceof SyntaxError)
      return json({ error: "Invalid test data scope" }, 400);
    // Only fixed SQLSTATE codes and known schema constraints are safe to log.
    // Never log an Error object, message, query, parameters, or connection string.
    const seen = new Set<unknown>();
    let cause: unknown = error;
    let code = "unknown";
    let constraint = "unknown";
    const constraints = new Set([
      "menu_items_weekly_menu_id_weekly_menus_id_fk",
      "menu_items_dish_id_dishes_id_fk",
      "dishes_category_id_categories_id_fk",
    ]);
    while (cause && typeof cause === "object" && !seen.has(cause)) {
      seen.add(cause);
      const value = cause as Record<string, unknown>;
      if (typeof value.code === "string" && /^[0-9A-Z]{5}$/.test(value.code))
        code = value.code;
      if (
        typeof value.constraint === "string" &&
        constraints.has(value.constraint)
      )
        constraint = value.constraint;
      cause = value.cause;
    }
    console.error(
      `[e2e] Data operation failed: code=${code} constraint=${constraint}`,
    );
    return json({ error: "Test data operation failed" }, 500);
  }
}
