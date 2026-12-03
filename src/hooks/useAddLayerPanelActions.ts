import * as React from "react";

import type { CustomWidgetModel } from "../components/CustomWidget/CustomWidgetModel";
import type { LayerNode } from "../types/addLayer";
import { clearAllAddLayerLocalCaches } from "../utils/addLayerLocalCache";
import type { useMyFilesCatalog } from "./useMyFilesCatalog";

interface Params {
    model: CustomWidgetModel;
    propsId?: string;
    isPanelActive: boolean;
    myFiles: ReturnType<typeof useMyFilesCatalog>;
    clearSelection: () => void;
    setFiltersOpen: (open: boolean) => void;
    resetLoadingForExit: () => void;
    refreshCatalog: () => Promise<void>;
    handleRemoveBatch: (nodes: LayerNode[]) => void;
}

export function useAddLayerPanelActions({
    model,
    propsId,
    isPanelActive,
    myFiles,
    clearSelection,
    setFiltersOpen,
    resetLoadingForExit,
    refreshCatalog,
    handleRemoveBatch,
}: Params) {
    const exitedPendingReloadRef = React.useRef(false);
    const isPanelActiveRef = React.useRef(isPanelActive);
    isPanelActiveRef.current = isPanelActive;

    React.useEffect(() => {
        if (isPanelActive && exitedPendingReloadRef.current) {
            exitedPendingReloadRef.current = false;
            void refreshCatalog();
        }
    }, [isPanelActive, refreshCatalog]);

    const handleDeleteMyFileAndLayers = React.useCallback(
        async (targetId: string) => {
            const [recordId, subName] = targetId.includes("::")
                ? targetId.split("::")
                : [targetId, undefined];
            const rec = myFiles.myFilesRecordsById.get(recordId);
            const sess = myFiles.sessionUploadsById.get(recordId);
            await myFiles.handleDeleteMyFile(targetId);
            const subNames = subName
                ? [subName]
                : (rec && rec.payload.kind !== "cad-cached"
                      ? rec.payload.selectedSubNames
                      : sess?.subNames) || [];
            const fallbackTitle = rec
                ? rec.layerName || rec.fileName
                : sess
                  ? sess.layerName || sess.fileName
                  : "";
            const titles = subNames.length > 0 ? subNames : fallbackTitle ? [fallbackTitle] : [];
            const cat = rec?.category || sess?.category || "Uploaded Files";
            if (titles.length > 0) {
                handleRemoveBatch(
                    titles.map(t => ({
                        id: subNames.length > 0 ? `myfile::${recordId}::${t}` : `myfile::${recordId}`,
                        title: t,
                        mainGroup: "My Files",
                        subGroup: cat,
                        webMapId: "my-files",
                    }))
                );
            }
        },
        [handleRemoveBatch, myFiles]
    );

    const handleExit = React.useCallback(async () => {
        clearSelection();
        setFiltersOpen(false);
        clearAllAddLayerLocalCaches();
        resetLoadingForExit();
        exitedPendingReloadRef.current = true;
        let deactivated = false;
        try {
            const messages = (model as unknown as {
                messages?: {
                    commands?: {
                        ui?: {
                            deactivate?: {
                                canExecute?: (id: string) => boolean;
                                execute?: (id: string) => unknown;
                            };
                        };
                    };
                };
            })?.messages;
            const targetId =
                typeof propsId === "string" && propsId && !propsId.includes("://")
                    ? propsId
                    : "addlayer-panel";
            if (messages?.commands?.ui?.deactivate?.canExecute?.(targetId)) {
                await Promise.resolve(messages.commands.ui.deactivate.execute(targetId));
                deactivated = true;
            }
        } catch {
            deactivated = false;
        }
        if (!deactivated && isPanelActiveRef.current) {
            exitedPendingReloadRef.current = false;
            void refreshCatalog();
        } else if (deactivated) {
            window.setTimeout(() => {
                if (isPanelActiveRef.current && exitedPendingReloadRef.current) {
                    exitedPendingReloadRef.current = false;
                    void refreshCatalog();
                }
            }, 150);
        }
    }, [clearSelection, model, propsId, refreshCatalog, resetLoadingForExit, setFiltersOpen]);

    return { handleDeleteMyFileAndLayers, handleExit };
}
