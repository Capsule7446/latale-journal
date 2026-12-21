/** 页面上的条数、点数：中文千分位（`1,234,567`）。不依赖 React，资料模型和页面共用。 */
export const formatCount = (value: number) => value.toLocaleString("zh-CN");
