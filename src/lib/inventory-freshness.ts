import { ingredientGroup, isPantryIngredient } from "./ingredient-groups";
import type { InventoryStatus } from "./inventory";

export function shouldUseFirst(
  {
    canonicalName,
    boughtAt,
    status,
  }: {
    canonicalName: string;
    boughtAt: string | null;
    status: InventoryStatus;
  },
  today: string,
): boolean {
  if (!boughtAt || status === "out" || isPantryIngredient(canonicalName))
    return false;
  // UTC midnight keeps the difference between calendar dates independent of DST.
  const age = (Date.parse(today) - Date.parse(boughtAt)) / 86_400_000;
  const group = ingredientGroup(canonicalName);
  if (group === "蔬菜菌菇") return age > 5;
  return (group === "肉" || group === "海鲜") && age > 3;
}
