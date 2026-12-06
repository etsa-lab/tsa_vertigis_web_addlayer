import { Button, COLOR, Dialog, IconButton, PanelBanner, SPACE, SPACE_ROLE } from "@geosynk/vsw-ui";
import { Box, Stack, Typography } from "@mui/material";
import { AlertTriangle, Trash2 } from "lucide-react";
import * as React from "react";

import type { LayerNode } from "../../../../types/addLayer";

interface Props {
    node?: LayerNode;
    recordIds?: string[];
    groupTitle?: string;
    onDeleteMyFile?: (recordId: string) => Promise<void>;
}

export function MyFileDeleteControl({
    node,
    recordIds,
    groupTitle,
    onDeleteMyFile,
}: Props): React.ReactElement | null {
    const [confirmOpen, setConfirmOpen] = React.useState(false);
    const [deleting, setDeleting] = React.useState(false);

    if (!onDeleteMyFile) return null;

    const isBatch = Boolean(recordIds && recordIds.length > 0 && groupTitle);
    const targets: string[] = isBatch
        ? recordIds!
        : node?.myFileId && (node.canDelete ?? (node.isOwner || node.isUnsavedUpload))
          ? [node.myFileSubName ? `${node.myFileId}::${node.myFileSubName}` : node.myFileId]
          : [];

    if (targets.length === 0) return null;

    const count = targets.length;
    const displayTitle = isBatch ? groupTitle! : node!.title;
    const fileWord = count === 1 ? "file" : "files";

    const handleConfirmDelete = async () => {
        setDeleting(true);
        try {
            for (const id of targets) {
                await onDeleteMyFile(id);
            }
            setConfirmOpen(false);
        } finally {
            setDeleting(false);
        }
    };

    return (
        <>
            <IconButton
                size="sm"
                variant="ghost-danger"
                icon={<Trash2 size={16} />}
                label={
                    isBatch
                        ? `Delete ${displayTitle} (${count} ${fileWord}) from My Files`
                        : `Delete ${displayTitle} from My Files`
                }
                onClick={e => {
                    e.stopPropagation();
                    setConfirmOpen(true);
                }}
            />

            <Dialog
                open={confirmOpen}
                onClose={() => {
                    if (!deleting) setConfirmOpen(false);
                }}
                title={isBatch ? `Delete "${displayTitle}" from My Files?` : "Delete layer from My Files?"}
                headerless
                width="sm"
                startAction={
                    <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => setConfirmOpen(false)}
                        disabled={deleting}
                    >
                        Cancel
                    </Button>
                }
                actions={
                    <Button
                        variant="danger"
                        size="sm"
                        icon={<Trash2 size={15} />}
                        onClick={() => {
                            void handleConfirmDelete();
                        }}
                        loading={deleting}
                    >
                        {isBatch ? (count === 1 ? "Delete file" : `Delete all ${count} files`) : "Delete layer"}
                    </Button>
                }
            >
                <Stack spacing={SPACE_ROLE.sectionGap}>
                    <Box
                        sx={{
                            "& .addlayer-danger-banner": {
                                // vertigis-rule-disable NO_COSMETIC_SX -- user-requested red danger header for delete confirmation dialog
                                backgroundColor: COLOR.status.error.solid,
                                // vertigis-rule-disable NO_COSMETIC_SX -- white foreground on red danger header
                                color: COLOR.status.error.onSolid,
                            },
                            "& .addlayer-danger-banner .MuiTypography-root, & .addlayer-danger-banner .MuiIconButton-root, & .addlayer-danger-banner svg": {
                                // vertigis-rule-disable NO_COSMETIC_SX -- white text and icons inside red danger header
                                color: COLOR.status.error.onSolid,
                            },
                        }}
                    >
                        <PanelBanner
                            className="addlayer-danger-banner"
                            title={isBatch ? `Delete "${displayTitle}"?` : "Delete from My Files?"}
                            icon={<AlertTriangle />}
                            actions={
                                <IconButton
                                    icon="close"
                                    label="Close"
                                    onClick={() => {
                                        if (!deleting) setConfirmOpen(false);
                                    }}
                                    disabled={deleting}
                                />
                            }
                        />
                    </Box>
                    <Stack spacing={SPACE.sm}>
                        <Typography variant="body2">
                            {isBatch ? (
                                <>
                                    Are you sure you want to permanently delete all{" "}
                                    <strong>
                                        {count} {fileWord}
                                    </strong>{" "}
                                    in <strong>&ldquo;{displayTitle}&rdquo;</strong> from My Files?
                                </>
                            ) : (
                                <>
                                    Are you sure you want to permanently delete{" "}
                                    <strong>&ldquo;{displayTitle}&rdquo;</strong> from My Files?
                                </>
                            )}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                            {isBatch
                                ? `This will permanently remove your saved ${fileWord} and cannot be undone. Other users' files are not affected.`
                                : "This will permanently remove the saved layer and cannot be undone."}
                        </Typography>
                    </Stack>
                </Stack>
            </Dialog>
        </>
    );
}
