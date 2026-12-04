import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { Link, type LinkProps } from 'react-router'
import { buttonClass, type ButtonStyleProps } from './buttonClass'

type CommonProps = ButtonStyleProps & { icon?: ReactNode }

export function Button({
  variant,
  size,
  block,
  icon,
  className,
  children,
  type = 'button',
  ...props
}: CommonProps & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type={type} className={buttonClass({ variant, size, block }, className)} {...props}>
      {icon}
      {children}
    </button>
  )
}

export function ButtonLink({ variant, size, block, icon, className, children, ...props }: CommonProps & LinkProps) {
  return (
    <Link className={buttonClass({ variant, size, block }, className)} {...props}>
      {icon}
      {children}
    </Link>
  )
}
