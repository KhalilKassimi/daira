/* THE memorable element: « la daïra » — the cooperative's life cycle,
   Apport → Transformation → Stock → Vente → Ristourne, drawn once on load.
   Counter-clockwise in Arabic so it reads in the script's direction. */
import { useI18n } from '../i18n';

export function Ring({ values, season }: { values: string[] | null; season: string }) {
  const { t, rtl } = useI18n();
  const labels = t('v2_ring').split('|');
  const cx = 200, cy = 200, r = 118, n = 5;
  const pts = Array.from({ length: n }, (_, i) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / n * (rtl ? -1 : 1);
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)] as const;
  });
  const alt = values ? t('v2_ring_alt', { a: values[0], b: values[1], c: values[2], d: values[3], e: values[4] }) : labels.join(' → ');
  return (
    <svg viewBox="-20 -10 440 420" className="ring h-full w-full overflow-visible" role="img" aria-label={alt}>
      <circle className="ring-track" cx={cx} cy={cy} r={r} />
      <circle className="ring-arc" cx={cx} cy={cy} r={r} pathLength={1}
        transform={`rotate(-90 ${cx} ${cy})${rtl ? ` scale(1,-1) translate(0 ${-2 * cy})` : ''}`} />
      <g>
        <text className="ring-big" x={cx} y={cy + 6} textAnchor="middle">{season}</text>
        <text className="ring-small" x={cx} y={cy + 32} textAnchor="middle">{t('v2_ring_season')}</text>
      </g>
      {pts.map(([x, y], i) => {
        const d = 0.45 + 1.3 * (i / n);
        const out = y < cy - 10 ? -34 : 44;
        const side = Math.abs(x - cx) < 20 ? 'middle' : x > cx ? 'start' : 'end';
        const tx = side === 'middle' ? x : x + (x > cx ? 22 : -22);
        const ty = side === 'middle' ? y + out : y + 5;
        return (
          <g key={i} className="ring-node">
            <circle cx={x} cy={y} r={11} style={{ animationDelay: d + 's' }} />
            <text x={tx} y={ty - 12} textAnchor={side} style={{ animationDelay: d + 0.1 + 's' }}>{labels[i]}</text>
            {values && <text className="ring-v" x={tx} y={ty + 12} textAnchor={side} style={{ animationDelay: d + 0.15 + 's' }}>{values[i]}</text>}
          </g>
        );
      })}
    </svg>
  );
}
