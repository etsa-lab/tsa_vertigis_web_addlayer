import { Button, ButtonBar } from "@geosynk/vsw-ui";
import * as React from "react";

interface Props {
    selectedCount: number;
    isAdding: boolean;
    onAddFiles: () => void;
    onExit: () => void;
}

export function AddLayerFooter({
    selectedCount,
    isAdding,
    onAddFiles,
    onExit,
}: Props): React.ReactElement {
    const addLabel = isAdding
        ? "Adding..."
        : selectedCount === 0
          ? "Add"
          : selectedCount === 1
            ? "Add 1 file"
            : `Add ${selectedCount} files`;

    return (
        <ButtonBar
            start={
                <Button variant="secondary" size="md" icon="exit" onClick={onExit}>
                    Exit
                </Button>
            }
        >
            <Button
                variant="primary"
                size="md"
                icon="add"
                loading={isAdding}
                disabled={selectedCount === 0 || isAdding}
                onClick={onAddFiles}
            >
                {addLabel}
            </Button>
        </ButtonBar>
    );
}
