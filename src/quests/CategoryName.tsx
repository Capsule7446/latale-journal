import { isWikiNamed } from "./quest-catalog";
import type { Category } from "./quest-catalog";

/** A category name; Wiki-named ones carry the mark so they are never mistaken for game text. */
export function CategoryName({ category }: { category: Category }) {
  return (
    <>
      {category.label}
      {isWikiNamed(category) && (
        <sup className="wiki-mark" title="Wiki 定名：非游戏原文">
          <span aria-hidden="true">Wiki</span>
          <span className="visually-hidden">（Wiki 定名）</span>
        </sup>
      )}
    </>
  );
}
