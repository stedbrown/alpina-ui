import { defineGridFields, Grid, GridItem, Typography, type ResponsiveGridFields, type TypographyProps } from 'alpina-ui'

export const layouts = {
  Cover: {
    small: ['series issue', 'title title', 'note note', 'place place'],
    medium: ['series series . issue', 'title title title issue', 'note note place place'],
    large: ['series series . . issue issue', 'title title title title issue issue', '. note note note place place'],
  },
  Split: {
    small: ['series series', 'title title', 'issue note', 'place place'],
    medium: ['series series series', 'title title issue', 'note note place'],
    large: ['series series . .', 'title title issue issue', 'note note place place'],
  },
  Index: {
    small: ['issue series', 'title title', 'place place', 'note note'],
    medium: ['issue series series', 'issue title title', 'place note note'],
    large: ['issue . series series series', 'issue . title title title', 'place . note note note'],
  },
} as const satisfies Record<string, ResponsiveGridFields>

export type Layout = keyof typeof layouts
export type Surface = 'accent' | 'ink' | 'paper'
export const initialCopy = {
  series: 'Éditions Ovest / Lugano',
  issue: '07',
  title: 'Open\nform',
  note: 'A field journal on lettering, architecture and the spaces between.',
  place: 'Summer edition · Ticino',
}
export type Copy = typeof initialCopy
type TextField = keyof Copy
export const labels: Record<TextField, string> = {
  series: 'Series', issue: 'Issue', title: 'Headline', note: 'Description', place: 'Edition line',
}
interface Composition {
  fields: ResponsiveGridFields
  surface: Surface
  copy: Copy
}

function typography(field: TextField, surface: Surface): TypographyProps {
  switch (field) {
    case 'title': return { as: 'h2', variant: 'poster', preserveLines: true }
    case 'issue': return { variant: 'folio', numeric: true, preserveLines: true, ...(surface === 'paper' && { tone: 'accent' }) }
    case 'note': return { variant: 'lead', measure: 'narrow' }
    default: return { variant: 'label' }
  }
}

function fieldRule(field: TextField) {
  if (field === 'series' || field === 'issue') return 'section'
  if (field === 'note' || field === 'place') return 'hairline'
}

// Use the narrow reading order for the document as well as for the printed source.
function fieldsInOrder(fields: ResponsiveGridFields) {
  return [...new Set(fields.small.join(' ').trim().split(/\s+/).filter(field => field !== '.'))] as TextField[]
}

export function validateCompositionFields(fields: ResponsiveGridFields) {
  defineGridFields(fields)
  const names = fieldsInOrder(fields)
  if (names.length !== Object.keys(labels).length || names.some(name => !Object.hasOwn(labels, name)))
    throw new Error('Include series, issue, title, note and place in each layout.')
  return fields
}

export function CompositionPreview({ fields, surface, copy, guides }: Composition & { guides: boolean }) {
  return <Grid as="article" space="cover" surface={surface} fields={fields} guides={guides}>
    {fieldsInOrder(fields).map(field => <GridItem key={field} field={field} rule={fieldRule(field)}>
      <Typography {...typography(field, surface)}>{copy[field]}</Typography>
    </GridItem>)}
  </Grid>
}

export function compositionSource({ fields, surface, copy }: Composition) {
  const matrix = Object.entries(fields).map(([size, rows]) =>
    '  ' + size + ': ' + JSON.stringify(rows) + ',')
  const items = fieldsInOrder(fields).map(field => {
    const attributes = Object.entries(typography(field, surface))
      .map(([name, value]) => value === true ? name : name + '=' + JSON.stringify(value)).join(' ')
    const rule = fieldRule(field)
    return '      <GridItem field="' + field + '"' + (rule ? ' rule="' + rule + '"' : '') + '>\n' +
      '        <Typography ' + attributes + '>{' + JSON.stringify(copy[field]) + '}</Typography>\n' +
      '      </GridItem>'
  })
  return [
    "import { Grid, GridItem, Typography } from 'alpina-ui'",
    "import 'alpina-ui/styles.css'", '', 'const fields = {', ...matrix, '} as const', '',
    'export default function Composition() {', '  return (',
    '    <Grid as="article" space="cover" surface="' + surface + '" fields={fields}>',
    ...items, '    </Grid>', '  )', '}', '',
  ].join('\n')
}
