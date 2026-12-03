import type Graphic from "@arcgis/core/Graphic";
import Extent from "@arcgis/core/geometry/Extent";
import * as projectOperator from "@arcgis/core/geometry/operators/projectOperator";
import SpatialReference from "@arcgis/core/geometry/SpatialReference";
import * as webMercatorUtils from "@arcgis/core/geometry/support/webMercatorUtils";

/**
 * Reprojects any ArcGIS Extent (e.g. MGA Zone 55 EPSG:28355/7855 or WGS84 EPSG:4326)
 * into Web Mercator (EPSG:3857) so multi-layer `Extent.union()` never mixes different CRSs.
 */
export async function projectExtentTo3857(ext: Extent | null | undefined): Promise<Extent | null> {
    if (!ext) return null;
    const sr = ext.spatialReference;
    if (!sr || sr.isWebMercator || sr.wkid === 3857 || sr.wkid === 102100 || sr.wkid === 102113) {
        return ext;
    }
    if (sr.isWGS84 || sr.wkid === 4326) {
        const merc = webMercatorUtils.geographicToWebMercator(ext) as Extent | null;
        return merc || null;
    }
    try {
        if (!projectOperator.isLoaded()) await projectOperator.load();
        const projected = projectOperator.execute(ext, SpatialReference.WebMercator) as Extent | null | undefined;
        return projected || null;
    } catch {
        return null;
    }
}

interface FeatureBox {
    xmin: number;
    ymin: number;
    xmax: number;
    ymax: number;
    cx: number;
    cy: number;
}

function quantile(sorted: number[], q: number): number {
    if (sorted.length === 0) return 0;
    const idx = (sorted.length - 1) * q;
    const lo = Math.floor(idx);
    const hi = Math.ceil(idx);
    return lo === hi ? sorted[lo] : sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

/**
 * Computes an EPSG:3857 Extent from a list of ArcGIS Graphics.
 * When >= 90% of features form a tight spatial cluster, extreme outliers
 * (such as stray CAD origin/block entities 50+ km away) are excluded from the zoom extent.
 */
export function computeGraphicsExtent(graphics: Graphic[]): Extent | null {
    if (!graphics || graphics.length === 0) return null;
    const boxes: FeatureBox[] = [];

    for (const g of graphics) {
        const geom = g.geometry as any;
        if (!geom) continue;
        if (geom.type === "point" && isFinite(geom.x) && isFinite(geom.y)) {
            boxes.push({ xmin: geom.x, ymin: geom.y, xmax: geom.x, ymax: geom.y, cx: geom.x, cy: geom.y });
        } else if (geom.extent) {
            const ext = geom.extent;
            if (isFinite(ext.xmin) && isFinite(ext.ymin) && isFinite(ext.xmax) && isFinite(ext.ymax)) {
                boxes.push({
                    xmin: ext.xmin,
                    ymin: ext.ymin,
                    xmax: ext.xmax,
                    ymax: ext.ymax,
                    cx: (ext.xmin + ext.xmax) / 2,
                    cy: (ext.ymin + ext.ymax) / 2,
                });
            }
        }
    }

    if (boxes.length === 0) return null;

    let active = boxes;
    if (boxes.length >= 10) {
        const xs = boxes.map(b => b.cx).sort((a, b) => a - b);
        const ys = boxes.map(b => b.cy).sort((a, b) => a - b);
        const medX = quantile(xs, 0.5);
        const medY = quantile(ys, 0.5);
        const iqrX = quantile(xs, 0.75) - quantile(xs, 0.25);
        const iqrY = quantile(ys, 0.75) - quantile(ys, 0.25);
        const tolX = Math.max(iqrX * 10, 20_000);
        const tolY = Math.max(iqrY * 10, 20_000);
        const inliers = boxes.filter(b => Math.abs(b.cx - medX) <= tolX && Math.abs(b.cy - medY) <= tolY);
        if (inliers.length >= boxes.length * 0.55) {
            active = inliers;
        }
    }

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const b of active) {
        if (b.xmin < minX) minX = b.xmin;
        if (b.xmax > maxX) maxX = b.xmax;
        if (b.ymin < minY) minY = b.ymin;
        if (b.ymax > maxY) maxY = b.ymax;
    }

    if (!isFinite(minX) || !isFinite(minY)) return null;

    const pad = Math.abs(maxX - minX) < 1 && Math.abs(maxY - minY) < 1 ? 150 : 0;
    return new Extent({
        xmin: minX - pad,
        ymin: minY - pad,
        xmax: maxX + pad,
        ymax: maxY + pad,
        spatialReference: { wkid: 3857 },
    });
}
