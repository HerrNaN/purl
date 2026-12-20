# Purl

A chart editor for knitting, weaving and cross-stitch. Open the built `dist/index.html` in a browser to use it offline. Choose **My patterns → New pattern** to start a blank chart. Click **Grid** in the upper right to resize it.

- Choose **Sections** on the canvas or press `S`. Choose **Top to bottom** or **Side by side**, drag the guide to a grid line and click **Split**. Further splits keep the same direction.
- Select a section on the canvas. Drag its right or bottom handle to resize, or enter precise stitch and row counts and choose **Apply**. Shrinking can crop stitches. Use **Undo** to restore them. Choose **Done** to draw again. Click a numbered tab beside the grid to return to section editing.
- Switch to **Symbols** to draw with marks. The pencil beside a symbol changes its mark across the pattern and maps its color for the selected section. The fabric preview always uses the mapped colors.
- Use **Mirror horizontally** (`M`) to reflect edits left to right and **Mirror vertically** (`Shift+M`) to reflect them top to bottom. Turn on both to draw in all four quadrants of each section.
- Each section repeats independently. Stacked sections share a left edge and repeat across their own widths. Side-by-side sections repeat along their own heights. Turn on **Show repeats** to tile it across the workspace. Copies are read-only by default. Open **Repeat options** beside the switch and enable **Edit repeats** to draw across edges or edit any copy. Editing copies switches off when you reopen a pattern or hide repeats. Hide grid lines for a seamless view.
- Stitch totals cover the active section. Chart exports show one grid. The fabric preview and its PNG show a 3 × 3 sample when repeats are visible.
- Press `?` to check the active grid renderer. The editor uses WebGL 2 when hardware acceleration is available and falls back to Canvas 2D if the GPU context is unavailable or lost.
- Charts can be 1 to 120 stitches wide and 1 to 120 rows tall.
- Right-click or use the eraser to restore the first yarn color. Use the dots beside a yarn to edit it in the active section.
- Choose Knit, Weave or Cross-stitch for a simulated fabric texture. Cross-stitch uses the first palette color as bare cloth and draws an X in each filled cell. Export a PNG of the preview or a numbered chart with a yarn key.
- Edits are saved to local browser storage. Changing browser, file path, or origin can give you a separate library. Clearing site data removes saved patterns.

## Development

Use Node 22.12+ or 24+. Run `npm ci`, then `npm run dev`. Run `npm run build` to type-check and create the self-contained HTML file.

For browser tests, run `npx playwright install chromium` or set `CHROME` to an existing Chromium executable. Run `npm test` to rebuild and test the offline app.

To exercise hardware rendering and WebGL context recovery on Linux, set `CHROME` to a full Chromium executable and run `TEST_GPU=1 npm test` on a machine with Vulkan support.
