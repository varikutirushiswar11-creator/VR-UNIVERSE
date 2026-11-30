/**
 * Pure helper for finite item-count pagination across grouped timeline dates.
 * Ensures at most `maxItems` total media tiles are rendered initially (e.g. 5),
 * regardless of how many items belong to a single day.
 */
export function sliceTimelineGroupsByItemLimit(groups, maxItems = 5) {
  if (!Array.isArray(groups) || groups.length === 0) {
    return { visibleGroups: [], totalItems: 0, renderedItems: 0, hasMore: false }
  }

  const limit = Math.max(1, Number(maxItems) || 5)
  let totalItems = 0
  for (const g of groups) {
    totalItems += Array.isArray(g?.items) ? g.items.length : 0
  }

  const visibleGroups = []
  let remaining = limit
  let renderedItems = 0

  for (const group of groups) {
    const items = Array.isArray(group?.items) ? group.items : []
    if (items.length === 0) continue
    if (remaining <= 0) break

    if (items.length <= remaining) {
      visibleGroups.push(group)
      remaining -= items.length
      renderedItems += items.length
    } else {
      visibleGroups.push({
        ...group,
        items: items.slice(0, remaining)
      })
      renderedItems += remaining
      remaining = 0
      break
    }
  }

  return {
    visibleGroups,
    totalItems,
    renderedItems,
    hasMore: renderedItems < totalItems
  }
}
