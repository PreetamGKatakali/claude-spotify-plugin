# The demo video

A 49-second film of the plugin, written as code with [Remotion](https://www.remotion.dev). Every song and artist in it is fictional, and its music is original: `scripts/music.mjs` synthesizes it from scratch (no samples), cued to the film's scenes and key presses.

```
npm install
npm run render     # writes public/music.wav, then out/claude-spotify-demo.mp4
npm run studio     # edit with a live preview
```

The scenes and their timing are in `src/Demo.tsx`; the shared pieces (the terminal, the bar, the cards) in `src/ui.tsx`.

Remotion has its own license, which is not this repository's MIT license: it is free for individuals and small companies, and some companies need a paid license. Check [remotion.dev/license](https://www.remotion.dev/license) before rendering for a company.
