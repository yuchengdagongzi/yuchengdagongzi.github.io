export function radarPoint(
  index: number, total: number, value: number, centerX: number, centerY: number, radius: number,
): [number, number] {
  const angle = -Math.PI / 2 + (index * 2 * Math.PI) / total;
  const length = Math.max(0, value) / 100 * radius;
  return [centerX + length * Math.cos(angle), centerY + length * Math.sin(angle)];
}
