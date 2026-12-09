import { useRef, useState } from 'react'

interface Checkpoint {
  id: number
  name: string
  location?: string
  sequence: number
  x: number  // X coordinate on map
  y: number  // Y coordinate on map
}

interface Scan {
  checkpoint_id: number
  timestamp: string
}

interface FloorMapProps {
  checkpoints: Checkpoint[]
  scans?: Scan[]
  currentCheckpointId?: number
  guardPosition?: { x: number; y: number }
  showRoute?: boolean
  interactive?: boolean
  onCheckpointClick?: (checkpoint: Checkpoint) => void
}

export default function FloorMap({
  checkpoints,
  scans = [],
  currentCheckpointId,
  guardPosition,
  showRoute = true,
  interactive = false,
  onCheckpointClick
}: FloorMapProps) {
  const svgRef = useRef<SVGSVGElement>(null)
  const [selectedCheckpoint, setSelectedCheckpoint] = useState<number | null>(null)

  // Colors
  const SALMON = '#e9a89b'
  const BLUE = '#6fb3e0'
  const GREEN = '#9ccc5a'
  const RED = '#d4604a'
  const YELLOW = '#f4c20d'
  const CHECKPOINT_BLUE = '#1b4f9c'
  const CHECKPOINT_GREEN = '#1f7a45'
  const CHECKPOINT_RED = '#c8321e'
  const CYBER_BLUE = '#00D4FF'

  // Default checkpoint positions (from floor-patrol-map.html)
  const defaultPositions: { [key: number]: { x: number; y: number } } = {
    1: { x: 345, y: 945 },   // Gate #01 (left)
    2: { x: 100, y: 700 },   // Rexene plant
    3: { x: 310, y: 262 },   // Stenter side
    4: { x: 715, y: 238 },   // Dyeing area
    5: { x: 1275, y: 218 },  // Weaving and inspection
    6: { x: 1325, y: 905 }   // Right gate and security
  }

  const getCheckpointPosition = (cp: Checkpoint) => {
    if (cp.x && cp.y) return { x: cp.x, y: cp.y }
    return defaultPositions[cp.sequence] || { x: 500, y: 500 }
  }

  const isScanned = (checkpointId: number) => {
    return scans.some(s => s.checkpoint_id === checkpointId)
  }

  const handleCheckpointClick = (cp: Checkpoint) => {
    if (!interactive) return
    setSelectedCheckpoint(cp.id)
    onCheckpointClick?.(cp)
  }

  return (
    <div className="relative w-full bg-slate-900/50 rounded-2xl border-2 border-slate-700/50 p-4 overflow-hidden">
      <svg
        ref={svgRef}
        viewBox="40 140 1470 870"
        className="w-full h-auto"
        role="img"
        aria-label="Ground floor layout with checkpoints"
      >
        {/* Defs */}
        <defs>
          {/* Grid pattern */}
          <pattern id="grid" width="14" height="14" patternUnits="userSpaceOnUse">
            <path d="M14 0H0V14" fill="none" stroke="#b6dcc4" strokeWidth="1" />
          </pattern>

          {/* Hatch pattern */}
          <pattern id="hatch" width="14" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="14" height="14" fill="#8db0ea" />
            <line x1="0" y1="0" x2="0" y2="14" stroke="#fff" strokeWidth="4" opacity="0.55" />
          </pattern>
        </defs>

        {/* Floor base */}
        <rect x="60" y="200" width="1420" height="790" fill="#d9efe0" stroke="#1d2025" strokeWidth="3" />
        <rect x="60" y="200" width="1420" height="790" fill="url(#grid)" />

        {/* Section headers */}
        <text x="177" y="166" textAnchor="middle" fontSize="26" fontWeight="700" fill="#1d2025">Rexene plant</text>
        <text x="472" y="166" textAnchor="middle" fontSize="26" fontWeight="700" fill="#1d2025">Stenter machine</text>
        <text x="750" y="166" textAnchor="middle" fontSize="26" fontWeight="700" fill="#1d2025">Dyeing and chemicals</text>
        <text x="1057" y="166" textAnchor="middle" fontSize="26" fontWeight="700" fill="#1d2025">Weaving</text>
        <text x="1372" y="166" textAnchor="middle" fontSize="26" fontWeight="700" fill="#1d2025">Inspection</text>

        {/* Yellow aisles */}
        <rect x="272" y="256" width="1080" height="604" fill="none" stroke={YELLOW} strokeWidth="22" opacity="0.9" />
        <line x1="685" y1="256" x2="685" y2="860" stroke={YELLOW} strokeWidth="16" opacity="0.9" />
        <line x1="1062" y1="256" x2="1062" y2="860" stroke={YELLOW} strokeWidth="16" opacity="0.9" />

        {/* Rexene plant */}
        <rect x="125" y="237" width="90" height="26" fill={SALMON} rx="5" />
        <rect x="125" y="275" width="90" height="265" fill={SALMON} rx="5" />
        <rect x="125" y="585" width="90" height="26" fill={SALMON} rx="5" />
        <rect x="125" y="628" width="90" height="26" fill={SALMON} rx="5" />
        <rect x="125" y="668" width="90" height="182" fill={SALMON} rx="5" />
        <rect x="125" y="857" width="90" height="28" fill={SALMON} rx="5" />
        <rect x="58" y="705" width="30" height="165" fill={RED} rx="5" />

        {/* Stenter */}
        <rect x="395" y="280" width="185" height="56" fill={SALMON} rx="5" />
        <rect x="395" y="346" width="185" height="40" fill={SALMON} rx="5" />
        <rect x="395" y="396" width="185" height="305" fill={SALMON} rx="5" />
        <rect x="395" y="714" width="185" height="60" fill={SALMON} rx="5" />
        <rect x="618" y="355" width="36" height="96" fill={RED} rx="5" />

        {/* Dyeing */}
        <ellipse cx="722" cy="296" rx="40" ry="26" fill={BLUE} />
        <rect x="690" y="360" width="135" height="32" fill={RED} rx="5" />
        <rect x="690" y="418" width="135" height="30" fill={RED} rx="5" />
        <rect x="748" y="512" width="34" height="300" fill="#fff" rx="5" />

        {/* Weaving */}
        <rect x="925" y="320" width="36" height="56" fill={GREEN} rx="5" />
        <rect x="985" y="320" width="36" height="56" fill={GREEN} rx="5" />
        <rect x="925" y="445" width="36" height="56" fill={GREEN} rx="5" />
        <rect x="985" y="445" width="36" height="56" fill={GREEN} rx="5" />
        <rect x="925" y="570" width="36" height="56" fill={GREEN} rx="5" />
        <rect x="985" y="570" width="36" height="56" fill={GREEN} rx="5" />
        <rect x="925" y="695" width="36" height="56" fill={BLUE} rx="5" />
        <rect x="985" y="695" width="36" height="56" fill={BLUE} rx="5" />
        <rect x="1095" y="540" width="145" height="230" fill="url(#hatch)" rx="5" />

        {/* Inspection */}
        <rect x="1315" y="285" width="40" height="355" fill="#fff" rx="5" />
        <rect x="1410" y="298" width="34" height="38" fill={BLUE} rx="5" />
        <rect x="1410" y="352" width="34" height="34" fill={BLUE} rx="5" />

        {/* Bottom row */}
        <rect x="60" y="940" width="130" height="50" fill="#bfe3e8" rx="5" />
        <rect x="225" y="930" width="62" height="48" fill={BLUE} rx="5" />
        <rect x="297" y="925" width="98" height="40" fill="#f2bfa6" rx="5" />
        <rect x="665" y="920" width="76" height="50" fill={BLUE} rx="5" />
        <rect x="1210" y="925" width="86" height="42" fill={YELLOW} rx="5" />
        <rect x="1305" y="920" width="72" height="46" fill="#f2bfa6" rx="5" />
        <rect x="1425" y="925" width="55" height="48" fill={BLUE} rx="5" />

        {/* Route line */}
        {showRoute && (
          <polyline
            points="345,945 345,905 100,905 100,700 100,262 310,262 715,238 1275,218 1275,905 1325,905 345,905 345,945"
            fill="none"
            stroke={CYBER_BLUE}
            strokeWidth="7"
            strokeDasharray="4 14"
            strokeLinecap="round"
            opacity="0.85"
          />
        )}

        {/* Guard trail (if scans exist) */}
        {scans.length > 0 && showRoute && (
          <polyline
            points={scans
              .map(s => {
                const cp = checkpoints.find(c => c.id === s.checkpoint_id)
                if (!cp) return null
                const pos = getCheckpointPosition(cp)
                return `${pos.x},${pos.y}`
              })
              .filter(Boolean)
              .join(' ')}
            fill="none"
            stroke={CHECKPOINT_GREEN}
            strokeWidth="9"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {/* Guard position */}
        {guardPosition && (
          <g>
            <circle
              cx={guardPosition.x}
              cy={guardPosition.y}
              r="13"
              fill="#fff"
              stroke={CHECKPOINT_RED}
              strokeWidth="6"
            />
            <circle
              cx={guardPosition.x}
              cy={guardPosition.y}
              r="22"
              fill="none"
              stroke={CHECKPOINT_RED}
              strokeWidth="3"
              opacity="0.5"
            >
              <animate
                attributeName="r"
                from="22"
                to="35"
                dur="2s"
                repeatCount="indefinite"
              />
              <animate
                attributeName="opacity"
                from="0.5"
                to="0"
                dur="2s"
                repeatCount="indefinite"
              />
            </circle>
          </g>
        )}

        {/* Checkpoints */}
        {checkpoints.map((cp) => {
          const pos = getCheckpointPosition(cp)
          const scanned = isScanned(cp.id)
          const isCurrent = cp.id === currentCheckpointId
          const isSelected = cp.id === selectedCheckpoint

          let fillColor = CHECKPOINT_BLUE
          if (scanned) fillColor = CHECKPOINT_GREEN
          if (isCurrent) fillColor = CYBER_BLUE

          return (
            <g
              key={cp.id}
              onClick={() => handleCheckpointClick(cp)}
              style={{ cursor: interactive ? 'pointer' : 'default' }}
              className={interactive ? 'hover:opacity-80 transition-opacity' : ''}
            >
              {/* Highlight ring for current/selected */}
              {(isCurrent || isSelected) && (
                <circle
                  cx={pos.x}
                  cy={pos.y}
                  r="42"
                  fill="none"
                  stroke={isCurrent ? CYBER_BLUE : CHECKPOINT_RED}
                  strokeWidth="5"
                  opacity={isCurrent ? "1" : "0.8"}
                >
                  {isCurrent && (
                    <animate
                      attributeName="r"
                      from="42"
                      to="48"
                      dur="1.5s"
                      repeatCount="indefinite"
                      direction="alternate"
                    />
                  )}
                </circle>
              )}

              {/* Checkpoint circle */}
              <circle
                cx={pos.x}
                cy={pos.y}
                r="30"
                fill={fillColor}
                stroke={YELLOW}
                strokeWidth="6"
              />

              {/* Checkpoint number */}
              <text
                x={pos.x}
                y={pos.y + 1}
                textAnchor="middle"
                dominantBaseline="central"
                fontSize="28"
                fontWeight="700"
                fill="#fff"
              >
                {cp.sequence}
              </text>

              {/* Tooltip on hover */}
              {interactive && (
                <title>{`Checkpoint ${cp.sequence}: ${cp.name}`}</title>
              )}
            </g>
          )
        })}
      </svg>

      {/* Legend */}
      <div className="flex flex-wrap gap-4 mt-4 text-xs text-slate-400">
        <div className="flex items-center">
          <div className="w-4 h-4 rounded" style={{ backgroundColor: YELLOW }}></div>
          <span className="ml-2">Main aisle</span>
        </div>
        <div className="flex items-center">
          <div className="w-4 h-4 rounded" style={{ backgroundColor: SALMON }}></div>
          <span className="ml-2">Machines</span>
        </div>
        <div className="flex items-center">
          <div className="w-4 h-4 rounded" style={{ backgroundColor: BLUE }}></div>
          <span className="ml-2">Utilities</span>
        </div>
        <div className="flex items-center">
          <div className="w-4 h-4 rounded" style={{ backgroundColor: GREEN }}></div>
          <span className="ml-2">Weaving machines</span>
        </div>
        <div className="flex items-center">
          <div className="w-4 h-4 rounded-full" style={{ backgroundColor: CHECKPOINT_BLUE }}></div>
          <span className="ml-2">Checkpoint (pending)</span>
        </div>
        <div className="flex items-center">
          <div className="w-4 h-4 rounded-full" style={{ backgroundColor: CHECKPOINT_GREEN }}></div>
          <span className="ml-2">Checkpoint (scanned)</span>
        </div>
        <div className="flex items-center">
          <div className="w-4 h-4 rounded-full" style={{ backgroundColor: CYBER_BLUE }}></div>
          <span className="ml-2">Next checkpoint</span>
        </div>
      </div>

      {/* Selected checkpoint info */}
      {selectedCheckpoint && interactive && (
        <div className="mt-4 p-4 bg-cyan-500/10 border border-cyan-500/30 rounded-xl">
          {(() => {
            const cp = checkpoints.find(c => c.id === selectedCheckpoint)
            if (!cp) return null
            return (
              <div>
                <h3 className="font-bold text-cyan-300 mb-1">Checkpoint {cp.sequence}</h3>
                <p className="text-white font-semibold">{cp.name}</p>
                {cp.location && <p className="text-sm text-slate-400 mt-1">{cp.location}</p>}
              </div>
            )
          })()}
        </div>
      )}
    </div>
  )
}
