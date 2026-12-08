'use client'

import { useState, type FormEvent } from 'react'
import { Button, Field, Stack, Textarea, Typography, defineGridFields, type ResponsiveGridFields } from 'alpina-ui'
import { labels } from './composition.js'

const sizes = { small: 'Small', medium: 'Medium · 36rem', large: 'Large · 54rem' }
const breakpoints = ['small', 'medium', 'large'] as const

export function FieldEditor({ fields, onApply }: { fields: ResponsiveGridFields; onApply: (fields: ResponsiveGridFields) => void }) {
  const [draft, setDraft] = useState(() => ({
    small: fields.small.join('\n'), medium: fields.medium?.join('\n') ?? '', large: fields.large?.join('\n') ?? '',
  }))
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  function apply(event: FormEvent) {
    event.preventDefault()
    try {
      const rows = (text: string) => text.trim().split(/\r?\n/).map(row => row.trim())
      const next = defineGridFields({
        small: rows(draft.small),
        ...(draft.medium.trim() && { medium: rows(draft.medium) }),
        ...(draft.large.trim() && { large: rows(draft.large) }),
      })
      const actual = new Set(next.small.join(' ').split(/\s+/).filter(field => field !== '.'))
      if (actual.size !== Object.keys(labels).length || Object.keys(labels).some(name => !actual.has(name)))
        throw new Error('Include series, issue, title, note and place in each layout.')
      onApply(next)
      setError('')
      setMessage('Layout applied.')
    } catch (reason) {
      setMessage('')
      setError(reason instanceof Error ? reason.message : 'Check the grid areas.')
    }
  }
  return <Stack asChild gap={3}><form onSubmit={apply} aria-label="Grid areas">
    <Typography variant="caption">Use series, issue, title, note and place. Each line is one row. Repeat a name to span cells or use a dot for an empty cell. A blank medium or large layout inherits the previous size.</Typography>
    {breakpoints.map(size => <Field key={size} label={sizes[size]}>{control =>
      <Textarea {...control} rows={3} spellCheck={false} value={draft[size]} onChange={event => {
        setDraft({ ...draft, [size]: event.target.value })
        setError('')
        setMessage('')
      }} />
    }</Field>)}
    {error && <Typography role="alert">{error}</Typography>}
    <Button type="submit" variant="secondary">Apply grid</Button>
    <Typography variant="caption" role="status">{message}</Typography>
  </form></Stack>
}
