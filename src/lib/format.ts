/** 12500 -> "12.500" */
export const formatCount = (value: number) => String(value).replace(/\B(?=(\d{3})+$)/g, ".");

/** "12.500" ili "12 500" -> 12500, a sve što nije ceo broj -> null */
export function parseCount(text: string): number | null {
  const digits = text.trim();
  return /^(\d{1,9}|\d{1,3}([. ]\d{3}){1,2})$/.test(digits) ? Number(digits.replace(/[. ]/g, "")) : null;
}
