'use client'
/**
 * The LumaCue mark, "Precision grid": a 4 × 4 grid of LED squares on a dark
 * tile. Six squares form the L (a strip of LEDs); the top-right square is the
 * cue, in pink.
 *
 * Intro (animate): the empty grid fades in, the six L squares slide in one
 * after another with a stepped, mechanical motion (the upright from above,
 * the foot from the left), then the cue square snaps on. After that the cue
 * blinks softly, like a status LED. Respects prefers-reduced-motion.
 * The same geometry is in public/lumacue-logo.svg, desktop/splash.html and
 * desktop/make_icons.py.
 */
const CELL = 20, GAP = 4, ORIGIN = 18          // 4 × 20 + 3 × 4 = 92, centred on the 128 tile
const at = (n: number) => ORIGIN + n * (CELL + GAP)
/** The L: down the left column, then along the bottom row. */
const L_CELLS: [number, number][] = [[0, 0], [0, 1], [0, 2], [0, 3], [1, 3], [2, 3]]
const CUE: [number, number] = [3, 0]

export default function LogoMark({ size = 96, animate = true }: { size?: number; animate?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 128 128" role="img" aria-label="LumaCue" className={animate ? 'lc-mark lc-anim' : 'lc-mark'}>
      {animate && (
        <style>{`
          .lc-anim .lc-grid { opacity: 0; animation: lc-fade .25s ease-out both; }
          .lc-anim .lc-sq { opacity: 0; animation: lc-slide .32s steps(4, end) both; }
          .lc-anim .lc-sq.lc-down { --from: translate(0, -24px); }
          .lc-anim .lc-sq.lc-right { --from: translate(-24px, 0); }
          .lc-anim .lc-cue { opacity: 0; transform-box: fill-box; transform-origin: center;
            animation: lc-snap .22s cubic-bezier(.3, 1.6, .5, 1) 1.1s both, lc-blink 3.2s ease-in-out 2.2s infinite; }
          @keyframes lc-fade { to { opacity: 1 } }
          @keyframes lc-slide { from { opacity: 1; transform: var(--from) } to { opacity: 1; transform: none } }
          @keyframes lc-snap { from { opacity: 1; transform: scale(.4) } to { opacity: 1; transform: scale(1) } }
          @keyframes lc-blink { 0%, 100% { opacity: 1 } 50% { opacity: .55 } }
          @media (prefers-reduced-motion: reduce) {
            .lc-anim .lc-grid, .lc-anim .lc-sq, .lc-anim .lc-cue { animation: none; opacity: 1; transform: none; }
          }
        `}</style>
      )}
      <rect width="128" height="128" rx="28" fill="#0B0A12" />
      <g className="lc-grid" fill="#1C1A28">
        {Array.from({ length: 16 }, (_, k) => (
          <rect key={k} x={at(k % 4)} y={at(Math.floor(k / 4))} width={CELL} height={CELL} rx="3" />
        ))}
      </g>
      <g fill="#E5E7EB">
        {L_CELLS.map(([cx, cy], i) => (
          <rect key={i} className={`lc-sq ${cy < 3 || cx === 0 ? 'lc-down' : 'lc-right'}`} x={at(cx)} y={at(cy)} width={CELL} height={CELL} rx="3"
            style={animate ? { animationDelay: `${0.15 + i * 0.15}s` } : undefined} />
        ))}
      </g>
      <rect className="lc-cue" x={at(CUE[0])} y={at(CUE[1])} width={CELL} height={CELL} rx="3" fill="#EC4899" />
    </svg>
  )
}
