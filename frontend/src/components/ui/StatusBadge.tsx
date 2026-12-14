interface StatusBadgeProps {
  status: string
  className?: string
}

export function StatusBadge({ status, className = '' }: StatusBadgeProps) {
  const getStatusStyle = (status: string) => {
    const normalized = status.toLowerCase()

    // Success states
    if (['approved', 'active', 'scanned', 'completed', 'on_time', 'present'].includes(normalized)) {
      return 'badge-success'
    }

    // Warning states
    if (['pending', 'late', 'queued', 'in_progress'].includes(normalized)) {
      return 'badge-warning'
    }

    // Danger states
    if (['rejected', 'missed', 'incident', 'absent', 'critical'].includes(normalized)) {
      return 'badge-danger'
    }

    // Info states
    if (['scheduled', 'upcoming', 'info'].includes(normalized)) {
      return 'badge-info'
    }

    // Neutral/default
    return 'badge-neutral'
  }

  const getStatusLabel = (status: string) => {
    return status.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
  }

  return (
    <span className={`badge ${getStatusStyle(status)} ${className}`}>
      {getStatusLabel(status)}
    </span>
  )
}
