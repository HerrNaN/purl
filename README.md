# Purl

A knitting and weaving color chart editor. Open the built `dist/index.html` in a browser to use it offline. Choose **My patterns → New pattern** to start a blank chart. Click **Grid** in the upper right to resize it.

- The grid defines one repeat. Turn on **Show repeats** to tile it across the workspace. Pan or zoom to see more, and draw across edges to edit all copies. Hide grid lines for a seamless view.
- Stitch totals and chart exports describe one grid. The fabric preview and its PNG show a 3 × 3 sample when repeats are visible.
- Press `?` to check the active grid renderer. The editor uses WebGL 2 when hardware acceleration is available and falls back to Canvas 2D if the GPU context is unavailable or lost.
- Charts can be 1 to 120 stitches wide and 1 to 120 rows tall.
- Right-click or use the eraser to restore the first yarn color. Use the dots beside a yarn to edit it throughout the chart.
- Choose Knit, Weave or Cross-stitch for a simulated fabric texture. Cross-stitch uses the first palette color as bare cloth and draws an X in each filled cell. Export a PNG of the preview or a numbered chart with a yarn key.
- Edits are saved to local browser storage. Changing browser, file path, or origin can give you a separate library. Clearing site data removes saved patterns.

## Development

Use Node 22.12+ or 24+. Run `npm ci`, then `npm run dev`. Run `npm run build` to type-check and create the self-contained HTML file.

For browser tests, run `npx playwright install chromium` or set `CHROME` to an existing Chromium executable. Run `npm test` to rebuild and test the offline app.

To exercise hardware rendering and WebGL context recovery on Linux, set `CHROME` to a full Chromium executable and run `TEST_GPU=1 npm test` on a machine with Vulkan support.
