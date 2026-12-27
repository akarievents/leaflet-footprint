// Runs the plugin in a real browser with Leaflet 1.9 and 2.0, as a module and as a script.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {extname} from 'node:path';
import {chromium} from 'playwright';

const root = new URL('../', import.meta.url), types = {'.js': 'text/javascript', '.css': 'text/css'};

const start = {
	module: v => `<script type="importmap">{"imports": {"leaflet": "/node_modules/${v}", "leaflet-footprint": "/leaflet-footprint.js"}}</script>
		<script type="module">import * as L from 'leaflet'; import {Footprint} from 'leaflet-footprint'; run(L, Footprint);</script>`,
	script: v => `<script src="/node_modules/${v}"></script><script src="/leaflet-footprint-global.js"></script>
		<script>run(L, L.Footprint)</script>`
};
const builds = {
	'2.0 module': ['leaflet/dist/leaflet.css', start.module('leaflet/dist/leaflet.js')],
	'2.0 script': ['leaflet/dist/leaflet.css', start.script('leaflet/dist/leaflet-global.js')],
	'1.9 module': ['leaflet-v1/dist/leaflet.css', start.module('leaflet-v1/dist/leaflet-src.esm.js')],
	'1.9 script': ['leaflet-v1/dist/leaflet.css', start.script('leaflet-v1/dist/leaflet.js')]
};
const page = ([css, scripts], canvas) => `<!doctype html><link rel="icon" href="data:,"><link rel="stylesheet" href="/node_modules/${css}">
	<body style="margin:0"><button id="before">before</button><div id="map" style="width:800px;height:600px"></div><script>
	function run(L, Footprint) {
		const map = new L.Map('map', {zoomControl: false, attributionControl: false, renderer: ${canvas} ? new L.Canvas() : undefined})
			.setView([52.4572, 13.3636], 20);
		const stage = new Footprint([52.4572, 13.3636], {width: 8, depth: 6, name: 'Stage'}).addTo(map);
		const log = [];
		stage.on('move rotate change click', e => log.push(e.type));
		map.on('click', () => log.push('map click'));
		Object.assign(window, {L, Footprint, map, stage, log});
	}</script>${scripts}`;

const server = createServer(async (req, res) => {
	const {pathname, searchParams} = new URL(req.url, 'http://localhost');
	if (pathname === '/') { return res.setHeader('content-type', 'text/html').end(page(builds[searchParams.get('build')], searchParams.has('canvas'))); }
	try {
		const body = await readFile(new URL(`.${pathname}`, root));
		res.setHeader('content-type', types[extname(pathname)] ?? 'application/octet-stream').end(body);
	} catch {
		res.writeHead(404).end();
	}
}).listen(0);

const near = (a, b, tolerance, text) => assert.ok(Math.abs(a - b) <= tolerance, `${text}: ${a} instead of ${b}`);
const browser = await chromium.launch(process.env.CHROME ? {executablePath: process.env.CHROME} : {});

async function open(build, {canvas, touch} = {}) {
	const context = await browser.newContext({viewport: {width: 800, height: 640}, hasTouch: !!touch}), tab = await context.newPage();
	tab.on('pageerror', error => { throw error; });
	tab.on('console', message => assert.notEqual(message.type(), 'error', message.text()));
	await tab.goto(`http://localhost:${server.address().port}/?build=${encodeURIComponent(build)}${canvas ? '&canvas' : ''}`);
	await tab.waitForFunction(() => window.stage);
	const state = () => tab.evaluate(() => {
		const box = document.querySelector('#map').getBoundingClientRect(), {x, y} = map.latLngToContainerPoint(stage.getCenter());
		return {x: x + box.x, y: y + box.y, bearing: stage.getBearing(), view: map.getCenter(), handles: document.querySelectorAll('.leaflet-footprint-handle').length,
			log: log.splice(0).filter((type, i, all) => type !== all[i - 1]), focus: document.activeElement === stage.getElement()};
	});
	return {tab, state};
}

for (const build of Object.keys(builds)) {
	for (const canvas of [false, true]) {
		const {tab, state} = await open(build, {canvas});
		const first = await state();

		// the size on the ground: 8 m x 6 m, measured with Leaflet's sphere (0.3 % off at most)
		const [width, depth] = await tab.evaluate(() => {
			const [a, b, c] = stage.getLatLngs()[0];
			return [map.distance(a, b), map.distance(b, c)];
		});
		near(width, 8, 0.03, 'width');
		near(depth, 6, 0.03, 'depth');

		// a click selects and doesn't move
		await tab.mouse.click(first.x + 10, first.y);
		let now = await state();
		assert.deepEqual(now.log, ['click', 'map click']);
		assert.deepEqual([now.x, now.y, now.handles, now.focus], [first.x, first.y, 1, true]);

		// dragging moves by exactly the pointer distance, not the map, and ends without a click
		await tab.mouse.move(first.x + 10, first.y + 5);
		await tab.mouse.down();
		await tab.mouse.move(first.x + 60, first.y + 45, {steps: 5});
		await tab.mouse.up();
		now = await state();
		near(now.x - first.x, 50, 0.6, 'moved right');
		near(now.y - first.y, 40, 0.6, 'moved down');
		assert.deepEqual(now.log, ['move', 'change']);
		assert.deepEqual(now.view, first.view);

		// the handle sits in front of the footprint, here to the north, and follows the pointer round to the east
		const knob = await tab.evaluate(() => {
			const box = document.querySelector('.leaflet-footprint-handle > div').getBoundingClientRect();
			return {x: box.x + 16, y: box.y + 16};
		});
		near(knob.x, now.x, 1, 'handle above the center');
		await tab.mouse.move(knob.x, knob.y);
		await tab.mouse.down();
		await tab.mouse.move(now.x + 100, now.y, {steps: 8});
		await tab.mouse.up();
		let turned = await state();
		assert.equal(turned.bearing, 90);
		assert.deepEqual([turned.log, turned.handles, turned.focus], [['rotate', 'change'], 1, true]);

		// Shift snaps to steps of 15 degrees
		const knob2 = {x: now.x + (now.y - knob.y), y: now.y};
		await tab.mouse.move(knob2.x, knob2.y);
		await tab.mouse.down();
		await tab.mouse.move(knob2.x, knob2.y + 5);
		await tab.keyboard.down('Shift');
		await tab.mouse.move(now.x + 100, now.y + 90, {steps: 3});
		await tab.keyboard.up('Shift');
		await tab.mouse.up();
		assert.equal((await state()).bearing, 135);

		// bringing it to the front, which moves the element in the page, keeps the focus and the handle
		const front = await tab.evaluate(() => {
			const other = new Footprint([52.4573, 13.3633], {width: 4, depth: 4}).addTo(map), path = stage.getElement();
			path.blur();
			path.addEventListener('focus', () => stage.bringToFront(), {once: true});
			path.focus();
			const result = [document.activeElement === path, path.parentNode.lastChild === path, document.querySelectorAll('.leaflet-footprint-handle').length];
			other.remove();
			return result;
		});
		assert.deepEqual(front, [true, true, 1]);

		// a click on the map takes the focus and the handle away
		await tab.mouse.click(20, 620);
		now = await state();
		assert.deepEqual([now.handles, now.focus, now.log], [0, false, ['map click']]);

		// keyboard: Tab reaches the footprint, arrows move it by half a metre, with Shift by five
		await tab.focus('#before');
		await tab.keyboard.press('Tab'); // the map
		await tab.keyboard.press('Tab');
		assert.equal((await state()).focus, true);
		const from = await tab.evaluate(() => stage.getCenter());
		await tab.keyboard.press('ArrowUp');
		await tab.keyboard.press('Shift+ArrowRight');
		await tab.keyboard.press('r');
		await tab.keyboard.press('Shift+R');
		await tab.keyboard.press('r');
		const [north, east] = await tab.evaluate(({lat, lng}) => {
			const to = stage.getCenter();
			return [map.distance([lat, lng], [to.lat, lng]), map.distance([lat, lng], [lat, to.lng])];
		}, from);
		near(north, 0.5, 0.01, 'half a metre north');
		near(east, 5, 0.02, 'five metres east');
		now = await state();
		assert.equal(now.bearing, 140);
		assert.deepEqual(now.view, first.view);

		// save, restore, tooltips, names, removal
		const result = await tab.evaluate(() => {
			const saved = JSON.parse(JSON.stringify(stage.toGeoJSON(false))), {center, ...options} = saved.properties;
			const copy = new Footprint(L.GeoJSON.coordsToLatLng(center), options);
			const same = JSON.stringify(copy.toGeoJSON(false)) === JSON.stringify(saved);
			stage.bindTooltip('Stage', {permanent: true, direction: 'center'}).openTooltip();
			stage.setCenter([52.4573, 13.3637]).setSize(10, 7);
			const tooltip = stage.getTooltip().getLatLng();
			const label = stage.getElement().getAttribute('aria-label');
			const fixed = new Footprint({lat: 52.4572, lng: 13.3636}, {draggable: false, rotatable: false}).addTo(map);
			const plain = new L.Polygon([[0, 0], [0, 1], [1, 1]]);
			const element = stage.getElement();
			element.focus();
			stage.remove();
			return {properties: saved.properties, ring: saved.geometry.coordinates[0].length, same, tooltip, label,
				fixed: fixed.getElement().hasAttribute('tabindex'), leaked: 'depth' in plain.options,
				left: document.querySelectorAll('.leaflet-footprint-handle').length, inPage: element.isConnected};
		});
		assert.deepEqual({...result.properties, center: 0}, {name: 'Stage', width: 8, depth: 6, bearing: 140, center: 0});
		assert.deepEqual([result.ring, result.same, result.label], [5, true, 'Stage 10 × 7 m']);
		near(result.tooltip.lat, 52.4573, 1e-9, 'tooltip follows');
		assert.deepEqual([result.fixed, result.leaked, result.left, result.inPage], [false, false, 0, false]);
		await tab.context().close();
	}

	// touch: one finger moves the footprint, not the map
	const {tab, state} = await open(build, {touch: true}), first = await state(), cdp = await tab.context().newCDPSession(tab);
	const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', {type, touchPoints: type === 'touchEnd' ? [] : [{x, y}]});
	await touch('touchStart', first.x, first.y);
	for (let i = 1; i <= 6; i++) { await touch('touchMove', first.x - i * 10, first.y + i * 5); }
	await touch('touchEnd');
	const now = await state();
	near(now.x - first.x, -60, 1, 'touch left');
	near(now.y - first.y, 30, 1, 'touch down');
	assert.deepEqual([now.view, now.handles, now.focus], [first.view, 1, true]);
	await tab.context().close();
	console.log(`Leaflet ${build}: ok`);
}

await browser.close();
server.close();
