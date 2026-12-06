import * as reactiveUtils from "@arcgis/core/core/reactiveUtils";
import type { MapModel } from "@vertigis/web/mapping";
import { useCallback, useEffect, useRef, useState } from "react";

import { findLayerOnMap } from "../services/addLayerMapService";
import type { ActiveLayerMapState, LayerNode, MainGroupNode, SubGroupNode } from "../types/addLayer";
import type { SavedLayerStyle } from "../types/myFiles";
import { isNodeActiveOnMap } from "../utils/addLayerActiveState";
import { extractLiveLayerStyle } from "../utils/myFileStyleUtils";

function collectActiveSavedMyFileNodes(catalog: MainGroupNode[], activeState: ActiveLayerMapState): LayerNode[] {
    const out: LayerNode[] = [];
    const visitSub = (sub: SubGroupNode) => {
        for (const l of sub.layers) {
            if (l.myFileId && !l.isUnsavedUpload && l.isOwner !== false && isNodeActiveOnMap(l, activeState)) out.push(l);
        }
        sub.subGroups?.forEach(visitSub);
    };
    for (const mg of catalog) {
        if (mg.webMapId !== "my-files") continue;
        for (const l of mg.directLayers) {
            if (l.myFileId && !l.isUnsavedUpload && l.isOwner !== false && isNodeActiveOnMap(l, activeState)) out.push(l);
        }
        mg.subGroups.forEach(visitSub);
    }
    return out;
}

export function useDirtyMyFileStyles(
    mapModel: MapModel | undefined,
    catalog: MainGroupNode[],
    activeState: ActiveLayerMapState
) {
    const [dirtyStyleNodeIds, setDirtyStyleNodeIds] = useState<Set<string>>(() => new Set());
    const baselineByNodeIdRef = useRef<Map<string, string>>(new Map());

    const markStyleSaved = useCallback((nodeId: string, style: SavedLayerStyle) => {
        baselineByNodeIdRef.current.set(nodeId, JSON.stringify(style));
        setDirtyStyleNodeIds(prev => {
            if (!prev.has(nodeId)) return prev;
            const next = new Set(prev);
            next.delete(nodeId);
            return next;
        });
    }, []);

    useEffect(() => {
        if (!mapModel) return;
        const activeNodes = collectActiveSavedMyFileNodes(catalog, activeState);
        const activeIds = new Set(activeNodes.map(n => n.id));
        for (const key of Array.from(baselineByNodeIdRef.current.keys())) {
            if (!activeIds.has(key)) baselineByNodeIdRef.current.delete(key);
        }
        setDirtyStyleNodeIds(prev => {
            let changed = false;
            const next = new Set<string>();
            prev.forEach(id => { if (activeIds.has(id)) next.add(id); else changed = true; });
            return changed ? next : prev;
        });

        const watchHandles: { remove: () => void }[] = [];
        for (const node of activeNodes) {
            const layer = findLayerOnMap(mapModel, node) as any;
            if (!layer) continue;
            if (!baselineByNodeIdRef.current.has(node.id)) {
                baselineByNodeIdRef.current.set(node.id, JSON.stringify(extractLiveLayerStyle(layer)));
            }
            const checkDirty = () => {
                const current = JSON.stringify(extractLiveLayerStyle(layer));
                const baseline = baselineByNodeIdRef.current.get(node.id);
                const isDirty = Boolean(baseline && current !== baseline);
                setDirtyStyleNodeIds(prev => {
                    if (prev.has(node.id) === isDirty) return prev;
                    const next = new Set(prev);
                    if (isDirty) next.add(node.id);
                    else next.delete(node.id);
                    return next;
                });
            };
            watchHandles.push(
                reactiveUtils.watch(
                    () => [layer.renderer, layer.opacity, layer.labelsVisible, layer.labelingInfo],
                    checkDirty
                )
            );
        }
        return () => {
            watchHandles.forEach(h => h.remove());
        };
    }, [activeState, catalog, mapModel]);

    return { dirtyStyleNodeIds, markStyleSaved };
}
