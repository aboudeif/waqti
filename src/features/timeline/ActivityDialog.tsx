import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Dices, Trash2 } from 'lucide-react'
import { formatMinutes } from '../../lib/time/timeService'
import { MINUTES_PER_DAY } from '../../lib/time/timeConstants'
import { DEFAULT_COLOR_ID, PALETTE, randomColorId } from './palette'
import { MIN_DURATION_MINUTES } from './layout'

/**
 * Create / edit activity dialog (doc 02 FR-A2).
 * Name, start/end (exact minutes via time inputs), computed duration,
 * color swatches + random, optional description, save/cancel.
 * An end time at or before the start means the activity crosses midnight.
 */

export interface ActivityFormData {
  title: string
  description: string
  startMin: number
  endMin: number
  colorId: string
}

export interface ActivityDialogProps {
  open: boolean
  mode: 'create' | 'edit'
  initial: ActivityFormData
  onSave: (data: ActivityFormData) => void
  onClose: () => void
  onDelete?: () => void
}

function toTimeInput(minutes: number): string {
  const m = ((minutes % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}

function fromTimeInput(value: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value)
  if (!match) return null
  const h = Number(match[1])
  const m = Number(match[2])
  if (h < 0 || h > 23 || m < 0 || m > 59) return null
  return h * 60 + m
}

export function ActivityDialog({
  open,
  mode,
  initial,
  onSave,
  onClose,
  onDelete,
}: ActivityDialogProps) {
  const { t } = useTranslation('timeline')
  const [title, setTitle] = useState(initial.title)
  const [description, setDescription] = useState(initial.description)
  const [startInput, setStartInput] = useState(toTimeInput(initial.startMin))
  const [endInput, setEndInput] = useState(toTimeInput(initial.endMin))
  const [colorId, setColorId] = useState(initial.colorId || DEFAULT_COLOR_ID)
  const [error, setError] = useState('')
  const titleRef = useRef<HTMLInputElement>(null)

  // Reset the form whenever a different activity / span is opened.
  // Render-phase adjustment (React docs "adjusting state when props
  // change"): the parent passes a stable `initial` object per dialog open,
  // so typing never resets the form mid-edit.
  const [prevInitial, setPrevInitial] = useState(initial)
  if (prevInitial !== initial) {
    setPrevInitial(initial)
    setTitle(initial.title)
    setDescription(initial.description)
    setStartInput(toTimeInput(initial.startMin))
    setEndInput(toTimeInput(initial.endMin))
    setColorId(initial.colorId || DEFAULT_COLOR_ID)
    setError('')
  }

  // Focus the name field when the dialog opens (no autoFocus prop: a11y).
  useEffect(() => {
    if (open) titleRef.current?.focus()
  }, [open])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null

  const startMin = fromTimeInput(startInput)
  const endMinRaw = fromTimeInput(endInput)
  const spansMidnight =
    startMin !== null && endMinRaw !== null && endMinRaw <= startMin
  const endMin =
    endMinRaw === null
      ? null
      : spansMidnight
        ? endMinRaw + MINUTES_PER_DAY
        : endMinRaw
  const durationMin =
    startMin !== null && endMin !== null ? Math.max(endMin - startMin, 0) : null

  const handleSave = (): void => {
    if (!title.trim()) {
      setError(
        t('create.titleRequired', 'Please enter a name for the activity.'),
      )
      return
    }
    if (
      startMin === null ||
      endMin === null ||
      durationMin === null ||
      durationMin < MIN_DURATION_MINUTES
    ) {
      setError(
        t('create.invalidTime', 'Please enter a valid start and end time.'),
      )
      return
    }
    onSave({
      title: title.trim(),
      description: description.trim(),
      startMin,
      endMin,
      colorId,
    })
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={
          mode === 'create'
            ? t('create.title', 'New activity')
            : t('edit.title', 'Edit activity')
        }
        className="w-full max-w-md rounded-xl bg-white p-5 text-neutral-900 shadow-xl dark:bg-neutral-900 dark:text-neutral-100"
      >
        <h2 className="mb-4 text-lg font-semibold">
          {mode === 'create'
            ? t('create.title', 'New activity')
            : t('edit.title', 'Edit activity')}
        </h2>

        <label className="mb-3 block">
          <span className="mb-1 block text-sm font-medium">
            {t('create.name', 'Name')}
          </span>
          <input
            ref={titleRef}
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={t('create.namePlaceholder', 'e.g. Morning workout')}
            className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-500 dark:border-neutral-600 dark:bg-neutral-800"
          />
        </label>

        <div className="mb-3 grid grid-cols-2 gap-3">
          <label className="block">
            <span className="mb-1 block text-sm font-medium">
              {t('create.start', 'Start')}
            </span>
            <input
              type="time"
              step={60}
              value={startInput}
              onChange={(e) => setStartInput(e.target.value)}
              className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-500 dark:border-neutral-600 dark:bg-neutral-800"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-sm font-medium">
              {t('create.end', 'End')}
            </span>
            <input
              type="time"
              step={60}
              value={endInput}
              onChange={(e) => setEndInput(e.target.value)}
              className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-500 dark:border-neutral-600 dark:bg-neutral-800"
            />
          </label>
        </div>

        <p
          className="mb-3 text-sm text-neutral-600 dark:text-neutral-300"
          aria-live="polite"
        >
          {durationMin !== null
            ? t('create.duration', 'Duration: {{minutes}} minutes', {
                minutes: durationMin,
              })
            : t('create.durationUnknown', 'Duration: —')}
          {spansMidnight
            ? ` · ${t('create.spansMidnight', 'ends next day')}`
            : ''}
          {startMin !== null
            ? ` · ${formatMinutes(startMin)} – ${endMinRaw !== null ? formatMinutes(endMinRaw) : '—'}`
            : ''}
        </p>

        <fieldset className="mb-3">
          <legend className="mb-1 text-sm font-medium">
            {t('create.color', 'Color')}
          </legend>
          <div
            className="flex flex-wrap items-center gap-2"
            role="group"
            aria-label={t('create.color', 'Color')}
          >
            {PALETTE.map((c) => (
              <button
                key={c.id}
                type="button"
                aria-label={t(c.nameKey)}
                aria-pressed={colorId === c.id}
                title={t(c.nameKey)}
                onClick={() => setColorId(c.id)}
                className={`h-8 w-8 rounded-full border-2 ${colorId === c.id ? 'border-neutral-900 dark:border-white' : 'border-transparent'}`}
                style={{ backgroundColor: c.light.border }}
              />
            ))}
            <button
              type="button"
              onClick={() => setColorId(randomColorId(colorId))}
              aria-label={t('create.randomColor', 'Random color')}
              title={t('create.randomColor', 'Random color')}
              className="flex h-8 w-8 items-center justify-center rounded-full border border-neutral-300 text-neutral-600 hover:bg-neutral-100 dark:border-neutral-600 dark:text-neutral-300 dark:hover:bg-neutral-800"
            >
              <Dices size={16} aria-hidden />
            </button>
          </div>
        </fieldset>

        <label className="mb-4 block">
          <span className="mb-1 block text-sm font-medium">
            {t('create.description', 'Description (optional)')}
          </span>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={2}
            className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-500 dark:border-neutral-600 dark:bg-neutral-800"
          />
        </label>

        {error ? (
          <p
            role="alert"
            className="mb-3 text-sm text-red-600 dark:text-red-400"
          >
            {error}
          </p>
        ) : null}

        <div className="flex items-center justify-between gap-2">
          {mode === 'edit' && onDelete ? (
            <button
              type="button"
              onClick={onDelete}
              className="flex items-center gap-1 rounded-lg px-3 py-2 text-sm font-medium text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950"
            >
              <Trash2 size={16} aria-hidden />
              {t('edit.delete', 'Delete')}
            </button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-neutral-300 px-4 py-2 text-sm font-medium hover:bg-neutral-100 dark:border-neutral-600 dark:hover:bg-neutral-800"
            >
              {t('create.cancel', 'Cancel')}
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
            >
              {t('create.save', 'Save')}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
