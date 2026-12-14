/** The waveform mark: four bars shrinking to an amber "hit". */
export function Logo({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className="logo-mark">
      <rect x="4" y="5" width="2.2" height="14" rx="1.1" fill="currentColor" opacity="0.9" />
      <rect x="8.5" y="7.5" width="2.2" height="9" rx="1.1" fill="currentColor" opacity="0.95" />
      <rect x="13" y="9.5" width="2.2" height="5" rx="1.1" fill="currentColor" />
      <rect x="17.5" y="11" width="2.2" height="2" rx="1" fill="#FFB454" />
    </svg>
  );
}
