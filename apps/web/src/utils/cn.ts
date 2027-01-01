/**
 * 条件付き Tailwind CSS クラスを安全に結合するユーティリティ
 */
export function cn(...classes: readonly (string | false | null | undefined)[]): string {
  return classes.filter((value): value is string => typeof value === 'string' && value.length > 0).join(' ');
}
