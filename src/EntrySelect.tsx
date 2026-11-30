import { useEffect, useId, useRef, useState } from 'react'
import { Check, ChevronDown } from 'lucide-react'

interface Props {
  name: string
  label: string
  value: string
  choices: string[]
  customLabel?: string
  onChange: (value: string) => void
}

export function EntrySelect({ name, label, value, choices, customLabel, onChange }: Props) {
  const id = useId()
  const [custom, setCustom] = useState(false)
  const [active, setActive] = useState<number | null>(null)
  const [above, setAbove] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const root = useRef<HTMLDivElement>(null)
  const values = ['', ...choices]
  if (!custom && !values.includes(value)) values.push(value)
  const labels = values.map((v) => v || 'Ukjent')
  if (customLabel) labels.push(customLabel + ' …')
  const selected = custom ? values.length : values.indexOf(value)

  function choose(index: number) {
    setCustom(index === values.length)
    onChange(values[index] ?? '')
    setActive(null)
  }

  function open() {
    const bounds = trigger.current!.getBoundingClientRect()
    const bottom = trigger.current!.closest('dialog')!.getBoundingClientRect().bottom
    setAbove(bottom - bounds.bottom < labels.length * 40 + 14)
    setActive(selected)
  }

  const isOpen = active !== null
  useEffect(() => {
    if (!isOpen) return
    const closeOutside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setActive(null)
    }
    document.addEventListener('pointerdown', closeOutside)
    return () => document.removeEventListener('pointerdown', closeOutside)
  }, [isOpen])
  useEffect(() => {
    if (active !== null) list.current?.children[active]?.scrollIntoView({ block: 'nearest' })
  }, [active])

  return (
    <div className="jf-field" ref={root}>
      <label id={id + '-label'} htmlFor={id + '-native'} onClick={() => trigger.current?.focus()}>
        {label}
      </label>
      <input type="hidden" name={name} value={value} />
      <select
        id={id + '-native'}
        className="jf-native-choice"
        value={selected}
        onChange={(event) => choose(event.currentTarget.selectedIndex)}
      >
        {labels.map((text, i) => (
          <option key={i} value={i}>
            {text}
          </option>
        ))}
      </select>
      <div className="jf-desktop-choice">
        <button
          type="button"
          ref={trigger}
          role="combobox"
          aria-labelledby={id + '-label'}
          aria-controls={id + '-list'}
          aria-expanded={isOpen}
          aria-activedescendant={isOpen ? id + '-option-' + active : undefined}
          onClick={() => (isOpen ? setActive(null) : open())}
          onBlur={() => setActive(null)}
          onKeyDown={(event) => {
            if (event.key === 'Escape' && isOpen) {
              event.preventDefault()
              event.stopPropagation()
              setActive(null)
            } else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
              event.preventDefault()
              if (!isOpen) open()
              const index = active ?? selected
              if (event.key === 'Home') setActive(0)
              else if (event.key === 'End') setActive(labels.length - 1)
              else
                setActive(
                  Math.max(
                    0,
                    Math.min(labels.length - 1, index + (event.key === 'ArrowDown' ? 1 : -1)),
                  ),
                )
            } else if (active !== null && ['Enter', ' '].includes(event.key)) {
              event.preventDefault()
              choose(active)
            } else if (active !== null && event.key === 'Tab') {
              choose(active)
            } else if (
              event.key.length === 1 &&
              event.key.trim() &&
              !event.metaKey &&
              !event.ctrlKey
            ) {
              const match = labels.findIndex((text) =>
                text.toLowerCase().startsWith(event.key.toLowerCase()),
              )
              if (match >= 0) {
                if (isOpen) setActive(match)
                else choose(match)
              }
            }
          }}
        >
          <span>{labels[selected]}</span>
          <ChevronDown size={17} aria-hidden="true" />
        </button>
        <ul
          id={id + '-list'}
          ref={list}
          role="listbox"
          aria-labelledby={id + '-label'}
          hidden={!isOpen}
          data-above={above}
        >
          {labels.map((text, i) => (
            <li
              role="option"
              id={id + '-option-' + i}
              key={i}
              aria-selected={selected === i}
              data-active={active === i}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => choose(i)}
            >
              {text}
              {selected === i && <Check size={16} aria-hidden="true" />}
            </li>
          ))}
        </ul>
      </div>
      {custom && (
        <input
          aria-label={customLabel}
          autoFocus
          maxLength={80}
          value={value}
          onChange={(event) => onChange(event.currentTarget.value)}
        />
      )}
    </div>
  )
}
