# Accessibility

Every control ships accessible. A new control isn't done until it has all of
these:

- **A name** that says what it does, for screen readers.
- **The right role**, using native elements (`button`, `a`, `input`) wherever
  one fits.
- **Its state** exposed: pressed, checked, expanded, selected, busy.
- **Keyboard use**: everything a pointer can do, with a visible focus ring and
  a sensible tab order. Focus moves to what replaces a control, and returns
  when a dialog or menu closes.
- **Not colour alone**: state is shown by shape, text or an icon as well.
- **Readable text**: it scales with the text size setting, with enough
  contrast in every theme and backdrop.
- **Calm motion**: animation respects the reduced motion setting.

Scrollbars stay full width, so they're easy to grab.
