/**
 * Geometric placeholder for recipes without a photo: one of a few mid-century compositions,
 * chosen deterministically from the recipe id so a recipe always looks the same.
 */
const PALETTES = [
  { bg: '#E6E8DC', a: '#48563C', b: '#D6AC54', c: '#B84B2D' },
  { bg: '#F5EAD0', a: '#B84B2D', b: '#48563C', c: '#D6AC54' },
  { bg: '#F6E3DA', a: '#48563C', b: '#B84B2D', c: '#D6AC54' },
  { bg: '#EFE9DB', a: '#D6AC54', b: '#B84B2D', c: '#48563C' },
];

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function Placeholder({ seed, className }: { seed: string; className?: string }) {
  const h = hash(seed);
  const p = PALETTES[h % PALETTES.length]!;
  const variant = (h >>> 4) % 4;
  return (
    <svg viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" className={className} aria-hidden data-decorative role="presentation">
      <rect width="400" height="300" fill={p.bg} />
      {variant === 0 && (
        <>
          <path d="M120 300V170a80 80 0 0 1 160 0v130Z" fill={p.a} />
          <circle cx="300" cy="90" r="34" fill={p.b} />
          <path d="M60 80h70" stroke={p.c} strokeWidth="6" strokeLinecap="round" />
          <path d="M60 100h44" stroke={p.c} strokeWidth="6" strokeLinecap="round" />
        </>
      )}
      {variant === 1 && (
        <>
          <circle cx="200" cy="160" r="92" fill={p.b} />
          <circle cx="200" cy="160" r="58" fill={p.bg} />
          <circle cx="200" cy="160" r="26" fill={p.a} />
          <path d="M40 260h320" stroke={p.c} strokeWidth="4" />
        </>
      )}
      {variant === 2 && (
        <>
          <path d="M0 300a120 120 0 0 1 240 0Z" fill={p.a} />
          <path d="M180 300a110 110 0 0 1 220 0Z" fill={p.c} opacity="0.95" />
          <g transform="translate(300 80)">
            {Array.from({ length: 12 }, (_, i) => (
              <rect key={i} x="-2" y="-40" width="4" height="22" rx="2" fill={p.b} transform={`rotate(${i * 30})`} />
            ))}
            <circle r="10" fill={p.b} />
          </g>
        </>
      )}
      {variant === 3 && (
        <>
          <rect x="60" y="60" width="130" height="180" rx="65" fill={p.c} />
          <circle cx="270" cy="190" r="60" fill={p.a} />
          <circle cx="292" cy="96" r="18" fill={p.b} />
          <path d="M210 70c20 0 20 20 40 20s20-20 40-20" stroke={p.a} strokeWidth="5" fill="none" strokeLinecap="round" />
        </>
      )}
    </svg>
  );
}
