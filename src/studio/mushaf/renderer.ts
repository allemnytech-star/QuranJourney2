import { MushafPage } from './page'

/** A printed edition requires edition-matched geometry and permission for every asset. */
export type MushafRenderer = {
  layout: { kind: 'flowing' } | { kind: 'fixed'; edition: string; lineAnchors: true }
  Page: typeof MushafPage
}

export const pageRenderer: MushafRenderer = { layout: { kind: 'flowing' }, Page: MushafPage }
