import { Button, Dialog, IconButton, InlineMessage, PanelBanner, ProgressBar, SPACE_ROLE } from "@geosynk/vsw-ui";
import { Stack } from "@mui/material";
import * as React from "react";

import type { UploadedLayersPayload } from "../../../../hooks/useAddLayerCatalog";
import { useUploadDialogState } from "../../../../hooks/useUploadDialogState";
import type { ExistingFileSummary } from "../../../../types/myFiles";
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
        hasSelectedDuplicate,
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

    const multiShapeCount = parsedData?.type === "shapefile" ? (parsedData.data?.items?.length ?? 0) : 0;
    const submitLabel = isSubmitting
        ? parsedData?.type === "cad"
            ? "Converting CAD..."
            : "Uploading..."
        : hasSelectedDuplicate
          ? multiShapeCount > 1
              ? `Upload Anyway (${selectedCount} selected)`
              : "Upload Anyway"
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
                        onClick={handleSubmit}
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
        </Dialog>
    );
}
