/** Shared colour accents per room so the map, overlays, and signs stay in sync. */
export const roomAccents: Record<string, string> = {
  'planning-studio': '#ffcf7a',
  shipyard: '#8ef2c0',
  'systems-bay': '#6fd4ff',
  commons: '#ffb0d4',
  'signal-room': '#c39bff',
}

export function roomAccent(roomId: string): string {
  return roomAccents[roomId] ?? '#95d8ff'
}
