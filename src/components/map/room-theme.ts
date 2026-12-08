/** Shared colour accents per room so the map, overlays, and signs stay in sync. */
export const roomAccents: Record<string, string> = {
  'planning-studio': '#f59e0b',
  shipyard: '#10b981',
  'systems-bay': '#3b82f6',
  commons: '#ec4899',
  'signal-room': '#8b5cf6',
}

export function roomAccent(roomId: string): string {
  return roomAccents[roomId] ?? '#0ea5e9'
}
