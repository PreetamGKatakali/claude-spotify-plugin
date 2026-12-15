// What the plugin imports from 'claude-code' at run time, for the system tests: they call
// the plugin's code outside Claude Code, so its session state is never read here.
export function atom<T>(ref: unknown, initial: T): { ref: unknown; initial: T } {
  return { ref, initial }
}

export async function read(): Promise<never> {
  throw new Error('session state is not available in the system tests')
}

export const update = read
