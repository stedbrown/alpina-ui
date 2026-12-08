'use client'

import { useRef, useState } from 'react'
import { Collapsible, Field, Input, Stack, TextLink, Typography, type ResponsiveGridFields } from 'alpina-ui'
import { initialCopy, layouts, validateCompositionFields, type Copy, type Layout, type Surface } from './composition.js'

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

export function ProjectFile({ project, onOpen }: { project: StudioProject; onOpen: (project: StudioProject) => void }) {
  const request = useRef(0)
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const document = JSON.stringify({ format: 'alpina-grid-studio', version: 1, ...project }, null, 2) + '\n'
  async function open(file: File) {
    const current = ++request.current
    setError('')
    setStatus('Opening project…')
    try {
      const next = readProject(await file.text())
      if (current !== request.current) return
      onOpen(next)
      setStatus('Opened ' + file.name + '.')
    } catch (reason) {
      if (current !== request.current) return
      setStatus('')
      setError(reason instanceof SyntaxError ? 'The file contains invalid JSON.' :
        reason instanceof Error ? reason.message : 'The project could not be read.')
    }
  }
  return <Collapsible summary="Project file"><Stack gap={3} align="start">
    <Typography variant="caption">Save your text, surface and grid areas to continue editing here or on another computer.</Typography>
    <TextLink variant="action" download="composition.alpina.json"
      href={'data:application/json;charset=utf-8,' + encodeURIComponent(document)}>Save editable project</TextLink>
    <Field label="Open project file">{control => <Input {...control} type="file" accept=".json,application/json"
      onChange={event => {
        const file = event.currentTarget.files?.[0]
        event.currentTarget.value = ''
        if (file) void open(file)
      }} />}</Field>
    {error && <Typography role="alert">{error}</Typography>}
    <Typography variant="caption" role="status">{status}</Typography>
  </Stack></Collapsible>
}
