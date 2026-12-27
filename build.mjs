// Writes leaflet-footprint-global.js, the same plugin for pages that load Leaflet with a plain script tag.
// `node build.mjs --check` only tells you whether the file is up to date.
import {readFileSync, writeFileSync} from 'node:fs';

const source = readFileSync(new URL('leaflet-footprint.js', import.meta.url), 'utf8'),
file = new URL('leaflet-footprint-global.js', import.meta.url);

const script = `(function (L) {\n${source
	.replace(/^import (\{[^}]+\}) from 'leaflet';$/m, 'const $1 = L;')
	.replace(/^export class/m, 'class')
	.trimEnd()}\n\nL.Footprint = Footprint;\n})(window.L);\n`;

if (/^(import|export) /m.test(script)) { throw new Error('An import or export is left in the script build.'); }

if (process.argv.includes('--check')) {
	if (readFileSync(file, 'utf8') !== script) { throw new Error('Run `npm run build`, the script build is out of date.'); }
} else {
	writeFileSync(file, script);
}
