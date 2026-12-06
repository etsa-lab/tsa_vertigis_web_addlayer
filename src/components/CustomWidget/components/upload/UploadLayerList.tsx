import { Button, InlineMessage, SearchField, SPACE, SPACE_ROLE } from "@geosynk/vsw-ui";
import { Box, Paper, Stack, Typography } from "@mui/material";
import * as React from "react";

import type { ExistingFileSummary } from "../../../../types/myFiles";
import type { LayerSettingsPatch, ShapefileSubItem, SupportedCrs } from "../../../../types/upload";
import { UploadLayerListItem } from "./UploadLayerListItem";

interface Props {
    items: ShapefileSubItem[];
    existingLayerMatches?: Map<string, ExistingFileSummary>;
    onToggleItem: (index: number) => void;
    onSelectAll: () => void;
    onDeselectAll: () => void;
    onChangeItemCrs?: (index: number, crs: SupportedCrs) => void;
    onUpdateItemSettings?: (index: number, patch: LayerSettingsPatch) => void;
}

export function UploadLayerList({
    items,
    existingLayerMatches,
    onToggleItem,
    onSelectAll,
    onDeselectAll,
    onChangeItemCrs,
    onUpdateItemSettings,
}: Props): React.ReactElement {
    const [filterText, setFilterText] = React.useState("");

    const indexedItems = React.useMemo(
        () => items.map((item, originalIndex) => ({ item, originalIndex })),
        [items]
    );

    const filteredItems = React.useMemo(() => {
        const q = filterText.trim().toLowerCase();
        if (!q) return indexedItems;
        return indexedItems.filter(({ item }) => item.name.toLowerCase().includes(q));
    }, [indexedItems, filterText]);

    const selectedCount = items.filter(i => i.selected).length;
    const selectedConflicts = React.useMemo(
        () => items.filter(i => i.selected && existingLayerMatches?.has(i.name.trim().toLowerCase())),
        [existingLayerMatches, items]
    );

    return (
        <Paper variant="outlined">
            <Stack spacing={SPACE.sm} sx={{ p: SPACE_ROLE.cardPadding }}>
                <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={SPACE.sm}>
                    <Typography variant="caption">
                        Layers ({selectedCount} / {items.length} selected)
                    </Typography>
                    {items.length > 1 && (
                        <Stack direction="row" spacing={SPACE.xs}>
                            <Button
                                variant="ghost"
                                size="sm"
                                onClick={onSelectAll}
                                disabled={selectedCount === items.length}
                            >
                                Select All
                            </Button>
                            <Button
                                variant="ghost"
                                size="sm"
                                onClick={onDeselectAll}
                                disabled={selectedCount === 0}
                            >
                                Clear
                            </Button>
                        </Stack>
                    )}
                </Stack>

                {items.length > 4 && (
                    <SearchField
                        value={filterText}
                        onChange={setFilterText}
                        placeholder="Filter layers..."
                        label="Filter layers"
                        size="sm"
                    />
                )}

                <Box sx={{ maxHeight: 240, overflowY: "auto" }}>
                    <Stack spacing={SPACE.none}>
                        {filteredItems.map(({ item, originalIndex }) => (
                            <UploadLayerListItem
                                key={originalIndex}
                                item={item}
                                originalIndex={originalIndex}
                                existingMatch={existingLayerMatches?.get(item.name.trim().toLowerCase())}
                                onToggle={onToggleItem}
                                onChangeCrs={onChangeItemCrs}
                                onUpdateSettings={onUpdateItemSettings}
                            />
                        ))}
                    </Stack>
                </Box>

                {selectedCount === 0 && (
                    <InlineMessage tone="warning">
                        <Typography variant="caption">Select at least one layer to upload.</Typography>
                    </InlineMessage>
                )}

                {selectedConflicts.length > 0 && (
                    <InlineMessage tone="warning">
                        <Typography variant="caption">
                            {`${selectedConflicts.map(c => `"${c.name}"`).join(", ")} already ${selectedConflicts.length === 1 ? "exists" : "exist"} in My Files. Click a layer name to rename now, or click Upload to choose Overwrite or Rename.`}
                        </Typography>
                    </InlineMessage>
                )}
            </Stack>
        </Paper>
    );
}
