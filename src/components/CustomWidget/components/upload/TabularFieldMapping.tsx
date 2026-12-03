import { Select, SPACE, SPACE_ROLE } from "@geosynk/vsw-ui";
import { Box, Paper, Stack, Typography } from "@mui/material";
import * as React from "react";

import type { ParsedTabularData, UploadOptions } from "../../../../types/upload";

interface Props {
    tabularData: ParsedTabularData;
    options: UploadOptions;
    onOptionsChange: (opts: UploadOptions) => void;
}

export function TabularFieldMapping({
    tabularData,
    options,
    onOptionsChange,
}: Props): React.ReactElement {
    const headerOptions = React.useMemo(
        () => tabularData.headers.map(h => ({ value: h, label: h })),
        [tabularData.headers]
    );
    const optionalHeaderOptions = React.useMemo(
        () => [{ value: "", label: "(None)" }, ...headerOptions],
        [headerOptions]
    );

    return (
        <Paper variant="outlined">
            <Stack spacing={SPACE.sm} sx={{ p: SPACE_ROLE.cardPadding }}>
                <Typography variant="overline">Coordinate Field Mapping</Typography>
                <Stack direction="row" spacing={SPACE.sm} flexWrap="wrap" useFlexGap>
                    <Box sx={{ flex: 1, minWidth: 140 }}>
                        <Select<string>
                            label="X / Easting / Lon"
                            required
                            options={headerOptions}
                            value={options.xField || ""}
                            onChange={xField => onOptionsChange({ ...options, xField })}
                        />
                    </Box>
                    <Box sx={{ flex: 1, minWidth: 140 }}>
                        <Select<string>
                            label="Y / Northing / Lat"
                            required
                            options={headerOptions}
                            value={options.yField || ""}
                            onChange={yField => onOptionsChange({ ...options, yField })}
                        />
                    </Box>
                    <Box sx={{ flex: 1, minWidth: 140 }}>
                        <Select<string>
                            label="Z / Elevation (Optional)"
                            options={optionalHeaderOptions}
                            value={options.zField || ""}
                            onChange={zField => onOptionsChange({ ...options, zField })}
                        />
                    </Box>
                </Stack>
            </Stack>
        </Paper>
    );
}
