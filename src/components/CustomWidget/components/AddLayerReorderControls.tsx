import { IconButton, SPACE } from "@geosynk/vsw-ui";
import { Stack } from "@mui/material";
import { ChevronDown, ChevronUp } from "lucide-react";
import * as React from "react";

interface Props {
    canMoveUp: boolean;
    canMoveDown: boolean;
    onMoveUp: () => void;
    onMoveDown: () => void;
}

export function AddLayerReorderControls({
    canMoveUp,
    canMoveDown,
    onMoveUp,
    onMoveDown,
}: Props): React.ReactElement {
    return (
        <Stack direction="row" alignItems="center" spacing={SPACE.none} onClick={e => e.stopPropagation()}>
            <IconButton
                size="sm"
                icon={<ChevronUp size={16} />}
                disabled={!canMoveUp}
                label="Move up"
                tooltip={false}
                onClick={e => {
                    e.stopPropagation();
                    onMoveUp();
                }}
            />
            <IconButton
                size="sm"
                icon={<ChevronDown size={16} />}
                disabled={!canMoveDown}
                label="Move down"
                tooltip={false}
                onClick={e => {
                    e.stopPropagation();
                    onMoveDown();
                }}
            />
        </Stack>
    );
}
