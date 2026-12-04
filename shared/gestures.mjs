// Glasses input on the player, the app's only (root) page.
// Even Hub review rule: a double tap on the root page must open the system exit confirmation
// (bridge.shutDownPageContainer(1)); the user decides there, and cancelling leaves the app running. So a double tap
// never does anything else here, whatever the playback state.
// kind: 'tap' | 'double' | 'up' | 'down'. canControl: a track is known (Spotify can be steered).
export function playerGesture(kind, canControl) {
  if (kind === 'double') return 'exit';
  if (!canControl) return null;
  return kind === 'tap' ? 'toggle' : kind === 'up' ? 'previous' : kind === 'down' ? 'next' : null;
}
