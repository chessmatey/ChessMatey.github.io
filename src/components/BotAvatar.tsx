import { HAIR, SKIN, type AvatarSpec } from '../lib/bots/roster'

/** Cartoon face drawn from an AvatarSpec: original artwork, built from simple shapes. */
export function BotAvatar({ spec, size = 64, className = '', title }: { spec: AvatarSpec; size?: number; className?: string; title?: string }) {
  const skin = SKIN[spec.skin] ?? SKIN[1]
  const hair = HAIR[spec.hair] ?? HAIR[0]
  const dark = '#1f1a17'
  return (
    <svg
      viewBox="0 0 100 100"
      width={size}
      height={size}
      className={`block shrink-0 overflow-hidden rounded-xl ${className}`}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      <rect width="100" height="100" fill={spec.bg} />
      {spec.robot ? <Robot shirt={spec.shirt} /> : <Person spec={spec} skin={skin} hair={hair} dark={dark} />}
    </svg>
  )
}

function Robot({ shirt }: { shirt: string }) {
  return (
    <g>
      <path d="M14 100 Q18 76 50 74 Q82 76 86 100 Z" fill={shirt} />
      <rect x="44" y="64" width="12" height="12" fill="#6b7a8c" />
      <line x1="50" y1="14" x2="50" y2="26" stroke="#51606f" strokeWidth="3" strokeLinecap="round" />
      <circle cx="50" cy="12" r="4.5" fill="#e5533d" />
      <rect x="26" y="26" width="48" height="42" rx="10" fill="#c9d3de" stroke="#51606f" strokeWidth="3" />
      <rect x="34" y="38" width="12" height="10" rx="2" fill="#1f2a36" />
      <rect x="54" y="38" width="12" height="10" rx="2" fill="#1f2a36" />
      <rect x="37" y="41" width="6" height="4" fill="#81b64c" />
      <rect x="57" y="41" width="6" height="4" fill="#81b64c" />
      <path d="M36 58 H64" stroke="#51606f" strokeWidth="3" strokeLinecap="round" strokeDasharray="4 3" />
      <rect x="20" y="40" width="6" height="14" rx="2" fill="#8d9bab" />
      <rect x="74" y="40" width="6" height="14" rx="2" fill="#8d9bab" />
    </g>
  )
}

function Person({ spec, skin, hair, dark }: { spec: AvatarSpec; skin: string; hair: string; dark: string }) {
  const { style, glasses, beard, extra } = spec
  const crazed = !!spec.crazed
  const mouth = crazed ? -1 : spec.mouth
  return (
    <g>
      {/* hair behind the head */}
      {style === 3 && <path d="M26 48 Q22 18 50 18 Q78 18 74 48 L77 82 Q50 90 23 82 Z" fill={hair} />}
      {style === 7 && (<><circle cx="23" cy="54" r="9" fill={hair} /><circle cx="77" cy="54" r="9" fill={hair} /></>)}
      {/* wild hair standing out behind the head */}
      {crazed && <path d="M27 54 L9 47 L25 43 L6 31 L26 35 L14 17 L32 29 L28 11 L41 26 L50 7 L59 26 L72 11 L68 29 L86 17 L74 35 L94 31 L75 43 L91 47 L73 54 Z" fill={hair} />}
      {/* shoulders and neck */}
      <path d="M10 100 Q14 74 50 72 Q86 74 90 100 Z" fill={spec.shirt} />
      <rect x="43" y="62" width="14" height="14" fill={skin} />
      <path d="M43 70 Q50 76 57 70 L57 76 L43 76 Z" fill="#000" opacity="0.12" />
      {/* ears and head */}
      <circle cx="29.5" cy="50" r="4.5" fill={skin} />
      <circle cx="70.5" cy="50" r="4.5" fill={skin} />
      <ellipse cx="50" cy="48" rx="21" ry="24" fill={skin} />
      {/* hair in front */}
      {style === 1 && <path d="M29 44 Q28 21 50 21 Q72 21 71 44 Q64 33 50 33 Q36 33 29 44 Z" fill={hair} />}
      {style === 2 && <path d="M28 46 Q25 19 52 20 Q75 21 72 46 Q66 31 56 30 Q42 35 28 46 Z" fill={hair} />}
      {style === 3 && <path d="M29 42 Q38 24 50 26 Q62 24 71 42 Q60 33 50 35 Q40 33 29 42 Z" fill={hair} />}
      {style === 4 && (
        <g fill={hair}>
          <circle cx="31" cy="35" r="9" /><circle cx="42" cy="26" r="10" /><circle cx="55" cy="25" r="10" />
          <circle cx="67" cy="33" r="10" /><circle cx="73" cy="45" r="6" /><circle cx="27" cy="45" r="6" />
        </g>
      )}
      {style === 5 && (<><path d="M29 44 Q28 21 50 21 Q72 21 71 44 Q64 33 50 33 Q36 33 29 44 Z" fill={hair} /><circle cx="50" cy="16" r="8" fill={hair} /></>)}
      {style === 6 && (<><path d="M30 40 Q30 28 50 27 Q70 28 70 40 Q62 34 50 34 Q38 34 30 40 Z" fill={hair} opacity="0.55" /><path d="M43 30 Q50 2 57 30 Z" fill={hair} /></>)}
      {style === 7 && <path d="M29 42 Q38 24 50 26 Q62 24 71 42 Q60 33 50 35 Q40 33 29 42 Z" fill={hair} />}
      {/* face */}
      {!crazed && (
        <>
          <path d="M36 40 Q42 37 47 40 M53 40 Q58 37 64 40" stroke={style === 0 ? dark : hair} strokeWidth="2.4" fill="none" strokeLinecap="round" />
          <g fill={dark}>
            <ellipse cx="42" cy="48" rx="2.6" ry={mouth === 4 ? 3.4 : 2.6} />
            <ellipse cx="58" cy="48" rx="2.6" ry={mouth === 4 ? 3.4 : 2.6} />
          </g>
          <circle cx="42.9" cy="47.1" r="0.9" fill="#fff" />
          <circle cx="58.9" cy="47.1" r="0.9" fill="#fff" />
        </>
      )}
      {crazed && <CrazedEyes hair={hair} dark={dark} />}
      <path d="M50 49 Q47 55 50 56" stroke="#000" strokeOpacity="0.25" strokeWidth="1.6" fill="none" strokeLinecap="round" />
      {mouth === 0 && <path d="M44 61 H56" stroke={dark} strokeWidth="2" strokeLinecap="round" />}
      {mouth === 1 && <path d="M43 59 Q50 67 57 59" stroke={dark} strokeWidth="2.2" fill="none" strokeLinecap="round" />}
      {mouth === 2 && <path d="M44 61 Q52 63 58 57" stroke={dark} strokeWidth="2.2" fill="none" strokeLinecap="round" />}
      {mouth === 3 && <path d="M44 62 H56" stroke={dark} strokeWidth="2.4" strokeLinecap="round" />}
      {mouth === 4 && <ellipse cx="50" cy="62" rx="3" ry="3.6" fill={dark} />}
      {/* facial hair */}
      {beard === 1 && <path d="M29 52 Q30 77 50 77 Q70 77 71 52 Q65 67 50 67 Q35 67 29 52 Z" fill={hair} />}
      {beard === 2 && <path d="M40 58 Q50 53 60 58 Q50 62 40 58 Z" fill={hair} />}
      {crazed && <CrazedGrin />}
      {beard === 1 && mouth !== 4 && !crazed && <path d="M43 62 Q50 66 57 62" stroke={skin} strokeWidth="2" fill="none" strokeLinecap="round" />}
      {/* glasses */}
      {glasses === 1 && (
        <g fill="none" stroke={dark} strokeWidth="2">
          <circle cx="42" cy="48" r="7.5" /><circle cx="58" cy="48" r="7.5" /><path d="M49.5 48 H50.5" />
        </g>
      )}
      {glasses === 2 && (
        <g fill="none" stroke={dark} strokeWidth="2">
          <rect x="34" y="42" width="15" height="12" rx="2.5" /><rect x="51" y="42" width="15" height="12" rx="2.5" /><path d="M49 47 H51" />
        </g>
      )}
      {/* headwear */}
      {extra === 1 && (
        <g>
          <path d="M27 48 Q26 16 50 16 Q74 16 73 48" fill="none" stroke="#2c3138" strokeWidth="4.5" />
          <rect x="22" y="44" width="9" height="15" rx="4" fill="#e5533d" /><rect x="69" y="44" width="9" height="15" rx="4" fill="#e5533d" />
        </g>
      )}
      {extra === 2 && (<g><ellipse cx="46" cy="27" rx="26" ry="9" fill="#7a2e3a" /><circle cx="46" cy="17" r="2.6" fill="#7a2e3a" /></g>)}
      {extra === 3 && (<g><rect x="35" y="2" width="30" height="26" rx="2" fill="#23232a" /><rect x="35" y="19" width="30" height="5" fill="#b8404a" /><ellipse cx="50" cy="28" rx="27" ry="5.5" fill="#23232a" /></g>)}
      {extra === 4 && <rect x="28" y="30" width="44" height="6" rx="3" fill="#e0a43a" />}
      {extra === 5 && (
        <g transform={crazed ? 'rotate(-10 50 34)' : undefined}>
          <path d="M28 38 Q50 10 72 38 Z" fill="#3d5a80" /><path d="M26 38 L12 42 Q22 34 36 36 Z" fill="#2f4764" />
          {/* a fishing hook caught in the cap */}
          {crazed && <path d="M46 24 V33 Q46 38 41 37 Q38 36 39 33" stroke="#e8e8e8" strokeWidth="1.6" fill="none" strokeLinecap="round" />}
        </g>
      )}
    </g>
  )
}

/** Bulging, bloodshot eyes with pinpoint pupils that do not agree with each other, and wild brows. */
function CrazedEyes({ hair, dark }: { hair: string; dark: string }) {
  return (
    <g>
      {/* dark rings under the eyes */}
      <ellipse cx="42" cy="55" rx="8" ry="2.6" fill="#5a2d4a" opacity="0.35" />
      <ellipse cx="58" cy="55" rx="9" ry="2.8" fill="#5a2d4a" opacity="0.35" />
      {/* eyes: one bigger than the other */}
      <circle cx="41.5" cy="47.5" r="7.6" fill="#fff" stroke={dark} strokeWidth="1.3" />
      <circle cx="58.5" cy="46.5" r="9" fill="#fff" stroke={dark} strokeWidth="1.3" />
      {/* red veins */}
      <g stroke="#c8332b" strokeWidth="0.8" strokeLinecap="round" fill="none">
        <path d="M34.5 47 L38.5 47.6 M35.5 52 L39.5 50 M36 43 L39.6 45 M42 54.2 L42 51.4 M47.5 49 L45 48.4" />
        <path d="M50 45 L53.6 46 M50.8 50 L54 48.6 M60 37.8 L59.4 41 M66.5 41 L63.6 43 M67 50.5 L63.6 49.6 M58 55.5 L58 52.5" />
      </g>
      {/* tiny pupils looking in different directions */}
      <circle cx="43.6" cy="45.6" r="1.7" fill={dark} />
      <circle cx="55.8" cy="49.4" r="1.7" fill={dark} />
      {/* eyebrows: one clenched down, one flung up */}
      <path d="M33 42.5 L48 39" stroke={hair} strokeWidth="3" strokeLinecap="round" />
      <path d="M52 40.5 Q60 35.5 69 41" stroke={hair} strokeWidth="3" fill="none" strokeLinecap="round" />
      {/* a bead of sweat */}
      <path d="M73 38 Q75.5 42 73 44 Q70.5 42 73 38 Z" fill="#bfe6ff" opacity="0.9" />
    </g>
  )
}

/** A far too wide grin full of teeth. */
function CrazedGrin() {
  return (
    <g>
      <path d="M35 58 Q50 74 65 58 Q50 63 35 58 Z" fill="#3a0d12" stroke="#1f1a17" strokeWidth="1.2" strokeLinejoin="round" />
      <path d="M37.5 59.2 Q50 64.2 62.5 59.2 L61 62.4 Q50 67.6 39 62.4 Z" fill="#fffdf4" />
      <path d="M43 61.6 V65.6 M47 62.4 V66.6 M50 62.7 V67 M53 62.4 V66.6 M57 61.6 V65.6" stroke="#1f1a17" strokeWidth="0.8" />
      <path d="M35 58 Q37 59.5 39 58.5" stroke="#1f1a17" strokeWidth="1.1" fill="none" strokeLinecap="round" />
    </g>
  )
}
