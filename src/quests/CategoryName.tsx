import type { Category } from "./quest-catalog";

/**
 * A category name as plain text. Which names are Wiki-given and which are game text is recorded
 * in `docs/development.md`, not drawn in the界面 (手札是模板，界面只放标签和数值).
 */
export function CategoryName({ category }: { category: Category }) {
  return <>{category.label}</>;
}
