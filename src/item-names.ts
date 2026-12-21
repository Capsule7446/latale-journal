/**
 * 道具编号 → 名称。同一份道具数组只建一次表（按数组缓存），各页面共用；换了资料（新数组）就重建。
 */
const cache = new WeakMap<object, Map<unknown, string>>();

export function itemNames<Id>(items: readonly { id: Id; name: string }[]): Map<Id, string> {
  let names = cache.get(items) as Map<Id, string> | undefined;
  if (!names) {
    names = new Map();
    for (const item of items) names.set(item.id, item.name);
    cache.set(items, names);
  }
  return names;
}
