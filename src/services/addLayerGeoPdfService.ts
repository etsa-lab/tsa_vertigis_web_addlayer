/**
 * Client-side GeoPDF parser and MediaLayer builder using pdf-lib + pdfjs-dist.
 * Extracts ISO 32000-1 (/VP /Measure /GPTS /LPTS) georeferencing and renders sheets onto EPSG:3857.
 */

import Extent from "@arcgis/core/geometry/Extent";
import Point from "@arcgis/core/geometry/Point";
import SpatialReference from "@arcgis/core/geometry/SpatialReference";
import MediaLayer from "@arcgis/core/layers/MediaLayer";
import CornersGeoreference from "@arcgis/core/layers/support/CornersGeoreference";
import ImageElement from "@arcgis/core/layers/support/ImageElement";
import { PDFDocument, PDFName } from "pdf-lib";
import * as pdfjsLib from "pdfjs-dist";
import proj4 from "proj4";

import type { ParsedShapefileData, ShapefileSubItem, SupportedCrs } from "../types/upload";
import { type CanvasCornerLpts, solveAffineGeoPdfCorners } from "../utils/geoPdfAffine";

if (typeof window !== "undefined" && !pdfjsLib.GlobalWorkerOptions.workerSrc) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjsLib.version || "3.11.174"}/pdf.worker.min.js`;
}

const GDA2020_TO_1150_GEOG = "+proj=longlat +ellps=GRS80 +towgs84=-0.06155,0.01087,0.04019,-0.0394924,-0.0327221,-0.0328979,0.009994 +no_defs";

function extractPageViewportMeasure(pdfDoc: PDFDocument, page: any) {
    const vpEntry = page.node.get(PDFName.of("VP"));
    if (!vpEntry) return null;
    const vpLookup = pdfDoc.context.lookup(vpEntry) as any;
    const firstVpRef = vpLookup?.asArray ? vpLookup.asArray()[0] : vpLookup?.get ? vpLookup.get(0) : vpLookup;
    const firstVp = pdfDoc.context.lookup(firstVpRef) as any;
    if (!firstVp?.get) return null;

    const measureRef = firstVp.get(PDFName.of("Measure"));
    const measure = measureRef ? (pdfDoc.context.lookup(measureRef) as any) : null;
    const gptsArr = measure?.get?.(PDFName.of("GPTS")) ? (pdfDoc.context.lookup(measure.get(PDFName.of("GPTS"))) as any) : null;
    const lptsArr = measure?.get?.(PDFName.of("LPTS")) ? (pdfDoc.context.lookup(measure.get(PDFName.of("LPTS"))) as any) : null;
    if (!gptsArr?.asArray || !lptsArr?.asArray || gptsArr.asArray().length < 8 || lptsArr.asArray().length < 8) return null;

    const gpts = gptsArr.asArray().map((p: any) => (pdfDoc.context.lookup(p) as any).asNumber());
    const lpts = lptsArr.asArray().map((p: any) => (pdfDoc.context.lookup(p) as any).asNumber());
    const bboxArr = firstVp.get(PDFName.of("BBox")) ? (pdfDoc.context.lookup(firstVp.get(PDFName.of("BBox"))) as any) : null;
    const bBox = bboxArr?.asArray ? bboxArr.asArray().map((x: any) => (pdfDoc.context.lookup(x) as any).asNumber()) : [0, page.getHeight(), page.getWidth(), 0];

    const gcsRef = measure?.get?.(PDFName.of("GCS"));
    const gcs = gcsRef ? (pdfDoc.context.lookup(gcsRef) as any) : null;
    const epsg = gcs?.get?.(PDFName.of("EPSG")) ? (pdfDoc.context.lookup(gcs.get(PDFName.of("EPSG"))) as any)?.asNumber?.() : undefined;
    const wkt = gcs?.get?.(PDFName.of("WKT")) ? String(pdfDoc.context.lookup(gcs.get(PDFName.of("WKT"))) || "") : "";
    return { gpts, lpts, bBox, epsg, wkt };
}

function detectGeoPdfCrs(epsg?: number, wkt?: string): { crs?: SupportedCrs; label?: string } {
    if (epsg === 7855 || epsg === 7844 || /GDA[_ ]?2020/i.test(wkt || "")) {
        return { crs: "EPSG:7855", label: "GDA2020 / MGA Zone 55 (EPSG:7855)" };
    }
    if (epsg === 28355 || /GDA[_ ]?1994|GDA94/i.test(wkt || "")) {
        return { crs: "EPSG:28355", label: "GDA94 / MGA Zone 55 (EPSG:28355)" };
    }
    if (epsg === 4326 || /WGS[_ ]?84/i.test(wkt || "")) {
        return { crs: "EPSG:4326", label: "WGS 84 (EPSG:4326)" };
    }
    return { crs: "EPSG:28355", label: epsg ? `EPSG:${epsg}` : "GDA94 / MGA Zone 55 (GeoPDF)" };
}

function projectLatLonTo3857(lat: number, lon: number, targetCrs: SupportedCrs): { x: number; y: number } {
    const srcProj = targetCrs === "EPSG:7855" ? GDA2020_TO_1150_GEOG : "EPSG:4326";
    const [x, y] = proj4(srcProj, "EPSG:3857", [lon, lat]);
    return { x, y };
}

export async function parseGeoPdfFile(file: File): Promise<ParsedShapefileData> {
    const buffer = await file.arrayBuffer();
    const pdfDoc = await PDFDocument.load(new Uint8Array(buffer));
    const baseName = file.name.replace(/\.pdf$/i, "");
    const totalPages = pdfDoc.getPageCount();
    const items: ShapefileSubItem[] = [];

    for (let i = 0; i < totalPages; i++) {
        const meta = extractPageViewportMeasure(pdfDoc, pdfDoc.getPage(i));
        if (!meta) continue;
        const { crs, label } = detectGeoPdfCrs(meta.epsg, meta.wkt);
        items.push({
            name: totalPages > 1 ? `${baseName} (Sheet ${i + 1})` : baseName,
            geometryType: "raster",
            featureCount: 1,
            rawGeoJson: null,
            selected: totalPages === 1 || items.length === 0,
            detectedCrs: crs,
            detectedPrjName: label,
            pdfBuffer: buffer,
            pdfPageNumber: i + 1,
        });
    }

    if (items.length === 0) {
        throw new Error(`"${file.name}" contains no GeoPDF spatial metadata (/VP /Measure /GPTS). Only georeferenced PDFs can be placed on the map.`);
    }

    return { fileName: file.name, items, detectedCrs: items[0].detectedCrs, prjName: items[0].detectedPrjName };
}

export async function createMediaLayerFromGeoPdfItem(item: ShapefileSubItem, targetCrs: SupportedCrs): Promise<MediaLayer> {
    if (!item.pdfBuffer) throw new Error(`Missing PDF data for "${item.name}".`);
    const pageNumber = item.pdfPageNumber || 1;
    const pdfDoc = await PDFDocument.load(new Uint8Array(item.pdfBuffer));
    const meta = extractPageViewportMeasure(pdfDoc, pdfDoc.getPage(pageNumber - 1));
    if (!meta) throw new Error(`Sheet ${pageNumber} in "${item.name}" lacks GeoPDF viewport metadata.`);

    const dpi = 150;
    const renderedDoc = await pdfjsLib.getDocument({ data: new Uint8Array(item.pdfBuffer).slice(), isEvalSupported: false }).promise;
    const page = await renderedDoc.getPage(pageNumber);
    const viewport = page.getViewport({ scale: dpi / 72 });

    const canvas = document.createElement("canvas");
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    // vertigis-rule-disable THEME_DYNAMIC_HOOK -- offscreen GeoPDF rasterization canvas for ArcGIS MediaLayer, theme-invariant map imagery
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Failed to acquire 2D canvas context for GeoPDF rasterization.");
    await page.render({ canvasContext: ctx, viewport }).promise;
    const imageUrl = canvas.toDataURL("image/png");

    const projectedPts = [0, 1, 2, 3].map(idx => projectLatLonTo3857(meta.gpts[2 * idx], meta.gpts[2 * idx + 1], targetCrs));
    const toLpts = (cx: number, cy: number) => {
        const [px, py] = viewport.convertToPdfPoint(cx, cy);
        return { lx: (px - meta.bBox[0]) / (meta.bBox[2] - meta.bBox[0]), ly: (py - meta.bBox[1]) / (meta.bBox[3] - meta.bBox[1]) };
    };
    const canvasCorners: CanvasCornerLpts = {
        topLeft: toLpts(0, 0), topRight: toLpts(viewport.width, 0),
        bottomRight: toLpts(viewport.width, viewport.height), bottomLeft: toLpts(0, viewport.height),
    };
    const c = solveAffineGeoPdfCorners(meta.lpts, projectedPts, canvasCorners);

    const sr = new SpatialReference({ wkid: 3857 });
    const opacity = item.symbology ? Math.max(0.05, Math.min(1, 1 - item.symbology.transparency / 100)) : 0.85;
    const layer = new MediaLayer({
        title: item.name,
        opacity,
        listMode: "show",
        source: [new ImageElement({
            image: imageUrl,
            opacity: 1,
            georeference: new CornersGeoreference({
                topLeft: new Point({ x: c.topLeft.x, y: c.topLeft.y, spatialReference: sr }),
                topRight: new Point({ x: c.topRight.x, y: c.topRight.y, spatialReference: sr }),
                bottomRight: new Point({ x: c.bottomRight.x, y: c.bottomRight.y, spatialReference: sr }),
                bottomLeft: new Point({ x: c.bottomLeft.x, y: c.bottomLeft.y, spatialReference: sr }),
            }),
        })],
    });

    const xs = [c.topLeft.x, c.topRight.x, c.bottomRight.x, c.bottomLeft.x];
    const ys = [c.topLeft.y, c.topRight.y, c.bottomRight.y, c.bottomLeft.y];
    const ext = new Extent({ xmin: Math.min(...xs), ymin: Math.min(...ys), xmax: Math.max(...xs), ymax: Math.max(...ys), spatialReference: sr });
    (layer as any).__cachedExtent3857 = ext;
    (layer as any).__layerMeta = { sym: item.symbology, availableFields: [], displayField: "", identifyTitle: "", labelConfig: undefined };
    return layer;
}
