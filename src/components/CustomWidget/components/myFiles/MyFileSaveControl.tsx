import { Button, IconButton } from "@geosynk/vsw-ui";
import * as React from "react";

interface Props {
    sessionIds: string[];
    savingSessionIds?: Set<string>;
    onSaveSessionUploads?: (sessionIds: string[]) => Promise<void>;
    label: string;
}

export function MyFileSaveControl({
    sessionIds,
    savingSessionIds,
    onSaveSessionUploads,
    label,
}: Props): React.ReactElement | null {
    const uniqueIds = React.useMemo(
        () => Array.from(new Set(sessionIds)).filter(Boolean),
        [sessionIds]
    );
    if (uniqueIds.length === 0 || !onSaveSessionUploads) return null;

    const isSaving = uniqueIds.some(id => savingSessionIds?.has(id));
    if (isSaving) {
        return (
            <Button size="sm" variant="ghost" loading onClick={e => e.stopPropagation()}>
                Saving…
            </Button>
        );
    }

    const tooltip =
        uniqueIds.length > 1
            ? `Save ${uniqueIds.length} unsaved files in "${label}" to My Files`
            : `Save "${label}" to My Files`;

    return (
        <IconButton
            size="sm"
            icon="save"
            badge={uniqueIds.length > 1 ? uniqueIds.length : undefined}
            label={tooltip}
            onClick={e => {
                e.stopPropagation();
                void onSaveSessionUploads(uniqueIds);
            }}
        />
    );
}
