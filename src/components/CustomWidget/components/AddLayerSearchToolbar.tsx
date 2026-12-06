import {
    ActiveFilters,
    Button,
    Chip,
    CONTROL_HEIGHT,
    Icon,
    IconButton,
    SearchField,
    SPACE,
    Toolbar,
    type ActiveFilterItem,
} from "@geosynk/vsw-ui";
import { Box, Divider, Stack, Tooltip } from "@mui/material";
import { LayersMinus, Users } from "lucide-react";
import * as React from "react";

interface Props {
    searchQuery: string;
    onSearchChange: (q: string) => void;
    activeFilterCount: number;
    selectedCategory: string;
    selectedSubGroup: string;
    statusFilter: "all" | "active" | "inactive";
    selectionFilter: "all" | "selected" | "unselected";
    onClearCategory: () => void;
    onClearSubGroup: () => void;
    onClearStatusFilter: () => void;
    onClearSelectionFilter: () => void;
    onResetFilters: () => void;
    onToggleFilters: () => void;
    onOpenUpload?: () => void;
    onToggleMyFiles?: () => void;
    myFilesVisible?: boolean;
    myFilesCount?: number;
    reorderMode?: boolean;
    onToggleReorderMode?: () => void;
    onRefreshCatalog?: () => void;
    isRefreshing?: boolean;
    totalLayerCount: number;
    selectedCount: number;
    activeOnMapCount: number;
    allActiveHidden: boolean;
    onStatusFilterChange: (status: "all" | "active" | "inactive") => void;
    onToggleAllActiveVisibility: () => void;
    onRemoveAllActive: () => void;
    onClearSelection: () => void;
}

export function AddLayerSearchToolbar({
    searchQuery,
    onSearchChange,
    activeFilterCount,
    selectedCategory,
    selectedSubGroup,
    statusFilter,
    selectionFilter,
    onClearCategory,
    onClearSubGroup,
    onClearStatusFilter,
    onClearSelectionFilter,
    onResetFilters,
    onToggleFilters,
    onOpenUpload,
    onToggleMyFiles,
    myFilesVisible = false,
    myFilesCount = 0,
    reorderMode = false,
    onToggleReorderMode,
    onRefreshCatalog,
    isRefreshing = false,
    totalLayerCount,
    selectedCount,
    activeOnMapCount,
    allActiveHidden,
    onStatusFilterChange,
    onToggleAllActiveVisibility,
    onRemoveAllActive,
    onClearSelection,
}: Props): React.ReactElement {
    const filterItems = React.useMemo<ActiveFilterItem[]>(() => {
        const list: ActiveFilterItem[] = [];
        if (selectedCategory) {
            list.push({ key: "cat", label: "Category", value: selectedCategory });
        }
        if (selectedSubGroup) {
            list.push({ key: "sub", label: "Discipline", value: selectedSubGroup });
        }
        if (statusFilter !== "all") {
            list.push({
                key: "status",
                label: "Status",
                value: statusFilter === "active" ? "On Map" : "Not on Map",
            });
        }
        if (selectionFilter !== "all") {
            list.push({
                key: "selection",
                label: "Selection",
                value: selectionFilter === "selected" ? "Selected only" : "Unselected only",
            });
        }
        return list;
    }, [selectedCategory, selectedSubGroup, selectionFilter, statusFilter]);

    const handleRemoveFilter = React.useCallback(
        (key: string) => {
            if (key === "cat") onClearCategory();
            else if (key === "sub") onClearSubGroup();
            else if (key === "status") onClearStatusFilter();
            else if (key === "selection") onClearSelectionFilter();
        },
        [onClearCategory, onClearSelectionFilter, onClearStatusFilter, onClearSubGroup]
    );

    const showActiveRow = activeOnMapCount > 0 || selectedCount > 0 || filterItems.length > 0;
    const isFilteringActive = statusFilter === "active";
    const layerCountLabel = `${totalLayerCount} ${totalLayerCount === 1 ? "layer" : "layers"}`;

    return (
        <Stack
            spacing={SPACE.xs}
            sx={{
                width: "100%",
                "& .vsui-toolbar": { pt: SPACE.xs, pb: SPACE.none },
            }}
        >
            <Toolbar
                divided={false}
                end={
                    onOpenUpload ? (
                        <IconButton size="sm" variant="outlined" icon="upload" label="Upload" onClick={onOpenUpload} />
                    ) : undefined
                }
            >
                <SearchField
                    size="sm"
                    value={searchQuery}
                    onChange={onSearchChange}
                    placeholder="Search by layer, group, owner..."
                    label="Search layers"
                    loading={isRefreshing}
                    onFilterClick={onToggleFilters}
                    activeFilters={activeFilterCount}
                    onClearFilters={activeFilterCount > 0 ? onResetFilters : undefined}
                />
            </Toolbar>

            <Stack
                direction="row"
                alignItems="center"
                justifyContent="space-between"
                spacing={SPACE.sm}
                sx={{ px: SPACE.lg, pt: SPACE.sm, pb: SPACE.xs }}
            >
                <Box
                    component="span"
                    className="vsui-status-badge vsui-tone-info"
                    sx={{ height: CONTROL_HEIGHT.sm, px: SPACE.md }}
                >
                    {layerCountLabel}
                </Box>
                <Stack direction="row" spacing={SPACE.sm} alignItems="center" sx={{ flexShrink: 0 }}>
                    {onToggleMyFiles && (
                        <IconButton
                            size="sm" variant="outlined" icon={<Users size={16} />}
                            selected={myFilesVisible} badge={myFilesCount > 0 ? myFilesCount : undefined}
                            label={myFilesVisible ? "Hide My Files in list" : "Show My Files & Shared Layers"}
                            onClick={onToggleMyFiles}
                        />
                    )}
                    {onToggleReorderMode && (
                        <IconButton
                            size="sm" variant="outlined" icon="sort" selected={reorderMode}
                            label={reorderMode ? "Done reordering groups & layers" : "Reorder groups & layers"}
                            onClick={onToggleReorderMode}
                        />
                    )}
                    {onRefreshCatalog && (
                        <IconButton
                            size="sm" variant="outlined" icon="refresh" disabled={isRefreshing}
                            label="Refresh WebMap catalog" onClick={onRefreshCatalog}
                        />
                    )}
                </Stack>
            </Stack>

            <Divider />

            {showActiveRow && (
                <>
                    <Stack
                        direction="row"
                        alignItems="center"
                        justifyContent="space-between"
                        spacing={SPACE.sm}
                        sx={{ px: SPACE.lg, py: SPACE.xs }}
                    >
                        <Stack direction="row" alignItems="center" spacing={SPACE.xs} sx={{ flex: 1, minWidth: 0 }}>
                            {filterItems.length > 0 && (
                                <ActiveFilters items={filterItems} onRemove={handleRemoveFilter} onClearAll={onResetFilters} />
                            )}
                            {selectedCount > 0 && (
                                <Chip label={`${selectedCount} selected`} icon="check" selected onRemove={onClearSelection} />
                            )}
                        </Stack>

                        {activeOnMapCount > 0 && (
                            <Stack direction="row" alignItems="center" spacing={SPACE.xs} sx={{ flexShrink: 0 }}>
                                <IconButton
                                    size="sm" variant="outlined" icon="layers" selected={isFilteringActive}
                                    label={
                                        isFilteringActive
                                            ? `Showing ${activeOnMapCount} layers on map (click to show all)`
                                            : `Show only ${activeOnMapCount} layers on map`
                                    }
                                    onClick={() => onStatusFilterChange(isFilteringActive ? "all" : "active")}
                                />
                                <Tooltip
                                    title={
                                        allActiveHidden
                                            ? `Show all ${activeOnMapCount} active layers on map`
                                            : `Hide all ${activeOnMapCount} active layers on map`
                                    }
                                >
                                    <Button
                                        size="sm" variant="secondary"
                                        className={!allActiveHidden ? "addlayer-eye-visible" : undefined}
                                        icon={<Icon name={allActiveHidden ? "hide" : "show"} size="sm" />}
                                        onClick={onToggleAllActiveVisibility}
                                    >
                                        {activeOnMapCount}
                                    </Button>
                                </Tooltip>
                                <IconButton
                                    size="sm" variant="danger" icon={<LayersMinus size={14} />}
                                    label={`Remove all ${activeOnMapCount} active layers from map`}
                                    onClick={onRemoveAllActive}
                                />
                            </Stack>
                        )}
                    </Stack>
                    <Divider />
                </>
            )}
        </Stack>
    );
}
