import { describe, expect, it } from 'vitest'
import {
  layoutActivities,
  minutesToY,
  normalizeCreateDrag,
  normalizeDragSpan,
  roundTripMinutes,
  yToMinutes,
} from '../layout'

describe('yToTime / timeToY round-trip', () => {
  const height = 1440 // 1px per minute for exactness

  it('round-trips every hour and minute edges', () => {
    for (const m of [0, 1, 30, 60, 540, 600, 1439]) {
      expect(roundTripMinutes(m, height)).toBe(m)
    }
  })

  it('round-trips inside a sub-range (zoomed view)', () => {
    const range = { startMin: 480, endMin: 720 }
    for (const m of [480, 540, 600, 719]) {
      expect(roundTripMinutes(m, 720, range)).toBe(m)
    }
  })

  it('clamps outside the grid', () => {
    expect(yToMinutes(-10, height)).toBe(0)
    expect(yToMinutes(height + 100, height)).toBe(1440)
    expect(minutesToY(-5, height)).toBeLessThanOrEqual(0)
  })

  it('snaps to 5 minutes during drags', () => {
    expect(yToMinutes(542, height, undefined, 5)).toBe(540)
    expect(yToMinutes(543, height, undefined, 5)).toBe(545)
  })
})

describe('normalizeDragSpan', () => {
  it('keeps a normal downward drag', () => {
    expect(normalizeDragSpan(540, 660)).toEqual({
      startMin: 540,
      endMin: 660,
      spansMidnight: false,
      durationMin: 120,
    })
  })

  it('rolls the end into the next day when dragging across midnight', () => {
    const span = normalizeDragSpan(1380, 60) // 23:00 -> 01:00 next day
    expect(span.spansMidnight).toBe(true)
    expect(span.startMin).toBe(1380)
    expect(span.endMin).toBe(1500)
    expect(span.durationMin).toBe(120)
  })

  it('treats an equal end as crossing midnight', () => {
    expect(normalizeDragSpan(600, 600).spansMidnight).toBe(true)
  })
})

describe('normalizeCreateDrag', () => {
  it('reads a downward drag as-is', () => {
    expect(normalizeCreateDrag(540, 660)).toMatchObject({
      startMin: 540,
      endMin: 660,
      spansMidnight: false,
      durationMin: 120,
    })
  })

  it('reads an upward drag as a reversed same-day span', () => {
    expect(normalizeCreateDrag(660, 540)).toMatchObject({
      startMin: 540,
      endMin: 660,
      spansMidnight: false,
      durationMin: 120,
    })
  })

  it('reads a long upward drag as crossing midnight', () => {
    expect(normalizeCreateDrag(1380, 60)).toMatchObject({
      startMin: 1380,
      endMin: 1500,
      spansMidnight: true,
      durationMin: 120,
    })
  })
})

describe('layoutActivities — overlap layout', () => {
  it('lays out the doc example A 09:00–11:00 / B 10:00–12:00 / C 10:30–11:30 in 3 columns', () => {
    const placed = layoutActivities([
      { id: 'A', startMin: 540, endMin: 660 },
      { id: 'B', startMin: 600, endMin: 720 },
      { id: 'C', startMin: 630, endMin: 690 },
    ])
    const byId = new Map(placed.map((p) => [p.id, p]))
    expect(byId.get('A')).toMatchObject({ column: 0, columnCount: 3, leftPct: 0 })
    expect(byId.get('A')?.widthPct).toBeCloseTo(100 / 3)
    expect(byId.get('B')).toMatchObject({ column: 1, columnCount: 3 })
    expect(byId.get('B')?.leftPct).toBeCloseTo(100 / 3)
    expect(byId.get('B')?.widthPct).toBeCloseTo(100 / 3)
    expect(byId.get('C')).toMatchObject({ column: 2, columnCount: 3 })
    expect(byId.get('C')?.leftPct).toBeCloseTo(200 / 3)
    expect(byId.get('C')?.widthPct).toBeCloseTo(100 / 3)
  })

  it('half-open intervals: back-to-back activities share one column at full width', () => {
    const placed = layoutActivities([
      { id: 'A', startMin: 540, endMin: 600 },
      { id: 'B', startMin: 600, endMin: 660 },
    ])
    expect(placed).toHaveLength(2)
    for (const p of placed) {
      expect(p.columnCount).toBe(1)
      expect(p.leftPct).toBe(0)
      expect(p.widthPct).toBe(100)
    }
  })

  it('right-expansion: a long activity widens where the next column is free', () => {
    const placed = layoutActivities([
      { id: 'A', startMin: 540, endMin: 720 }, // 09:00–12:00
      { id: 'B', startMin: 600, endMin: 660 }, // 10:00–11:00
      { id: 'C', startMin: 660, endMin: 720 }, // 11:00–12:00, same column as B
    ])
    const byId = new Map(placed.map((p) => [p.id, p]))
    // A is blocked by B/C in column 1, so it stays narrow.
    expect(byId.get('A')).toMatchObject({ column: 0, widthPct: 50 })
    // B and C share column 1 and nothing is to their right, so full half-width each.
    expect(byId.get('B')).toMatchObject({ column: 1, widthPct: 50 })
    expect(byId.get('C')).toMatchObject({ column: 1, widthPct: 50 })
  })

  it('a 1-minute activity gets the 30-minute minimum visual height', () => {
    const placed = layoutActivities([{ id: 'A', startMin: 600, endMin: 601 }])
    expect(placed[0]).toMatchObject({ visualStartMin: 600, visualEndMin: 630 })
  })

  it('a 1-minute activity still packs around its neighbours (visual end in overlap check)', () => {
    const placed = layoutActivities([
      { id: 'A', startMin: 600, endMin: 601 },
      { id: 'B', startMin: 615, endMin: 660 }, // inside A's visual span
    ])
    const byId = new Map(placed.map((p) => [p.id, p]))
    expect(byId.get('A')?.columnCount).toBe(2)
    expect(byId.get('B')?.column).toBe(1)
  })

  it('an activity ending at midnight renders to 24:00', () => {
    const placed = layoutActivities([{ id: 'A', startMin: 1380, endMin: 1440 }])
    expect(placed[0]).toMatchObject({ visualStartMin: 1380, visualEndMin: 1440 })
  })

  it('an activity spanning midnight is clamped visually to 24:00', () => {
    const placed = layoutActivities([{ id: 'A', startMin: 1380, endMin: 1500 }])
    expect(placed[0]).toMatchObject({ visualStartMin: 1380, visualEndMin: 1440 })
  })

  it('non-overlapping activities each get full width', () => {
    const placed = layoutActivities([
      { id: 'A', startMin: 60, endMin: 120 },
      { id: 'B', startMin: 600, endMin: 660 },
    ])
    for (const p of placed) expect(p.widthPct).toBe(100)
  })

  it('handles an empty day', () => {
    expect(layoutActivities([])).toEqual([])
  })
})
