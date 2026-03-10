export function findNewRooms(currentRows, previousRows = []) {
  const previousIds = new Set(
    previousRows
      .map((row) => String(row?.id ?? row?.propertyid ?? "").trim().toUpperCase())
      .filter(Boolean)
  );

  return currentRows.filter((row) => !previousIds.has(row.id));
}
