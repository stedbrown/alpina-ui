'use client'

import { useState, type FormEvent } from 'react'
import { Button, Field, Stack, Textarea, Typography, type ResponsiveGridFields } from 'alpina-ui'
import { validateCompositionFields } from './composition.js'

import { messages, type StudioLocale } from './messages.js'

const breakpoints = ['small', 'medium', 'large'] as const

export function FieldEditor({ fields, onApply, locale }: { locale: StudioLocale; fields: ResponsiveGridFields; onApply: (fields: ResponsiveGridFields) => void }) {
  const msg = messages[locale]
  const [draft, setDraft] = useState(() => ({
    small: fields.small.join('\n'), medium: fields.medium?.join('\n') ?? '', large: fields.large?.join('\n') ?? '',
  }))
  const [result, setResult] = useState<'idle' | 'valid' | 'invalid'>('idle')
  function apply(event: FormEvent) {
    event.preventDefault()
    try {
      const rows = (text: string) => text.trim().split(/\r?\n/).map(row => row.trim())
      const next = validateCompositionFields({
        small: rows(draft.small),
        ...(draft.medium.trim() && { medium: rows(draft.medium) }),
        ...(draft.large.trim() && { large: rows(draft.large) }),
      })
      onApply(next)
      setResult('valid')
    } catch {
      setResult('invalid')
    }
  }
  return <Stack asChild gap={3}><form onSubmit={apply} aria-label={msg.areas}>
    <Typography variant="caption">{msg.areaHelp} {msg.tokens}</Typography>
    {breakpoints.map(size => <Field key={size} label={msg[size]}>{control =>
      <Textarea {...control} rows={3} spellCheck={false} value={draft[size]} onChange={event => {
        setDraft({ ...draft, [size]: event.target.value })
        setResult('idle')
      }} />
    }</Field>)}
    {result === 'invalid' && <Typography role="alert">{msg.invalidAreas}</Typography>}
    <Button type="submit" variant="secondary">{msg.apply}</Button>
    <Typography variant="caption" role="status">{result === 'valid' && msg.applied}</Typography>
  </form></Stack>
}
