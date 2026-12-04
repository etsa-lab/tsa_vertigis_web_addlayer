import { Button, Dialog, IconButton, InlineMessage, PanelBanner, ProgressBar, SPACE_ROLE } from "@geosynk/vsw-ui";
import { Stack } from "@mui/material";
import * as React from "react";

import type { UploadedLayersPayload } from "../../../../hooks/useAddLayerCatalog";
import { useUploadDialogState } from "../../../../hooks/useUploadDialogState";
import type { ExistingFileSummary } from "../../../../types/myFiles";
import { detectUploadConflicts, type UploadConflictItem } from "../../../../utils/uploadConflictUtils";
import { UploadConflictDialog } from "./UploadConflictDialog";
import { UploadDropZone } from "./UploadDropZone";
import { UploadOptionsForm } from "./UploadOptionsForm";
import { UploadParseProgress } from "./UploadParseProgress";
import { UploadPreviewTable } from "./UploadPreviewTable";

interface Props {
    open: boolean;
    onClose: () => void;
    availableCategories: string[];
    existingFiles?: ExistingFileSummary[];
    onLocateExistingFile?: (fileId: string) => void;
    onLayersAdded: (payload: UploadedLayersPayload) => Promise<void>;
    onUploadError?: (message: string) => void;
}

export function AddLayerUploadDialog({
    open,
    onClose,
    availableCategories,
    existingFiles = [],
    onLocateExistingFile,
    onLayersAdded,
    onUploadError,
}: Props): React.ReactElement {
    const state = useUploadDialogState(existingFiles, onLayersAdded, onClose, onUploadError);
    const {
        file,
        parsedData,
        duplicateMatch,
        existingLayerMatches,
        isParsing,
        isSubmitting,
        uploadProgress,
        error,
        options,
        selectedCount,
        resetState,
        handleClose,
        handleFileSelected,
        handleToggleShapeSubItem,
        handleSelectAllShapeItems,
        handleChangeShapeItemCrs,
        handleUpdateShapeItemSettings,
        handleOptionsChange,
        handleSubmit,
    } = state;

    const [conflictState, setConflictState] = React.useState<{ conflicts: UploadConflictItem[]; suggestedName: string } | null>(null);

    const handleUploadClick = React.useCallback(() => {
        const res = detectUploadConflicts(file, parsedData, options, existingFiles);
        if (res.conflicts.length > 0) {
            setConflictState(res);
            return;
        }
        void handleSubmit();
    }, [existingFiles, file, handleSubmit, options, parsedData]);

    const handleOverwriteConfirm = React.useCallback(() => {
        if (!conflictState) return;
        const overwriteTargets = conflictState.conflicts.map(c => ({
            recordId: c.existingRecordId, subName: c.existingSubName, layerTitle: c.name, category: c.existingCategory,
        }));
        setConflictState(null);
        void handleSubmit({ overwriteTargets });
    }, [conflictState, handleSubmit]);

    const handleSaveAsNewConfirm = React.useCallback((newName: string) => {
        if (!conflictState || !parsedData) return;
        const conflicts = conflictState.conflicts;
        setConflictState(null);
        if (conflicts.length === 1 && conflicts[0].isMultiLayer && parsedData.type === "shapefile") {
            const targetKey = conflicts[0].name.trim().toLowerCase();
            const nextItems = parsedData.data.items.map(it =>
                it.selected && it.name.trim().toLowerCase() === targetKey ? { ...it, name: newName } : it
            );
            void handleSubmit({ parsedData: { type: "shapefile", data: { ...parsedData.data, items: nextItems } } });
            return;
        }
        const nextOpts = { ...options, layerName: newName };
        const nextData =
            parsedData.type === "shapefile" && parsedData.data.items.length === 1
                ? { type: "shapefile" as const, data: { ...parsedData.data, items: [{ ...parsedData.data.items[0], name: newName }] } }
                : parsedData;
        void handleSubmit({ parsedData: nextData, options: nextOpts });
    }, [conflictState, handleSubmit, options, parsedData]);

    const multiShapeCount = parsedData?.type === "shapefile" ? (parsedData.data?.items?.length ?? 0) : 0;
    const submitLabel = isSubmitting
        ? parsedData?.type === "cad"
            ? "Converting CAD..."
            : "Uploading..."
        : multiShapeCount > 1
          ? `Upload (${selectedCount} selected)`
          : "Upload";

    return (
        <Dialog
            open={open}
            onClose={handleClose}
            title="Add Local Layer"
            headerless
            width="md"
            actions={
                <>
                    <Button variant="ghost" size="sm" onClick={handleClose} disabled={isSubmitting}>
                        Cancel
                    </Button>
                    <Button
                        variant="primary"
                        size="sm"
                        onClick={handleUploadClick}
                        loading={isSubmitting}
                        disabled={!parsedData || isSubmitting || isParsing || selectedCount === 0}
                    >
                        {submitLabel}
                    </Button>
                </>
            }
        >
            <Stack spacing={SPACE_ROLE.sectionGap}>
                <PanelBanner
                    title="Add Local Layer"
                    icon="upload"
                    actions={
                        <IconButton
                            icon="close"
                            label="Close"
                            onClick={handleClose}
                            disabled={isSubmitting}
                        />
                    }
                />
                {error && (
                    <InlineMessage tone="error" onClose={resetState}>
                        {error}
                    </InlineMessage>
                )}

                <UploadDropZone
                    selectedFile={file}
                    onFileSelected={handleFileSelected}
                    onFileCleared={resetState}
                    disabled={isParsing || isSubmitting}
                />

                {duplicateMatch && (
                    <InlineMessage
                        tone="warning"
                        action={
                            onLocateExistingFile ? (
                                <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => {
                                        const id = duplicateMatch.id;
                                        resetState();
                                        onClose();
                                        onLocateExistingFile(id);
                                    }}
                                >
                                    Locate Existing
                                </Button>
                            ) : undefined
                        }
                    >
                        {`Layer "${options.layerName.trim() || duplicateMatch.layerName}" already exists in "${duplicateMatch.category}". Rename it below to upload as a new layer.`}
                    </InlineMessage>
                )}

                {isParsing && <UploadParseProgress fileName={file?.name} />}

                {parsedData && (
                    <>
                        <UploadOptionsForm
                            parsedData={parsedData}
                            options={options}
                            onOptionsChange={handleOptionsChange}
                            availableCategories={availableCategories}
                            existingLayerMatches={existingLayerMatches}
                            onToggleShapeSubItem={handleToggleShapeSubItem}
                            onSelectAllShapeSubItems={() => handleSelectAllShapeItems(true)}
                            onDeselectAllShapeSubItems={() => handleSelectAllShapeItems(false)}
                            onChangeShapeItemCrs={handleChangeShapeItemCrs}
                            onUpdateShapeItemSettings={handleUpdateShapeItemSettings}
                        />
                        {parsedData.type === "tabular" && (
                            <UploadPreviewTable
                                data={parsedData.data}
                                xField={options.xField}
                                yField={options.yField}
                            />
                        )}
                    </>
                )}

                {isSubmitting && uploadProgress && (
                    <ProgressBar
                        value={uploadProgress.percent}
                        label={uploadProgress.message}
                        detail={`${uploadProgress.percent}%`}
                    />
                )}
            </Stack>
            <UploadConflictDialog
                open={Boolean(conflictState)}
                conflicts={conflictState?.conflicts || []}
                suggestedName={conflictState?.suggestedName || ""}
                onCancel={() => setConflictState(null)}
                onOverwrite={handleOverwriteConfirm}
                onSaveAsNew={handleSaveAsNewConfirm}
            />
        </Dialog>
    );
}
