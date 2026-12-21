/**
 * 页面上的条数、点数、Ely：中文千分位（`1,234,567`）。不依赖 React，资料模型和页面共用。
 * 资料里超出安全整数的数值以十进制字符串给出，按原样逐位加逗号，不转成数字。
 */
export const formatCount = (value: number | string) =>
  typeof value === "number" ? value.toLocaleString("zh-CN") : value.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
