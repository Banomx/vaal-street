import { showArbiters } from "./terrain.js";
import AtlasImage from "./AtlasImage.jsx";
import fortressSmall from "./precursor-fortress-small.webp";
import fortress from "./precursor-fortress.webp";
import fortressHD from "./precursor-fortress-hd.webp";

export default function PrecursorFortress({ position, pixel, zoom, physicalScale, onLocate }) {
  const scale = Math.min(pixel, .97);
  const compact = pixel > .68;
  const width = 216 * physicalScale;
  return <g className="ca-landmark" transform={"translate(" + position.x + " " + position.y + ")"}
    onClick={onLocate} role="img" aria-label="Precursor Fortress. Origin Tower in the inner courtyard, Burning Monolith in the inner wall.">
    <title>Precursor Fortress · Origin Tower and Burning Monolith</title>
    {/* All sizes share a ground anchor 108 units from the left and 78 from the top. */}
    <AtlasImage src={width <= 384 ? fortressSmall : fortress} detail={width > 960 && fortressHD}
      x="-108" y="-78" width="216" height="144" />
    <g pointerEvents="none">
      {showArbiters(zoom, pixel) && <>
        <path d="M-10-54H-28L-30-52H-56M6-4H22L64 31V37"
          stroke="#f6ce8c" fill="none" strokeWidth={pixel} />
        <g transform={"translate(-56 -52) scale(" + scale + ")"}>
          {!compact && <text y="-23" className="ca-landmark-caption">Origin Tower</text>}
          <text x={compact ? 18 : 0} y="-7" className="ca-landmark-title">Arbiter of Divinity</text>
        </g>
        <g transform={"translate(64 37) scale(" + scale + ")"}>
          {!compact && <text y="15" className="ca-landmark-caption">Burning Monolith</text>}
          <text y={compact ? 16 : 31} className="ca-landmark-title">Arbiter of Ash</text>
        </g>
      </>}
      {pixel <= 2 && <text className="ca-landmark-title" transform={"translate(0 86) scale(" + Math.min(1.2, pixel) + ")"}>Precursor Fortress</text>}
    </g>
  </g>;
}
