import { Typography } from "@mui/material";
import * as React from "react";

export type FileIconColor = "success.main" | "warning.main" | "info.main" | "error.main" | "primary.main";

export interface FileFormatMeta {
    code: string;
    color: FileIconColor;
    label: string;
}

const FORMAT_MAP: Record<string, FileFormatMeta> = {
    gdb: { code: "GDB", color: "warning.main", label: "File Geodatabase" },
    shp: { code: "SHP", color: "warning.main", label: "Shapefile" },
    zip: { code: "SHP", color: "warning.main", label: "Shapefile Archive" },
    csv: { code: "CSV", color: "success.main", label: "CSV" },
    xlsx: { code: "XLSX", color: "success.main", label: "Excel" },
    xls: { code: "XLS", color: "success.main", label: "Excel" },
    txt: { code: "TXT", color: "info.main", label: "Delimited Text" },
    geojson: { code: "JSON", color: "info.main", label: "GeoJSON" },
    json: { code: "JSON", color: "info.main", label: "JSON" },
    kml: { code: "KML", color: "error.main", label: "KML" },
    kmz: { code: "KMZ", color: "error.main", label: "KMZ" },
    pdf: { code: "PDF", color: "error.main", label: "GeoPDF" },
    dwg: { code: "CAD", color: "primary.main", label: "AutoCAD DWG" },
    dxf: { code: "CAD", color: "primary.main", label: "CAD DXF" },
    dgn: { code: "CAD", color: "primary.main", label: "MicroStation DGN" },
    cad: { code: "CAD", color: "primary.main", label: "CAD" },
};

export function resolveFileIconKey(fileName?: string, fileExt?: string): string | undefined {
    const lowName = (fileName || "").trim().toLowerCase();
    if (lowName.includes(".gdb")) return "file:gdb";
    const ext = (fileExt || lowName.split(".").pop() || "").trim().toLowerCase().replace(/^\./, "");
    return ext && FORMAT_MAP[ext] ? `file:${ext}` : undefined;
}

export function resolveFileFormatMeta(keyOrName?: string): FileFormatMeta | null {
    if (!keyOrName) return null;
    const raw = keyOrName.trim().toLowerCase();
    if (raw.startsWith("file:")) return FORMAT_MAP[raw.slice(5)] || null;
    if (raw.includes(".gdb")) return FORMAT_MAP.gdb;
    const dot = raw.lastIndexOf(".");
    if (dot >= 0) return FORMAT_MAP[raw.slice(dot + 1)] || null;
    return FORMAT_MAP[raw] || null;
}

interface Props {
    code: string;
    tooltip: string;
    color: FileIconColor;
    size?: "sm" | "md";
    disabled?: boolean;
    onSelect?: () => void;
}

/** Folded-corner document icon with a solid semantic-colored format ribbon (CSV, XLSX, SHP, etc.). */
export function FileTypeIcon({ code, tooltip, color, size = "md", disabled = false, onSelect }: Props): React.ReactElement {
    const fontSize = code.length >= 4 ? 8.5 : 9.5;
    const interactive = Boolean(onSelect) && !disabled;
    const svgWidth = size === "sm" ? 20 : 34;
    const svgHeight = size === "sm" ? 24 : 40;

    const handleClick = (e: React.MouseEvent): void => {
        if (!interactive) return;
        e.stopPropagation();
        e.preventDefault();
        onSelect?.();
    };

    const handleKeyDown = (e: React.KeyboardEvent): void => {
        if (!interactive) return;
        if (e.key === "Enter" || e.key === " ") {
            e.stopPropagation();
            e.preventDefault();
            onSelect?.();
        }
    };

    return (
        <Typography
            component="span"
            role={interactive ? "button" : undefined}
            tabIndex={interactive ? 0 : undefined}
            color={color}
            aria-label={interactive ? `Browse ${tooltip}` : tooltip}
            onClick={handleClick}
            onKeyDown={handleKeyDown}
            sx={{
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: interactive ? "pointer" : "default",
                transition: "transform 150ms ease",
                "&:hover": interactive ? { transform: "scale(1.16)" } : undefined,
            }}
        >
            <svg width={svgWidth} height={svgHeight} viewBox="0 0 34 40" fill="none" aria-hidden="true">
                {/* Document body with folded top-right corner */}
                <path
                    d="M5 2H21L30 11V36C30 37.6569 28.6569 39 27 39H5C3.34315 39 2 37.6569 2 36V5C2 3.34315 3.34315 2 5 2Z"
                    fill="currentColor"
                    fillOpacity="0.14"
                    stroke="currentColor"
                    strokeOpacity="0.45"
                    strokeWidth="1.25"
                />
                {/* Folded corner flap */}
                <path
                    d="M21 2V9C21 10.1046 21.8954 11 23 11H30L21 2Z"
                    fill="currentColor"
                    fillOpacity="0.35"
                />
                {/* Subtle document content lines */}
                <rect x="7" y="10" width="10" height="1.8" rx="0.9" fill="currentColor" fillOpacity="0.4" />
                <rect x="7" y="14" width="16" height="1.8" rx="0.9" fill="currentColor" fillOpacity="0.4" />
                {/* Solid colored format ribbon */}
                <rect x="1" y="21" width="32" height="13" rx="3" fill="currentColor" />
                {/* Extension label inside ribbon */}
                <text
                    x="17"
                    y="30.5"
                    textAnchor="middle"
                    fill="var(--primaryBackground)"
                    fontSize={fontSize}
                    fontWeight="700"
                    fontFamily="system-ui, -apple-system, sans-serif"
                    letterSpacing="0.3"
                >
                    {code}
                </text>
            </svg>
        </Typography>
    );
}

export function renderCompactFileFormatIcon(keyOrName?: string): React.ReactElement | undefined {
    const meta = resolveFileFormatMeta(keyOrName);
    if (!meta) return undefined;
    return <FileTypeIcon code={meta.code} tooltip={meta.label} color={meta.color} size="sm" />;
}
