import { FileField, SPACE, SPACE_ROLE } from "@geosynk/vsw-ui";
import { Box, Paper, Stack } from "@mui/material";
import * as React from "react";

import { FileTypeIcon, type FileIconColor } from "./FileTypeIcon";

interface Props {
    selectedFile: File | null;
    onFileSelected: (file: File) => void;
    onFileCleared?: () => void;
    disabled?: boolean;
}

interface FormatTile {
    id: string;
    code: string;
    accept: string;
    tooltip: string;
    color: FileIconColor;
}

const ACCEPTED_FORMATS =
    ".csv,.txt,.xlsx,.shp,.zip,.gdb.zip,.geojson,.json,.kml,.kmz,.pdf,.dgn,.dwg,.dxf";

const FORMAT_TILES: FormatTile[] = [
    { id: "csv", code: "CSV", accept: ".csv", tooltip: "CSV (.csv)", color: "success.main" },
    { id: "xlsx", code: "XLSX", accept: ".xlsx", tooltip: "Excel (.xlsx)", color: "success.main" },
    { id: "shp", code: "SHP", accept: ".shp,.zip", tooltip: "Shapefile (.shp, .zip)", color: "warning.main" },
    { id: "gdb", code: "GDB", accept: ".zip,.gdb.zip", tooltip: "File Geodatabase (.gdb.zip)", color: "warning.main" },
    { id: "geojson", code: "JSON", accept: ".geojson,.json", tooltip: "GeoJSON (.geojson, .json)", color: "info.main" },
    { id: "kml", code: "KML", accept: ".kml,.kmz", tooltip: "KML / KMZ (.kml, .kmz)", color: "error.main" },
    { id: "txt", code: "TXT", accept: ".txt", tooltip: "Delimited Text (.txt)", color: "info.main" },
    { id: "pdf", code: "PDF", accept: ".pdf", tooltip: "GeoPDF (.pdf)", color: "error.main" },
    { id: "cad", code: "CAD", accept: ".dgn,.dwg,.dxf", tooltip: "CAD (.dgn, .dwg, .dxf)", color: "primary.main" },
];

export function UploadDropZone({
    selectedFile,
    onFileSelected,
    onFileCleared,
    disabled = false,
}: Props): React.ReactElement {
    const files = React.useMemo(() => (selectedFile ? [selectedFile] : []), [selectedFile]);
    const filteredInputRef = React.useRef<HTMLInputElement>(null);

    const handleChange = React.useCallback(
        (nextFiles: File[]) => {
            const picked = nextFiles[nextFiles.length - 1];
            if (picked) {
                onFileSelected(picked);
            } else {
                onFileCleared?.();
            }
        },
        [onFileCleared, onFileSelected]
    );

    const handleFormatClick = React.useCallback(
        (accept: string) => {
            if (disabled || !filteredInputRef.current) return;
            filteredInputRef.current.accept = accept;
            filteredInputRef.current.value = "";
            filteredInputRef.current.click();
        },
        [disabled]
    );

    const handleFilteredFileChange = React.useCallback(
        (e: React.ChangeEvent<HTMLInputElement>) => {
            const picked = e.target.files?.[0];
            if (picked) onFileSelected(picked);
            e.target.value = "";
        },
        [onFileSelected]
    );

    const formatIconsRow = (
        <Stack
            direction="row"
            spacing={SPACE.sm}
            flexWrap="wrap"
            useFlexGap
            justifyContent="center"
            sx={{ pt: SPACE.lg, pb: SPACE.xs }}
        >
            {FORMAT_TILES.map(tile => (
                <FileTypeIcon
                    key={tile.id}
                    code={tile.code}
                    tooltip={tile.tooltip}
                    color={tile.color}
                    disabled={disabled}
                    onSelect={() => handleFormatClick(tile.accept)}
                />
            ))}
        </Stack>
    );

    return (
        <Paper variant="outlined">
            <Stack spacing={SPACE.xs} sx={{ p: SPACE_ROLE.cardPadding }}>
                <FileField
                    files={files}
                    onChange={handleChange}
                    accept={ACCEPTED_FORMATS}
                    multiple={false}
                    placeholder="Choose a file or drag and drop here"
                    disabled={disabled}
                />
                {formatIconsRow}
                <Box
                    component="input"
                    ref={filteredInputRef}
                    type="file"
                    disabled={disabled}
                    onChange={handleFilteredFileChange}
                    sx={{ display: "none" }}
                />
            </Stack>
        </Paper>
    );
}
