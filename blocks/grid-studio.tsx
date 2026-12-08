'use client'

import { useState } from 'react'
import {
  CodeBlock, Collapsible, Field, Grid, GridItem, GridSpecimen, Input, Select, Stack, Switch,
  Textarea, TextLink, ToggleGroup, Typography, type ResponsiveGridFields,
} from 'alpina-ui'
import { FieldEditor } from './grid-studio/field-editor.js'
import { ProjectFile } from './grid-studio/project-file.js'
import {
  CompositionPreview, compositionSource, initialCopy, labels, layouts, type Copy, type Layout, type Surface,
} from './grid-studio/composition.js'

const surfaces: readonly Surface[] = ['accent', 'paper', 'ink']
const names = { accent: 'Signal', paper: 'Paper', ink: 'Ink' }
const widths = [{ value: 'auto', label: 'Fluid' }, { value: '360', label: '360 px' },
  { value: '720', label: '720 px' }, { value: '1080', label: '1080 px' }]
const textFields = ['title', 'series', 'issue', 'place', 'note'] as const

export interface GridStudioBlockProps {
  initialLayout?: Layout
  initialSurface?: Surface
  initialContent?: Partial<Copy>
}

export function GridStudioBlock({ initialLayout = 'Cover', initialSurface = 'paper', initialContent }: GridStudioBlockProps = {}) {
  const [layout, setLayout] = useState<Layout | 'Custom'>(initialLayout)
  const [custom, setCustom] = useState<ResponsiveGridFields>()
  const [editorVersion, setEditorVersion] = useState(0)
  const [surface, setSurface] = useState(initialSurface)
  const [copy, setCopy] = useState({ ...initialCopy, ...initialContent })
  const [width, setWidth] = useState('auto')
  const [guides, setGuides] = useState(false)
  const fields = layout === 'Custom' ? custom! : layouts[layout]
  const composition = { fields, surface, copy }
  const source = compositionSource(composition)
  const download = 'data:text/plain;charset=utf-8,' + encodeURIComponent(source)

  function edit(field: keyof Copy, value: string) {
    setCopy(current => ({ ...current, [field]: value }))
  }

  return <Grid as="main" width="site" space="section" align="start">
    <GridItem medium={5} large={8} rule="section">
      <Stack gap={2}>
        <Typography as="h1" variant="display">Grid studio</Typography>
        <Typography measure="narrow">Compose a responsive editorial page and take its React source into your project.</Typography>
      </Stack>
    </GridItem>
    <GridItem medium={3} large={4} rule="section">
      <TextLink variant="action" href={download} download="Composition.tsx">Download TSX ↓</TextLink>
    </GridItem>
    <GridItem medium={8} large={8}>
      <Stack gap={3}>
        <GridSpecimen label="Composition preview" width={width === 'auto' ? 'auto' : Number(width)}>
          <CompositionPreview {...composition} guides={guides} />
        </GridSpecimen>
        <Stack direction="row" justify="space-between" gap={3}>
          <ToggleGroup label="Preview width" options={widths} value={[width]}
            onValueChange={([value]) => { if (value) setWidth(value) }} />
          <Switch checked={guides} onChange={event => setGuides(event.target.checked)}>Show grid</Switch>
        </Stack>
        <Collapsible summary="React source">
          <CodeBlock code={source} label="Composition.tsx" />
        </Collapsible>
        <ProjectFile project={{ layout, custom, surface, copy }} onOpen={project => {
          setCustom(project.custom)
          setLayout(project.layout)
          setSurface(project.surface)
          setCopy(project.copy)
          setEditorVersion(version => version + 1)
        }} />
      </Stack>
    </GridItem>
    <GridItem medium={8} large={4}>
      <Stack gap={4}>
        <Field label="Layout">{control =>
          <Select {...control} value={layout} onChange={event => {
            setLayout(event.target.value as typeof layout)
            setEditorVersion(version => version + 1)
          }}>
            {Object.keys(layouts).map(name => <option key={name}>{name}</option>)}
            {custom && <option>Custom</option>}
          </Select>
        }</Field>
        <ToggleGroup label="Paper and ink" options={surfaces.map(value => ({ value, label: names[value] }))}
          value={[surface]} onValueChange={([value]) => { if (value) setSurface(value as Surface) }} />
        <Collapsible summary="Edit grid areas">
          <FieldEditor key={editorVersion} fields={fields} onApply={next => { setCustom(next); setLayout('Custom') }} />
        </Collapsible>
        {textFields.map(field => <Field key={field} label={labels[field]}>{control =>
          field === 'note' || field === 'title'
            ? <Textarea {...control} rows={field === 'title' ? 2 : 3} value={copy[field]} onChange={event => edit(field, event.target.value)} />
            : <Input {...control} value={copy[field]} onChange={event => edit(field, event.target.value)} />
        }</Field>)}
      </Stack>
    </GridItem>
  </Grid>
}
