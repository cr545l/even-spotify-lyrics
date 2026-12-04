// Text fitting for the G2 firmware font, taken from eveng2-hecaton (shared/display.mjs).
// The font is proportional and undocumented; count wide (CJK) glyphs as two narrow ones and wrap conservatively.
const LINE_UNITS = 64; // Measured in the simulator: about 73 units fit in 576px.
const units = char => char.codePointAt(0) >= 0x1100 ? 2 : 1;
export function textUnits(text) { return [...text].reduce((sum, char) => sum + units(char), 0); }
export function wrapLines(text, limit = LINE_UNITS) {
  const lines = [];
  for (const paragraph of text.split('\n')) {
    let line = '', width = 0;
    for (const char of paragraph) {
      if (width + units(char) > limit) {
        const space = line.lastIndexOf(' ');
        const keep = space > line.length / 2 ? line.slice(0, space) : line;
        lines.push(keep); line = line.slice(keep.length).trimStart(); width = textUnits(line);
      }
      line += char; width += units(char);
    }
    lines.push(line);
  }
  return lines;
}
function clip(lines, count) {
  if (lines.length <= count) return lines;
  const kept = lines.slice(0, count); kept[count - 1] = `${[...kept[count - 1]].slice(0, -1).join('')}…`;
  return kept;
}
// One line cut to `units` wide units, ending in … when it had to be cut.
export function fitLine(text, units = LINE_UNITS) { return clip(wrapLines(text, units), 1)[0]; }
// Up to `count` wrapped lines, the last ending in … when text was cut.
export function fitLines(text, units = LINE_UNITS, count = 2) { return clip(wrapLines(text, units), count).join('\n'); }
