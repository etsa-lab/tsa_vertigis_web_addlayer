import { Checkbox, COLOR, RADIUS_ROLE, Select, SPACE, TextField } from "@geosynk/vsw-ui";
import { Box, Stack, Tooltip, Typography } from "@mui/material";
import { AlertTriangle, Globe } from "lucide-react";
import * as React from "react";

import type { ExistingFileSummary } from "../../../../types/myFiles";
import type {
    LayerSettingsPatch,
    ShapefileSubItem,
    SupportedCrs,
} from "../../../../types/upload";
import { SUPPORTED_CRS_OPTIONS } from "../../../../types/upload";

interface Props {
    item: ShapefileSubItem;
    originalIndex: number;
    existingMatch?: ExistingFileSummary;
    onToggle: (index: number) => void;
    onChangeCrs?: (index: number, crs: SupportedCrs) => void;
    onUpdateSettings?: (index: number, patch: LayerSettingsPatch) => void;
}

function formatCompactPrjLabel(prjName?: string, crs?: SupportedCrs): string {
    const raw = (prjName || crs || "").replace(/_/g, " ");
    if (/gda.*1994.*55|28355/i.test(raw)) return "GDA94 Z55";
    if (/gda.*2020.*55|7855/i.test(raw)) return "GDA2020 Z55";
    if (/wgs.*84|4326/i.test(raw)) return "WGS 84";
    if (/mercator|3857|102100/i.test(raw)) return "Web Mercator";
    return raw.length > 18 ? `${raw.slice(0, 16)}…` : raw;
}

const CRS_SELECT_OPTIONS = SUPPORTED_CRS_OPTIONS.map(c => ({ value: c.code, label: c.label }));

export function UploadLayerListItem({
    item,
    originalIndex,
    existingMatch,
    onToggle,
    onChangeCrs,
    onUpdateSettings,
}: Props): React.ReactElement {
    const [isEditingName, setIsEditingName] = React.useState(false);
    const [draftName, setDraftName] = React.useState(item.name);
    const cancelledRef = React.useRef(false);

    const startEditingName = React.useCallback(() => {
        if (!onUpdateSettings) return;
        cancelledRef.current = false;
        setDraftName(item.name);
        setIsEditingName(true);
    }, [item.name, onUpdateSettings]);

    const commitName = React.useCallback(() => {
        if (cancelledRef.current) {
            cancelledRef.current = false;
            return;
        }
        const trimmed = draftName.trim();
        if (trimmed && trimmed !== item.name) {
            onUpdateSettings?.(originalIndex, { name: trimmed });
        }
        setIsEditingName(false);
    }, [draftName, item.name, onUpdateSettings, originalIndex]);

    const cancelEditingName = React.useCallback(() => {
        cancelledRef.current = true;
        setDraftName(item.name);
        setIsEditingName(false);
    }, [item.name]);

    const hasDetectedCrs = Boolean(item.detectedPrjName || item.detectedCrs);
    const countMeta =
        item.geometryType === "raster"
            ? `Sheet ${item.pdfPageNumber || 1}`
            : item.featureCount.toLocaleString();

    const leadingCheckbox = (
        <Box
            onClick={e => e.stopPropagation()}
            sx={{
                mr: SPACE.xs,
                "& .MuiFormControlLabel-root": { m: 0, gap: 0 },
                "& .MuiFormControlLabel-label": { display: "none" },
                "& .MuiCheckbox-root": { p: SPACE.none },
            }}
        >
            <Checkbox
                label=""
                checked={item.selected}
                onChange={() => onToggle(originalIndex)}
            />
        </Box>
    );

    const rowActions = (
        <Stack direction="row" spacing={SPACE.sm} alignItems="center">
            {hasDetectedCrs ? (
                <Box
                    className="vsui-status-badge vsui-tone-success addlayer-crs-badge"
                    sx={{
                        width: 112,
                        height: 22,
                        px: SPACE.xs,
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: 0.5,
                        // vertigis-rule-disable NO_COSMETIC_SX -- user-requested control border radius matching search bar on CRS badges
                        borderRadius: RADIUS_ROLE.control,
                    }}
                >
                    <Globe size={12} aria-hidden="true" />
                    <Typography variant="micro" component="span" noWrap>
                        {formatCompactPrjLabel(item.detectedPrjName, item.detectedCrs)}
                    </Typography>
                </Box>
            ) : (
                <Box onClick={e => e.stopPropagation()} sx={{ width: 136 }}>
                    <Select<SupportedCrs>
                        size="sm"
                        ariaLabel={`Coordinate system for ${item.name}`}
                        options={CRS_SELECT_OPTIONS}
                        value={item.selectedCrs || "EPSG:28355"}
                        onChange={crs => onChangeCrs?.(originalIndex, crs)}
                        placeholder="Select CRS"
                    />
                </Box>
            )}
            <Box sx={{ width: 48, textAlign: "right" }}>
                <Typography variant="micro" color="text.secondary" noWrap sx={{ fontVariantNumeric: "tabular-nums" }}>
                    {countMeta}
                </Typography>
            </Box>
        </Stack>
    );

    return (
        <Stack
                direction="row"
                alignItems="center"
                spacing={SPACE.sm}
                className={
                    item.selected
                        ? "vsui-list-row vsui-clickable vsui-selected"
                        : "vsui-list-row vsui-clickable"
                }
                sx={{ px: SPACE.sm, minHeight: 28 }}
                onClick={
                    isEditingName
                        ? undefined
                        : onUpdateSettings
                          ? startEditingName
                          : () => onToggle(originalIndex)
                }
            >
                <Stack direction="row" alignItems="center" spacing={SPACE.none} sx={{ flex: 1, minWidth: 0 }}>
                    {leadingCheckbox}
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                        {isEditingName ? (
                            <TextField
                                size="sm"
                                autoFocus
                                value={draftName}
                                onChange={setDraftName}
                                onFocus={e => e.target.select()}
                                onBlur={commitName}
                                onKeyDown={e => {
                                    if (e.key === "Enter") {
                                        e.preventDefault();
                                        commitName();
                                    } else if (e.key === "Escape") {
                                        e.preventDefault();
                                        cancelEditingName();
                                    }
                                }}
                                slotProps={{ htmlInput: { "aria-label": `Rename layer ${item.name}` } }}
                            />
                        ) : (
                            <Stack direction="row" alignItems="center" spacing={SPACE.xs} sx={{ minWidth: 0 }}>
                                <Typography variant="caption" noWrap component="div">
                                    {item.name}
                                </Typography>
                                {existingMatch && (
                                    <Tooltip
                                        title={`Already exists in "${existingMatch.category}" — click layer name to rename now, or choose Overwrite / Rename when uploading`}
                                        placement="top"
                                    >
                                        <Box
                                            component="span"
                                            aria-label={`Layer already exists in ${existingMatch.category}`}
                                            sx={{
                                                flexShrink: 0,
                                                display: "inline-flex",
                                                alignItems: "center",
                                                // vertigis-rule-disable NO_COSMETIC_SX -- user-requested warning icon color for existing layer
                                                color: COLOR.status.warning.text,
                                            }}
                                        >
                                            <AlertTriangle size={14} aria-hidden="true" />
                                        </Box>
                                    </Tooltip>
                                )}
                            </Stack>
                        )}
                    </Box>
                </Stack>
                {rowActions}
            </Stack>
    );
}
