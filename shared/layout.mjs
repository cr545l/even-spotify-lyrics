// The glasses page: title, progress, then previous/current/next lyric lines with the current one framed and bright,
// and a one-line hint at the bottom. Elapsed time, bar and total time are separate fixed containers: in the
// proportional font a time such as 1:11 is narrower than 1:08, which would shift everything after it on a single line.
// The layout comes from eveng2-hecaton's music detail screen (shared/layout.mjs).
export const W = 576, H = 288;
// Even Hub SDK page limits (SDK README "Rules"): at most 8 text containers and 12 containers in all, and exactly one
// container with isEventCapture. A ninth text container makes page creation fail on the glasses and in the simulator.
export const TEXT_LIMIT = 8, CONTAINER_LIMIT = 12;
const box = (id, name, x, y, width, height, style = {}) => ({ id, name, x, y, width, height, border: 0, borderColor: 0, radius: 0, padding: 6, color: 4, ...style });
// Input goes to the single-line bottom container. Its inner height exceeds one ~27px line and its text never wraps, so it
// does not overflow: an overflowing container shows a scrollbar and keeps swipes for itself.
const SHAPE = [
  box(1, 'player-title', 8, 2, W - 16, 44),
  box(2, 'player-elapsed', 8, 44, 80, 44, { color: 3 }),
  box(3, 'player-bar', 88, 44, W - 176, 44, { color: 3 }),
  box(4, 'player-total', W - 88, 44, 80, 44, { color: 3 }),
  box(5, 'player-prev', 8, 86, W - 16, 44, { color: 2 }),
  box(6, 'player-current', 8, 128, W - 16, 70, { border: 1, borderColor: 8, radius: 8 }),
  box(7, 'player-next', 8, 196, W - 16, 44, { color: 2 }),
  box(8, 'player-hint', 8, 240, W - 16, 48, { color: 2, capture: true }),
];
const FIELDS = ['title', 'elapsed', 'bar', 'total', 'prev', 'current', 'next', 'hint'];
// Wide units that fit a full-width line (~8.5px per unit, conservatively).
export const PLAYER_UNITS = Math.floor((W - 16 - 2 * 7) / 8.5);
// screen: { title, elapsed, bar, total, prev, current, next, hint } (player.mjs playerScreen). Empty text is sent as a
// space, which is how a container is blanked.
export function playerLayout(screen) {
  return SHAPE.map((container, i) => ({ ...container, content: screen[FIELDS[i]] || ' ' }));
}
