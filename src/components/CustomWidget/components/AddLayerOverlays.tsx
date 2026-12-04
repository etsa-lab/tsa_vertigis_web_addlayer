import { Toast } from "@geosynk/vsw-ui";
import * as React from "react";

import type { UploadedLayersPayload } from "../../../hooks/useAddLayerCatalog";
import type { ExistingFileSummary } from "../../../types/myFiles";
import { AddLayerFilterDrawer } from "./AddLayerFilterDrawer";
import { AddLayerUploadDialog } from "./upload/AddLayerUploadDialog";

export interface LayerAddedToast {
    tone: "success" | "error";
    title: string;
    message: string;
}

export function buildLayerAddedToast(layerNames: string[]): LayerAddedToast | null {
    const clean = layerNames.map(n => n.trim()).filter(Boolean);
    if (clean.length === 0) return null;
    const message =
        clean.length === 1
            ? `"${clean[0]}" is now visible on the map.`
            : clean.length <= 3
              ? `${clean.map(n => `"${n}"`).join(", ")} are now visible on the map.`
              : `${clean.slice(0, 2).map(n => `"${n}"`).join(", ")} and ${clean.length - 2} more are now visible on the map.`;
    return {
        tone: "success",
        title: clean.length === 1 ? "Layer Added Successfully" : `${clean.length} Layers Added Successfully`,
        message,
    };
}

export function buildLayerErrorToast(message: string): LayerAddedToast {
    return {
        tone: "error",
        title: "Failed to Add Layer",
        message: message || "Could not add the selected layer to the map.",
    };
}

interface Props {
    filtersOpen: boolean;
    allCategories: string[];
    allSubGroups: string[];
    selectedCategory: string;
    selectedSubGroup: string;
    statusFilter: "all" | "active" | "inactive";
    selectionFilter: "all" | "selected" | "unselected";
    onCategoryChange: (cat: string) => void;
    onSubGroupChange: (sg: string) => void;
    onStatusFilterChange: (status: "all" | "active" | "inactive") => void;
    onSelectionFilterChange: (sel: "all" | "selected" | "unselected") => void;
    onResetFilters: () => void;
    onCloseFilters: () => void;
    uploadOpen: boolean;
    onCloseUpload: () => void;
    uploadCategories: string[];
    existingFiles: ExistingFileSummary[];
    onLocateExistingFile: (fileId: string) => void;
    onLayersAdded: (payload: UploadedLayersPayload) => Promise<void>;
    onUploadError?: (message: string) => void;
    toast: LayerAddedToast | null;
    onCloseToast: () => void;
}

export function AddLayerOverlays({
    filtersOpen,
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
    uploadOpen,
    onCloseUpload,
    uploadCategories,
    existingFiles,
    onLocateExistingFile,
    onLayersAdded,
    onUploadError,
    toast,
    onCloseToast,
}: Props): React.ReactElement {
    return (
        <>
            <AddLayerFilterDrawer
                open={filtersOpen}
                allCategories={allCategories}
                allSubGroups={allSubGroups}
                selectedCategory={selectedCategory}
                selectedSubGroup={selectedSubGroup}
                statusFilter={statusFilter}
                selectionFilter={selectionFilter}
                onCategoryChange={onCategoryChange}
                onSubGroupChange={onSubGroupChange}
                onStatusFilterChange={onStatusFilterChange}
                onSelectionFilterChange={onSelectionFilterChange}
                onResetFilters={onResetFilters}
                onCloseFilters={onCloseFilters}
            />

            <AddLayerUploadDialog
                open={uploadOpen}
                onClose={onCloseUpload}
                availableCategories={uploadCategories}
                existingFiles={existingFiles}
                onLocateExistingFile={onLocateExistingFile}
                onLayersAdded={onLayersAdded}
                onUploadError={onUploadError}
            />

            <Toast
                open={Boolean(toast)}
                onClose={onCloseToast}
                position="top-center"
                tone={toast?.tone ?? "info"}
                title={toast?.title}
                message={toast?.message ?? ""}
            />
        </>
    );
}
