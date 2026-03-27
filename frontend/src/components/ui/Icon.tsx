interface IconProps {
  name: string
  className?: string
  fill?: boolean
  size?: number
}

export function Icon({ name, className = '', fill = false, size = 24 }: IconProps) {
  return (
    <span
      className={`mso ${className}`}
      style={{
        fontSize: size,
        fontVariationSettings: `'FILL' ${fill ? 1 : 0}, 'wght' 400, 'GRAD' 0, 'opsz' ${size}`,
      }}
    >
      {name}
    </span>
  )
}
