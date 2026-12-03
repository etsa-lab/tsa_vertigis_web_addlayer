import { IconButton } from "@geosynk/vsw-ui";
import { Loader2 } from "lucide-react";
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
    const tooltip = isSaving
        ? "Saving to My Files..."
        : uniqueIds.length > 1
          ? `Save ${uniqueIds.length} unsaved files in "${label}" to My Files`
          : `Save "${label}" to My Files`;

    return (
        <IconButton
            size="sm"
            disabled={isSaving}
            icon={isSaving ? <Loader2 size={16} /> : "save"}
            badge={uniqueIds.length > 1 ? uniqueIds.length : undefined}
            label={tooltip}
            onClick={e => {
                e.stopPropagation();
                void onSaveSessionUploads(uniqueIds);
            }}
        />
    );
}
