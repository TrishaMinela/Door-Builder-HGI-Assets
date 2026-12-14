export type FinderSessionMode = 'safe' | 'live'

declare const __HGI_FINDER_SESSION_MODE__: string

/**
 * The mode baked into this deployment.
 * `safe` is the preview mock. `live` is a real reading and a real house image.
 * Storage from the other mode is discarded, so a mock cannot reopen as a real result.
 */
export function currentFinderSessionMode(): FinderSessionMode {
  const value = typeof __HGI_FINDER_SESSION_MODE__ === 'string' ? __HGI_FINDER_SESSION_MODE__ : ''
  return value === 'safe' ? 'safe' : 'live'
}

/** Stamped onto the page so a preview can be checked before any paid photo or image call. */
export const finderBuildStamp = `finder-session-${currentFinderSessionMode()}`
