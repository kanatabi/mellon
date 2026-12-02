// A2 restyle (SHADCN.md §2.3): every width matches mellon's RENDERED
// geometry, not the block's defaults —
//
//   SIDEBAR_WIDTH        15rem  — expanded rail = DESIGN-PORTAL §4.1's 240px
//   SIDEBAR_WIDTH_ICON   3.5rem — collapsed rail = DESIGN-PORTAL §4.1's 56px
//                               (one 44px slot + 6px each side)
//   SIDEBAR_WIDTH_MOBILE 16rem  — the sheet = today's `w-64`
//
// The cookie constants are gone with the cookie line itself (D6: rails live
// in localStorage, nothing server-side reads them).
export const SIDEBAR_WIDTH = '15rem';
export const SIDEBAR_WIDTH_MOBILE = '16rem';
export const SIDEBAR_WIDTH_ICON = '3.5rem';
export const SIDEBAR_KEYBOARD_SHORTCUT = 'b';
