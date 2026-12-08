'use client'

import { useState } from 'react'
import {
  CodeBlock, Collapsible, Field, Grid, GridItem, GridSpecimen, Input, Select, Stack, Switch,
  Textarea, TextLink, ToggleGroup, Typography, type ResponsiveGridFields,
} from 'alpina-ui'
import { FieldEditor } from './grid-studio/field-editor.js'
import { ProjectFile } from './grid-studio/project-file.js'
import { messages, type StudioLocale } from './grid-studio/messages.js'
import {
  CompositionPreview, compositionSource, initialCopy, layouts, type Copy, type Layout, type Surface,
} from './grid-studio/composition.js'

const surfaces: readonly Surface[] = ['accent', 'paper', 'ink']
const textFields = ['title', 'series', 'issue', 'place', 'note'] as const

export interface GridStudioBlockProps {
  initialLocale?: StudioLocale
  initialLayout?: Layout
  initialSurface?: Surface
  initialContent?: Partial<Copy>
}

export function GridStudioBlock({ initialLocale = 'en', initialLayout = 'Cover', initialSurface = 'paper', initialContent }: GridStudioBlockProps = {}) {
  const [locale, setLocale] = useState(initialLocale)
  const msg = messages[locale]
  const [layout, setLayout] = useState<Layout | 'Custom'>(initialLayout)
  const [custom, setCustom] = useState<ResponsiveGridFields>()
  const [editorVersion, setEditorVersion] = useState(0)
  const [surface, setSurface] = useState(initialSurface)
  const [copy, setCopy] = useState(() => ({
    ...initialCopy, ...(initialLocale === 'it' && { series: 'Edizioni Ovest / Lugano', title: 'Forma\naperta',
      note: 'Un quaderno di caratteri, architetture e spazi tra le forme.', place: 'Edizione estiva · Ticino' }),
    ...initialContent,
  }))
  const [width, setWidth] = useState('auto')
  const [guides, setGuides] = useState(false)
  const fields = layout === 'Custom' ? custom! : layouts[layout]
  const composition = { fields, surface, copy }
  const source = compositionSource(composition)
  const download = 'data:text/plain;charset=utf-8,' + encodeURIComponent(source)

  function edit(field: keyof Copy, value: string) {
    setCopy(current => ({ ...current, [field]: value }))
  }

  return <Grid as="main" lang={locale} width="site" space="section" align="start">
    <GridItem medium={5} large={8} rule="section">
      <Stack gap={2}>
        <Typography as="h1" variant="display">Grid studio</Typography>
        <Typography measure="narrow">{msg.intro}</Typography>
      </Stack>
    </GridItem>
    <GridItem medium={3} large={4} rule="section">
      <TextLink variant="action" href={download} download="Composition.tsx">{msg.download} ↓</TextLink>
    </GridItem>
    <GridItem medium={8} large={8}>
      <Stack gap={3}>
        <GridSpecimen label={msg.preview} width={width === 'auto' ? 'auto' : Number(width)}>
          <CompositionPreview {...composition} guides={guides} />
        </GridSpecimen>
        <Typography variant="label">{msg.width}</Typography>
        <Stack direction="row" justify="space-between" gap={3}>
          <ToggleGroup label={msg.width} options={['auto', '360', '720', '1080'].map(value =>
            ({ value, label: value === 'auto' ? msg.fluid : value + ' px' }))} value={[width]}
            onValueChange={([value]) => { if (value) setWidth(value) }} />
          <Switch checked={guides} onChange={event => setGuides(event.target.checked)}>{msg.guides}</Switch>
        </Stack>
        <ProjectFile locale={locale} project={{ layout, custom, surface, copy }} onOpen={project => {
          setCustom(project.custom)
          setLayout(project.layout)
          setSurface(project.surface)
          setCopy(project.copy)
          setEditorVersion(version => version + 1)
        }} />
        <Collapsible summary={msg.code}>
          <CodeBlock code={source} label="Composition.tsx" copyLabel={msg.copy} copiedLabel={msg.copied} manualLabel={msg.manual} />
        </Collapsible>
      </Stack>
    </GridItem>
    <GridItem medium={8} large={4}>
      <Stack gap={4}>
        <Field label={msg.layout}>{control =>
          <Select {...control} value={layout} onChange={event => {
            setLayout(event.target.value as typeof layout)
            setEditorVersion(version => version + 1)
          }}>
            {(Object.keys(layouts) as Layout[]).map(name => <option key={name} value={name}>{msg.layouts[name]}</option>)}
            {custom && <option value="Custom">{msg.layouts.Custom}</option>}
          </Select>
        }</Field>
        <Stack gap={1}>
          <Typography variant="label">{msg.surface}</Typography>
          <ToggleGroup label={msg.surface} options={surfaces.map(value => ({ value, label: msg.surfaces[value] }))}
            value={[surface]} onValueChange={([value]) => { if (value) setSurface(value as Surface) }} />
        </Stack>
        {textFields.map(field => <Field key={field} label={msg.fields[field]} description={field === 'title' ? msg.lineBreak : undefined}>{control =>
          field === 'note' || field === 'title'
            ? <Textarea {...control} rows={field === 'title' ? 2 : 3} value={copy[field]} onChange={event => edit(field, event.target.value)} />
            : <Input {...control} value={copy[field]} onChange={event => edit(field, event.target.value)} />
        }</Field>)}
        <Collapsible summary={msg.areas}>
          <FieldEditor key={editorVersion} locale={locale} fields={fields} onApply={next => { setCustom(next); setLayout('Custom') }} />
        </Collapsible>
        <Field label={msg.language}>{control => <Select {...control} value={locale}
          onChange={event => setLocale(event.target.value as StudioLocale)}>
          <option value="en" lang="en">English</option><option value="it" lang="it">Italiano</option>
        </Select>}</Field>
      </Stack>
    </GridItem>
  </Grid>
}
