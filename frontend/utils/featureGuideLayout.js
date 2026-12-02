const clamp = (value, low, high) => Math.max(low, Math.min(high, value));

export function featureGuideLayout({ width, height, target, cardHeight = 230 }) {
  if (![width, height, target?.x, target?.y, target?.width, target?.height].every(Number.isFinite)) return null;
  if (width < 120 || height < 160 || target.width <= 0 || target.height <= 0) return null;
  // A scrolled-out or hidden button must never produce a floating tutorial.
  if (target.x < -1 || target.y < -1 || target.x + target.width > width + 1 || target.y + target.height > height + 1) return null;
  const margin = 16, gap = 18;
  const above = Math.max(0, target.y - gap - margin);
  const below = Math.max(0, height - (target.y + target.height) - gap - margin);
  const placeBelow = below >= cardHeight || below >= above;
  const maxHeight = placeBelow ? below : above;
  if (maxHeight < 80) return null;
  const cardWidth = Math.min(340, width - margin * 2);
  const actualHeight = Math.min(cardHeight, maxHeight);
  return {
    cardLeft: clamp(target.x + target.width / 2 - cardWidth / 2, margin, width - margin - cardWidth),
    cardTop: placeBelow ? target.y + target.height + gap : target.y - gap - actualHeight,
    cardWidth, maxHeight,
    hole: { x: Math.max(0, target.x - 6), y: Math.max(0, target.y - 6),
      width: Math.min(width, target.x + target.width + 6) - Math.max(0, target.x - 6),
      height: Math.min(height, target.y + target.height + 6) - Math.max(0, target.y - 6) },
  };
}
