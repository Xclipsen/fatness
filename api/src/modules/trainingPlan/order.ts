export function isExactIdOrder(currentIds: string[], requestedIds: string[]) {
  if (currentIds.length !== requestedIds.length || new Set(requestedIds).size !== requestedIds.length) return false;
  const current = new Set(currentIds);
  return requestedIds.every((id) => current.has(id));
}
