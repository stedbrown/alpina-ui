import { flushSync } from 'react-dom'
import { hydrateRoot } from 'react-dom/client'
import { blockDemos } from './block-demos.js'

const mount = document.querySelector<HTMLElement>('[data-block-preview]')
const load = mount && blockDemos[mount.dataset.blockPreview ?? '']
if (mount && load) {
  const block = await load()
  for (const control of mount.querySelectorAll<HTMLButtonElement | HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>('[data-block-pending]')) {
    control.disabled = false
    delete control.dataset.blockPending
  }
  flushSync(() => { hydrateRoot(mount, block) })
  mount.removeAttribute('aria-busy')
}
