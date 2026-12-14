import { LucideIcon, LucideProps } from 'lucide-react'

interface IconProps extends Omit<LucideProps, 'ref'> {
  icon: LucideIcon
  'aria-hidden'?: boolean
  'aria-label'?: string
}

export function Icon({ icon: IconComponent, ...props }: IconProps) {
  return <IconComponent {...props} />
}
