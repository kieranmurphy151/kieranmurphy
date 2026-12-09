# Shotline

A map of the wrecks charted around Ireland, filtered by depth for diving. Plain HTML, CSS and JavaScript:
`index.html`, `app.js`, and Leaflet from `../vendor/leaflet/`. No build step.

## Data

- `data/wrecks.json`: one record per wreck or snag, from the UK Hydrographic Office wrecks and obstructions
  export (October 2026), cut to records nearer Ireland than Britain and within about 30 nautical miles of the
  coast. Outfall diffusers, cables, containers and similar are left out; salvaged wrecks are kept but hidden until
  someone turns them on in Filters.
- Wreck Inventory of Ireland (National Monuments Service, June 2024 export, CC BY 4.0): matched to the UKHO
  records by name, year and position, adding the written history, place of loss and sources where the inventory
  has them. Inventory wrecks with a position that the UKHO doesn't chart are added as `s: "i"` (hidden until
  someone turns on "Other recorded wrecks").
- INFOMAR shipwrecks (Geological Survey Ireland & Marine Institute, CC BY 4.0): 608 surveyed wrecks from GSI's ArcGIS service `Marine/IE_GSI_MI_Shipwrecks_IE_Waters_WGS84_LAT` (Dec 2026), matched to the charted wrecks by position (386 matches) with every one of the 236 3D models placed; required credit: "Contains Irish Public Sector Data (Geological Survey Ireland & Marine Institute) licensed under a Creative Commons Attribution 4.0 International (CC BY 4.0) licence".
- `manifest.webmanifest`, `sw.js`, `icon-*.png`: lets phones add Shotline to the home screen; the service worker keeps the page, code and data for use without signal (network first, so updates show straight away).
- `data/land.json`: county borders (Ordnance Survey Ireland, CC BY 4.0, and OSNI, OGL, via Brendan O'Dowd's boundary files), county names, and towns and villages of 500 people or more (GeoNames, CC BY 4.0). Drawn over the seabed map; the street map has its own.
- `data/records/r0.json` to `r15.json`: each record's longer text (UKHO survey history and remarks, Wreck
  Inventory history and sources), split into 16 files (`ch` in the record) so it loads only when someone opens it.
- `data/coast.json`: a plain outline of the coast (GSHHG, Wessel & Smith, LGPL), drawn only if the map tiles can't load.
- Northern Ireland Historic Environment Record (Historic Environment Division, Department for Communities; OpenDataNI, OGL v3): its 461 ship and 13 aircraft wrecks, from the HED ArcGIS service (Dec 2026). Matched to the UKHO records by UKHO number for condition notes (`hc`), record numbers (`hr`) and designations (`hd`); the 61 it records that the UKHO doesn't chart are added as `s: "i"`, `src: "hed"`.
- Other 3D models on Sketchfab (Dec 2026 search): HMS Audacious, Empire Heritage, U-2511, the Guillemot and Leinster reconstructions and the Cara na Mara (Bád Eddie). Each `m3` entry for these carries the maker and licence; models with no licence are shown only in Sketchfab's embed player.
- Wikidata (CC0): ships with an English Wikipedia article (`wk`) and a Wikimedia Commons photo (`ph`: file, photographer, licence, licence link), matched by name within 60 km.
- `data/bathy/`: seabed models (`.model.json`, self-contained glTF) and shaded-relief pictures (`.jpg`) made by `scripts/make_bathy.py` for wrecks with no other survey model, from two sources (both Geological Survey Ireland & Marine Institute, CC BY 4.0): the Joint Irish Bathymetric Survey 4 m grid off the north coast (2007-08, MCA and Marine Institute; sampled from GSI's JIBS map service in a browser), and INFOMAR's survey-leg bathymetry grids (1-5 m GeoTIFFs from GSI's Marine Download service). For the survey legs, the browser worked out which legs cover candidate wrecks; `Get survey files.command` downloaded them on the Mac and `crop.py` cut a 300 m window around each wreck (`bathy/infomar/crops`). A wreck gets a model only if a shape at least 96 m² stands 2 m off the seabed near its charted position, the ground around isn't rocky, and the shape isn't round; every one was then checked by eye on a contact sheet (`scripts/bathy_sheet.py`) and rocks, sand waves and data spikes went into `REJECT`. `bathy/batch/skipped.json` says why each other wreck didn't get one. Their `m3` entry is `["shotline:<id>", part]`; they play in Google's model-viewer (`../vendor/model-viewer`, Apache 2.0), loaded only when opened.
- `data/places.txt`: 469 coastal place names (© OpenStreetMap contributors, ODbL 1.0), the nearest one to each wreck, weighted towards headlands and islands. Used for `nr` and search; towns of 500+ people (GeoNames) for `tw`.

Keys in `wrecks.json`:

| Key | Meaning |
|---|---|
| `id` | UKHO wreck number |
| `n` | Name (title case), or "Unknown wreck, 58 m" etc. |
| `a`, `o` | Latitude and longitude, WGS84 |
| `k` | `w` wreck, `o` obstruction, `s` fishermen's snag |
| `s` | `l` located, `u` not found when surveyed, `r` salvaged or removed, `h` protected historic site, `i` Wreck Inventory only, `d` a known dive wreck no open dataset positions (position from Irish Wrecks On-Line, numbers only) |
| `t`, `f` | Vessel type, flag |
| `y`, `d` | Year lost, date lost |
| `top`, `sea` | Least depth over it, general seabed depth (metres below chart datum) |
| `dr` | 1 if it dries at low tide |
| `q` | `c` if `top` is a safe-clearance figure rather than a measured least depth |
| `L`, `B`, `sl` | Length, beam, length on sonar (m) |
| `ton`, `tt`, `cg` | Tonnage, tonnage type, cargo |
| `or_`, `ht`, `bt` | Orientation (°), height off the bottom (m), seabed type |
| `fy`, `ly`, `pm` | First and last year recorded, how the position was fixed |
| `ap` | 1 if the position is approximate |
| `old`, `j` | 1 if over 100 years old in the Republic; `IE` or `NI` |
| `c`, `by`, `lv`, `bu`, `rt` | How it was lost, attacking U-boat, lives lost, year built, route: read from the loss text |
| `ls` | The UKHO loss text, as written |
| `nt` | A short note, where one has been written (Tramore to Hook Head so far) |
| `wn`, `al` | Wreck Inventory number, and the inventory's spelling of the name where it differs |
| `ps` | Where an inventory-only position came from |
| `ch` | Which `records/rN.json` file holds the longer text |
| `co` | The coastal county the wreck lies off |
| `nr` | Nearest coastal place: [name, km, compass point from it] (OpenStreetMap) |
| `tw` | Nearest town of 500+ people, when it isn't the `nr` place (GeoNames) |
| `hr`, `hc`, `hd` | Northern Ireland Historic Environment Record: record number, condition note, designation (`PWA`, `HMAOO`, `PMRA`) |
| `src` | `hed` for wrecks added from the Northern Ireland record |
| `wk`, `wq` | English Wikipedia article title; Wikidata item |
| `ph` | Wikimedia Commons photo: [file, photographer, licence, licence link] |
| `si` | `[survey, grid in metres]`: has a Shotline seabed model and shaded-relief picture (`data/bathy/<id>.jpg`) made from that survey |
| `vd` | Link to an underwater survey video: [url, description] |
| `iw` | Its page on Irish Wrecks On-Line: a page name under `details/`, or the county list it appears in (`Lists/…List.htm`). Links only: nothing from that site is copied |
| `iwn` | Irish Wrecks On-Line's spelling of the name, where it differs |
| `dv` | Known dive site: on Irish Wrecks On-Line's list of dived wrecks, or named in dive guides |
| `nf` | The UKHO charts it unnamed; the name comes from the Wreck Inventory (`inv`) or a position match with Irish Wrecks On-Line (`iwo`) |
| `pl` | Where it was lost, for wrecks added from dive records |
| `dvl`, `lx` | A local divers' mark or name, and a note explaining it |
| `cp` | The UKHO charted position, where the map shows local divers' mark instead |
| `op`, `nwid`, `orid` | An older charted position, and links between it and the surveyed wreck divers use |
| `nd` | Diving prohibited: inside an archaeological exclusion zone |
| `iq` | The identity isn't confirmed: `probably` or `possibly`. The name then ends in a question mark |
| `rp`, `rb` | The official investigation report for a recent loss, and who published it (MCIB or MAIB) |
| `m3` | 3D models: `[uid, part]` for INFOMAR's (CC BY 4.0), or `[uid, part, maker, licence, Sketchfab user, title]` for anyone else's (licence `''` = all rights reserved). They play inside the wreck's panel through Sketchfab's embed, one at a time |
| `gi`, `gp` | INFOMAR multibeam image file(s) and wreck sheet PDF, under `https://gsi.geodata.gov.ie/downloads/Marine/Data/Shipwrecks/Image/` and `/PDF/` |
| `gr` | INFOMAR (GSI) wreck reference number(s) |
| `gl` | Found by INFOMAR's survey where the UKHO had it as not found, or the inventory only had a rough position |
| `gpos` | INFOMAR's surveyed position where it's more than 100 m from the charted one: `[[lat, lon, metres, part]]` |
| `gid`, `gn`, `gnp` | INFOMAR confirms the identity; or gives a different one (`gn`, with `gnp` = only possibly) |
| `nf: gsi` / `gsi2` | Named from INFOMAR's survey (charted unnamed) / renamed because INFOMAR and the inventory agree against the UKHO |
| `s: g` | Not charted by the UKHO: an INFOMAR-surveyed wreck (ids starting `G` are INFOMAR wreck numbers) |
| `d` starting `about` | A recent loss the UKHO logged without a date: the month of its first report |
| `al` with `lx` | Where the Wreck Inventory gives a different identity for the same charted wreck, `al` holds that name and `lx` says so |

The UKHO updates the export every quarter. Licence: Open Government Licence v3.0. Not for navigation.
