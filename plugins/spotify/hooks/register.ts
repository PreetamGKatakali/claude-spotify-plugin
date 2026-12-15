// Entry point: wires the parts together. Each part lives in src/.
import type { Register } from 'claude-code'

import { registerCommandHandlers, registerCommandSpecs } from '../src/commands'
import { startPlayer } from '../src/player/controller'
import { registerBand } from '../src/ui/band'
import { registerCard } from '../src/ui/card'
import { registerPlaylistsCard } from '../src/ui/playlists'
import { registerSongsCards } from '../src/ui/songs'
import { registerTypeahead } from '../src/songs/typeahead'

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await registerCommandSpecs($)
    const started = await next(e)
    await startPlayer($)

    return started
  })

  registerCommandHandlers(on)
  registerBand(on)
  registerCard(on)
  registerPlaylistsCard(on)
  registerSongsCards(on)
  registerTypeahead(on)
}
