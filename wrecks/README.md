# Shotline

A map of the wrecks charted around Ireland, filtered by depth for diving. Plain HTML, CSS and JavaScript:
`index.html`, `app.js`, and Leaflet from `../vendor/leaflet/`. No build step.

## Data

- `data/wrecks.json`: one record per wreck or snag, from the UK Hydrographic Office wrecks and obstructions
  export (October 2026), cut to records nearer Ireland than Britain and within about 30 nautical miles of the
  coast. Outfall diffusers, cables, containers and similar are left out; salvaged wrecks are kept but hidden until
  someone turns them on in Filters.
- `data/records/r0.json` to `r11.json`: the survey history and remarks for each record, split by
  UKHO number modulo 12 so a wreck's history loads only when someone opens it.
- `data/coast.json`: a plain outline of the coast (GSHHG), drawn only if the map tiles can't load.

Keys in `wrecks.json`:

| Key | Meaning |
|---|---|
| `id` | UKHO wreck number |
| `n` | Name (title case), or "Unknown wreck, 58 m" etc. |
| `a`, `o` | Latitude and longitude, WGS84 |
| `k` | `w` wreck, `o` obstruction, `s` fishermen's snag |
| `s` | `l` located, `u` not found when surveyed, `r` salvaged or removed, `h` protected historic site |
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

The UKHO updates the export every quarter. Licence: Open Government Licence v3.0. Not for navigation.
