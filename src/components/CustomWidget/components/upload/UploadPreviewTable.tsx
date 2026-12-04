import { type Column, DataTable, SPACE } from "@geosynk/vsw-ui";
import { Stack, Typography } from "@mui/material";
import * as React from "react";

import type { ParsedTabularData } from "../../../../types/upload";

interface Props {
    data: ParsedTabularData;
    xField?: string;
    yField?: string;
}

interface PreviewRow {
    __rowId: string;
    values: Record<string, unknown>;
}

const MAX_PREVIEW_COLUMNS = 8;
const MAX_PREVIEW_ROWS = 5;

export function UploadPreviewTable({ data, xField, yField }: Props): React.ReactElement {
    const visibleHeaders = React.useMemo(
        () => data.headers.slice(0, MAX_PREVIEW_COLUMNS),
        [data.headers]
    );

    const columns = React.useMemo<Column<PreviewRow>[]>(
        () =>
            visibleHeaders.map(header => {
                const suffix = header === xField ? " (X)" : header === yField ? " (Y)" : "";
                return {
                    key: header,
                    header: `${header}${suffix}`,
                    render: row => {
                        const raw = row.values[header];
                        if (raw === null || raw === undefined || raw === "") return "—";
                        return String(raw);
                    },
                };
            }),
        [visibleHeaders, xField, yField]
    );

    const rows = React.useMemo<PreviewRow[]>(
        () =>
            data.rows.slice(0, MAX_PREVIEW_ROWS).map((values, idx) => ({
                __rowId: `preview-row-${idx}`,
                values,
            })),
        [data.rows]
    );

    const hiddenCols = data.headers.length - visibleHeaders.length;

    return (
        <Stack spacing={SPACE.xs}>
            <Typography variant="caption">
                Preview (first {rows.length} of {data.rows.length.toLocaleString()} rows
                {hiddenCols > 0 ? `, showing ${visibleHeaders.length} of ${data.headers.length} columns` : ""})
            </Typography>
            <DataTable<PreviewRow>
                label="Uploaded tabular data preview"
                columns={columns}
                rows={rows}
                rowKey={row => row.__rowId}
                size="sm"
                maxHeight={200}
                emptyTitle="No rows found in file"
            />
        </Stack>
    );
}
