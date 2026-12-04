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
                    component="span"
                    className="vsui-status-badge vsui-tone-success"
                    // vertigis-rule-disable NO_COSMETIC_SX -- user-requested pill border radius and full-label fit on CRS badge
                    sx={{ minWidth: 108, px: SPACE.sm, justifyContent: "center", borderRadius: RADIUS_ROLE.chip, flexShrink: 0 }}
                >
                    <Globe size={10} aria-hidden />
                    {/* vertigis-rule-disable NO_COSMETIC_SX -- user-requested smaller CRS pill font so full label never truncates */}
                    <Typography component="span" variant="micro" color="inherit" noWrap sx={{ fontSize: "10px" }}>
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
                                        title={`Already exists in "${existingMatch.category}" — click layer name to rename`}
                                        placement="top"
                                    >
                                        <Box
                                            component="span"
                                            // vertigis-rule-disable NO_COSMETIC_SX -- semantic warning color for subtle duplicate indicator icon
                                            sx={{ flexShrink: 0, display: "inline-flex", alignItems: "center", color: COLOR.status.warning.text }}
                                        >
                                            <AlertTriangle size={13} aria-label={`Already exists in ${existingMatch.category}`} />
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
