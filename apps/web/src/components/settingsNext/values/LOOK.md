# Values looks

- Open `/design-settings-values.html?state=editor` in light at 390 px and press **Open values**.
  The sheet opens from the bottom. Check that the place names the sheet, the hidden row shows its
  reader and a mask, the unset row says **Not set**, and the writer can open **Add**.
- At 1786 × 1000 the sheet opens at the right edge. Each place opens its own vault.
- `state=reader` retains both rows with no write controls. Open the hidden row in the editor
  state and check the replace field. Hidden values stay masked in Settings.
- `state=reading` holds room for the rows. `state=partial` keeps the arrived rows.
  `state=refused` shows the failed read. `state=empty` offers **Add** to the writer.
