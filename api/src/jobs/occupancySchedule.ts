export function occupancyCollectionSlot(date: Date, intervalSeconds: number) {
  const intervalMilliseconds = intervalSeconds * 1000;
  return new Date(Math.floor(date.getTime() / intervalMilliseconds) * intervalMilliseconds);
}

export function millisecondsUntilNextOccupancyCollection(date: Date, intervalSeconds: number) {
  const intervalMilliseconds = intervalSeconds * 1000;
  const remainder = date.getTime() % intervalMilliseconds;
  return remainder === 0 ? intervalMilliseconds : intervalMilliseconds - remainder;
}
