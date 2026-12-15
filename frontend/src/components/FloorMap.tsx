import { useRef, useState } from 'react'

interface Checkpoint {
  id: number
  name: string
  location?: string
  sequence: number
  x?: number  // X coordinate on map (optional)
  y?: number  // Y coordinate on map (optional)
}

interface Scan {
  checkpoint_id: number
  timestamp?: string
  server_time?: string
  valid?: boolean
}

interface FloorMapProps {
  checkpoints: Checkpoint[]
  scans?: Scan[]
  currentCheckpointId?: number
  missedCheckpointIds?: number[]
  guardPosition?: { x: number; y: number }
  showRoute?: boolean
  interactive?: boolean
  onCheckpointClick?: (checkpoint: Checkpoint) => void
  onMapClick?: (coords: { x: number; y: number }) => void
  draftPin?: { x: number; y: number; label?: string } | null
  routeSequenceIds?: number[]
  pinMode?: boolean
  enableZoom?: boolean
  compactLegend?: boolean
}

export default function FloorMap({
  checkpoints,
  scans = [],
  currentCheckpointId,
  missedCheckpointIds = [],
  guardPosition,
  showRoute = true,
  interactive = false,
  onCheckpointClick,
  onMapClick,
  draftPin = null,
  routeSequenceIds,
  pinMode = false,
  enableZoom = false,
  compactLegend = false
}: FloorMapProps) {
  const svgRef = useRef<SVGSVGElement>(null)
  const [selectedCheckpoint, setSelectedCheckpoint] = useState<number | null>(null)
  const [zoom, setZoom] = useState(1)

  // Enhanced Colors with gradients
  const SALMON = '#e9a89b'
  const BLUE = '#6fb3e0'
  const GREEN = '#9ccc5a'
  const YELLOW = '#f4c20d'
  const CHECKPOINT_BLUE = '#1b4f9c'
  const CHECKPOINT_GREEN = '#1f7a45'
  const CHECKPOINT_RED = '#c8321e'
  const CYBER_BLUE = '#00D4FF'
  const CYBER_CYAN = '#00FFD4'
  const NEON_GREEN = '#39FF14'

  // Default checkpoint positions (from floor-patrol-map.html)
  const defaultPositions: { [key: number]: { x: number; y: number } } = {
    1: { x: 345, y: 945 },   // Gate #01 (Entry)
    2: { x: 100, y: 700 },   // Rexene plant
    3: { x: 310, y: 262 },   // Stenter machine
    4: { x: 715, y: 238 },   // Dyeing area
    5: { x: 1275, y: 218 },  // Weaving and inspection
    6: { x: 1325, y: 905 },  // Gate #02 and security
    7: { x: 700, y: 905 }    // Boiler and cooling tower
  }

  const getCheckpointPosition = (cp: Checkpoint) => {
    if (cp.x && cp.y) return { x: cp.x, y: cp.y }
    return defaultPositions[cp.sequence] || { x: 500, y: 500 }
  }

  const isScanned = (checkpointId: number) => {
    return scans.some(s => s.checkpoint_id === checkpointId && s.valid !== false)
  }

  const isMissed = (checkpointId: number) => {
    return missedCheckpointIds.includes(checkpointId) && !isScanned(checkpointId)
  }

  const getScanForCheckpoint = (checkpointId: number) => {
    return scans.find(s => s.checkpoint_id === checkpointId && s.valid !== false)
  }

  const handleCheckpointClick = (e: React.MouseEvent, cp: Checkpoint) => {
    if (pinMode) return // In pin placement mode, allow placing pin anywhere
    if (!interactive && !onCheckpointClick) return
    e.stopPropagation()
    setSelectedCheckpoint(prev => (prev === cp.id ? null : cp.id))
    onCheckpointClick?.(cp)
  }

  const handleSvgClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!onMapClick || !svgRef.current) return
    const ctm = svgRef.current.getScreenCTM()
    if (!ctm) return
    const pt = svgRef.current.createSVGPoint()
    pt.x = e.clientX
    pt.y = e.clientY
    const svgPt = pt.matrixTransform(ctm.inverse())
    // Clamp to viewBox bounds (40..1510, 140..1010)
    const x = Math.round(Math.max(40, Math.min(1510, svgPt.x)))
    const y = Math.round(Math.max(140, Math.min(1010, svgPt.y)))
    onMapClick({ x, y })
  }

  return (
    <div className="relative w-full bg-card/50 rounded-2xl border-2 border-border/50 p-3 sm:p-4 overflow-hidden">
      {(enableZoom || onMapClick) && (
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="text-xs text-slate-400">
            {pinMode
              ? 'Click or tap anywhere on the map to place the checkpoint pin'
              : routeSequenceIds
              ? 'Click checkpoint pins on the map to add or remove them from the route'
              : 'Map controls'}
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setZoom(z => Math.max(1, Number((z - 0.5).toFixed(1))))}
              disabled={zoom <= 1}
              className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-xs font-semibold text-slate-200 border border-border"
              aria-label="Zoom out"
            >
              −
            </button>
            <span className="text-xs font-mono text-slate-300 px-1.5">{zoom}x</span>
            <button
              type="button"
              onClick={() => setZoom(z => Math.min(2.5, Number((z + 0.5).toFixed(1))))}
              disabled={zoom >= 2.5}
              className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-xs font-semibold text-slate-200 border border-border"
              aria-label="Zoom in"
            >
              +
            </button>
            {zoom > 1 && (
              <button
                type="button"
                onClick={() => setZoom(1)}
                className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-300 border border-border"
              >
                Reset
              </button>
            )}
          </div>
        </div>
      )}

      <div className={zoom > 1 ? 'overflow-auto max-h-[68vh] rounded-xl border border-border/40' : ''}>
        <svg
          ref={svgRef}
          viewBox="40 140 1470 870"
          preserveAspectRatio="xMidYMid meet"
          onClick={handleSvgClick}
          style={{
            width: `${zoom * 100}%`,
            cursor: pinMode && onMapClick ? 'crosshair' : 'default',
          }}
          className="h-auto max-h-[68vh] select-none"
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

          {/* Gradient definitions for depth */}
          <linearGradient id="machineGradient" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#f5b8a8" />
            <stop offset="100%" stopColor="#e9a89b" />
          </linearGradient>

          <linearGradient id="utilityGradient" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#85c8f0" />
            <stop offset="100%" stopColor="#6fb3e0" />
          </linearGradient>

          <linearGradient id="weavingGradient" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#b8e082" />
            <stop offset="100%" stopColor="#9ccc5a" />
          </linearGradient>

          <linearGradient id="dangerGradient" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#e87968" />
            <stop offset="100%" stopColor="#d4604a" />
          </linearGradient>

          <linearGradient id="floorGradient" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#e8f5eb" />
            <stop offset="100%" stopColor="#d9efe0" />
          </linearGradient>

          {/* Checkpoint shine gradient */}
          <radialGradient id="checkpointShine">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.8" />
            <stop offset="70%" stopColor="#ffffff" stopOpacity="0.1" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
          </radialGradient>

          {/* Glow filters */}
          <filter id="glow">
            <feGaussianBlur stdDeviation="4" result="coloredBlur"/>
            <feMerge>
              <feMergeNode in="coloredBlur"/>
              <feMergeNode in="SourceGraphic"/>
            </feMerge>
          </filter>

          <filter id="strongGlow">
            <feGaussianBlur stdDeviation="6" result="coloredBlur"/>
            <feMerge>
              <feMergeNode in="coloredBlur"/>
              <feMergeNode in="SourceGraphic"/>
            </feMerge>
          </filter>

          {/* Shadow filter */}
          <filter id="dropShadow" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur in="SourceAlpha" stdDeviation="3"/>
            <feOffset dx="2" dy="2" result="offsetblur"/>
            <feComponentTransfer>
              <feFuncA type="linear" slope="0.3"/>
            </feComponentTransfer>
            <feMerge>
              <feMergeNode/>
              <feMergeNode in="SourceGraphic"/>
            </feMerge>
          </filter>
        </defs>

        {/* Floor base with gradient */}
        <rect x="60" y="200" width="1420" height="790" fill="url(#floorGradient)" stroke="#1d2025" strokeWidth="3" filter="url(#dropShadow)" />
        <rect x="60" y="200" width="1420" height="790" fill="url(#grid)" />

        {/* Section headers with glow effect for visibility */}
        <text x="177" y="166" textAnchor="middle" fontSize="26" fontWeight="700" fill="#00FFD4" filter="url(#strongGlow)">Rexene Plant</text>
        <text x="472" y="166" textAnchor="middle" fontSize="26" fontWeight="700" fill="#00FFD4" filter="url(#strongGlow)">Stenter Machine</text>
        <text x="750" y="166" textAnchor="middle" fontSize="26" fontWeight="700" fill="#00FFD4" filter="url(#strongGlow)">Dyeing & Chemicals</text>
        <text x="1057" y="166" textAnchor="middle" fontSize="26" fontWeight="700" fill="#00FFD4" filter="url(#strongGlow)">Weaving Department</text>
        <text x="1372" y="166" textAnchor="middle" fontSize="26" fontWeight="700" fill="#00FFD4" filter="url(#strongGlow)">Inspection</text>

        {/* Yellow aisles with enhanced glow */}
        <rect x="272" y="256" width="1080" height="604" fill="none" stroke={YELLOW} strokeWidth="22" opacity="0.9" filter="url(#glow)" />
        <line x1="685" y1="256" x2="685" y2="860" stroke={YELLOW} strokeWidth="16" opacity="0.9" filter="url(#glow)" />
        <line x1="1062" y1="256" x2="1062" y2="860" stroke={YELLOW} strokeWidth="16" opacity="0.9" filter="url(#glow)" />

        {/* Rexene plant with gradients and labels */}
        <g filter="url(#dropShadow)">
          <rect x="125" y="237" width="90" height="26" fill="url(#machineGradient)" rx="5" />
          <rect x="125" y="275" width="90" height="265" fill="url(#machineGradient)" rx="5" />
          <rect x="125" y="585" width="90" height="26" fill="url(#machineGradient)" rx="5" />
          <rect x="125" y="628" width="90" height="26" fill="url(#machineGradient)" rx="5" />
          <rect x="125" y="668" width="90" height="182" fill="url(#machineGradient)" rx="5" />
          <rect x="125" y="857" width="90" height="28" fill="url(#machineGradient)" rx="5" />
          <rect x="58" y="705" width="30" height="165" fill="url(#dangerGradient)" rx="5" />

          {/* Rexene label */}
          <text x="170" y="410" textAnchor="middle" fontSize="11" fontWeight="600" fill="#fff" opacity="0.9">
            REXENE
          </text>
          <text x="170" y="425" textAnchor="middle" fontSize="9" fontWeight="400" fill="#fff" opacity="0.7">
            Plant
          </text>
        </g>

        {/* Stenter with gradients and labels */}
        <g filter="url(#dropShadow)">
          <rect x="395" y="280" width="185" height="56" fill="url(#machineGradient)" rx="5" />
          <rect x="395" y="346" width="185" height="40" fill="url(#machineGradient)" rx="5" />
          <rect x="395" y="396" width="185" height="305" fill="url(#machineGradient)" rx="5" />
          <rect x="395" y="714" width="185" height="60" fill="url(#machineGradient)" rx="5" />
          <rect x="618" y="355" width="36" height="96" fill="url(#dangerGradient)" rx="5" />

          {/* Stenter label */}
          <text x="487" y="540" textAnchor="middle" fontSize="11" fontWeight="600" fill="#fff" opacity="0.9">
            STENTER
          </text>
          <text x="487" y="555" textAnchor="middle" fontSize="9" fontWeight="400" fill="#fff" opacity="0.7">
            Machine
          </text>
        </g>

        {/* Dyeing with gradients and labels */}
        <g filter="url(#dropShadow)">
          <ellipse cx="722" cy="296" rx="40" ry="26" fill="url(#utilityGradient)" />
          <rect x="690" y="360" width="135" height="32" fill="url(#dangerGradient)" rx="5" />
          <rect x="690" y="418" width="135" height="30" fill="url(#dangerGradient)" rx="5" />
          <rect x="748" y="512" width="34" height="300" fill="#fff" rx="5" />

          {/* Dyeing label */}
          <text x="757" y="650" textAnchor="middle" fontSize="11" fontWeight="600" fill="#333" opacity="0.9">
            DYEING
          </text>
          <text x="757" y="665" textAnchor="middle" fontSize="9" fontWeight="400" fill="#333" opacity="0.7">
            Area
          </text>

          {/* Chemical tanks icon */}
          <text x="757" y="385" textAnchor="middle" fontSize="20">🧪</text>
        </g>

        {/* Weaving with gradients and labels */}
        <g filter="url(#dropShadow)">
          <rect x="925" y="320" width="36" height="56" fill="url(#weavingGradient)" rx="5" />
          <rect x="985" y="320" width="36" height="56" fill="url(#weavingGradient)" rx="5" />
          <rect x="925" y="445" width="36" height="56" fill="url(#weavingGradient)" rx="5" />
          <rect x="985" y="445" width="36" height="56" fill="url(#weavingGradient)" rx="5" />
          <rect x="925" y="570" width="36" height="56" fill="url(#weavingGradient)" rx="5" />
          <rect x="985" y="570" width="36" height="56" fill="url(#weavingGradient)" rx="5" />
          <rect x="925" y="695" width="36" height="56" fill="url(#utilityGradient)" rx="5" />
          <rect x="985" y="695" width="36" height="56" fill="url(#utilityGradient)" rx="5" />
          <rect x="1095" y="540" width="145" height="230" fill="url(#hatch)" rx="5" />

          {/* Weaving label */}
          <text x="955" y="500" textAnchor="middle" fontSize="11" fontWeight="600" fill="#fff" opacity="0.9">
            LOOMS
          </text>
        </g>

        {/* Inspection with gradients and labels */}
        <g filter="url(#dropShadow)">
          <rect x="1315" y="285" width="40" height="355" fill="#fff" rx="5" />
          <rect x="1410" y="298" width="34" height="38" fill="url(#utilityGradient)" rx="5" />
          <rect x="1410" y="352" width="34" height="34" fill="url(#utilityGradient)" rx="5" />

          {/* Inspection label */}
          <text x="1335" y="455" textAnchor="middle" fontSize="11" fontWeight="600" fill="#333" opacity="0.9" transform="rotate(-90 1335 455)">
            INSPECTION
          </text>
        </g>

        {/* Bottom row with gradients and labels */}
        <g filter="url(#dropShadow)">
          <rect x="60" y="940" width="130" height="50" fill="#bfe3e8" rx="5" />
          <rect x="225" y="930" width="62" height="48" fill="url(#utilityGradient)" rx="5" />
          <rect x="297" y="925" width="98" height="40" fill="#f2bfa6" rx="5" />
          <rect x="665" y="920" width="76" height="50" fill="url(#utilityGradient)" rx="5" />
          <rect x="1210" y="925" width="86" height="42" fill={YELLOW} rx="5" />
          <rect x="1305" y="920" width="72" height="46" fill="#f2bfa6" rx="5" />
          <rect x="1425" y="925" width="55" height="48" fill="url(#utilityGradient)" rx="5" />

          {/* Boiler icon and label */}
          <text x="703" y="940" textAnchor="middle" fontSize="20">🔥</text>
          <text x="703" y="960" textAnchor="middle" fontSize="10" fontWeight="600" fill="#fff" opacity="0.9">
            BOILER
          </text>
        </g>

        {/* Route line with animated glow effect */}
        {showRoute && (
          <g>
            {/* Outer glow layer */}
            <polyline
              points="345,945 345,905 100,905 100,700 100,262 310,262 715,238 1275,218 1275,905 1325,905 700,905 345,905 345,945"
              fill="none"
              stroke={CYBER_CYAN}
              strokeWidth="14"
              strokeLinecap="round"
              opacity="0.3"
              filter="url(#strongGlow)"
            />
            {/* Middle glow layer */}
            <polyline
              points="345,945 345,905 100,905 100,700 100,262 310,262 715,238 1275,218 1275,905 1325,905 700,905 345,905 345,945"
              fill="none"
              stroke={CYBER_BLUE}
              strokeWidth="10"
              strokeLinecap="round"
              opacity="0.6"
              filter="url(#glow)"
            />
            {/* Main animated route line */}
            <polyline
              points="345,945 345,905 100,905 100,700 100,262 310,262 715,238 1275,218 1275,905 1325,905 700,905 345,905 345,945"
              fill="none"
              stroke={CYBER_BLUE}
              strokeWidth="7"
              strokeDasharray="12 18"
              strokeLinecap="round"
              opacity="0.95"
            >
              <animate
                attributeName="stroke-dashoffset"
                from="0"
                to="30"
                dur="2s"
                repeatCount="indefinite"
              />
            </polyline>
            {/* Clockwise direction chevrons */}
            {[
              { x: 100, y: 480, rot: -90 },
              { x: 510, y: 250, rot: 0 },
              { x: 1000, y: 228, rot: 0 },
              { x: 1275, y: 560, rot: 90 },
              { x: 1010, y: 905, rot: 180 },
              { x: 520, y: 905, rot: 180 },
            ].map((arr, idx) => (
              <polygon
                key={idx}
                points="-9,-7 9,0 -9,7 -4,0"
                fill="#ffffff"
                stroke={CHECKPOINT_BLUE}
                strokeWidth="1.5"
                opacity="0.9"
                transform={`translate(${arr.x}, ${arr.y}) rotate(${arr.rot})`}
              />
            ))}
          </g>
        )}

        {/* Guard trail (if scans exist) with glow */}
        {scans.length > 0 && showRoute && (
          <g>
            {/* Trail glow */}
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
              stroke={NEON_GREEN}
              strokeWidth="14"
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity="0.4"
              filter="url(#strongGlow)"
            />
            {/* Main trail */}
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
          </g>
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

        {/* Custom Route Builder Path */}
        {routeSequenceIds && routeSequenceIds.length > 1 && (
          <g>
            <polyline
              points={routeSequenceIds
                .map(id => {
                  const cp = checkpoints.find(c => c.id === id)
                  if (!cp) return null
                  const pos = getCheckpointPosition(cp)
                  return `${pos.x},${pos.y}`
                })
                .filter(Boolean)
                .join(' ')}
              fill="none"
              stroke={CYBER_BLUE}
              strokeWidth="14"
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity="0.35"
              filter="url(#strongGlow)"
            />
            <polyline
              points={routeSequenceIds
                .map(id => {
                  const cp = checkpoints.find(c => c.id === id)
                  if (!cp) return null
                  const pos = getCheckpointPosition(cp)
                  return `${pos.x},${pos.y}`
                })
                .filter(Boolean)
                .join(' ')}
              fill="none"
              stroke={CYBER_CYAN}
              strokeWidth="7"
              strokeDasharray="16 10"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
        )}

        {/* Checkpoints */}
        {checkpoints.map((cp) => {
          const pos = getCheckpointPosition(cp)
          const scanned = isScanned(cp.id)
          const missed = isMissed(cp.id)
          const isCurrent = cp.id === currentCheckpointId
          const isSelected = cp.id === selectedCheckpoint
          const routeIndex = routeSequenceIds ? routeSequenceIds.indexOf(cp.id) : -1
          const inRoute = routeIndex !== -1

          let fillColor = CHECKPOINT_BLUE
          if (missed) fillColor = CHECKPOINT_RED
          if (scanned) fillColor = CHECKPOINT_GREEN
          if (isCurrent || inRoute) fillColor = CYBER_BLUE

          return (
            <g
              key={cp.id}
              onClick={(e) => handleCheckpointClick(e, cp)}
              style={{ cursor: pinMode ? 'crosshair' : interactive || onCheckpointClick ? 'pointer' : 'default' }}
              className={interactive || onCheckpointClick ? 'hover:opacity-80 transition-opacity' : ''}
            >
              {/* Highlight ring for current/selected/route with enhanced glow */}
              {(isCurrent || isSelected || inRoute) && (
                <>
                  {/* Outer pulsing glow */}
                  <circle
                    cx={pos.x}
                    cy={pos.y}
                    r="52"
                    fill="none"
                    stroke={isCurrent ? CYBER_BLUE : CHECKPOINT_RED}
                    strokeWidth="3"
                    opacity="0.3"
                    filter="url(#strongGlow)"
                  >
                    {isCurrent && (
                      <animate
                        attributeName="r"
                        from="52"
                        to="62"
                        dur="1.5s"
                        repeatCount="indefinite"
                        direction="alternate"
                      />
                    )}
                  </circle>
                  {/* Inner ring */}
                  <circle
                    cx={pos.x}
                    cy={pos.y}
                    r="42"
                    fill="none"
                    stroke={isCurrent ? CYBER_BLUE : CHECKPOINT_RED}
                    strokeWidth="5"
                    opacity={isCurrent ? "0.9" : "0.8"}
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
                </>
              )}

              {/* Checkpoint circle with gradient and glow */}
              <circle
                cx={pos.x}
                cy={pos.y}
                r="32"
                fill={fillColor}
                stroke={YELLOW}
                strokeWidth="7"
                filter="url(#dropShadow)"
              />

              {/* Inner shine effect */}
              <circle
                cx={pos.x}
                cy={pos.y}
                r="32"
                fill="url(#checkpointShine)"
                stroke="none"
                opacity="0.3"
              />

              {/* Checkpoint number (route step if in route builder, otherwise sequence) */}
              <text
                x={pos.x}
                y={pos.y + 1}
                textAnchor="middle"
                dominantBaseline="central"
                fontSize="28"
                fontWeight="700"
                fill="#fff"
              >
                {inRoute ? routeIndex + 1 : cp.sequence}
              </text>

              {/* Tooltip on hover */}
              {(interactive || onCheckpointClick) && (
                <title>{`Checkpoint ${cp.sequence}: ${cp.name}${inRoute ? ` (Route Step #${routeIndex + 1})` : ''}`}</title>
              )}
            </g>
          )
        })}

        {/* Draft Pin Preview */}
        {draftPin && (
          <g style={{ pointerEvents: 'none' }}>
            <circle
              cx={draftPin.x}
              cy={draftPin.y}
              r="46"
              fill="none"
              stroke={CYBER_CYAN}
              strokeWidth="4"
              opacity="0.85"
            >
              <animate
                attributeName="r"
                from="36"
                to="54"
                dur="1.4s"
                repeatCount="indefinite"
              />
              <animate
                attributeName="opacity"
                from="0.9"
                to="0.2"
                dur="1.4s"
                repeatCount="indefinite"
              />
            </circle>
            <circle
              cx={draftPin.x}
              cy={draftPin.y}
              r="24"
              fill="#F59E0B"
              stroke="#fff"
              strokeWidth="5"
              filter="url(#dropShadow)"
            />
            <text
              x={draftPin.x}
              y={draftPin.y + 1}
              textAnchor="middle"
              dominantBaseline="central"
              fontSize="22"
              fontWeight="800"
              fill="#0B1220"
            >
              +
            </text>
            {draftPin.label && (
              <text
                x={draftPin.x}
                y={draftPin.y - 38}
                textAnchor="middle"
                fontSize="22"
                fontWeight="700"
                fill="#fff"
                stroke="#0B1220"
                strokeWidth="5"
                paintOrder="stroke"
              >
                {draftPin.label}
              </text>
            )}
          </g>
        )}
        </svg>
      </div>

      {/* Legend */}
      {!compactLegend && (
        <div className="flex flex-wrap gap-4 mt-4 text-xs text-slate-400">
        <div className="flex items-center">
          <div className="w-4 h-4 rounded" style={{ backgroundColor: YELLOW }}></div>
          <span className="ml-2">Main Patrol Aisle</span>
        </div>
        <div className="flex items-center">
          <div className="w-4 h-4 rounded" style={{ backgroundColor: SALMON }}></div>
          <span className="ml-2">Production Machines</span>
        </div>
        <div className="flex items-center">
          <div className="w-4 h-4 rounded" style={{ backgroundColor: BLUE }}></div>
          <span className="ml-2">Utilities & Infrastructure</span>
        </div>
        <div className="flex items-center">
          <div className="w-4 h-4 rounded" style={{ backgroundColor: GREEN }}></div>
          <span className="ml-2">Weaving Looms</span>
        </div>
        <div className="flex items-center">
          <div className="w-4 h-4 rounded-full" style={{ backgroundColor: CHECKPOINT_BLUE }}></div>
          <span className="ml-2">Checkpoint (Pending)</span>
        </div>
        <div className="flex items-center">
          <div className="w-4 h-4 rounded-full" style={{ backgroundColor: CHECKPOINT_GREEN }}></div>
          <span className="ml-2">Checkpoint (Scanned)</span>
        </div>
        <div className="flex items-center">
          <div className="w-4 h-4 rounded-full" style={{ backgroundColor: CYBER_BLUE }}></div>
          <span className="ml-2">Next Checkpoint</span>
        </div>
        <div className="flex items-center">
          <div className="w-4 h-4 rounded-full" style={{ backgroundColor: CHECKPOINT_RED }}></div>
          <span className="ml-2">Missed / Skipped</span>
        </div>
        </div>
      )}

      {/* Selected checkpoint info */}
      {selectedCheckpoint && interactive && (
        <div className="mt-4 p-4 bg-cyan-500/10 border border-accent/30 rounded-xl">
          {(() => {
            const cp = checkpoints.find(c => c.id === selectedCheckpoint)
            if (!cp) return null
            const scan = getScanForCheckpoint(cp.id)
            const missed = isMissed(cp.id)
            const isCurrent = cp.id === currentCheckpointId
            const scanTime = scan?.server_time || scan?.timestamp
            return (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-bold text-accent mb-1">
                    Checkpoint {cp.sequence}: {cp.name}
                  </h3>
                  {cp.location && <p className="text-sm text-slate-400">{cp.location}</p>}
                </div>
                <div className="text-right">
                  {scan ? (
                    <span className="badge badge-success">
                      Scanned{scanTime ? ` at ${new Date(scanTime).toLocaleTimeString()}` : ''}
                    </span>
                  ) : missed ? (
                    <span className="badge badge-danger">Missed / Skipped</span>
                  ) : isCurrent ? (
                    <span className="badge badge-primary">Next Expected</span>
                  ) : (
                    <span className="badge badge-warning">Pending</span>
                  )}
                </div>
              </div>
            )
          })()}
        </div>
      )}
    </div>
  )
}
