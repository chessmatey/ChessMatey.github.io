/** Resolve a path under public/ against the app's base URL (the review app is served from /review/). */
export function asset(path: string): string {
  const base = import.meta.env.BASE_URL || '/'
  return base.replace(/\/$/, '') + '/' + path.replace(/^\//, '')
}
