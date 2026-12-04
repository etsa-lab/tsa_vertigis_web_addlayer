import * as React from "react";

import type { UploadedLayersPayload } from "./useAddLayerCatalog";
import type { OverwriteTarget } from "../utils/uploadConflictUtils";
import { parseUploadedFile } from "../services/addLayerUploadService";
import { normalizeParsedUpload, submitParsedUpload } from "../services/addLayerUploadSubmit";
import type { ExistingFileSummary } from "../types/myFiles";
import type {
    LayerSettingsPatch,
    ParsedUploadData,
    SupportedCrs,
    UploadOptions,
} from "../types/upload";
import {
    extractAttributeFields,
    getDefaultLabelConfig,
    getDefaultSymbology,
} from "../utils/symbologyUtils";

const DEFAULT_OPTIONS: UploadOptions = {
    layerName: "",
    targetCategory: "Uploaded Files",
    categoryIcon: "upload",
    crs: "EPSG:28355",
};

function buildExistingLayerMap(
    file: File | null,
    targetCategory: string,
    existingFiles: ExistingFileSummary[]
): Map<string, ExistingFileSummary> {
    const map = new Map<string, ExistingFileSummary>();
    if (!file || existingFiles.length === 0) return map;
    const lowerFile = file.name.trim().toLowerCase();
    const lowerCat = targetCategory.trim().toLowerCase();
    const register = (key: string, entry: ExistingFileSummary) => {
        const k = key.trim().toLowerCase();
        if (k && !map.has(k)) map.set(k, entry);
    };
    for (const entry of existingFiles) {
        const sameFile =
            (entry.fileSizeBytes > 0 && entry.fileSizeBytes === file.size) ||
            entry.fileName.trim().toLowerCase() === lowerFile;
        const sameCategory = lowerCat && entry.category.trim().toLowerCase() === lowerCat;
        if (!sameFile && !sameCategory) continue;
        if (entry.subNames && entry.subNames.length > 0) {
            entry.subNames.forEach(s => register(s, entry));
        } else {
            register(entry.layerName, entry);
        }
    }
    return map;
}

export function useUploadDialogState(
    existingFiles: ExistingFileSummary[],
    onLayersAdded: (payload: UploadedLayersPayload) => Promise<void>,
    onClose: () => void,
    onUploadError?: (message: string) => void
) {
    const [file, setFile] = React.useState<File | null>(null);
    const [parsedData, setParsedData] = React.useState<ParsedUploadData | null>(null);
    const [isParsing, setIsParsing] = React.useState(false);
    const [isSubmitting, setIsSubmitting] = React.useState(false);
    const [uploadProgress, setUploadProgress] = React.useState<{ message: string; percent: number } | null>(null);
    const [error, setError] = React.useState<string | null>(null);
    const [options, setOptions] = React.useState<UploadOptions>(DEFAULT_OPTIONS);

    const existingLayerMatches = React.useMemo(
        () => buildExistingLayerMap(file, options.targetCategory, existingFiles),
        [existingFiles, file, options.targetCategory]
    );

    const isMultiLayer = parsedData?.type === "shapefile" && parsedData.data.items.length > 1;
    const duplicateMatch = React.useMemo<ExistingFileSummary | null>(() => {
        if (!parsedData || isMultiLayer) return null;
        return existingLayerMatches.get(options.layerName.trim().toLowerCase()) || null;
    }, [existingLayerMatches, isMultiLayer, options.layerName, parsedData]);

    const hasSelectedDuplicate = React.useMemo(() => {
        if (!parsedData) return false;
        if (isMultiLayer && parsedData.type === "shapefile") {
            return parsedData.data.items.some(
                it => it.selected && existingLayerMatches.has(it.name.trim().toLowerCase())
            );
        }
        return Boolean(duplicateMatch);
    }, [duplicateMatch, existingLayerMatches, isMultiLayer, parsedData]);

    const resetState = React.useCallback(() => {
        setFile(null); setParsedData(null); setIsParsing(false); setIsSubmitting(false);
        setUploadProgress(null); setError(null); setOptions(DEFAULT_OPTIONS);
    }, []);

    const handleClose = React.useCallback(() => {
        if (!isSubmitting) { resetState(); onClose(); }
    }, [isSubmitting, onClose, resetState]);

    const handleFileSelected = React.useCallback(
        async (selectedFile: File) => {
            setFile(selectedFile);
            setParsedData(null);
            setError(null);
            setUploadProgress(null);
            setIsParsing(true);
            try {
                await new Promise<void>(resolve => {
                    window.requestAnimationFrame(() => resolve());
                });
                const normalized = normalizeParsedUpload(await parseUploadedFile(selectedFile));
                setParsedData(normalized);
                const baseName = selectedFile.name.replace(/\.[^/.]+$/, "");
                const defaultName =
                    normalized.type === "cad"
                        ? selectedFile.name
                        : normalized.type === "shapefile" && normalized.data.items.length === 1
                          ? normalized.data.items[0].name || baseName
                          : baseName;
                const tabFields =
                    normalized.type === "tabular" ? extractAttributeFields(normalized.data.headers) : [];
                setOptions(prev => ({
                    ...prev,
                    layerName: defaultName,
                    ...(normalized.type === "tabular"
                        ? {
                              symbology: getDefaultSymbology("point", 0),
                              displayField: tabFields[0] || "OBJECTID",
                              labelConfig: getDefaultLabelConfig(tabFields),
                              xField: normalized.data.detectedX || normalized.data.headers[0] || "",
                              yField: normalized.data.detectedY || normalized.data.headers[1] || "",
                              zField: normalized.data.detectedZ || "",
                          }
                        : normalized.type === "cad"
                          ? { crs: "EPSG:28355" as SupportedCrs }
                          : {
                                crs:
                                    normalized.data.detectedCrs ||
                                    (normalized.data.prjName ? "EPSG:28355" : prev.crs),
                            }),
                }));
            } catch (err: unknown) {
                setError(err instanceof Error ? err.message : "Failed to parse uploaded file.");
                setParsedData(null);
                setFile(null);
            } finally {
                setIsParsing(false);
            }
        },
        []
    );

    const handleToggleShapeSubItem = React.useCallback((idx: number) => {
        setParsedData(prev =>
            prev?.type === "shapefile"
                ? {
                      type: "shapefile",
                      data: {
                          ...prev.data,
                          items: prev.data.items.map((it, i) => (i === idx ? { ...it, selected: !it.selected } : it)),
                      },
                  }
                : prev
        );
    }, []);

    const handleSelectAllShapeItems = React.useCallback((select: boolean) => {
        setParsedData(prev =>
            prev?.type === "shapefile"
                ? {
                      type: "shapefile",
                      data: { ...prev.data, items: prev.data.items.map(it => ({ ...it, selected: select })) },
                  }
                : prev
        );
    }, []);

    const handleChangeShapeItemCrs = React.useCallback((idx: number, crs: SupportedCrs) => {
        setParsedData(prev =>
            prev?.type === "shapefile"
                ? {
                      type: "shapefile",
                      data: {
                          ...prev.data,
                          items: prev.data.items.map((it, i) => (i === idx ? { ...it, selectedCrs: crs } : it)),
                      },
                  }
                : prev
        );
    }, []);

    const handleUpdateShapeItemSettings = React.useCallback((idx: number, patch: LayerSettingsPatch) => {
        setParsedData(prev => {
            if (!prev || prev.type !== "shapefile") return prev;
            const items = prev.data.items.map((it, i) => (i === idx ? { ...it, ...patch } : it));
            if (items.length === 1 && patch.name !== undefined) {
                setOptions(opts => ({ ...opts, layerName: patch.name || "" }));
            }
            return { type: "shapefile", data: { ...prev.data, items } };
        });
    }, []);

    const handleOptionsChange = React.useCallback(
        (next: UploadOptions) => {
            setOptions(next);
            if (parsedData?.type === "shapefile" && parsedData.data.items.length === 1 && next.layerName.trim()) {
                const updated = [{ ...parsedData.data.items[0], name: next.layerName.trim() }];
                setParsedData({ type: "shapefile", data: { ...parsedData.data, items: updated } });
            }
        },
        [parsedData]
    );

    const selectedCount = React.useMemo(() => {
        if (!parsedData) return 0;
        if (parsedData.type === "tabular" || parsedData.type === "cad") return 1;
        return parsedData.data?.items?.filter(i => i.selected).length ?? 0;
    }, [parsedData]);

    const handleSubmit = React.useCallback(async (override?: { parsedData?: ParsedUploadData; options?: UploadOptions; overwriteTargets?: OverwriteTarget[] }) => {
        const effData = override?.parsedData || parsedData;
        const effOpts = override?.options || options;
        if (!effData || !file) return;
        setIsSubmitting(true);
        setUploadProgress({ message: effData.type === "cad" ? "Preparing CAD upload..." : "Preparing upload...", percent: 5 });
        setError(null);
        try {
            const layers = await submitParsedUpload(effData, effOpts, (message, pct) => {
                setUploadProgress(prev => ({ message, percent: Math.max(prev?.percent ?? 5, Math.min(99, pct ?? prev?.percent ?? 50)) }));
            });
            setUploadProgress({ message: "Adding layers to map...", percent: 96 });
            await onLayersAdded({ file, parsedData: effData, options: effOpts, layers, overwriteTargets: override?.overwriteTargets });
            setUploadProgress({ message: "Done", percent: 100 });
            resetState(); onClose();
        } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : "Failed to create map layer.";
            setError(msg); onUploadError?.(msg);
        } finally { setIsSubmitting(false); setUploadProgress(null); }
    }, [file, onClose, onLayersAdded, onUploadError, options, parsedData, resetState]);

    return {
        file, parsedData, duplicateMatch, existingLayerMatches, hasSelectedDuplicate,
        isParsing, isSubmitting, uploadProgress, error, setError,
        options, selectedCount, resetState, handleClose, handleFileSelected, handleToggleShapeSubItem,
        handleSelectAllShapeItems, handleChangeShapeItemCrs, handleUpdateShapeItemSettings,
        handleOptionsChange, handleSubmit,
    };
}
