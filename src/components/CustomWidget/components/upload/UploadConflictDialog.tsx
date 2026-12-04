import { Button, Dialog, InlineMessage, SPACE, SPACE_ROLE, TextField } from "@geosynk/vsw-ui";
import { Stack, Typography } from "@mui/material";
import * as React from "react";

import { formatBytesCompact, type UploadConflictItem } from "../../../../utils/uploadConflictUtils";

interface Props {
    open: boolean;
    conflicts: UploadConflictItem[];
    suggestedName: string;
    onCancel: () => void;
    onOverwrite: () => void;
    onSaveAsNew: (newName: string) => void;
}

export function UploadConflictDialog({
    open,
    conflicts,
    suggestedName,
    onCancel,
    onOverwrite,
    onSaveAsNew,
}: Props): React.ReactElement | null {
    const [draftName, setDraftName] = React.useState(suggestedName);

    React.useEffect(() => {
        if (open) setDraftName(suggestedName);
    }, [open, suggestedName]);

    if (!open || conflicts.length === 0) return null;

    const first = conflicts[0];
    const isMultiConflict = conflicts.length > 1;
    const namesLabel = isMultiConflict
        ? conflicts.map(c => `"${c.name}"`).join(", ")
        : `"${first.name}"`;
    const sizeDetail = first.sameSize
        ? `same file size (${formatBytesCompact(first.existingSizeBytes)})`
        : `different file size (existing: ${formatBytesCompact(first.existingSizeBytes)}, new: ${formatBytesCompact(first.newSizeBytes)})`;

    return (
        <Dialog
            open={open}
            onClose={onCancel}
            title="File Already Exists"
            width="sm"
            actions={
                <>
                    <Button variant="ghost" size="sm" onClick={onCancel}>
                        Cancel
                    </Button>
                    <Button variant="secondary" size="sm" onClick={onOverwrite}>
                        Overwrite Existing
                    </Button>
                    <Button
                        variant="primary"
                        size="sm"
                        disabled={!draftName.trim()}
                        onClick={() => onSaveAsNew(draftName.trim())}
                    >
                        Save with New Name
                    </Button>
                </>
            }
        >
            <Stack spacing={SPACE_ROLE.fieldGap}>
                <InlineMessage tone="warning">
                    <Typography variant="caption">
                        {`${namesLabel} already ${isMultiConflict ? "exist" : "exists"} in "${first.existingCategory}" with ${sizeDetail}.`}
                    </Typography>
                </InlineMessage>

                <Stack spacing={SPACE.xs}>
                    <TextField
                        size="sm"
                        label={isMultiConflict ? "New Group Name" : "New Layer Name"}
                        value={draftName}
                        onChange={setDraftName}
                        helperText={
                            isMultiConflict
                                ? "Saves the selected layers under a new group name, or click Overwrite Existing to replace them."
                                : "Saves as a separate layer with this name, or click Overwrite Existing to replace it."
                        }
                    />
                </Stack>
            </Stack>
        </Dialog>
    );
}
