import { LoadingScreen, type LoadingScreenStep, type LoadingStepStatus } from "@geosynk/vsw-ui";
import * as React from "react";

import type { AddLayerLoadItemStatus, AddLayerLoadingProgressState } from "../../../types/addLayer";

interface Props {
    progress: AddLayerLoadingProgressState;
    error?: string | null;
    onRetry?: () => void;
    onExit?: () => void;
}

function mapStepStatus(status: AddLayerLoadItemStatus): LoadingStepStatus {
    if (status === "done") return "received";
    if (status === "loading") return "loading";
    if (status === "error") return "error";
    return "waiting";
}

export function AddLayerLoadingProgress({
    progress,
    error,
    onRetry,
    onExit,
}: Props): React.ReactElement {
    const steps: LoadingScreenStep[] = React.useMemo(
        () => [
            {
                id: "json-file",
                label: "Configuration & WebMap JSON",
                status: mapStepStatus(progress.jsonStatus),
            },
            {
                id: "list-items",
                label: "Layer Catalog Items List",
                status: mapStepStatus(progress.itemsStatus),
            },
        ],
        [progress.itemsStatus, progress.jsonStatus]
    );

    const counterCaption =
        progress.totalItems > 0
            ? `${progress.verifiedItems} of ${progress.totalItems} items verified`
            : "Checking layer catalog";

    return (
        <LoadingScreen
            steps={steps}
            title={error ? "Unable to load layer sources" : "Loading data sources"}
            subtitle={error || progress.message}
            stripStartLabel="Catalog JSON"
            stripCaption={counterCaption}
            stripEndLabel="Layer Items"
            onRetry={onRetry}
            onExit={onExit}
        />
    );
}
