'use client'

import { useRef, useState } from 'react'
import { Collapsible, Field, Input, Stack, TextLink, Typography, type ResponsiveGridFields } from 'alpina-ui'
import { initialCopy, layouts, validateCompositionFields, type Copy, type Layout, type Surface } from './composition.js'

import { messages, type StudioLocale } from './messages.js'

export interface StudioProject {
  layout: Layout | 'Custom'
  custom?: ResponsiveGridFields
  copy: Copy
  surface: Surface
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function readRows(value: unknown): string[] {
  if (!Array.isArray(value) || !value.length || !value.every(row => typeof row === 'string'))
    throw new Error('Each grid size needs an array of text rows.')
  return value
}

function readProject(text: string): StudioProject {
  const data: unknown = JSON.parse(text)
  if (!isRecord(data) || data.format !== 'alpina-grid-studio' || data.version !== 1)
    throw new Error('Choose a version 1 Grid studio project.')
  if (typeof data.layout !== 'string' || !(data.layout === 'Custom' || Object.hasOwn(layouts, data.layout)))
    throw new Error('Unknown layout.')
  if (data.surface !== 'accent' && data.surface !== 'ink' && data.surface !== 'paper')
    throw new Error('Unknown paper and ink setting.')
  const copy = { ...initialCopy }
  for (const name of Object.keys(copy) as (keyof Copy)[]) {
    const value = isRecord(data.copy) && data.copy[name]
    if (typeof value !== 'string') throw new Error('Missing text for ' + name + '.')
    copy[name] = value
  }
  let custom: ResponsiveGridFields | undefined
  if (data.custom !== undefined || data.layout === 'Custom') {
    if (!isRecord(data.custom)) throw new Error('The custom layout needs grid areas.')
    custom = validateCompositionFields({
      small: readRows(data.custom.small),
      ...(data.custom.medium !== undefined && { medium: readRows(data.custom.medium) }),
      ...(data.custom.large !== undefined && { large: readRows(data.custom.large) }),
    })
  }
  return { layout: data.layout as StudioProject['layout'], surface: data.surface, copy, custom }
}

export function ProjectFile({ project, onOpen, locale }: { locale: StudioLocale; project: StudioProject; onOpen: (project: StudioProject) => void }) {
  const msg = messages[locale]
  const request = useRef(0)
  const [status, setStatus] = useState<'idle' | 'opening' | 'opened' | 'invalid'>('idle')
  const [filename, setFilename] = useState('')
  const document = JSON.stringify({ format: 'alpina-grid-studio', version: 1, ...project }, null, 2) + '\n'
  async function open(file: File) {
    const current = ++request.current
    setStatus('opening')
    try {
      const next = readProject(await file.text())
      if (current !== request.current) return
      onOpen(next)
      setFilename(file.name)
      setStatus('opened')
    } catch {
      if (current !== request.current) return
      setStatus('invalid')
    }
  }
  return <Collapsible summary={msg.project}><Stack gap={3} align="start">
    <Typography variant="caption">{msg.saveHelp}</Typography>
    <TextLink variant="action" download="composition.alpina.json"
      href={'data:application/json;charset=utf-8,' + encodeURIComponent(document)}>{msg.save}</TextLink>
    <Field label={msg.open}>{control => <Input {...control} type="file" accept=".json,application/json"
      onChange={event => {
        const file = event.currentTarget.files?.[0]
        event.currentTarget.value = ''
        if (file) void open(file)
      }} />}</Field>
    {status === 'invalid' && <Typography role="alert">{msg.invalidFile}</Typography>}
    <Typography variant="caption" role="status">{status === 'opening' ? msg.opening : status === 'opened' ? msg.opened + ' ' + filename + '.' : ''}</Typography>
  </Stack></Collapsible>
}
