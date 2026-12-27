import {LatLng, LatLngExpression, Polygon, PolylineOptions} from 'leaflet';

export interface FootprintOptions extends PolylineOptions {
	/** Size from left to right, in metres. Default 10. */
	width?: number;
	/** Size from front to back, in metres. Default 10. */
	depth?: number;
	/** Direction the front faces, in degrees clockwise from north. Default 0. */
	bearing?: number;
	/** What it is. Read out by screen readers and saved in the GeoJSON. */
	name?: string;
	/** Whether pointer and arrow keys can move it. Default true. */
	draggable?: boolean;
	/** Whether the handle and the R key can turn it. Default true. */
	rotatable?: boolean;
	/** Metres per arrow key press, ten times as much with Shift. Default 0.5. */
	moveStep?: number;
	/** Degrees per press of R. Default 5. */
	rotateStep?: number;
	/** Keyboard help for screen readers. Default 'Arrow keys move, R rotates'. */
	help?: string;
}

/** A rectangle with a real size in metres that can be moved and rotated. */
export class Footprint extends Polygon {
	constructor(center: LatLngExpression, options?: FootprintOptions);
	getCenter(): LatLng;
	setCenter(center: LatLngExpression): this;
	getBearing(): number;
	setBearing(bearing: number): this;
	setSize(width: number, depth: number): this;
}
