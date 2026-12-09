# Boxes

A box is one source with its own player, audio meter and alerts. Drag a box by its grip to reorder it.

The global toolbar stays shown while the gallery has no boxes. Once you add one, it hides. Move the pointer to the top edge to reveal it, or press **Tab** to reach it with the keyboard. The Preset and YouTube menus open on hover as well as click. Hover over Rotate while it is enabled to see its settings. The toolbar stays visible while a menu is open. Revealing it overlays the gallery without resizing boxes.

## Sources

- YouTube, including privacy-enhanced `youtube-nocookie` links and YouTube Studio links such as `studio.youtube.com/video/<id>/livestreaming`
- JW Player (set the **JW server host** in **Settings** if you use your own) and VdoCipher
- HLS (`.m3u8`) and other embeddable pages, as custom URLs
- Local audio or video files
- Screen shares with a chosen audio input, which also covers [Zoom and other desktop apps](5-monitor-desktop-apps.md)

A pasted link picks its source for you, in the wall (**Ctrl V**) or with **Paste** in a box's form: YouTube and VdoCipher links become the video ID, and a JW Player link becomes its ID when it starts with the **JW server host** set in **Settings**. Any other web link becomes a custom URL.

## Box status

The dot beside each box's name is green only while its playback time is moving. Otherwise the name says why:

- **Starting…**: the player has had less than 20 s to start.
- **Not playing**: the page has a player, but it is paused, stuck or showing an error such as YouTube's "Video unavailable".
- **No video**: no player appeared within 20 s.
- **Load failed**: the page itself could not load.

A red box has an active [alert](../3-reference/1-alerts.md). The box you are hearing has a cyan outline and a speaker beside its name.

The toolbar counts the wall by these states. Click a count other than **live** to jump to the next box it counts.

## Worth knowing

- A box meters all the sound its page makes, mixed into one meter: every `<video>` and `<audio>` element that is playing, and anything the page plays through Web Audio. Muted elements are ignored, and so is sound inside embedded frames.
- The copy button copies the box's URL.
- Expand fills the window; press **Esc** to go back.
- A removed box can be restored with **Undo** for 8 s. You can remove every box; the empty wall then offers quick ways to start: paste, choose a file, share a screen, or fill in a form.

## Sizing

- **Fit** (the grid button next to the box size, on by default) sizes the boxes to fill the window. It never makes them smaller than 100%: when more boxes than that fit, it fills the width and the wall scrolls.
- **Box size** (`-` and `+` in the toolbar, or the [shortcuts](../3-reference/2-shortcuts.md)) goes from 50% to 1000%. Choosing a size turns Fit off.
- **Interface size** in **Settings → Accessibility** scales the whole window, from 75% to 200%.

The app reopens on the same display, position and full-screen state. In full screen the toolbar shows a close button (×) at its right end, so you can quit without leaving full screen.
