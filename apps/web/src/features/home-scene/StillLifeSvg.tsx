/** Static still life: the fallback for mobile, reduced motion, no WebGL, and while 3D loads. */
export function StillLifeSvg({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 440 360" className={className} aria-hidden data-decorative role="presentation">
      <path d="M70 360V190a150 150 0 0 1 300 0v170Z" fill="#E6E8DC" />
      <g transform="translate(350 70)">
        {Array.from({ length: 16 }, (_, i) => (
          <rect key={i} x="-2" y="-46" width="4" height="22" rx="2" fill="#D6AC54" transform={`rotate(${i * 22.5})`} />
        ))}
        <circle r="12" fill="#D6AC54" />
      </g>
      <ellipse cx="220" cy="300" rx="150" ry="26" fill="#252C23" opacity="0.08" />
      <ellipse cx="220" cy="270" rx="150" ry="58" fill="#FFFDF7" />
      <ellipse cx="220" cy="270" rx="150" ry="58" fill="none" stroke="#DCD5C6" strokeWidth="2" />
      <ellipse cx="220" cy="270" rx="112" ry="42" fill="#F3EBDD" />
      <ellipse cx="220" cy="270" rx="140" ry="53" fill="none" stroke="#D6AC54" strokeWidth="3" />
      <circle cx="170" cy="252" r="26" fill="#B84B2D" />
      <path d="M150 248a20 20 0 0 1 40 0" fill="#9C3E24" />
      <circle cx="210" cy="236" r="16" fill="#48563C" />
      <circle cx="236" cy="258" r="16" fill="#48563C" />
      <circle cx="212" cy="266" r="14" fill="#5B6B4C" />
      <g transform="translate(272 244)">
        <circle r="28" fill="#D6AC54" />
        <circle r="22" fill="#F5EAD0" />
        {Array.from({ length: 8 }, (_, i) => (
          <path key={i} d="M0 0L0 -20" stroke="#D6AC54" strokeWidth="2" transform={`rotate(${i * 45})`} />
        ))}
      </g>
      <g transform="translate(395 290) rotate(-62)">
        <rect x="-5" y="-10" width="10" height="120" rx="5" fill="#C89B5A" />
        <ellipse cx="0" cy="-30" rx="18" ry="26" fill="#C89B5A" />
      </g>
    </svg>
  );
}
