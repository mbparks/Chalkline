# Chalkline

**Green Shoe Garage · Whiteboard studio · v1.10.1**

Chalkline is a self-hosted, touch-friendly whiteboard for sketching together at a workbench, a classroom display or a meeting table. Start with an empty board, bring in a drawing, mark it up and share it with the people in the room. The Workbench lamp sample is an editable prototype review.

## Upgrade an existing host

Keep the existing data directory or Compose volume, install the new application files, and start the host at its previous address. With Compose, reuse the same project name so it mounts the existing named volume. Reload open browser tabs after the updated offline assets have downloaded. The version in the board-room footer identifies the running interface.

## Run it on this computer

Extract the archive, open a terminal in the `Chalkline` folder and run the following command with Python 3.10 or newer.

```sh
python3 server.py
```

Open **http://localhost:8765**. On Windows, `py -3 server.py` also works. The server uses the Python standard library. All application assets, including the PDF renderer, ship with the project. Press Ctrl+C to stop it.

## Use a wall display, tablet or second computer

On a Mac or Linux host on your trusted workshop network, start the server with this command.

```sh
HOST=0.0.0.0 python3 server.py
```

On Windows PowerShell, set `$env:HOST = "0.0.0.0"` and then run `py -3 server.py`. Allow access to the chosen port from the workshop network if the host firewall requires it. Open the host's LAN address on **both devices**, for example `http://192.168.1.20:8765` if that is the host's address. Create share links from that address. A link containing `localhost` points to the computer opening it.

On a touch display, the Pen tool is active on a new board. Use one finger or a stylus to draw, two fingers to pan and pinch, and the hand tool for single-finger panning. Use the browser's fullscreen command for a wall-mounted display.

### Docker Compose

From the extracted folder run the following.

```sh
docker compose up --build -d
```

Open **http://localhost:8765**. The named `boards` volume stores shared boards across container replacements. The first build downloads the Python base image. For workshop LAN access, put `BIND_ADDRESS=0.0.0.0` in a `.env` file next to `compose.yaml`, then run the same command again. Stop the service with `docker compose down`. Removing the volume also removes its shared boards.

### Host settings

| Setting | Python default | Purpose |
| --- | --- | --- |
| `HOST` | `127.0.0.1` | Python listener address |
| `PORT` | `8765` | Listener port, or published port with Compose |
| `DATA_DIR` | `data/` beside the server | Folder containing SQLite data. The container uses `/data`. |
| `CREATE_KEY` | Empty | When set, publishing a new shared board requires this key. Existing edit and view links keep their assigned access. |
| `BIND_ADDRESS` | `127.0.0.1` in Compose | Host interface Docker publishes the port on |

For internet access, place the service behind your HTTPS reverse proxy, preserve the original Host header, and allow request bodies up to 20 MiB. Set `CREATE_KEY` on the host to restrict room creation. On plain HTTP LAN origins, drawing and collaboration work online. Offline reopening requires HTTPS or localhost and a successful first visit.

## Host backup and restore

Create a consistent snapshot of shared boards while the server is running.

```sh
python3 maintenance.py backup workshop.sqlite3
python3 maintenance.py restore workshop.sqlite3 --data-dir restored-data
```

Choose a new snapshot filename and a fresh restore directory. The tool verifies database integrity and preserves board IDs, permissions and retry history. Start the replacement server with `DATA_DIR` pointing to the restored directory and reuse the same public address. Personal browser-only boards still use editable JSON backups.

Set `PUBLIC_URL` to the full address collaborators can open, for example `https://boards.example.org/`. It overrides invite addresses in the Share panel. On a native wildcard listener opened through localhost, Chalkline suggests detected LAN addresses. In Docker set the external address explicitly or open the application via its published LAN address. For a Docker installation use `docker compose exec chalkline python maintenance.py backup /data/workshop.sqlite3`, then `docker compose cp chalkline:/data/workshop.sqlite3 ./workshop.sqlite3` to copy the snapshot off the host.

To exercise Docker on an installation with Compose, run `python3 tests/compose_smoke.py`. It starts a disposable isolated project, publishes a board, recreates its container, verifies both invite roles and removes that test project.

## Use a board

1. Choose **New board**, **Open sample**, or one of the three templates. Click the board title to rename it.
2. Draw with the pen or highlighter. The Smart shapes button beside pen width tidies straight lines, rough rectangles and ellipses. The shape and arrow tools also work by dragging.
3. Tap the canvas with **Sticky note** or **Text** selected. Use **Select** to drag an object, change its color, duplicate it or resize it with the lower-right handle. Double-click a note to edit its text. Undo and redo apply to your edits in the current session.
4. Choose **Insert image or PDF**, drop a file, or paste an image. PDFs have a page picker. Each inserted page becomes a raster image you can annotate and move. JPEG, PNG and WebP images are resized on the device.
5. Choose **Share → Create share links**. Send the edit link to contributors and the view link to guests. A collaborator opening a link sees that board. Your other boards stay private to your browser.
6. In **Present**, choose **Present to this board**. Guests choose **Present → Follow the live presenter**. Pan, zoom or step between objects. Escape or the close control ends presentation.
7. Open **Board actions** (the three dots) to export editable JSON, SVG, PNG or a single landscape print sheet. Select **Print or save PDF** and use the browser's PDF destination to keep a printable copy.

| Shortcut | Action |
| --- | --- |
| V / H / P | Select / pan / pen |
| S / W / B | Open shape library / draw a wire / edit bendpoints |
| N / T / R / A / E | Sticky note / text / rectangle / arrow / eraser |
| F | Fit the whole board |
| Shift + F | Enter or exit full-screen editing |
| Hold Space and drag | Pan |
| Arrow keys / Shift + arrow keys | Move a selection by 1 / 10 board units |
| Delete / Backspace | Remove selected object |
| Ctrl or Cmd + Z | Undo |
| Ctrl or Cmd + Shift + Z | Redo |
| Escape | Leave presentation or return to Select |

On narrow screens the tool strip scrolls horizontally. The **Browse objects** menu gives keyboard access to board contents, including off-screen objects.

## Full-screen whiteboard

Choose **Full screen** beside **Fit board**, or press **Shift + F**. The canvas opens with a plain background and a small tray at its lower edge. You can keep drawing with the current tool. Opening or closing a menu preserves your zoom and canvas position.

- **Tools** opens the drawing palette, tool settings and zoom controls. Use **Dot grid** beside Fit to show alignment dots. Chalkline remembers the full-screen grid setting on this device.
- **Board** opens the title, save status, layers, sharing and board actions. Tap the open tab again to tuck the menu away.
- Use the **Exit full screen** icon in the tray or press **Shift + F** to return to the editor. Browsers that restrict native full screen expand the canvas inside the tab. View-only links keep their viewing permissions.

## Pen and shape appearance

Choose **Pen** to set **Pen thickness** from 0.5 to 32 board pixels and **Ink opacity** from 0% to 100%. The highlighter has its own thickness and opacity. These tool settings are remembered on this device. Select a stroke to edit it, or select several strokes and adjust them together. Each completed slider adjustment is one undo step.

With **Rectangle**, **Ellipse**, or a library shape selected for placement, choose **Line color**, **Fill color** and **Fill opacity**. The same controls work on existing shapes or a selection of shapes. Use **Fill mode → No fill** to leave an outline, or **Default** to restore the original fill color. At 0% opacity the fill is transparent. Borders and labels retain their color. Chart cards and symbols drawn entirely with open lines have a **Background color** control. On charts, **Line color** changes the card border and the palette swatches set the chart accent. Closed connector heads and sticky notes also support fill styling.

Editable backups containing the new appearance properties use schema 6. Older boards open with their original appearance. Keep the server and collaborating clients on the same release.

## Shape library

Open **Shape library** in the tool dock or press **S**. Search by name or keyword, or choose one of the six categories. Select a shape and click or tap the board to place it on the active layer. **Place at center** or Enter places it in the middle of the current view.

| Category | Shapes | Examples |
| --- | ---: | --- |
| Electrical engineering | 38 | Breakers, disconnects, relay coils and contacts, terminal blocks, ladder rails and three-phase motors |
| Electronics engineering | 38 | Named nets, junctions, configurable headers and ICs, test points, MOSFETs, analog and digital devices |
| Mechanical engineering | 44 | Dimensions, balloons, moment and distributed loads, joints, cylinders, valves and instrumentation |
| Flowcharts | 19 | Decisions, phase separators, swimlanes, manual operations, annotations and off-page destinations |
| UML | 33 | Classes, states, lifelines, execution bars, messages, fragments and interfaces |
| Dashboard charts | 28 | Original 14 cards plus filters, pivot, histogram, bullet, gauge, treemap and eight other visuals |

Select a symbol to resize, rotate in 90-degree steps, recolor, duplicate, or edit its labels. Double-click a label-bearing shape to edit it. For a UML class, edit the name, attributes and operations separately. The label editor accepts a blank field. Label-free symbols such as an initial state keep their conventional appearance.

Press **W** for a plain wire. Click or tap the battery terminal, move to the destination, then click or tap again. The dashed preview snaps to terminals. Press **Escape** or choose **Cancel wire** to discard it. You can also drag from one terminal to another. For a directed connection, choose **Arrow** and drag. On a pointer device, small circles identify the available terminals. Connections follow each terminal when you move, resize or rotate its symbol. Select a line and use **Connector style** for an arrow, wire/association, generalization, realization, dependency, aggregation or composition. Draw an aggregation or composition from the whole to the part to put the diamond at the whole. These are drawing symbols for diagrams and reviews.

All 200 palette entries ship with the app for offline use. Some mechanical and UML entries place an editable connector. The v1.7 library and routing features use schema 5, and v1.8 paint settings use schema 6. A board using only earlier features retains its earlier format. Upgrade the host and reload collaborating browsers before sharing the new shapes.

### Select, route and branch

- Choose **Select** and drag from empty canvas across any part of the objects or wire segments you want. Shift-click, Ctrl-click or Cmd-click toggles one target. On touch, turn on **Select multiple**, then tap each target. Drag a selected member to move the set. The toolbar shows the count and offers Group, Duplicate and Delete.
- Choose **Bendpoint** beside **Wire**, or press **B**. Click or tap a segment on a wire, arrow or UML connector to add a bend. Drag a segment to add and position a bend in one motion, or drag an existing dot to move it. Turn on **Remove bends** and tap the dot you want to delete. Each edit can be undone.
- To route a new wire around a symbol, press **W**, tap its starting terminal, then choose **Add bends** or press **B**. Tap each corner in order and tap the destination terminal or wire to finish. For a free endpoint choose **Finish at next click**, then tap the canvas. **Cancel wire** or **Escape** discards the entire draft.
- With **Select**, choose a wire, arrow or UML relationship. Drag a hollow midpoint to make a bend. Drag the filled handle to reposition it. Double-click a segment to insert a bend there, or double-click an interior bend to remove it. **Add bendpoint** splits the longest segment. **Remove last bendpoint** also works on touch.
- Drag an endpoint to reconnect it to another pin or leave it free. A new wire ending on an existing wire inserts a junction and splits the original wire in one undoable edit. Placing a **Wire junction** directly on a crossing joins the wires there. A crossing on its own stays independent. Select a wire and choose **Show crossing bridges** to mark independent crossings.
- Choose **Connector labels** to enter endpoint roles, multiplicities, branch conditions, net names or a center caption. Route labels and arrowheads follow edits and appear in SVG, PNG, print and shared views. Placing a **Net label** on a wire opens the attached name editor. Net names are drawing annotations. Pin connections and junctions define the drawn connections.
- For a header, terminal block or IC, enter one permanent pin ID followed by its display name on each line. Rename, reorder or move a pin between sides while retaining its ID. Deleting a pin detaches its wire at its last visible position. To link relay tags, select the coil and its contacts and choose **Link device tags**.
- Place a dimension or leader, then drag each endpoint onto the relevant feature. Image anchors can attach inside a locked drawing. Enter text in **Connector labels**, or use **Calibrate dimension** to set the known distance and units for that dimension. Calibration follows endpoint movement and is independent of viewport zoom.
- Move a swimlane by its title or border. It carries fully enclosed, unlocked objects on its layer. For a sequence diagram, drag call, reply or self-message endpoints to the desired heights on two lifelines or one lifeline. For matching named off-page destinations on the same board, select **Go to matching reference**.

### Dashboard controls and analysis

Open **Edit chart data → Display and filtering** for layout, grouping or statistical settings. The original imported sample stays editable.

| Mockup | How to use it |
| --- | --- |
| Filter pane and linked cards | Give the slicer and target cards the same **Shared filter group** and a matching column heading. Select one or more values in the chart editor, or use the selected slicer’s toolbar to switch to one value or clear it. List, tiles and dropdown layouts support saved selections. Multiple slicers in a group combine their filters. |
| Pivot matrix | Import a row category, column category and numeric measure, such as Region, Product and Sales. Switch between Sum and Count, and expand detail to inspect the underlying rows. Totals include the whole filtered sample, including rows outside the card’s display window. |
| Histogram and box plot | A histogram accepts one numeric field and automatic bins, a bin width or up to 65 explicit edges. Bins include their lower boundary and the last includes its upper boundary. A box plot accepts group and reading, with interpolated quartiles and 1.5 IQR whiskers. |
| Bullet and gauge | Bullet rows supply actual, target, minimum, two band boundaries and maximum. Gauges use actual, target and scale limits, with optional warning and critical thresholds. |
| Pareto, funnel, run and control | Pareto sorts contributions and plots cumulative percentage. Funnel retains stage order. Run charts show the median. Individuals charts use the moving range for control limits and can show separate specification limits. |
| Treemap, decomposition, Gantt and map | Map hierarchy and size for a treemap, or group, child and value for a drillable tree. Gantt uses task and start/finish dates. A point map takes site, latitude, longitude and magnitude against a simplified world outline. |
| Existing bars and KPIs | Choose grouped, stacked or 100% stacked bars in either orientation. Percent stacking uses the sum of absolute magnitudes, preserving signs. A KPI uses the latest row and optional target. Prior rows supply the comparison and sparkline. |

## Dashboard mockups

Press **S**, choose **Dashboard charts**, select a visual and tap the board to place it. Each chart opens with editable example data. Move, resize, align by eye, or duplicate cards to lay out a Qlik or Power BI report. Use the board’s color swatches to change a selected card’s accent. These are local dashboard mockups using the values saved on the board.

Double-click a chart with **Select** active, or choose **Edit chart data**. Rename the chart and edit labels, series headings and values in **Data grid**. **Paste CSV or TSV** accepts comma-separated data or a copied spreadsheet range, including its header row. Use plain numbers such as `1200.5` in measure columns. The preview updates as you type. **Save chart** commits the whole edit as one undo step. **Cancel** preserves the previous values.

### Use an Excel or CSV file for sample data

1. Select a dashboard chart and choose **Edit chart data → Import file…**. Choose a CSV or an unencrypted XLSX workbook up to 10 MiB.
2. For Excel, choose the worksheet. Chalkline starts at the first populated row. Set **Header row** to the row containing your column names, or leave it blank to use spreadsheet column letters. **First data row** and **Rows to sample** select a range within the chart’s row limit.
3. Choose which source column supplies each category or measure. Columns can be nonadjacent or in a different order. The chart preview updates with your selections. Blank observations stay blank, and fully empty sample rows are skipped.
4. Choose **Use data** to return to the editable grid. Review the values and choose **Save chart**. **Back to editor** abandons the file import, and **Cancel** abandons the chart edit. You can undo a saved import in one step.

CSV supports quoted fields, commas, tabs or semicolons, UTF-8 and BOM-marked UTF-16. Use plain numbers for CSV measures. For Excel, categories and table cells keep their displayed text, including formatted dates and leading zeros. Numeric measures use the underlying value. Formula cells use the result saved in the workbook. If a result is missing, recalculate and save the workbook before importing.

File reading happens in the browser and works offline after Chalkline is cached. Saving copies the selected headings and values into the chart. On shared boards, those values sync along with other board edits. You can import the file again to update the sample.

| Visuals | Data layout |
| --- | --- |
| Line, area, horizontal bar, clustered column, stacked column | Category followed by up to four numeric series. Positive and negative stacks grow independently from zero. |
| Column and line combo | Category and two measures in the same unit. The first measure draws bars and the second draws a line. |
| Pie and donut | Category and one nonnegative measure. The card calculates each category’s share. |
| Burndown | Period, ideal remaining work and actual remaining work. Leave future actuals empty to stop the actual line at the last observation. |
| Data table | Up to eight columns of text or numbers. The card shows the first eight records and retains up to 32 for editing. |
| Heatmap matrix | Row label followed by up to seven numeric columns. The color scale uses the lowest and highest populated cells. |
| Scatter plot | Numeric X followed by one to four numeric Y series. |
| KPI card | Chronological rows with a metric label, actual value and optional target. The current row supplies the displayed KPI. |
| Waterfall | An ordered set of labeled, signed changes. Chalkline calculates the running balance and the final total. |

On shared boards, upgrade the host and reload editors and viewers before adding chart cards. The same data drives the editor, shared view, SVG, PNG and print output. Editable JSON retains every chart’s values, including hidden layers. Boards with v1.7 drawing or dashboard features use schema 5.

## Layers for drawing reviews

1. Insert the reference image or a page from a PDF. New boards and existing boards begin with a **Base** layer.
2. Open **Layers** in the editor header. Rename Base to **Schematic** and lock it. You can now draw over the reference without selecting, dragging or erasing it.
3. Choose **Add layer**, name it **Markup**, and draw. Chalkline selects the new layer for you. New layers appear above earlier layers. Each tab remembers its drawing layer when you reload.
4. Use the eye beside Markup to compare the reference with the annotated version. Editors share layer names, visibility and locks. View-link guests see these changes during a review. Hiding a layer is a presentation control: editable backups and local copies still contain its contents.
5. To reorganize an existing drawing, select the objects, open **Layers**, and use **Move selection to**. Moving a selection is undoable. Add, rename, show and lock controls operate independently of drawing undo.

The canvas, presentation, board thumbnails, SVG, PNG and print output use visible layers. Editable JSON includes every layer and its objects. The editor accepts schema 1 through 6 backups. Boards that use the v1.3 feature set still export as schema 2. An existing room keeps its links and data. Upgrade the host and reload all collaborating clients before editing layered rooms. A board supports 64 layers, including Base. Locks guide editing in the app; collaborators with edit links can unlock them.

## Pen and touch

Open the hand button in the editor header to select **Pen-only drawing**. Fingers navigate in this mode, including while the note, eraser and selection tools are active. Mouse editing remains available. Turn it off for finger drawing. A pen takes priority over an existing touch gesture, broad contact patches are ignored, and a brief suppression window follows pen lift. Contact reporting depends on the display driver. Supported pen eraser tips temporarily erase. A sweep is one undoable edit.

Choose **Left edge** or **Right edge** for the tool dock. Pen, eraser, undo and redo sit together at its near end, including on the phone strip. The device remembers both input choices.

## Diagram editing

Choose **Select**. Shift-click to add or remove objects, turn on **Select multiple** to tap them on a touch display, or drag a box around objects. Drag a selected member to move the set. A tap selects all members of a group. Use the contextual **Group selection**, **Ungroup selection**, **Lock selection** and **Unlock selection** controls. Group moves, deletes and duplicates each take one undo step. Ctrl/Cmd+A selects editable objects and Ctrl/Cmd+G groups the selection. Ctrl/Cmd+Shift+G ungroups it.

Lock an imported schematic to keep it in place while you draw over it. A locked object stays selectable for unlocking. A locked group is protected from moves, edits and erasing. Locks are a shared editing aid that any editor can unlock.

Drag the **Arrow** tool between two shapes, notes, labels, or images. The endpoint indicators show the attachment sites. Start or finish on empty canvas for a free end. Snap close to the edge midpoint on a locked background. Moving or resizing a connected object updates the arrow on screen and in exports. Deleting the object leaves that arrow end at its last position. Select an attached arrow and choose **Detach arrow** to move both ends freely. Duplicating a set reconnects links between the copies.

Existing v1.0–v1.2 editable JSON and shared rooms open with their objects on Base.

## Where the work lives

Personal boards, saved invite links and queued edits use IndexedDB on the device. Shared boards also live in `chalkline.sqlite3` on your host. Switching browser, port or hostname opens a different local collection. Export before clearing browser storage. JSON backups contain the title, layer settings and editable objects with embedded images. Invite credentials stay out of exports. Import creates a new local board.

An open shared board exchanges committed changes with the host approximately every 1.25 seconds. Offline edits queue locally and replay when the board is open and the host returns. Different objects merge independently. For simultaneous changes to the same object, the last edit received by the host wins. Undo checks whether another editor has changed the object since your edit. The host records edit IDs so retries survive interrupted responses.

The shared-board limit is 2,500 objects and approximately 20 MiB of encoded object data. The editor reports rejected syncs and keeps the local board available for export. A link grants access to anyone who possesses it. View links can display, export, follow presentations and make local copies. Edit links can modify content and present. This release uses link access without user accounts or individual link revocation. Removing a board from a device clears the local copy. Keep a backup of needed links as well as the server database.

For a full server backup, stop Chalkline and copy the entire data folder or named volume. Restore it before starting the same server version. Back up personal boards separately using editable JSON.

## Verification and scope

Run `python3 -m unittest discover -s tests -v` from the project directory for the included host persistence, permissions, concurrent edit and retry test. Browser acceptance used Chromium on desktop and in mobile emulation. The v1.3 checks covered PDF markup on a locked reference, read-only viewing, concurrent layer creation, visual exports, editable backup import, upgrading a v1.2 host and browser cache with an existing invite, and replaying offline layer edits. A physical pen display, Safari, and Docker deployment remain separate hardware and runtime checks.

Run the geometry, layer and symbol tests with Node 22 or newer using `node --test tests/*.test.mjs`. They cover connected shapes, target deletion, group copies, layer ordering, locks, visibility, legacy objects, catalog definitions and rotated terminal connections.

The release includes an original workshop example and three starting templates. Handwriting stays as editable ink strokes. Automatic handwriting-to-text, meeting capture and native Office document editing are outside v1.0.

## Included components

The workbook reader includes SheetJS Community Edition 0.20.3. Its ES module and Apache 2.0 license are in `public/vendor/sheetjs/`. [SheetJS standalone distribution](https://docs.sheetjs.com/docs/getting-started/installation/standalone/)

The web interface, drawing tools and host are packaged with their source. Mozilla PDF.js 5.6.205 renders imported PDF pages locally. Its Apache 2.0 license and its resource-specific license files are under `public/vendor/pdfjs/`.

Product reference: [Vibe Canvas](https://vibe.us/canvas/).


The optional browser regression suite exercises mixed symbol/wire selection, bends, branching, shared filtering and touch. With Playwright for Python and Chromium installed, run `python3 tests/browser_editing.py`. Run `python3 tests/browser_paint.py` for pen, fill, shared viewing, mobile editing and export coverage. Run `python3 tests/browser_wiring.py` for two-click and touch wiring, rotated terminals, cancellation, branching and undo. Run `python3 tests/browser_bendpoints.py` for direct bend editing and routing a wire through several corners. Run `python3 tests/browser_fullscreen.py` for the full-screen editor, its collapsible controls and touch layout. Run `python3 tests/browser_ink.py` for rapid pen strokes and overlapping saves. Set `CHROME_BIN` to use a system Chromium executable.
