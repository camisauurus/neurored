import {
  useId,
  useState,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react'
import { ChevronDown, Eye, EyeOff } from 'lucide-react'
import { cx } from '@/lib/cx'

/** Campo del Figma (A01): 52 px de alto, radio 16, borde de 1,2 px #D5DCE4. */
const control =
  'w-full rounded-control border-[1.2px] border-field bg-white px-[14px] text-[15px] text-ink placeholder:text-subtle focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25 aria-invalid:border-danger'

interface FieldShellProps {
  label: string
  hint?: ReactNode
  error?: string
  id: string
  children: ReactNode
}

function FieldShell({ label, hint, error, id, children }: FieldShellProps) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-[13px] font-bold text-ink">
        {label}
      </label>
      {children}
      {error ? (
        <p id={`${id}-error`} className="text-[13px] text-danger">
          {error}
        </p>
      ) : (
        hint && (
          <p id={`${id}-hint`} className="text-[12px] text-muted">
            {hint}
          </p>
        )
      )}
    </div>
  )
}

function describedBy(id: string, error?: string, hint?: ReactNode) {
  return error ? `${id}-error` : hint ? `${id}-hint` : undefined
}

type TextFieldProps = { label: string; hint?: ReactNode; error?: string } & InputHTMLAttributes<HTMLInputElement>

export function TextField({ label, hint, error, className, id, ...props }: TextFieldProps) {
  const autoId = useId()
  const fieldId = id ?? autoId
  return (
    <FieldShell label={label} hint={hint} error={error} id={fieldId}>
      <input
        id={fieldId}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(fieldId, error, hint)}
        className={cx(control, 'h-[52px]', className)}
        {...props}
      />
    </FieldShell>
  )
}

/** Contraseña con el ojo para mostrarla u ocultarla (A01). */
export function PasswordField({ label, hint, error, className, id, ...props }: Omit<TextFieldProps, 'type'>) {
  const autoId = useId()
  const fieldId = id ?? autoId
  const [visible, setVisible] = useState(false)
  const Icon = visible ? EyeOff : Eye
  return (
    <FieldShell label={label} hint={hint} error={error} id={fieldId}>
      <div className="relative">
        <input
          id={fieldId}
          type={visible ? 'text' : 'password'}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(fieldId, error, hint)}
          className={cx(control, 'h-[52px] pr-12', className)}
          {...props}
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? 'Ocultar contraseña' : 'Mostrar contraseña'}
          aria-pressed={visible}
          className="absolute inset-y-0 right-1 flex w-11 items-center justify-center rounded-control text-muted hover:text-ink"
        >
          <Icon className="size-[18px]" strokeWidth={1.8} aria-hidden />
        </button>
      </div>
    </FieldShell>
  )
}

type TextAreaProps = { label: string; hint?: ReactNode; error?: string } & TextareaHTMLAttributes<HTMLTextAreaElement>

export function TextArea({ label, hint, error, className, id, ...props }: TextAreaProps) {
  const autoId = useId()
  const fieldId = id ?? autoId
  return (
    <FieldShell label={label} hint={hint} error={error} id={fieldId}>
      <textarea
        id={fieldId}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(fieldId, error, hint)}
        className={cx(control, 'min-h-28 py-3', className)}
        {...props}
      />
    </FieldShell>
  )
}

type SelectFieldProps = { label: string; hint?: ReactNode; error?: string } & SelectHTMLAttributes<HTMLSelectElement>

/** Lista desplegable con la flecha del Figma (C07, B18). */
export function SelectField({ label, hint, error, className, id, children, ...props }: SelectFieldProps) {
  const autoId = useId()
  const fieldId = id ?? autoId
  return (
    <FieldShell label={label} hint={hint} error={error} id={fieldId}>
      <div className="relative">
        <select
          id={fieldId}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(fieldId, error, hint)}
          className={cx(control, 'h-[52px] appearance-none pr-11', className)}
          {...props}
        >
          {children}
        </select>
        <ChevronDown className="pointer-events-none absolute top-1/2 right-4 size-5 -translate-y-1/2 text-muted" aria-hidden />
      </div>
    </FieldShell>
  )
}
