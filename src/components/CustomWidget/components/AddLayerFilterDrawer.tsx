import { Button, ButtonBar, DrawerPanel, Select, SPACE_ROLE } from "@geosynk/vsw-ui";
import { Stack } from "@mui/material";
import * as React from "react";

interface Props {
    open: boolean;
    allCategories: string[];
    allSubGroups: string[];
    selectedCategory: string;
    selectedSubGroup: string;
    statusFilter: "all" | "active" | "inactive";
    selectionFilter: "all" | "selected" | "unselected";
    onCategoryChange: (category: string) => void;
    onSubGroupChange: (subGroup: string) => void;
    onStatusFilterChange: (status: "all" | "active" | "inactive") => void;
    onSelectionFilterChange: (sel: "all" | "selected" | "unselected") => void;
    onResetFilters: () => void;
    onCloseFilters: () => void;
}

export function AddLayerFilterDrawer({
    open,
    allCategories,
    allSubGroups,
    selectedCategory,
    selectedSubGroup,
    statusFilter,
    selectionFilter,
    onCategoryChange,
    onSubGroupChange,
    onStatusFilterChange,
    onSelectionFilterChange,
    onResetFilters,
    onCloseFilters,
}: Props): React.ReactElement | null {
    const categoryOptions = React.useMemo(
        () => [
            { value: "", label: "All categories" },
            ...allCategories.map(cat => ({ value: cat, label: cat })),
        ],
        [allCategories]
    );

    const subGroupOptions = React.useMemo(
        () => [
            { value: "", label: "All disciplines" },
            ...allSubGroups.map(sg => ({ value: sg, label: sg })),
        ],
        [allSubGroups]
    );

    return (
        <DrawerPanel
            open={open}
            onClose={onCloseFilters}
            title="Filter layers"
            side="full"
            footer={
                <ButtonBar
                    inset
                    start={
                        <Button variant="ghost" size="sm" onClick={onResetFilters}>
                            Reset
                        </Button>
                    }
                >
                    <Button variant="primary" size="sm" onClick={onCloseFilters}>
                        Done
                    </Button>
                </ButtonBar>
            }
        >
            <Stack spacing={SPACE_ROLE.fieldGap}>
                <Select
                    label="Category"
                    size="sm"
                    value={selectedCategory}
                    options={categoryOptions}
                    onChange={val => onCategoryChange(val)}
                />
                <Select
                    label="Discipline / Subgroup"
                    size="sm"
                    value={selectedSubGroup}
                    options={subGroupOptions}
                    onChange={val => onSubGroupChange(val)}
                />
                <Select<"all" | "active" | "inactive">
                    label="Map status"
                    size="sm"
                    value={statusFilter}
                    options={[
                        { value: "all", label: "All states" },
                        { value: "active", label: "On Map (Active)" },
                        { value: "inactive", label: "Not on Map" },
                    ]}
                    onChange={val => onStatusFilterChange(val)}
                />
                <Select<"all" | "selected" | "unselected">
                    label="Selection"
                    size="sm"
                    value={selectionFilter}
                    options={[
                        { value: "all", label: "All selections" },
                        { value: "selected", label: "Selected only" },
                        { value: "unselected", label: "Unselected only" },
                    ]}
                    onChange={val => onSelectionFilterChange(val)}
                />
            </Stack>
        </DrawerPanel>
    );
}
