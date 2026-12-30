const ribbons = [
  { color: 'var(--ribbon-2)', width: 150, path: 'M-80 250C220 250 250 560 520 560S900 700 1380 640' },
  { color: 'var(--ribbon-1)', width: 190, path: 'M-80 700C220 700 260 330 560 330S940 90 1380 90' },
  { color: 'var(--ribbon-3)', width: 38, path: 'M-60 60C200 60 240 170 480 150S800 420 1380 380' },
]
const commits = [[600, 562], [792, 582], [986, 633], [308, 498], [416, 380]]

/** Git branches as wide ribbons behind the window's glass: sharp between the panes, melted under them. */
export function Backdrop() {
  return <svg aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 size-full" viewBox="0 0 1280 800" preserveAspectRatio="xMidYMid slice" fill="none">
    {ribbons.map(({ color, width, path }) => <path key={path} d={path} stroke={color} strokeWidth={width} strokeLinecap="round" />)}
    <g stroke="var(--foreground)" opacity="0.4">
      {ribbons.slice(0, 2).map(({ path }) => <path key={path} d={path} strokeWidth="2.5" />)}
      {commits.map(([x, y]) => <circle key={x} cx={x} cy={y} r="9" fill="var(--background)" strokeWidth="3" />)}
    </g>
  </svg>
}
