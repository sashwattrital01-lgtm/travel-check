// Convert Natural Earth 1:50m countries to a local, cropped SVG layer at build time.
import { readFileSync, writeFileSync } from 'node:fs'
import { geoAzimuthalEqualArea, geoPath, geoGraticule } from 'd3-geo'
import { feature } from 'topojson-client'
const atlas = JSON.parse(readFileSync('node_modules/world-atlas/countries-50m.json', 'utf8'))
const projection = geoAzimuthalEqualArea()
  .rotate([-11, -62.9, -19])
  .scale(1480)
  .translate([267, 145])
  .clipExtent([
    [0, 0],
    [540, 290],
  ])
const path = geoPath(projection).digits(1)
const land = feature(atlas, atlas.objects.countries)
  .features.map((f) => [f.properties.name, path(f)])
  .filter((v) => v[1])
const grid = path(geoGraticule().step([5, 2.5])())
writeFileSync('src/land.json', JSON.stringify({ land, grid }))
