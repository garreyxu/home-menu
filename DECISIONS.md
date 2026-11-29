# Fridge inventory recommendations

- Matching reads the active catalog’s synced 「需要食材」 field. It uses the same comma separators as the shopping list. Optional entries never contribute to missing counts. Stocked optional entries and stocked alternatives can contribute to 「该先用」.
- Matching extracts alternatives before discarding ordinary ingredient notes. Any one alternative satisfies its group. The shopping list continues to show `牛腱或牛腩` as one row. Matching uses exact canonical names for stock lookup after stripping recipe-side notes, so 鸡中翅 and 鸡翅 stay distinct.
- Pantry staples are assumed present unless the same canonical inventory name is explicitly marked `out`. Both stocked statuses participate, including items without a purchase date. Freshness uses the Pacific calendar date.
- Dishes with blank ingredient text, such as 馒头, require a stocked dish-name match to be ready. Otherwise they are unknown. The default recommendations omit unknown dishes and dishes missing three or more ingredients.
- The inventory section offers an explicit slot picker for the current week. Home shows up to two ranked dishes beside the dish count and links to the full inventory recommendations, including when a category is selected. Custom menu entries are outside the active catalog.
- Home hides the recommendation link when no items are in stock. Inventory prompts the household to record items in that case. Recommendations rank dishes that use older stock first, then count missing ingredients and break ties by Chinese dish name.
