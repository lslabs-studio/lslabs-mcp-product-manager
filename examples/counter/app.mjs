// The application has no HTTP endpoint or MCP dependency.
export function cartonsFor(units,packSize) {
  if(units<0||packSize<1) throw new RangeError('Invalid order size');
  return {cartons:Math.ceil(units/packSize),looseUnits:units%packSize};
}
