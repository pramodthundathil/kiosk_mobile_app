import React from 'react';
import { View } from 'react-native';

/**
 * Lays out cards as explicit rows of `columns` items.
 *
 * Why not flexWrap: on Android panels with a fractional scale (e.g. 1280dp → 1.33x),
 * Yoga snaps every card edge to the physical pixel grid, so a row that is
 * mathematically exact can overflow by a fraction of a pixel and the last card
 * wraps onto a new line. Explicit rows can never wrap, so alignment is pixel-perfect
 * on every kiosk panel. The last row stays left-aligned to the grid.
 */
export function renderGridRows(
  items: React.ReactNode[],
  columns: number,
  gap: number,
  keyPrefix = 'row'
): React.ReactNode[] {
  const cols = Math.max(1, Math.floor(columns));
  const rows: React.ReactNode[] = [];
  for (let i = 0; i < items.length; i += cols) {
    rows.push(
      <View
        key={`${keyPrefix}-${i}`}
        style={{ flexDirection: 'row', flexWrap: 'nowrap', gap, alignSelf: 'stretch' }}
      >
        {items.slice(i, i + cols)}
      </View>
    );
  }
  return rows;
}
