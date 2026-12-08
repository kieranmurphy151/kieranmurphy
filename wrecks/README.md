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
- `manifest.webmanifest`, `sw.js`, `icon-*.png`: lets phones add Shotline to the home screen; the service worker keeps the page, code and data for use without signal (network first, so updates show straight away).
- `data/land.json`: county borders (Ordnance Survey Ireland, CC BY 4.0, and OSNI, OGL, via Brendan O'Dowd's boundary files), county names, and towns and villages of 500 people or more (GeoNames, CC BY 4.0). Drawn over the seabed map; the street map has its own.
- `data/coast.json`: the backup coastline used if map tiles fail to load. Ireland's comes from the same survey boundaries.
- `data/records/r0.json` to `r15.json`: each record's longer text (UKHO survey history and remarks, Wreck
  Inventory history and sources), split into 16 files (`ch` in the record) so it loads only when someone opens it.
- `data/coast.json`: a plain outline of the coast (GSHHG), drawn only if the map tiles can't load.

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
| `d` starting `about` | A recent loss the UKHO logged without a date: the month of its first report |
| `al` with `lx` | Where the Wreck Inventory gives a different identity for the same charted wreck, `al` holds that name and `lx` says so |

The UKHO updates the export every quarter. Licence: Open Government Licence v3.0. Not for navigation.
