// Segment order is top, upper right, lower right, bottom, lower left,
// upper left, and middle.
export const SEGMENT_PATTERNS = {
  "1111110": "0",
  "0110000": "1",
  "1101101": "2",
  "1111001": "3",
  "0110011": "4",
  "1011011": "5",
  "1011111": "6",
  "1110000": "7",
  "1111111": "8",
  "1111011": "9",
};

const SAMPLE_COUNT = 9;
const MIN_STROKE_CONTRAST = 9;
const PATH_VARIANTS = [-1, 0, 1];

function sampleLuminance({ luminances, width, height }, x, y) {
  const col = Math.round(x);
  const row = Math.round(y);
  return col >= 0 && col < width && row >= 0 && row < height ? luminances[row * width + col] : NaN;
}

function strokeState(image, { x, y, length, offset, flank, horizontal }) {
  const polarity = image.darkIsForeground ? 1 : -1;
  const dx = horizontal ? 0 : flank;
  const dy = horizontal ? flank : 0;
  let bestSupport = 0;
  let bestMiddleSupport = 0;
  let completePathFound = false;

  for (const shift of PATH_VARIANTS) {
    for (const tilt of PATH_VARIANTS) {
      for (const bend of PATH_VARIANTS) {
        let support = 0;
        let middleSupport = 0;
        let sampled = 0;

        for (let index = 0; index < SAMPLE_COUNT; index++) {
          const t = 2 * index / (SAMPLE_COUNT - 1) - 1;
          const along = t * length / 2;
          const across = offset * (shift + tilt * t + bend * (1 - t * t));
          const px = x + (horizontal ? along : across);
          const py = y + (horizontal ? across : along);
          const center = sampleLuminance(image, px, py);
          const left = sampleLuminance(image, px - dx, py - dy);
          const right = sampleLuminance(image, px + dx, py + dy);
          const contrast = Math.min(polarity * (left - center), polarity * (right - center));
          if (Number.isFinite(contrast)) {
            sampled++;
            if (contrast >= MIN_STROKE_CONTRAST) {
              support++;
              if (Math.abs(t) <= 0.5) middleSupport++;
            }
          }
        }

        completePathFound ||= sampled === SAMPLE_COUNT;
        bestSupport = Math.max(bestSupport, support);
        bestMiddleSupport = Math.max(bestMiddleSupport, middleSupport);
      }
    }
  }

  // Accept gaps in a stroke, but leave borderline segments for the OCR
  // fallback rather than guessing whether the segment is on or off.
  if (bestSupport >= 7) return "1";
  // A nearby segment can touch one end of a path without crossing its
  // middle, such as the angled right stroke at the foot of an LCD "7".
  if (completePathFound && (bestSupport <= 2 || (bestSupport === 3 && bestMiddleSupport <= 1))) return "0";
  return null;
}

function recognizeMeterDigit(image, box) {
  const width = box.x1 - box.x0;
  const height = box.y1 - box.y0;
  if (width < 5 || height < 18) return null;

  const horizontal = (y) => strokeState(image, {
    x: box.x0 + width * 0.5,
    y: box.y0 + height * y,
    length: width * 0.52,
    offset: Math.max(1, height * 0.045),
    flank: Math.max(2, height * 0.115),
    horizontal: true,
  });
  const vertical = (x, y, narrow = false) => strokeState(image, {
    x: box.x0 + width * x,
    y: box.y0 + height * y,
    length: height * 0.24,
    offset: Math.max(1, width * (narrow ? 0.23 : 0.09)),
    flank: Math.max(2, width * (narrow ? 0.75 : 0.23)),
    horizontal: false,
  });

  if (width / height < 0.35) {
    return vertical(0.5, 0.27, true) === "1" && vertical(0.5, 0.73, true) === "1" ? "1" : null;
  }

  const states = [
    horizontal(0.08),
    vertical(0.89, 0.27),
    vertical(0.89, 0.73),
    horizontal(0.92),
    vertical(0.11, 0.73),
    vertical(0.11, 0.27),
    horizontal(0.5),
  ];
  return states.includes(null) ? null : SEGMENT_PATTERNS[states.join("")] ?? null;
}

function median(values) {
  values.sort((a, b) => a - b);
  return values[Math.floor(values.length / 2)];
}

// A faint or broken digit can fall out of component selection even
// when its strokes are visible in the original crop. Look for one empty
// slot only when the surrounding full-width digits establish the pitch.
function findMissingDigitBox(boxes) {
  const isFullWidth = (box) => box.x1 - box.x0 >= (box.y1 - box.y0) * 0.35;
  const center = (box) => (box.x0 + box.x1) / 2;
  const fullWidth = boxes.filter(isFullWidth);
  if (fullWidth.length < 4 || boxes.length >= 6) return null;

  const width = median(fullWidth.map((box) => box.x1 - box.x0));
  const gaps = boxes.slice(1).flatMap((right, index) => {
    const left = boxes[index];
    return isFullWidth(left) && isFullWidth(right)
      ? [{ left, right, distance: center(right) - center(left) }]
      : [];
  });
  const typicalGaps = gaps.filter(({ distance }) => distance >= width * 0.9 && distance <= width * 1.55);
  if (typicalGaps.length < 2) return null;

  const pitch = median(typicalGaps.map(({ distance }) => distance));
  const missing = gaps.filter(({ distance }) => distance >= pitch * 1.8 && distance <= pitch * 2.2);
  if (missing.length !== 1) return null;

  const { left, right } = missing[0];
  const midpoint = (center(left) + center(right)) / 2;
  return {
    x0: midpoint - width / 2,
    x1: midpoint + width / 2,
    y0: median(fullWidth.map((box) => box.y0)),
    y1: median(fullWidth.map((box) => box.y1)),
  };
}

export function recognizeMeterStrokes(image, boxes) {
  const missing = findMissingDigitBox(boxes);
  const row = missing ? [...boxes, missing].sort((a, b) => a.x0 - b.x0) : boxes;
  const digits = row.map((box) => recognizeMeterDigit(image, box));
  return digits.includes(null) ? null : digits.join("");
}
