(function (L) {
/*!
 * leaflet-footprint 1.0.0
 * Rectangles with a real size in metres that you can move and rotate on a Leaflet map.
 * (c) 2026 Akari Events, https://www.akari-events.de/en/ - MIT License
 */
const {DivIcon, DomEvent, DomUtil, Draggable, GeoJSON, LatLng, Marker, Point, Polygon, SVG, version} = L;

const rad = Math.PI / 180;
const arrows = {ArrowUp: [0, 1], ArrowRight: [1, 0], ArrowDown: [0, -1], ArrowLeft: [-1, 0]};
const knobDistance = 24; // pixels between the front edge and the middle of the rotation handle
const svgRenderers = new WeakMap(); // for maps that draw on a canvas

// the LatLng constructor of Leaflet 1.x takes numbers only
const toLatLng = c => (Array.isArray(c) ? new LatLng(c[0], c[1]) : new LatLng(c.lat, c.lng ?? c.lon));

// the position that lies the given metres to the east and north, on the WGS 84 ellipsoid
function offset({lat, lng}, east, north) {
	const w = Math.sqrt(1 - 0.00669438 * Math.sin(lat * rad) ** 2);
	return new LatLng(
		lat + north * w ** 3 / (6335439.327 * rad),
		lng + east * w / (6378137 * Math.cos(lat * rad) * rad)
	);
}

class Footprint extends Polygon {

	constructor(center, options) {
		super([], options);
		this._center = toLatLng(center);
		this._bearing = 0;
		this.setBearing(this.options.bearing);
	}

	getCenter() {
		return this._center;
	}

	setCenter(center) {
		const oldLatLng = this._center;
		this._center = toLatLng(center);
		this._updateShape();
		// the same event as on markers, so bound tooltips and popups follow
		return this.fire('move', {latlng: this._center, oldLatLng});
	}

	getBearing() {
		return this._bearing;
	}

	setBearing(bearing) {
		this._bearing = (bearing % 360 + 360) % 360;
		this._updateShape();
		return this.fire('rotate', {bearing: this._bearing});
	}

	setSize(width, depth) {
		Object.assign(this.options, {width, depth});
		this._updateShape();
		this._updateLabel();
		return this;
	}

	bringToFront() {
		return this._keepFocus(() => super.bringToFront());
	}

	bringToBack() {
		return this._keepFocus(() => super.bringToBack());
	}

	// 8 decimals are about a millimetre, the 6 of other layers would be 10 cm
	toGeoJSON(precision = 8) {
		const {name, width, depth} = this.options,
		feature = super.toGeoJSON(precision),
		center = GeoJSON.latLngToCoords(this._center, precision);
		feature.properties = {...feature.properties, name, width, depth, bearing: this._bearing, center};
		return feature;
	}

	beforeAdd(map) {
		// only SVG paths are elements that can be dragged and focused
		if (!(map.getRenderer(this) instanceof SVG)) {
			if (!svgRenderers.has(map)) { svgRenderers.set(map, new SVG()); }
			this.options.renderer = svgRenderers.get(map);
		}
		super.beforeAdd(map);
	}

	onAdd(map) {
		super.onAdd(map);
		this._updateLabel();

		const {draggable, help, interactive, rotatable} = this.options,
		path = this.getElement();
		if (!interactive || !(draggable || rotatable)) { return; }

		path.setAttribute('tabindex', '0');
		path.setAttribute('role', 'application'); // screen readers pass the arrow keys on
		path.setAttribute('aria-description', help);
		DomEvent.on(path, 'keydown', this._onKeyDown, this);

		if (draggable) {
			path.style.cursor = 'move';
			this._endMoving = this._addDrag(path, this._onMoveStart, this._onMove);
		}
		if (rotatable) {
			DomEvent.on(path, 'focus', this._addHandle, this);
			DomEvent.on(path, 'blur', this._removeHandle, this);
		}
	}

	onRemove(map) {
		this._removeHandle();
		this._endMoving?.();
		this._endMoving = undefined;
		super.onRemove(map);
	}

	// corner i of the rectangle or, for halves, the middle of an edge: x to the right, y to the front, from -1 to 1
	_at(x, y) {
		const right = x * this.options.width / 2, front = y * this.options.depth / 2,
		sin = Math.sin(this._bearing * rad), cos = Math.cos(this._bearing * rad);
		return offset(this._center, right * cos + front * sin, front * cos - right * sin);
	}

	_updateShape() {
		this.setLatLngs([this._at(-1, 1), this._at(1, 1), this._at(1, -1), this._at(-1, -1)]);
		if (this._handle) {
			this._handle.setLatLng(this._at(0, 1));
			this._knob.style.transform = `rotate(${this._bearing}deg)`;
		}
	}

	// an element that moves within the page loses the focus
	_keepFocus(move) {
		const path = this.getElement(), focused = path?.getRootNode().activeElement === path;
		move();
		if (path && focused) { path.focus({preventScroll: true}); }
		return this;
	}

	_updateLabel() {
		const {name, width, depth} = this.options;
		this.getElement()?.setAttribute('aria-label', `${name} ${width} \u00d7 ${depth} m`.trim());
	}

	// Leaflet's own dragging, but for a stand-in: its position is how far the pointer has moved.
	// Returns a function that ends it.
	_addDrag(target, onStart, onDrag) {
		const map = this._map, container = map.getContainer(),
		standIn = DomUtil.create('div', '', map.getPane('mapPane')),
		drag = new Draggable(standIn, target),
		ignore = e => e.stopPropagation();

		drag.on({
			down: () => DomUtil.setPosition(standIn, new Point(0, 0)),
			dragstart: () => {
				this.getElement().focus({preventScroll: true});
				this._zoom = map.getZoom();
				onStart.call(this);
			},
			drag: e => onDrag.call(this, DomUtil.getPosition(standIn), e.originalEvent),
			dragend: () => {
				// releasing the button also fires a click, on the footprint or on the map beside the handle
				container.addEventListener('click', ignore, {capture: true, once: true});
				setTimeout(() => container.removeEventListener('click', ignore, true));
				this.fire('change');
			}
		}).enable();
		target.style.touchAction = 'none';

		return () => {
			drag.disable();
			standIn.remove();
		};
	}

	_onMoveStart() {
		this._start = this._map.project(this._center, this._zoom);
	}

	_onMove(distance) {
		this.setCenter(this._map.unproject(this._start.add(distance), this._zoom));
	}

	_onRotateStart() {
		// from the center to the handle
		const sin = Math.sin(this._bearing * rad), cos = Math.cos(this._bearing * rad);
		this._start = this._map.project(this._at(0, 1), this._zoom)
			.subtract(this._map.project(this._center, this._zoom))
			.add(new Point(sin * knobDistance, -cos * knobDistance));
	}

	_onRotate(distance, {shiftKey}) {
		const {x, y} = this._start.add(distance), step = shiftKey ? 15 : 1;
		this.setBearing(Math.round(Math.atan2(x, -y) / rad / step) * step);
	}

	_onKeyDown(e) {
		const {draggable, moveStep, rotatable, rotateStep} = this.options, arrow = arrows[e.key];

		if (e.altKey || e.ctrlKey || e.metaKey) { return; }

		if (arrow && draggable) {
			const step = moveStep * (e.shiftKey ? 10 : 1);
			this.setCenter(offset(this._center, arrow[0] * step, arrow[1] * step));
		} else if (rotatable && e.key.toLowerCase() === 'r') {
			this.setBearing(this._bearing + (e.shiftKey ? -rotateStep : rotateStep));
		} else {
			return;
		}
		DomEvent.stop(e);
		this.fire('change');
	}

	_addHandle() {
		if (this._handle) { return; }

		const {color} = this.options,
		icon = new DivIcon({className: 'leaflet-footprint-handle', iconSize: [0, 0]});
		// the rotation has a key of its own, so the handle doesn't need the focus
		this._handle = new Marker(this._at(0, 1), {icon, keyboard: false, zIndexOffset: 1000}).addTo(this._map);
		this._knob = DomUtil.create('div', '', this._handle.getElement());
		Object.assign(this._knob.style, {
			position: 'absolute',
			left: '-16px',
			bottom: '0',
			width: '32px',
			height: `${knobDistance + 16}px`,
			cursor: 'grab',
			transform: `rotate(${this._bearing}deg)`,
			transformOrigin: '50% 100%',
			background: `radial-gradient(circle at 16px 16px, #fff 5px, ${color} 6px 8px, transparent 9px),
				linear-gradient(${color}, ${color}) 50% 100% / 2px ${knobDistance - 8}px no-repeat`
		});
		DomEvent.disableClickPropagation(this._knob);
		DomEvent.on(this._knob, 'mousedown', DomEvent.preventDefault); // keeps the focus on the footprint
		this._endRotating = this._addDrag(this._knob, this._onRotateStart, this._onRotate);
	}

	_removeHandle() {
		if (!this._handle) { return; }
		this._endRotating();
		this._handle.remove();
		this._handle = this._knob = undefined;
	}
}

// Leaflet 1.x keeps the defaults on the prototype, and would share them with every polygon
if (version.startsWith('1.')) {
	Footprint.prototype.options = Object.create(Polygon.prototype.options);
}

Footprint.mergeOptions({
	width: 10,
	depth: 10,
	bearing: 0,
	name: '',
	draggable: true,
	rotatable: true,
	moveStep: 0.5,
	rotateStep: 5,
	help: 'Arrow keys move, R rotates'
});

L.Footprint = Footprint;
})(window.L);
