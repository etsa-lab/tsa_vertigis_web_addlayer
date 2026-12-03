import { BusyOverlay, Button, ErrorBoundary, ErrorState, SidebarPanel, Z_INDEX } from "@geosynk/vsw-ui";
import { Box, Paper } from "@mui/material";
import * as React from "react";

import {
    loadExternalSymbologyBundle,
    type ExternalLayerStylerModel,
    type ExternalSymbologyBundle,
} from "../../../services/externalSymbologyLoader";
import type { CustomWidgetModel } from "../CustomWidgetModel";

interface Props {
    open: boolean;
    layerId: string | null;
    parentModel: CustomWidgetModel;
    onClose: () => void;
}

export function EmbeddedSymbologyPanel({
    open,
    layerId,
    parentModel,
    onClose,
}: Props): React.ReactElement | null {
    const [bundle, setBundle] = React.useState<ExternalSymbologyBundle | null>(null);
    const [stylerModel, setStylerModel] = React.useState<ExternalLayerStylerModel | null>(null);
    const [loading, setLoading] = React.useState(false);
    const [error, setError] = React.useState<string | null>(null);
    const [retryTick, setRetryTick] = React.useState(0);

    const modelRef = React.useRef<ExternalLayerStylerModel | null>(null);
    const onCloseRef = React.useRef(onClose);
    onCloseRef.current = onClose;

    React.useEffect(() => {
        return () => {
            const existing = modelRef.current;
            modelRef.current = null;
            if (existing?.destroy) {
                void Promise.resolve(existing.destroy()).catch((): void => undefined);
            }
        };
    }, []);

    React.useEffect(() => {
        if (!open || !layerId) return;
        let cancelled = false;

        const init = async () => {
            setError(null);
            setLoading(true);
            try {
                const loaded = await loadExternalSymbologyBundle();
                if (cancelled) return;

                let instance = modelRef.current;
                if (!instance) {
                    instance = loaded.createModel({
                        id: "embedded-layer-styler",
                        itemType: "layer-styler-model",
                        title: "Layer Style",
                        defaultLayerId: layerId,
                    });
                    instance.map = parentModel.map;
                    instance.closePanel = async () => {
                        if (instance) {
                            instance.popover = null;
                            instance.styleView = "main";
                        }
                        onCloseRef.current();
                    };
                    try {
                        await instance.initialize?.();
                    } catch {
                        await instance.refreshAvailableLayers?.();
                    }
                    void instance.catalogService?.ensureLoaded?.();
                    modelRef.current = instance;
                } else {
                    instance.map = parentModel.map;
                }

                await instance.refreshAvailableLayers?.();
                instance.selectLayer?.(layerId);

                if (!cancelled) {
                    setBundle(loaded);
                    setStylerModel(instance);
                }
            } catch (err: unknown) {
                if (!cancelled) {
                    setError(err instanceof Error ? err.message : "Failed to load Layer Style component.");
                }
            } finally {
                if (!cancelled) {
                    setLoading(false);
                }
            }
        };

        void init();
        return () => {
            cancelled = true;
        };
    }, [layerId, open, parentModel.map, retryTick]);

    if (!open || !layerId) return null;

    const StylerComponent = bundle?.Component;

    return (
        <Paper
            square
            elevation={0}
            sx={{
                position: "absolute",
                inset: 0,
                zIndex: Z_INDEX.drawer,
                display: "flex",
                flexDirection: "column",
                minHeight: 0,
                overflow: "hidden",
            }}
        >
            {loading && <BusyOverlay open icon="settings" label="Loading Layer Style…" />}

            {!loading && error && (
                <SidebarPanel
                    headerVariant="banner"
                    title="Layer Style"
                    icon="settings"
                    onBack={onClose}
                    footer={
                        <Button variant="secondary" size="sm" onClick={onClose}>
                            Close
                        </Button>
                    }
                >
                    <ErrorState
                        title="Unable to load Layer Style"
                        description={error}
                        onRetry={() => setRetryTick(t => t + 1)}
                    />
                </SidebarPanel>
            )}

            {!loading && !error && StylerComponent && stylerModel && (
                <ErrorBoundary
                    title="Layer Style failed to render"
                    description="An unexpected error occurred in the Layer Style panel."
                >
                    <Box
                        sx={{
                            flex: 1,
                            minHeight: 0,
                            display: "flex",
                            flexDirection: "column",
                            "& .vsui-custom-icon": { width: 16, height: 16 },
                        }}
                    >
                        <StylerComponent
                            id="embedded-layer-styler"
                            active
                            model={stylerModel}
                            defaultLayerId={layerId}
                        />
                    </Box>
                </ErrorBoundary>
            )}
        </Paper>
    );
}
