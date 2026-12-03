import { InlineMessage, SPACE, SPACE_PX, Z_INDEX } from "@geosynk/vsw-ui";
import { Box, Typography } from "@mui/material";
import * as React from "react";
import { createPortal } from "react-dom";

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
            ? `Layer "${clean[0]}" was successfully added to the map.`
            : clean.length <= 3
              ? `Layers ${clean.map(n => `"${n}"`).join(", ")} were successfully added to the map.`
              : `${clean.length} layers (${clean.slice(0, 2).map(n => `"${n}"`).join(", ")} and ${clean.length - 2} more) were successfully added to the map.`;
    return { tone: "success", title: clean.length === 1 ? "Layer Added" : "Layers Added", message };
}

export function buildLayerErrorToast(message: string): LayerAddedToast {
    return { tone: "error", title: "Unable to Add Layer", message: message || "Failed to add layer to the map." };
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
    React.useEffect(() => {
        if (!toast || toast.tone === "error") return;
        const timer = window.setTimeout(onCloseToast, 4000);
        return () => window.clearTimeout(timer);
    }, [onCloseToast, toast]);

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

            {toast &&
                typeof document !== "undefined" &&
                createPortal(
                    <Box
                        sx={{
                            position: "fixed",
                            top: SPACE_PX.lg,
                            left: "50%",
                            transform: "translateX(-50%)",
                            zIndex: Z_INDEX.topbar,
                            minWidth: 480,
                            maxWidth: 640,
                            width: "max-content",
                            "& .MuiAlert-root": { py: SPACE.md, px: SPACE.lg },
                        }}
                    >
                        <InlineMessage
                            tone={toast.tone}
                            title={toast.title}
                            onClose={onCloseToast}
                        >
                            <Typography variant="body1">{toast.message}</Typography>
                        </InlineMessage>
                    </Box>,
                    document.body
                )}
        </>
    );
}
