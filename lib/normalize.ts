export function toBool(value: unknown): boolean {
  return value === true || value === 't' || value === 'true' || value === 1 || value === '1'
}

export function toInt(value: unknown): number {
  if (value === null || value === undefined) return 0
  return Number(value)
}
