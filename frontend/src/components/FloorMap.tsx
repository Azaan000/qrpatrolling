import { useRef, useState } from 'react'
import { formatLocalTime } from '../utils/dateTime'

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

interface Block3DProps {
  x: number
  y: number
  w: number
  h: number
  depth?: number
  topFill: string
  sideFill: string
  frontFill: string
  stroke?: string
  label?: string
  sublabel?: string
  labelColor?: string
  fontSize?: number
  vertical?: boolean
}

function Block3D({
  x,
  y,
  w,
  h,
  depth = 10,
  topFill,
  sideFill,
  frontFill,
  stroke = '#1e293b',
  label,
  sublabel,
  labelColor = '#1e293b',
  fontSize = 11,
  vertical = false,
}: Block3DProps) {
  const dx = Math.round(depth * 0.75)
  const dy = Math.round(depth * 0.85)
  const cx = x + w / 2
  const cy = y + h / 2

  return (
    <g>
      {/* Cast floor shadow */}
      <rect
        x={x + dx + 3}
        y={y + dy + 4}
        width={w}
        height={h}
        rx={4}
        fill="rgba(15, 23, 42, 0.24)"
      />
      {/* Right extruded side */}
      <polygon
        points={`${x + w},${y} ${x + w + dx},${y + dy} ${x + w + dx},${y + h + dy} ${x + w},${y + h}`}
        fill={sideFill}
        stroke={stroke}
        strokeWidth="1"
        strokeLinejoin="round"
      />
      {/* Bottom extruded front */}
      <polygon
        points={`${x},${y + h} ${x + w},${y + h} ${x + w + dx},${y + h + dy} ${x + dx},${y + h + dy}`}
        fill={frontFill}
        stroke={stroke}
        strokeWidth="1"
        strokeLinejoin="round"
      />
      {/* Top face */}
      <rect
        x={x}
        y={y}
        width={w}
        height={h}
        rx={3}
        fill={topFill}
        stroke={stroke}
        strokeWidth="1.2"
      />
      {/* Inner top highlight */}
      <line
        x1={x + 2}
        y1={y + 2}
        x2={x + w - 2}
        y2={y + 2}
        stroke="rgba(255,255,255,0.45)"
        strokeWidth="1.5"
      />
      {label && (
        <text
          x={cx}
          y={sublabel ? cy - 5 : cy}
          textAnchor="middle"
          dominantBaseline="central"
          fontSize={fontSize}
          fontWeight="700"
          fill={labelColor}
          transform={vertical ? `rotate(-90 ${cx} ${sublabel ? cy - 5 : cy})` : undefined}
        >
          {label}
        </text>
      )}
      {sublabel && (
        <text
          x={cx}
          y={cy + 9}
          textAnchor="middle"
          dominantBaseline="central"
          fontSize={Math.max(8, fontSize - 2)}
          fontWeight="600"
          fill={labelColor}
          opacity="0.85"
        >
          {sublabel}
        </text>
      )}
    </g>
  )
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
  const [hoverCoords, setHoverCoords] = useState<{ x: number; y: number } | null>(null)

  const getZoneLabel = (x: number, y: number) => {
    if (y > 885) return 'Bottom Utility Row / Gates'
    if (x < 265) return 'Rexene Plant'
    if (x < 680) return 'Stenter Machine'
    if (x < 880) return 'Dyeing & Chemicals'
    if (x < 1290) return 'Weaving Department'
    return 'Inspection & Storage'
  }

  const clientToSvgCoords = (clientX: number, clientY: number) => {
    if (!svgRef.current) return null
    const rect = svgRef.current.getBoundingClientRect()
    const vbX = 40
    const vbY = 140
    const vbW = 1470
    const vbH = 870
    const scale = Math.min(rect.width / vbW, rect.height / vbH)
    if (!scale) return null
    const offsetX = (rect.width - vbW * scale) / 2
    const offsetY = (rect.height - vbH * scale) / 2
    const rawX = vbX + (clientX - rect.left - offsetX) / scale
    const rawY = vbY + (clientY - rect.top - offsetY) / scale
    return {
      x: Math.round(Math.max(40, Math.min(1510, rawX))),
      y: Math.round(Math.max(140, Math.min(1010, rawY))),
    }
  }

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
    if (!onMapClick) return
    const coords = clientToSvgCoords(e.clientX, e.clientY)
    if (coords) onMapClick(coords)
  }

  const handleSvgMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!pinMode) return
    const coords = clientToSvgCoords(e.clientX, e.clientY)
    if (coords) setHoverCoords(coords)
  }

  return (
    <div
      className="relative w-full bg-card/50 rounded-2xl border-2 border-border/50 p-3 sm:p-4 overflow-hidden"
      style={{ transform: 'translateZ(0)', contain: 'layout paint' }}
    >
      {(enableZoom || onMapClick) && (
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="text-xs text-slate-400 flex flex-wrap items-center gap-2">
            <span>
              {pinMode
                ? 'Click or tap anywhere on the map to place the checkpoint pin'
                : routeSequenceIds
                ? 'Click checkpoint pins on the map to add or remove them from the route'
                : '3D Facility Floor Plan'}
            </span>
            {pinMode && hoverCoords && (
              <span className="px-2 py-0.5 rounded bg-slate-800 border border-cyan-500/40 font-mono text-[11px] text-cyan-200">
                X: {hoverCoords.x}, Y: {hoverCoords.y} · {getZoneLabel(hoverCoords.x, hoverCoords.y)}
              </span>
            )}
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
          onMouseMove={handleSvgMouseMove}
          onMouseLeave={() => setHoverCoords(null)}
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

        {/* 3D Extruded Floor Slab Base */}
        <polygon
          points="60,990 1480,990 1496,1006 76,1006"
          fill="#334155"
          stroke="#0f172a"
          strokeWidth="2"
        />
        <polygon
          points="1480,200 1496,216 1496,1006 1480,990"
          fill="#1e293b"
          stroke="#0f172a"
          strokeWidth="2"
        />
        <rect x="60" y="200" width="1420" height="790" fill="url(#floorGradient)" stroke="#1d2025" strokeWidth="3" />
        <rect x="60" y="200" width="1420" height="790" fill="url(#grid)" />

        {/* Dashed Department Dividers */}
        <line x1="255" y1="200" x2="255" y2="920" stroke="#64748b" strokeWidth="2" strokeDasharray="8 6" opacity="0.55" />
        <line x1="650" y1="200" x2="650" y2="920" stroke="#64748b" strokeWidth="2" strokeDasharray="8 6" opacity="0.55" />
        <line x1="875" y1="200" x2="875" y2="920" stroke="#64748b" strokeWidth="2" strokeDasharray="8 6" opacity="0.55" />
        <line x1="1295" y1="200" x2="1295" y2="920" stroke="#64748b" strokeWidth="2" strokeDasharray="8 6" opacity="0.55" />

        {/* Section headers + Supervisors */}
        <g textAnchor="middle">
          <text x="157" y="164" fontSize="22" fontWeight="700" fill="#00FFD4" filter="url(#strongGlow)">Rexene Plant</text>
          <text x="157" y="185" fontSize="12" fontWeight="500" fill="#94a3b8">Supervisor: Khurram</text>

          <text x="452" y="164" fontSize="22" fontWeight="700" fill="#00FFD4" filter="url(#strongGlow)">Stenter Machine</text>
          <text x="452" y="185" fontSize="12" fontWeight="500" fill="#94a3b8">Supervisor: Lab Hamza</text>

          <text x="762" y="164" fontSize="22" fontWeight="700" fill="#00FFD4" filter="url(#strongGlow)">Dyeing &amp; Chemicals</text>
          <text x="762" y="185" fontSize="12" fontWeight="500" fill="#94a3b8">Supervisor: Danish</text>

          <text x="1085" y="164" fontSize="22" fontWeight="700" fill="#00FFD4" filter="url(#strongGlow)">Weaving Department</text>
          <text x="1085" y="185" fontSize="12" fontWeight="500" fill="#94a3b8">Looms &amp; Extension</text>

          <text x="1392" y="164" fontSize="22" fontWeight="700" fill="#00FFD4" filter="url(#strongGlow)">Inspection</text>
          <text x="1392" y="185" fontSize="12" fontWeight="500" fill="#94a3b8">Supervisors: Murad / Amir</text>
        </g>

        {/* Yellow aisles with 3D bevel */}
        <rect x="272" y="256" width="1080" height="604" fill="none" stroke="#b45309" strokeWidth="24" opacity="0.55" />
        <rect x="272" y="256" width="1080" height="604" fill="none" stroke={YELLOW} strokeWidth="20" opacity="0.95" />
        <line x1="685" y1="256" x2="685" y2="860" stroke={YELLOW} strokeWidth="16" opacity="0.95" />
        <line x1="1062" y1="256" x2="1062" y2="860" stroke={YELLOW} strokeWidth="16" opacity="0.95" />
        <text x="875" y="861" textAnchor="middle" dominantBaseline="central" fontSize="11" fontWeight="700" fill="#1e293b">
          Underground Water Tank (33 x 55 ft)
        </text>

        {/* Rexene Plant 3D Machines */}
        <Block3D x={125} y={232} w={90} h={28} depth={8} topFill="#f5b8a8" sideFill="#c97a68" frontFill="#b36553" label="Winder" fontSize={11} />
        <Block3D x={125} y={272} w={90} h={265} depth={14} topFill="#f3a696" sideFill="#c97a68" frontFill="#b36553" label="Heating Chamber 2" vertical fontSize={12} />
        <Block3D x={125} y={550} w={90} h={24} depth={8} topFill="#f5b8a8" sideFill="#c97a68" frontFill="#b36553" label="2nd Coating Head" fontSize={9} />
        <Block3D x={125} y={586} w={90} h={28} depth={8} topFill="#f5b8a8" sideFill="#c97a68" frontFill="#b36553" label="Winder" fontSize={11} />
        <Block3D x={125} y={628} w={90} h={210} depth={14} topFill="#f3a696" sideFill="#c97a68" frontFill="#b36553" label="Heating Chamber 1" vertical fontSize={12} />
        <Block3D x={125} y={850} w={90} h={26} depth={8} topFill="#f5b8a8" sideFill="#c97a68" frontFill="#b36553" label="1st Coating Head" fontSize={9} />
        <Block3D x={58} y={705} w={30} h={165} depth={10} topFill="#e87968" sideFill="#b91c1c" frontFill="#991b1b" label="Electric Panel" labelColor="#fff" vertical fontSize={10} />

        {/* Stenter Machine 3D */}
        <Block3D x={395} y={280} w={185} h={52} depth={12} topFill="#f5b8a8" sideFill="#c97a68" frontFill="#b36553" label="Padder" fontSize={13} />
        <Block3D x={395} y={344} w={185} h={40} depth={12} topFill="#f5b8a8" sideFill="#c97a68" frontFill="#b36553" label="Entry" fontSize={13} />
        <Block3D x={395} y={396} w={185} h={305} depth={16} topFill="#f3a696" sideFill="#c97a68" frontFill="#b36553" label="5 Heating Chambers" fontSize={14} />
        <Block3D x={395} y={714} w={185} h={58} depth={12} topFill="#f5b8a8" sideFill="#c97a68" frontFill="#b36553" label="Exit" fontSize={13} />
        <Block3D x={615} y={355} w={34} h={96} depth={10} topFill="#e87968" sideFill="#b91c1c" frontFill="#991b1b" label="Electric Panel" labelColor="#fff" vertical fontSize={10} />

        {/* Dyeing & Chemicals 3D */}
        <g>
          {/* 3D Hydro Tank Cylinder */}
          <ellipse cx="728" cy="316" rx="38" ry="22" fill="#0369a1" stroke="#0f172a" strokeWidth="1.2" />
          <rect x="690" y="294" width="76" height="22" fill="#0284c7" />
          <ellipse cx="728" cy="294" rx="38" ry="22" fill="#7dd3fc" stroke="#0f172a" strokeWidth="1.2" />
          <text x="728" y="295" textAnchor="middle" dominantBaseline="central" fontSize="11" fontWeight="700" fill="#0f172a">Hydro Tank</text>
        </g>
        <Block3D x={695} y={360} w={132} h={32} depth={10} topFill="#e87968" sideFill="#b91c1c" frontFill="#991b1b" label="Dyeing Machine 1" labelColor="#fff" fontSize={11} />
        <Block3D x={695} y={418} w={132} h={32} depth={10} topFill="#e87968" sideFill="#b91c1c" frontFill="#991b1b" label="Dyeing Machine 2" labelColor="#fff" fontSize={11} />
        <Block3D x={832} y={295} w={34} h={195} depth={6} topFill="#ffffff" sideFill="#cbd5e1" frontFill="#94a3b8" label="Dyeing Machine Area" vertical fontSize={10} />
        <Block3D x={748} y={512} w={34} h={300} depth={6} topFill="#ffffff" sideFill="#cbd5e1" frontFill="#94a3b8" label="Chemical Storage Area" vertical fontSize={11} />
        {/* Chemical storage drums */}
        <Block3D x={700} y={560} w={28} h={34} depth={8} topFill="#fb923c" sideFill="#c2410c" frontFill="#9a3412" />
        <Block3D x={700} y={608} w={28} h={34} depth={8} topFill="#fb923c" sideFill="#c2410c" frontFill="#9a3412" />
        <Block3D x={700} y={656} w={28} h={34} depth={8} topFill="#fb923c" sideFill="#c2410c" frontFill="#9a3412" />
        <Block3D x={800} y={575} w={26} h={38} depth={8} topFill="#fb923c" sideFill="#c2410c" frontFill="#9a3412" />
        <Block3D x={800} y={630} w={26} h={38} depth={8} topFill="#fb923c" sideFill="#c2410c" frontFill="#9a3412" />

        {/* Weaving Department 3D */}
        <Block3D x={1095} y={208} w={175} h={30} depth={8} topFill="#f5b8a8" sideFill="#c97a68" frontFill="#b36553" label="Worker Washroom" fontSize={11} />
        <Block3D x={890} y={268} w={380} h={34} depth={6} topFill="#ffffff" sideFill="#cbd5e1" frontFill="#94a3b8" label="Weaving Machine Area" fontSize={13} />
        {[320, 445, 570].map((ly) => (
          <g key={ly}>
            <Block3D x={925} y={ly} w={38} h={58} depth={11} topFill="#a3e635" sideFill="#65a30d" frontFill="#4d7c0f" />
            <Block3D x={985} y={ly} w={38} h={58} depth={11} topFill="#a3e635" sideFill="#65a30d" frontFill="#4d7c0f" />
            <text x={974} y={ly + 73} textAnchor="middle" fontSize="10" fontWeight="600" fill="#1e293b">Loom (25 x 18 ft)</text>
          </g>
        ))}
        <Block3D x={925} y={695} w={38} h={58} depth={10} topFill="#7dd3fc" sideFill="#0284c7" frontFill="#0369a1" label="Utilities" fontSize={9} />
        <Block3D x={985} y={695} w={38} h={58} depth={10} topFill="#7dd3fc" sideFill="#0284c7" frontFill="#0369a1" />
        <Block3D x={1105} y={325} w={58} h={42} depth={10} topFill="#7dd3fc" sideFill="#0284c7" frontFill="#0369a1" label="AC" fontSize={11} />
        <Block3D x={1185} y={325} w={58} h={42} depth={10} topFill="#7dd3fc" sideFill="#0284c7" frontFill="#0369a1" label="Comp" fontSize={11} />
        <Block3D x={1095} y={530} w={155} h={245} depth={12} topFill="url(#hatch)" sideFill="#475569" frontFill="#334155" label="Extension Area" labelColor="#0f172a" vertical fontSize={14} />

        {/* Inspection & Storage 3D */}
        <Block3D x={1315} y={285} w={42} h={365} depth={8} topFill="#ffffff" sideFill="#cbd5e1" frontFill="#94a3b8" label="Inspection Area" vertical fontSize={13} />
        <Block3D x={1402} y={220} w={74} h={52} depth={10} topFill="#f5b8a8" sideFill="#c97a68" frontFill="#b36553" label="Stairs" fontSize={11} />
        <Block3D x={1412} y={298} w={38} h={38} depth={9} topFill="#7dd3fc" sideFill="#0284c7" frontFill="#0369a1" label="AC" fontSize={10} />
        <Block3D x={1412} y={352} w={38} h={36} depth={9} topFill="#7dd3fc" sideFill="#0284c7" frontFill="#0369a1" label="Fan" fontSize={10} />
        <Block3D x={1405} y={530} w={58} h={44} depth={10} topFill="#7dd3fc" sideFill="#0284c7" frontFill="#0369a1" label="Water" fontSize={11} />
        <Block3D x={1405} y={588} w={58} h={48} depth={10} topFill="#7dd3fc" sideFill="#0284c7" frontFill="#0369a1" label="Storage" fontSize={10} />

        {/* Bottom Utility Row & Gates 3D */}
        <Block3D x={60} y={938} w={130} h={50} depth={10} topFill="#bfe3e8" sideFill="#0e7490" frontFill="#155e75" label="Stairs" fontSize={12} />
        <Block3D x={218} y={930} w={66} h={48} depth={10} topFill="#7dd3fc" sideFill="#0284c7" frontFill="#0369a1" label="Cargo Lift" fontSize={10} />
        <Block3D x={297} y={926} w={98} h={42} depth={10} topFill="#f2bfa6" sideFill="#c97a68" frontFill="#b36553" label="Gate #01" fontSize={11} />
        <Block3D x={410} y={922} w={220} h={56} depth={12} topFill="#f5b8a8" sideFill="#c97a68" frontFill="#b36553" label="KE Sub Station" fontSize={13} />
        <Block3D x={665} y={920} w={78} h={52} depth={12} topFill="#7dd3fc" sideFill="#0284c7" frontFill="#0369a1" label="🔥 Boiler" fontSize={11} />
        <Block3D x={790} y={928} w={76} h={44} depth={10} topFill="#86efac" sideFill="#16a34a" frontFill="#15803d" label="Server Room" fontSize={10} />
        <Block3D x={910} y={928} w={68} h={44} depth={10} topFill="#7dd3fc" sideFill="#0284c7" frontFill="#0369a1" label="Cooling Tower" fontSize={9} />
        <Block3D x={986} y={928} w={72} h={44} depth={10} topFill="#86efac" sideFill="#16a34a" frontFill="#15803d" label="Tumbler" fontSize={10} />
        <Block3D x={1195} y={925} w={102} h={44} depth={10} topFill={YELLOW} sideFill="#b45309" frontFill="#92400e" label="Security & Fire" fontSize={10} />
        <Block3D x={1308} y={920} w={72} h={48} depth={10} topFill="#f2bfa6" sideFill="#c97a68" frontFill="#b36553" label="Gate #02" fontSize={11} />
        <Block3D x={1418} y={925} w={60} h={48} depth={10} topFill="#7dd3fc" sideFill="#0284c7" frontFill="#0369a1" label="Cargo Lift" fontSize={10} />

        {/* Live Hover Crosshair in Pin Mode */}
        {pinMode && hoverCoords && (
          <g style={{ pointerEvents: 'none' }}>
            <line x1={hoverCoords.x} y1={200} x2={hoverCoords.x} y2={990} stroke="#00FFD4" strokeWidth="1.5" strokeDasharray="6 4" opacity="0.7" />
            <line x1={60} y1={hoverCoords.y} x2={1480} y2={hoverCoords.y} stroke="#00FFD4" strokeWidth="1.5" strokeDasharray="6 4" opacity="0.7" />
            <circle cx={hoverCoords.x} cy={hoverCoords.y} r="10" fill="none" stroke="#00FFD4" strokeWidth="2" />
          </g>
        )}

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
                      Scanned{scanTime ? ` at ${formatLocalTime(scanTime, '')}` : ''}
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
