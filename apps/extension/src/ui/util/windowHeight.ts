import { IS_POPUP } from "./constants"

/**
 * The height of a window on a page. It is the popup's, except around a step marked `data-fits`,
 * such as a review: that window is as high as what is in it, up to the page, so nothing in it is
 * left empty. What is sent after a review (`data-testid="tx-progress"`) gets the full height back.
 */
export const WINDOW_HEIGHT = IS_POPUP
  ? "h-150 max-h-dvh"
  : "h-150 max-h-[calc(100dvh-2rem)] has-[[data-fits]]:h-auto has-[[data-testid=tx-progress]]:h-150"
