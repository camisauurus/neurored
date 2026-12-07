import { useRef, type ClipboardEvent, type KeyboardEvent } from 'react'
import { cx } from '@/lib/cx'

export const LARGO_CODIGO = 6

/**
 * Seis casillas para el código de la app autenticadora (A03).
 * Avanza sola al escribir, retrocede con Borrar y acepta pegar o autocompletar el código entero.
 */
export function CodigoOtp({
  digitos,
  onChange,
  invalido,
  describedBy,
}: {
  digitos: string[]
  onChange: (digitos: string[]) => void
  invalido?: boolean
  describedBy?: string
}) {
  const refs = useRef<(HTMLInputElement | null)[]>([])

  function enfocar(i: number) {
    refs.current[Math.max(0, Math.min(LARGO_CODIGO - 1, i))]?.focus()
  }

  function repartir(desde: number, texto: string) {
    const nuevos = [...digitos]
    const solo = texto.replace(/\D/g, '').slice(0, LARGO_CODIGO - desde)
    for (let k = 0; k < solo.length; k++) nuevos[desde + k] = solo[k]
    onChange(nuevos)
    enfocar(desde + solo.length)
  }

  function onInput(i: number, valor: string) {
    const solo = valor.replace(/\D/g, '')
    if (solo.length > 1) return repartir(i, solo) // autocompletado del sistema
    const nuevos = [...digitos]
    nuevos[i] = solo
    onChange(nuevos)
    if (solo) enfocar(i + 1)
  }

  function onKeyDown(i: number, e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Backspace' && !digitos[i] && i > 0) {
      e.preventDefault()
      const nuevos = [...digitos]
      nuevos[i - 1] = ''
      onChange(nuevos)
      enfocar(i - 1)
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault()
      enfocar(i - 1)
    } else if (e.key === 'ArrowRight') {
      e.preventDefault()
      enfocar(i + 1)
    }
  }

  function onPaste(i: number, e: ClipboardEvent<HTMLInputElement>) {
    e.preventDefault()
    repartir(i, e.clipboardData.getData('text'))
  }

  return (
    <div
      role="group"
      aria-label="Código de 6 dígitos"
      aria-describedby={describedBy}
      className="flex justify-center gap-2 lg:justify-between lg:gap-0"
    >
      {digitos.map((d, i) => (
        <input
          key={i}
          ref={(el) => {
            refs.current[i] = el
          }}
          value={d}
          onChange={(e) => onInput(i, e.target.value)}
          onKeyDown={(e) => onKeyDown(i, e)}
          onPaste={(e) => onPaste(i, e)}
          onFocus={(e) => e.target.select()}
          inputMode="numeric"
          autoComplete={i === 0 ? 'one-time-code' : 'off'}
          aria-label={`Dígito ${i + 1} de ${LARGO_CODIGO}`}
          aria-invalid={invalido || undefined}
          className={cx(
            'h-14 w-11 rounded-[10px] border-[1.2px] border-field bg-white text-center text-[20px] font-bold text-ink',
            'focus:border-2 focus:border-primary focus:outline-none lg:h-[60px] lg:w-[54px]',
            invalido && 'border-danger',
          )}
        />
      ))}
    </div>
  )
}
