# leaflet-footprint

Puts things on a [Leaflet](https://leafletjs.com) map at their real size: a stage, a tent, a truck, a container, a market stall. You give the width and depth in metres, then drag the shape into place and turn it.

**[Demo](https://akarievents.github.io/leaflet-footprint/)**

[![A plan of an event on Bebelplatz in Berlin, drawn on an aerial photo: stage, truck, tent, bar and stalls. The stage is selected and shows its rotation handle.](demo.jpg)](https://akarievents.github.io/leaflet-footprint/)

Drawing plugins let you draw a rectangle of any size. This one starts from the size, because a truck doesn't get shorter when the yard is full. The shape is an ordinary `Polygon`, so popups, tooltips, styles, `getBounds()` and layer groups work as usual.

- Works with Leaflet 1.9 and 2.0, no other dependencies, 3 kB gzipped
- Mouse, touch, pen and keyboard
- Sizes follow the WGS 84 ellipsoid: a few millimetres off at most for a 100 m hall, a few centimetres for 500 m
- Browsers: everything that supports import maps, so Chrome 89, Firefox 108 and Safari 16.4 or newer

## Use it

With a bundler:

```sh
npm install github:akarievents/leaflet-footprint
```

```js
import {LeafletMap, TileLayer} from 'leaflet';
import {Footprint} from 'leaflet-footprint';

const map = new LeafletMap('map').setView([52.5166, 13.3939], 19);
new TileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png').addTo(map);

const stage = new Footprint([52.5169, 13.3938], {
	name: 'Stage',
	width: 12,    // metres, left to right
	depth: 8,     // metres, front to back
	bearing: 176  // degrees, where the front faces
}).addTo(map);
```

Without a bundler, point an import map at the files:

```html
<script type="importmap">
{
	"imports": {
		"leaflet": "https://cdn.jsdelivr.net/npm/leaflet@2.0.0-beta.6/dist/leaflet.js",
		"leaflet-footprint": "https://cdn.jsdelivr.net/gh/akarievents/leaflet-footprint@1.0.0/leaflet-footprint.js"
	}
}
</script>
```

For Leaflet 1.9 as a module, use `leaflet@1.9.4/dist/leaflet-src.esm.js` in the import map. With a plain script tag and the global `L`, load the script build and write `new L.Footprint(…)`:

```html
<script src="https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js"></script>
<script src="https://cdn.jsdelivr.net/gh/akarievents/leaflet-footprint@1.0.0/leaflet-footprint-global.js"></script>
```

## Moving and turning

| | Pointer | Keyboard |
|---|---|---|
| Select | click or tap | `Tab` |
| Move | drag | arrow keys, half a metre. With `Shift` 5 m |
| Turn | drag the round handle in front, with `Shift` in steps of 15° | `R`, 5° clockwise. With `Shift` anticlockwise |

The handle shows up when a footprint is selected.

## Options

Everything a [`Polygon`](https://leafletjs.com/reference.html#polygon) takes, and:

| Option | Default | |
|---|---|---|
| `width` | `10` | size from left to right, in metres |
| `depth` | `10` | size from front to back, in metres |
| `bearing` | `0` | where the front faces, in degrees clockwise from north |
| `name` | `''` | what it is, for screen readers and the GeoJSON |
| `draggable` | `true` | can be moved |
| `rotatable` | `true` | can be turned |
| `moveStep` | `0.5` | metres per arrow key press |
| `rotateStep` | `5` | degrees per press of `R` |
| `help` | `'Arrow keys move, R rotates'` | keyboard help for screen readers, for example to translate it |

## Methods

| Method | |
|---|---|
| `getCenter()`, `setCenter(latlng)` | position of the middle |
| `getBearing()`, `setBearing(degrees)` | direction of the front |
| `setSize(width, depth)` | new size in metres |
| `toGeoJSON(precision = 8)` | a GeoJSON polygon with `name`, `width`, `depth`, `bearing` and `center` in its properties |

## Events

| Event | |
|---|---|
| `move` | the position changed, with `latlng` and `oldLatLng`. Fires all the time during a drag |
| `rotate` | the direction changed, with `bearing`. Fires all the time during a drag |
| `change` | someone finished moving or turning it. The moment to save or to calculate |

## Save and restore

The properties of the GeoJSON are the options, so a plan comes back like this:

```js
import {GeoJSON} from 'leaflet';

const saved = JSON.stringify(stage.toGeoJSON());

const {properties} = JSON.parse(saved);
new Footprint(GeoJSON.coordsToLatLng(properties.center), properties).addTo(map);
```

## Good to know

- Footprints are always drawn as SVG, also on maps that use `Canvas`, because only SVG shapes can take the keyboard focus.
- A label that moves along: `stage.bindTooltip('Stage', {permanent: true, direction: 'center'})`.
- The size is right for the ground, not for every ruler: Leaflet's `map.distance()` and `Circle` use a sphere and differ by up to 0.6 %.

## Development

`npm install`, then `npm test` runs the plugin in Chromium with Leaflet 1.9 and 2.0. `npm run build` writes the script build. The demo works offline from any static server, except for the map images.

## Licence

[MIT](LICENSE). Made by [Akari Events](https://www.akari-events.de/en/), event equipment rental in Berlin. The aerial photo in the demo is from the [State of Berlin](https://www.berlin.de/sen/sbw/stadtdaten/geoportal/) (dl-de/zero-2-0).
