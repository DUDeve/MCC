// Build id of this app version. The deploy workflow replaces __BUILD__ with
// the commit (see .github/workflows/pages.yml); locally it stays as is.
export const BUILD = '__BUILD__';
export const IS_DEV_BUILD = BUILD.startsWith('__');
