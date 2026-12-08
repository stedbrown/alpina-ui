import { createElement, forwardRef, type CSSProperties, type HTMLAttributes, type ReactNode, type ForwardRefExoticComponent, type RefAttributes } from 'react'
import { Slot, type SlottedSignature } from './slot.js'
import './grid.css'
export { GridSpecimen, observeGridSpecimen, type GridMeasurements, type GridSpecimenProps } from './grid-specimen.js'

/** Named areas at each container width. Omitted sizes inherit the preceding layout. */
export interface ResponsiveGridFields {
  small: readonly string[]
  medium?: readonly string[]
  large?: readonly string[]
}
export type GridFields = 'thirds' | 'five-seven' | readonly string[] | ResponsiveGridFields
function fieldName(name: string) {
  if (!/^[a-zA-Z][\w-]*$/.test(name)) throw new TypeError('Grid field names must start with a letter and contain letters, numbers, underscores or hyphens.')
  return 'al-field-' + name
}
function fieldMatrix(lines: readonly string[]) {
  const cells = lines.map(line => line.trim().split(/\s+/))
  const columns = cells[0]?.length
  if (!columns || cells.some(row => row.length !== columns)) throw new TypeError('Grid fields need equally wide rows.')
  const areas = new Map<string, { top: number; bottom: number; left: number; right: number; count: number }>()
  const template = cells.map((row, y) => '"' + row.map((name, x) => {
    if (name === '.') return '.'
    const area = areas.get(name) ?? { top: y, bottom: y, left: x, right: x, count: 0 }
    area.bottom = y
    area.left = Math.min(area.left, x)
    area.right = Math.max(area.right, x)
    area.count++
    areas.set(name, area)
    return fieldName(name)
  }).join(' ') + '"').join(' ')
  for (const [name, area] of areas) {
    if (area.count !== (area.right - area.left + 1) * (area.bottom - area.top + 1))
      throw new TypeError('Grid field "' + name + '" must form a rectangle.')
  }
  return { columns, template, rows: cells.length, names: [...areas.keys()].sort().join(' ') }
}
function positiveTrack(value: number | undefined) {
  if (value !== undefined && (!Number.isSafeInteger(value) || value < 1))
    throw new RangeError('Grid row counts, starts and spans must be positive integers.')
  return value
}
function responsiveMatrices(fields: ResponsiveGridFields) {
  const small = fieldMatrix(fields.small)
  const medium = fields.medium ? fieldMatrix(fields.medium) : small
  const large = fields.large ? fieldMatrix(fields.large) : medium
  if (small.names !== medium.names || small.names !== large.names)
    throw new TypeError('Responsive grid fields must use the same area names at every size.')
  return { small, medium, large }
}

/** Validate editable matrices before applying them. Returns the supplied fields or throws a TypeError. */
export function defineGridFields<const T extends ResponsiveGridFields>(fields: T): T {
  responsiveMatrices(fields)
  return fields
}
export interface GridProps extends HTMLAttributes<HTMLDivElement> {
  guides?: boolean
  /** Introduce the first three rows once. Respects the reader's reduced-motion setting. */
  entrance?: 'sequence'
  as?: 'div' | 'header' | 'main' | 'section' | 'article' | 'footer'
  /** Block padding for a band or section. A viewport cover fills at least 100svh and grows with its content. */
  space?: 'compact' | 'section' | 'cover' | 'viewport' | 'chapter'
  /** Center the columns in the site's 100rem frame while the surface stays full width. */
  width?: 'site' | 'full'
  /** Align items within their grid row. The default is stretch. */
  align?: 'start' | 'center' | 'end' | 'stretch' | 'baseline'
  surface?: 'paper' | 'ink' | 'accent'
  /** Prints the column numbers and gutters of the active responsive grid. */
  ruler?: boolean
  /** Equal-height row tracks from the medium container breakpoint. */
  rows?: number
  /** Lead/detail preset, a desktop matrix, or named areas at each container breakpoint. */
  fields?: GridFields
}
export const Grid = forwardRef<HTMLElement, GridProps>(function Grid(
  {
    as: Element = 'div',
    guides = false,
    entrance,
    ruler = false,
    rows,
    fields,
    space,
    width,
    align,
    surface,
    children,
    className = '',
    ...props
  },
  ref,
) {
  const responsive = fields && typeof fields === 'object' && 'small' in fields ? fields : undefined
  const matrix = Array.isArray(fields) ? fieldMatrix(fields) : undefined
  const { small, medium, large } = responsive ? responsiveMatrices(responsive) : {}
  const columns = matrix?.columns ?? 12
  const rowCount = positiveTrack(rows) ?? matrix?.rows
  if (matrix && rowCount !== matrix.rows) throw new RangeError('Grid rows must match the number of rows in fields.')
  if (rowCount && small && [small, medium, large].some(layout => layout?.rows !== rowCount))
    throw new RangeError('Grid rows must match the number of rows at every size.')
  const trackStyle = {
    '--al-field-columns': fields ? columns : undefined,
    '--al-grid-rows': rowCount,
    '--al-field-areas': matrix?.template,
    ...(small && medium && large && {
      '--al-areas-s': small.template, '--al-areas-m': medium.template, '--al-areas-l': large.template,
      '--al-cols-s': small.columns, '--al-cols-m': medium.columns, '--al-cols-l': large.columns,
    }),
  } as CSSProperties
  const trackCount = small && medium && large ? Math.max(small.columns, medium.columns, large.columns) : Math.max(4, columns)
  const tracks = ruler || guides ? Array.from({ length: trackCount }, (_, i) => i) : []
  const trackProps = (i: number) => small && medium && large ? {
    'data-track-s': i < small.columns || undefined, 'data-track-m': i < medium.columns || undefined,
    'data-track-l': i < large.columns || undefined,
  } : { 'data-field-track': fields !== undefined && i < columns || undefined }
  return createElement(
    Element,
    { ...props, ref, 'data-entrance': entrance, 'data-space': space, 'data-surface': surface, className: ('al-layout ' + className).trim() },
    <div className="al-grid" data-width={width} data-align={align} data-guides={guides || undefined}
      data-fields={responsive ? 'responsive' : matrix ? 'matrix' : typeof fields === 'string' ? fields : undefined}
      data-rows={rowCount} style={trackStyle}>
      {children}
      {ruler && (
        <div className="al-grid-ruler" aria-hidden="true">
          {tracks.map(i => <span key={i} {...trackProps(i)}>{i + 1}</span>)}
        </div>
      )}
      {guides && (
        <div className="al-grid-guides" id={props.id ? props.id + '-guides' : undefined} aria-hidden="true">
          {tracks.map(i => (
            <i key={i} {...trackProps(i)} />
          ))}
        </div>
      )}
    </div>,
  )
})
type Span4 = 1 | 2 | 3 | 4
type Span8 = Span4 | 5 | 6 | 7 | 8
type Span12 = Span8 | 9 | 10 | 11 | 12
export interface GridItemProps extends HTMLAttributes<HTMLDivElement> {
  /** A typographic rule aligned with this field. Its ink follows the local surface. */
  rule?: 'hairline' | 'section'
  /** Apply position and subgrid to a single child, such as Card. */
  asChild?: boolean
  /** Group several items into one beat of the parent grid’s entrance sequence. */
  entranceStep?: 1 | 2 | 3
  field?: string
  /** One-based starting row and the number of shared rows occupied. */
  row?: number
  rowSpan?: number
  subgrid?: 'rows' | 'columns' | 'both'
  small?: Span4
  medium?: Span8
  large?: Span12
  start?: { small?: Span4; medium?: Span8; large?: Span12 }
  children?: ReactNode
}
export const GridItem = forwardRef<HTMLDivElement, GridItemProps>(function GridItem(
  {
    start,
    rule,
    asChild = false,
    entranceStep,
    field,
    row,
    rowSpan,
    subgrid,
    small = 4,
    medium = 8,
    large = 12,
    className = '',
    style,
    ...props
  },
  ref,
) {
  const Element = asChild ? Slot : 'div'
  return (
    <Element
      ref={ref}
      {...props}
      className={('al-grid-item ' + className).trim()}
      data-entrance-step={entranceStep}
      data-field={field}
      data-rule={rule}
      data-subgrid={subgrid}
      style={
        {
          '--al-span-s': small,
          '--al-span-m': medium,
          '--al-span-l': large,
          '--al-field-name': field === undefined ? undefined : fieldName(field),
          '--al-row': positiveTrack(row),
          '--al-row-span': positiveTrack(rowSpan),
          '--al-start-s': start?.small && Math.min(start.small, 5 - small),
          '--al-start-m': start?.medium && Math.min(start.medium, 9 - medium),
          '--al-start-l': start?.large && Math.min(start.large, 13 - large),
          ...style,
        } as CSSProperties
      }
    />
  )
}) as SlottedSignature<GridItemProps> & ForwardRefExoticComponent<GridItemProps & RefAttributes<HTMLDivElement>>

/** A semantic page region for composition without additional grid tracks. */
export interface PageRegionProps extends HTMLAttributes<HTMLElement> {
  as?: 'main' | 'article' | 'section' | 'div' | 'header' | 'footer' | 'aside'
}
export const PageRegion = forwardRef<HTMLElement, PageRegionProps>(function PageRegion(
  { as = 'div', ...props }, ref,
) {
  return createElement(as, { ...props, ref })
})
