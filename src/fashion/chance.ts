/**
 * 装扮概率的显示口径（评审记录第二十七节第 8 条、J#64）：概率＝本款权重 ÷ 同池权重和，
 * 保留两位有效数字，10% 以上取整数。例：1/2084 → 0.048%，2/726 → 0.28%，1/143 → 0.70%，50/143 → 35%。
 * 全程整数运算，不经过浮点数。
 */
export function formatShare(numerator: number, denominator: number): string {
  const top = BigInt(numerator) * 100n;
  const bottom = BigInt(denominator);
  if (top <= 0n || bottom <= 0n) return "0%";
  // 找最小的小数位 k，使放大后的值不小于 10（即至少两位有效数字）。
  let decimals = 0;
  let scale = 1n;
  while (top * scale < 10n * bottom) {
    decimals++;
    scale *= 10n;
  }
  let scaled = (top * scale * 2n + bottom) / (2n * bottom);
  // 进位到整百（9.96 → 100）：写成 10，少一位小数。
  if (decimals > 0 && scaled >= 100n) {
    scaled /= 10n;
    decimals--;
  }
  if (decimals === 0) return `${scaled}%`;
  const digits = scaled.toString().padStart(decimals + 1, "0");
  return `${digits.slice(0, digits.length - decimals)}.${digits.slice(digits.length - decimals)}%`;
}

export type Share = { numerator: number; denominator: number };

/** 两个占比比大小（交叉相乘，不除）：a 小于 b 返回负数。 */
export const compareShare = (a: Share, b: Share) =>
  Number(BigInt(a.numerator) * BigInt(b.denominator) - BigInt(b.numerator) * BigInt(a.denominator));
