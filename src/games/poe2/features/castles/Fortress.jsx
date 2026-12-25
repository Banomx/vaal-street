import maraketh from "./castle-maraketh-hd.webp";
import ezomyte from "./castle-ezomyte-hd.webp";
import karui from "./castle-karui-hd.webp";
import marakethSmall from "./castle-maraketh-small.webp";
import ezomyteSmall from "./castle-ezomyte-small.webp";
import karuiSmall from "./castle-karui-small.webp";

// Both sizes use the original screenshot coordinates for their outlines.
// Doubling the texture resolution must not move the feet of the buildings.
const artwork = {
  Maraketh: {
    src: maraketh, mini: marakethSmall, width: 240, height: 335, transform: "scale(.34) translate(-124 -248)", fire: [55, 105],
    outline: `M32 81L37 70L43 68L45 52L48 69L56 73L58 87L71 88L87 77L101 80
      L101 56L107 44L111 41L112 26L116 39L130 32L136 26L138 12L141 26
      Q159 25 167 55L160 56L168 60L175 96L183 103L188 91L196 86L198 78
      L201 86Q214 92 215 107L216 115L211 119L216 124L215 183L225 203
      L219 222L196 227L190 238L199 268L171 276L138 287L121 274L99 282
      L63 271L51 251L38 208L41 182L36 164L40 134L39 108Z`,
  },
  Ezomyte: {
    src: ezomyte, mini: ezomyteSmall, width: 252, height: 379, transform: "scale(.35) translate(-140 -273)", fire: [150, 154],
    outline: `M44 161L52 145L61 141L54 113L64 88L79 80L90 66L102 70
      L113 48L123 41L126 47L140 36L161 51L174 50L184 62L193 60L205 73
      L214 115L222 145L232 153L233 170L228 177L235 201L232 231L222 244
      L236 288L211 302L180 258L167 270L138 265L125 279L95 276L77 258
      L67 210L62 189L49 179Z`,
  },
  Karui: {
    src: karui, mini: karuiSmall, width: 268, height: 380, transform: "scale(.3) translate(-139 -293)", fire: [171, 220],
    outline: `M21 164L26 151L31 148L27 121L40 126L54 116L52 93L65 105
      L62 92L90 62L88 42L94 43L97 49L136 34L133 21L139 21L153 66
      L164 69L166 62L173 81L181 101L207 139L212 149L219 151L219 156
      L213 156L222 184L224 211L238 203L237 186L242 190L244 209L258 239
      L245 271L250 287L237 309L215 315L211 324L190 316L163 326L120 327
      L105 333L80 328L89 295L53 271L44 285L32 270L27 235L30 203L23 180Z`,
  },
};

function CastleSymbol({ name, art, small = false }) {
  // Keep the same outline, bounds and gate position at both resolutions.
  return <g id={(small ? "ca-mini-" : "ca-citadel-") + name} transform={art.transform} strokeLinejoin="round">
    <path d={art.outline} fill="#150e09" stroke="#130d09" strokeWidth="3" vectorEffect="non-scaling-stroke" />
    <path d={art.outline} fill="none" stroke="currentColor" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
    <image href={small ? art.mini : art.src} width={art.width} height={art.height}
      preserveAspectRatio="none" clipPath={"url(#ca-outline-" + name + ")"} />
    <circle cx={art.fire[0]} cy={art.fire[1]} r="30" fill="url(#ca-light)" />
  </g>;
}

export function FortressDefs() {
  return <defs>
    <radialGradient id="ca-shadow"><stop stopColor="#0d0804" /><stop offset="1" stopColor="#0d0804" stopOpacity="0" /></radialGradient>
    <radialGradient id="ca-light"><stop stopColor="#fff9dc" /><stop offset=".25" stopColor="#ffba52" stopOpacity=".72" /><stop offset="1" stopColor="#f6651f" stopOpacity="0" /></radialGradient>
    <path id="ca-pennant" d="M0 0C12-6 19 5 35-2L27 6L34 14C19 20 9 10 0 16Z" stroke="#24170d" strokeWidth="2" fill="currentColor" />
    {Object.entries(artwork).map(([name, art]) => <g key={name}>
      <clipPath id={"ca-outline-" + name}><path d={art.outline} /></clipPath>
      <CastleSymbol name={name} art={art} />
      <CastleSymbol name={name} art={art} small />
    </g>)}
  </defs>;
}

export function Fortress({ faction, raised = false, small = false }) {
  return <g className={"ca-" + faction}>
    <ellipse rx="55" ry="19" cx="4" cy="3" fill="url(#ca-shadow)" />
    <path d="M15-38V-87" stroke="#1b1005" strokeWidth="4" />
    <path d="M15-38V-87" stroke="#ffe5a1" strokeWidth="2" />
    <g transform="translate(15 -85)"><use href="#ca-pennant" className={raised ? "ca-wave" : undefined} /></g>
    {Object.hasOwn(artwork, faction) ? <use href={(small ? "#ca-mini-" : "#ca-citadel-") + faction} /> :
      <path d="M-21-46H21V-9L0 6L-21-9Z" fill="#241810" stroke="currentColor" strokeWidth="4" />}
  </g>;
}
