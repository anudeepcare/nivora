/** Fixed quantities, one USD holding moves, other assets and borrowing stay flat. */
export function holdingImpact(
  value: number,
  invested: number,
  net: number,
  move: number,
) {
  if (
    ![value, invested, net, move].every(Number.isFinite) ||
    value <= 0 ||
    invested <= 0 ||
    value > invested + 0.0001 ||
    Math.abs(move) > 50
  )
    return null;
  const delta = value * (move / 100);
  const nextNet = net + delta;
  const nextWeight = ((value + delta) / (invested + delta)) * 100;
  if (![nextNet, nextWeight].every(Number.isFinite)) return null;
  return { delta, nextNet, nextWeight };
}
