/**
 * Pure 2D affine least-squares corner solver for ISO 32000 GeoPDF viewports.
 */

export interface AffineCorners3857 {
    topLeft: { x: number; y: number };
    topRight: { x: number; y: number };
    bottomRight: { x: number; y: number };
    bottomLeft: { x: number; y: number };
}

export interface CanvasCornerLpts {
    topLeft: { lx: number; ly: number };
    topRight: { lx: number; ly: number };
    bottomRight: { lx: number; ly: number };
    bottomLeft: { lx: number; ly: number };
}

export function solveAffineGeoPdfCorners(
    lpts: number[],
    projectedPts: { x: number; y: number }[],
    canvasCorners: CanvasCornerLpts
): AffineCorners3857 {
    const n = Math.min(4, Math.floor(lpts.length / 2), projectedPts.length);
    let sumLx = 0, sumLy = 0, sumLx2 = 0, sumLy2 = 0, sumLxLy = 0;
    let sumX = 0, sumXLx = 0, sumXLy = 0;
    let sumY = 0, sumYLx = 0, sumYLy = 0;

    for (let i = 0; i < n; i++) {
        const lx = lpts[2 * i], ly = lpts[2 * i + 1];
        const px = projectedPts[i].x, py = projectedPts[i].y;
        sumLx += lx; sumLy += ly; sumLx2 += lx * lx; sumLy2 += ly * ly; sumLxLy += lx * ly;
        sumX += px; sumXLx += px * lx; sumXLy += px * ly;
        sumY += py; sumYLx += py * lx; sumYLy += py * ly;
    }

    const dX = sumLx2 - (sumLx * sumLx) / n;
    const dY = sumLy2 - (sumLy * sumLy) / n;
    const dXY = sumLxLy - (sumLx * sumLy) / n;
    const det = dX * dY - dXY * dXY;
    if (Math.abs(det) < 1e-12) {
        const xs = projectedPts.map(p => p.x), ys = projectedPts.map(p => p.y);
        return {
            topLeft: { x: Math.min(...xs), y: Math.max(...ys) },
            topRight: { x: Math.max(...xs), y: Math.max(...ys) },
            bottomRight: { x: Math.max(...xs), y: Math.min(...ys) },
            bottomLeft: { x: Math.min(...xs), y: Math.min(...ys) },
        };
    }

    const covXX = sumXLx - (sumLx * sumX) / n, covXY = sumXLy - (sumLy * sumX) / n;
    const a = (dY * covXX - dXY * covXY) / det, b = (dX * covXY - dXY * covXX) / det, c = (sumX - a * sumLx - b * sumLy) / n;

    const covYX = sumYLx - (sumLx * sumY) / n, covYY = sumYLy - (sumLy * sumY) / n;
    const d = (dY * covYX - dXY * covYY) / det, e = (dX * covYY - dXY * covYX) / det, f = (sumY - d * sumLx - e * sumLy) / n;

    const calc = (pt: { lx: number; ly: number }) => ({ x: a * pt.lx + b * pt.ly + c, y: d * pt.lx + e * pt.ly + f });
    return {
        topLeft: calc(canvasCorners.topLeft),
        topRight: calc(canvasCorners.topRight),
        bottomRight: calc(canvasCorners.bottomRight),
        bottomLeft: calc(canvasCorners.bottomLeft),
    };
}
