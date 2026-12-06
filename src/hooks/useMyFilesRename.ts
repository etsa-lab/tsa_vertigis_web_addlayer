import type { Dispatch, MutableRefObject, SetStateAction } from "react";
import { useCallback } from "react";

import type { EditableMyFileGroup } from "../components/CustomWidget/components/myFiles/MyFileGroupEditDialog";
import { activeMyFilesProvider } from "../services/myFilesService";
import type { MyFileRecord, SessionUploadEntry } from "../types/myFiles";

interface Params {
    currentUser: string;
    recordsRef: MutableRefObject<MyFileRecord[]>;
    setRecords: Dispatch<SetStateAction<MyFileRecord[]>>;
    updateSessionUploads: (updater: (prev: SessionUploadEntry[]) => SessionUploadEntry[]) => void;
}

export function useMyFilesRename({ currentUser, recordsRef, setRecords, updateSessionUploads }: Params) {
    const renameMyFileLayer = useCallback(
        async (recordId: string, nextTitle: string, subItemName?: string) => {
            const clean = nextTitle.trim();
            if (!clean) return;
            updateSessionUploads(prev =>
                prev.map(entry => {
                    if (entry.id !== recordId) return entry;
                    if (!subItemName) return { ...entry, layerName: clean };
                    if (entry.parsedData.type === "shapefile") {
                        return {
                            ...entry,
                            parsedData: {
                                type: "shapefile",
                                data: {
                                    ...entry.parsedData.data,
                                    items: entry.parsedData.data.items.map(it =>
                                        it.name === subItemName ? { ...it, name: clean } : it
                                    ),
                                },
                            },
                            subNames: entry.subNames.map(s => (s === subItemName ? clean : s)),
                        };
                    }
                    return { ...entry, layerName: clean };
                })
            );

            const rec = recordsRef.current.find(r => r.id === recordId);
            if (!rec) return;
            let updatedRecord: MyFileRecord;
            if (subItemName && rec.payload.kind !== "cad-cached") {
                const cfgs = { ...(rec.payload.itemConfigs || {}) };
                cfgs[subItemName] = { ...(cfgs[subItemName] || { name: subItemName }), displayName: clean };
                updatedRecord = {
                    ...rec,
                    updatedAt: new Date().toISOString(),
                    payload: { ...rec.payload, itemConfigs: cfgs },
                };
            } else {
                updatedRecord = { ...rec, layerName: clean, updatedAt: new Date().toISOString() };
            }
            setRecords(prev => prev.map(r => (r.id === recordId ? updatedRecord : r)));
            await activeMyFilesProvider.saveRecord(updatedRecord);
        },
        [recordsRef, setRecords, updateSessionUploads]
    );

    const editMyFileGroup = useCallback(
        async (target: EditableMyFileGroup, nextName: string, nextIconKey?: string) => {
            const clean = nextName.trim();
            if (!clean) return;
            const me = currentUser.trim().toLowerCase();

            updateSessionUploads(prev =>
                prev.map(entry => {
                    const entryCat = entry.category || "Uploaded Files";
                    if (target.kind === "category" && entryCat === target.oldName) {
                        return { ...entry, category: clean, ...(nextIconKey ? { categoryIcon: nextIconKey } : {}) };
                    }
                    if (target.kind === "subgroup" && entryCat === target.category && (entry.layerName || entry.fileName) === target.oldName) {
                        return { ...entry, layerName: clean };
                    }
                    return entry;
                })
            );

            const updatesById = new Map<string, MyFileRecord>();
            for (const rec of recordsRef.current) {
                if (rec.owner.trim().toLowerCase() !== me) continue;
                const recCat = rec.category || "Uploaded Files";
                if (target.kind === "category" && recCat === target.oldName) {
                    updatesById.set(rec.id, {
                        ...rec,
                        category: clean,
                        ...(nextIconKey ? { categoryIcon: nextIconKey } : {}),
                        updatedAt: new Date().toISOString(),
                    });
                } else if (target.kind === "subgroup" && recCat === target.category && (rec.layerName || rec.fileName) === target.oldName) {
                    updatesById.set(rec.id, { ...rec, layerName: clean, updatedAt: new Date().toISOString() });
                }
            }
            if (updatesById.size === 0) return;
            setRecords(prev => prev.map(r => updatesById.get(r.id) ?? r));
            await Promise.all(Array.from(updatesById.values()).map(rec => activeMyFilesProvider.saveRecord(rec)));
        },
        [currentUser, recordsRef, setRecords, updateSessionUploads]
    );

    return { renameMyFileLayer, editMyFileGroup };
}
