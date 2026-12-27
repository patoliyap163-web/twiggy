const palettes = [
  "from-[#ffdfc8] via-[#f6a66f] to-[#ee7048]",
  "from-[#f9e9bd] via-[#ecbd6d] to-[#d7783f]",
  "from-[#ddedce] via-[#9fbd83] to-[#65885d]",
  "from-[#f5d6d1] via-[#e69a81] to-[#bc5e4d]",
];

function paletteFor(value = "") {
  return value.split("").reduce((sum, character) => sum + character.charCodeAt(0), 0) % palettes.length;
}

export function FoodArtwork({ name = "Twiggy Kitchen", compact = false }) {
  const paletteIndex = paletteFor(name);
  const palette = palettes[paletteIndex];
  return (
    <div
      aria-label={`${name} image placeholder`}
      className={`food-art food-art-theme-${paletteIndex} relative overflow-hidden bg-gradient-to-br ${palette} ${compact ? "food-art-compact" : ""}`}
      role="img"
    >
      <span className="food-art-glow" />
      <svg aria-hidden="true" className="food-art-meal" viewBox="0 0 180 145">
        <ellipse className="food-art-plate-shadow" cx="90" cy="119" rx="45" ry="8" />
        <circle className="food-art-svg-plate" cx="90" cy="69" r="56" />
        <circle className="food-art-rim" cx="90" cy="69" r="45" />
        <circle className="food-art-rice" cx="90" cy="69" r="36" />
        <path className="food-art-main" d="M55 76c2-15 13-27 28-29 17-2 34 10 39 27 4 14-7 29-20 32-19 5-43-9-47-30Z" />
        <path className="food-art-sauce" d="M65 70c7-8 17-13 29-12 11 1 19 7 24 16-9 8-20 12-32 10-9-1-16-6-21-14Z" />
        <circle className="food-art-garnish" cx="73" cy="64" r="5" />
        <circle className="food-art-garnish" cx="105" cy="75" r="4" />
        <circle className="food-art-garnish" cx="87" cy="88" r="3.5" />
        <path className="food-art-leaf" d="M98 49c5-12 17-14 23-11-2 10-10 18-21 18" />
        <path className="food-art-leaf-vein" d="M101 53l15-12" />
        <path className="food-art-leaf" d="M62 88c-10-2-15-9-15-15 9 0 16 5 19 14" />
        <path className="food-art-leaf-vein" d="M63 85l-11-9" />
        <circle className="food-art-pepper" cx="112" cy="94" r="2" />
        <circle className="food-art-pepper" cx="68" cy="51" r="2" />
        <circle className="food-art-pepper" cx="96" cy="58" r="1.7" />
      </svg>
      <span aria-hidden="true" className="food-art-spark food-art-spark-one">✦</span>
      <span aria-hidden="true" className="food-art-spark food-art-spark-two">✦</span>
    </div>
  );
}
