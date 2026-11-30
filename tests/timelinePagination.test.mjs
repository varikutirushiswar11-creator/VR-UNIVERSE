import assert from 'node:assert/strict'
import test from 'node:test'
import { sliceTimelineGroupsByItemLimit } from '../src/services/timelinePagination.js'

test('Timeline Lazy Batching: limits initial render strictly to 5 items across date groups', () => {
  const groups = [
    { dateKey: '2026-10-15', items: [{ id: '1' }, { id: '2' }] },
    { dateKey: '2026-10-14', items: [{ id: '3' }, { id: '4' }, { id: '5' }, { id: '6' }, { id: '7' }] },
    { dateKey: '2026-10-13', items: [{ id: '8' }, { id: '9' }] }
  ]

  const page1 = sliceTimelineGroupsByItemLimit(groups, 5)
  assert.equal(page1.totalItems, 9)
  assert.equal(page1.renderedItems, 5)
  assert.equal(page1.hasMore, true)
  assert.equal(page1.visibleGroups.length, 2)
  assert.equal(page1.visibleGroups[0].items.length, 2)
  assert.equal(page1.visibleGroups[1].items.length, 3)

  const page2 = sliceTimelineGroupsByItemLimit(groups, 10)
  assert.equal(page2.renderedItems, 9)
  assert.equal(page2.hasMore, false)
  assert.equal(page2.visibleGroups.length, 3)
})

test('Timeline Lazy Batching: handles empty groups cleanly', () => {
  const res = sliceTimelineGroupsByItemLimit([], 5)
  assert.deepEqual(res, { visibleGroups: [], totalItems: 0, renderedItems: 0, hasMore: false })
})
