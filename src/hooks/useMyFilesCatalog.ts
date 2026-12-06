/**
 * Custom hook managing My Files & Shared With Me toggle state, ArcGIS Enterprise cached records,
 * unsaved session uploads, on-demand Save to Enterprise, sharing, and deletion.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { buildMyFilesGroups } from "../services/myFilesTreeService";
import { activeMyFilesProvider, resolveCurrentMyFilesUser, saveUploadToMyFiles, updateMyFileSharing } from "../services/myFilesService";
import type { ExistingFileSummary, MyFileRecord, MyFileSharePermissions, MyFileShareScope, MyFileSubItemConfig, SavedLayerStyle, SessionUploadEntry } from "../types/myFiles";
import type { LayerSettingsPatch } from "../types/upload";
import { useMyFilesRename } from "./useMyFilesRename";

let persistedMyFilesVisible = false;
let persistedSessionUploads: SessionUploadEntry[] = [];

export function useMyFilesCatalog() {
    const [myFilesVisible, setMyFilesVisible] = useState<boolean>(() => persistedMyFilesVisible);
    const [currentUser, setCurrentUser] = useState<string>(() => resolveCurrentMyFilesUser());
    const [records, setRecords] = useState<MyFileRecord[]>([]);
    const recordsRef = useRef<MyFileRecord[]>(records);
    recordsRef.current = records;
    const [sessionUploads, setSessionUploads] = useState<SessionUploadEntry[]>(() => persistedSessionUploads);
    const [savingSessionIds, setSavingSessionIds] = useState<Set<string>>(() => new Set());

    const updateMyFilesVisible = useCallback((next: boolean | ((prev: boolean) => boolean)) => {
        setMyFilesVisible(prev => {
            const val = typeof next === "function" ? next(prev) : next;
            persistedMyFilesVisible = val;
            return val;
        });
    }, []);

    const updateSessionUploads = useCallback((next: SessionUploadEntry[] | ((prev: SessionUploadEntry[]) => SessionUploadEntry[])) => {
        setSessionUploads(prev => {
            const val = typeof next === "function" ? next(prev) : next;
            persistedSessionUploads = val;
            return val;
        });
    }, []);

    const refreshMyFiles = useCallback(async (forceRefresh = false) => {
        const activeUser = resolveCurrentMyFilesUser();
        setCurrentUser(prev => (prev === activeUser ? prev : activeUser));
        try { setRecords(await activeMyFilesProvider.listAccessibleRecords(activeUser, forceRefresh)); }
        catch { setRecords([]); }
    }, []);

    useEffect(() => { void refreshMyFiles(false); }, [refreshMyFiles]);

    const toggleMyFilesVisible = useCallback(() => {
        updateMyFilesVisible(prev => {
            const next = !prev;
            if (next) void refreshMyFiles(true);
            return next;
        });
    }, [refreshMyFiles, updateMyFilesVisible]);

    const showMyFiles = useCallback(() => {
        updateMyFilesVisible(true);
        void refreshMyFiles(true);
    }, [refreshMyFiles, updateMyFilesVisible]);

    const addSessionUpload = useCallback((entry: SessionUploadEntry) => {
        updateSessionUploads(prev => [entry, ...prev.filter(e => e.id !== entry.id)]);
        updateMyFilesVisible(true);
    }, [updateMyFilesVisible, updateSessionUploads]);

    const saveSessionUpload = useCallback(async (sessionId: string) => {
        const entry = sessionUploads.find(s => s.id === sessionId);
        if (!entry || savingSessionIds.has(sessionId)) return;
        const activeUser = resolveCurrentMyFilesUser();
        setCurrentUser(prev => (prev === activeUser ? prev : activeUser));
        setSavingSessionIds(prev => new Set(prev).add(sessionId));
        try {
            const savedRecord = await saveUploadToMyFiles({
                recordId: entry.id, file: entry.file, parsedData: entry.parsedData,
                options: entry.options, createdLayers: entry.createdLayers,
                saveConfig: { save: true, shareScope: "private", sharedWith: [] },
                ownerOverride: activeUser,
            });
            updateSessionUploads(prev => prev.filter(s => s.id !== sessionId));
            setRecords(prev => [savedRecord, ...prev.filter(r => r.id !== savedRecord.id)]);
        } catch (err) {
            console.error("[AddLayer] Failed saving upload to ArcGIS Enterprise:", err);
        } finally {
            setSavingSessionIds(prev => { const next = new Set(prev); next.delete(sessionId); return next; });
        }
    }, [savingSessionIds, sessionUploads, updateSessionUploads]);

    const saveSessionUploadsBatch = useCallback(async (sessionIds: string[]) => {
        const unique = Array.from(new Set(sessionIds)).filter(Boolean);
        await Promise.all(unique.map(id => saveSessionUpload(id)));
    }, [saveSessionUpload]);

    const handleUpdateMyFileShare = useCallback(async (targetId: string, scope: MyFileShareScope, sharedWith: string[], permissions?: MyFileSharePermissions) => {
        const [recordId, subName] = targetId.includes("::") ? targetId.split("::") : [targetId, undefined];
        const effScope: MyFileShareScope = scope === "colleagues" && sharedWith.length === 0 ? "private" : scope;
        const effUsers = effScope === "private" ? [] : sharedWith;
        const rec = recordsRef.current.find(r => r.id === recordId);
        if (!rec) { await updateMyFileSharing(recordId, effScope, effUsers); return; }
        const nextReshare = effScope === "private" ? false : (permissions?.allowReshare ?? rec.allowReshare ?? false);
        const nextDelete = effScope === "private" ? false : (permissions?.allowDelete ?? rec.allowDelete ?? false);
        let updatedRecord: MyFileRecord;
        if (subName && rec.payload.kind !== "cad-cached") {
            const cfgs: Record<string, MyFileSubItemConfig> = { ...(rec.payload.itemConfigs || {}) };
            cfgs[subName] = { ...(cfgs[subName] || { name: subName }), shareScope: effScope, sharedWith: effUsers, allowReshare: nextReshare, allowDelete: nextDelete };
            const allSubNames = rec.payload.selectedSubNames || Object.keys(cfgs);
            const unionUsers = new Set<string>();
            let anyShared = false;
            for (const sName of allSubNames) {
                const sScope = cfgs[sName]?.shareScope ?? rec.shareScope;
                const sUsers = cfgs[sName]?.sharedWith ?? rec.sharedWith;
                if (sScope !== "private" && (sScope === "project" || sUsers.length > 0)) { anyShared = true; for (const u of sUsers) unionUsers.add(u); }
            }
            updatedRecord = {
                ...rec, shareScope: anyShared ? "colleagues" : "private", sharedWith: Array.from(unionUsers),
                allowReshare: anyShared ? rec.allowReshare : false, allowDelete: anyShared ? rec.allowDelete : false,
                updatedAt: new Date().toISOString(), payload: { ...rec.payload, itemConfigs: cfgs },
            };
        } else {
            const nextPayload = rec.payload.kind !== "cad-cached" && rec.payload.itemConfigs
                ? { ...rec.payload, itemConfigs: Object.fromEntries(Object.entries(rec.payload.itemConfigs).map(([k, v]) => [k, { ...v, shareScope: effScope, sharedWith: effUsers, allowReshare: nextReshare, allowDelete: nextDelete }])) }
                : rec.payload;
            updatedRecord = { ...rec, shareScope: effScope, sharedWith: effUsers, allowReshare: nextReshare, allowDelete: nextDelete, updatedAt: new Date().toISOString(), payload: nextPayload };
        }
        setRecords(prev => prev.map(r => (r.id === recordId ? updatedRecord : r)));
        await activeMyFilesProvider.saveRecord(updatedRecord);
    }, []);

    const handleDeleteMyFile = useCallback(async (targetId: string) => {
        const [recordId, subName] = targetId.includes("::") ? targetId.split("::") : [targetId, undefined];
        const sessionTarget = sessionUploads.find(s => s.id === recordId);
        if (sessionTarget) {
            if (subName && sessionTarget.subNames.length > 1) {
                const remaining = sessionTarget.subNames.filter(s => s !== subName);
                updateSessionUploads(prev => prev.map(s => (s.id === recordId ? { ...s, subNames: remaining } : s)));
            } else {
                updateSessionUploads(prev => prev.filter(s => s.id !== recordId));
            }
            return;
        }
        const target = records.find(r => r.id === recordId);
        if (subName && target && target.payload.kind !== "cad-cached") {
            const curSubNames = target.payload.selectedSubNames || Object.keys(target.payload.itemConfigs || {});
            const remainingSubNames = curSubNames.filter(s => s !== subName);
            if (remainingSubNames.length > 0) {
                const nextConfigs = { ...(target.payload.itemConfigs || {}) };
                delete nextConfigs[subName];
                const updated: MyFileRecord = { ...target, updatedAt: new Date().toISOString(), payload: { ...target.payload, selectedSubNames: remainingSubNames, itemConfigs: nextConfigs } };
                setRecords(prev => prev.map(r => (r.id === recordId ? updated : r)));
                await activeMyFilesProvider.saveRecord(updated);
                return;
            }
        }
        setRecords(prev => prev.filter(r => r.id !== recordId));
        await activeMyFilesProvider.deleteRecord(recordId);
    }, [records, sessionUploads, updateSessionUploads]);

    const updateMyFileSettings = useCallback((recordId: string, patch: LayerSettingsPatch, subItemName?: string) => {
        updateSessionUploads(prev => prev.map(entry => {
            if (entry.id !== recordId) return entry;
            const pd = entry.parsedData;
            if (pd.type === "shapefile") {
                return {
                    ...entry,
                    parsedData: {
                        type: "shapefile",
                        data: {
                            ...pd.data,
                            items: pd.data.items.map(it => (it.name === subItemName || pd.data.items.length === 1 ? { ...it, ...patch } : it)),
                        },
                    },
                };
            }
            return { ...entry, options: { ...entry.options, ...patch } };
        }));

        setRecords(prev => prev.map(rec => {
            if (rec.id !== recordId) return rec;
            const patchTab = (t?: any) => t ? { ...t, ...(patch.symbology ? { symbology: patch.symbology } : {}), ...(patch.labelConfig ? { labelConfig: patch.labelConfig } : {}), ...(patch.displayField !== undefined ? { displayField: patch.displayField } : {}), ...(patch.identifyTitle !== undefined ? { identifyTitle: patch.identifyTitle } : {}) } : undefined;
            const patchCfgs = (base?: Record<string, any>) => {
                const cfgs = { ...(base || {}) };
                const k = (subItemName && cfgs[subItemName] ? subItemName : undefined) || subItemName || Object.keys(cfgs)[0] || rec.layerName || rec.fileName;
                cfgs[k] = { ...(cfgs[k] || { name: k }), ...(patch.symbology ? { symbology: patch.symbology } : {}), ...(patch.labelConfig ? { labelConfig: patch.labelConfig } : {}), ...(patch.displayField !== undefined ? { displayField: patch.displayField } : {}), ...(patch.identifyTitle !== undefined ? { identifyTitle: patch.identifyTitle } : {}) };
                return cfgs;
            };
            const nextPayload: MyFileRecord["payload"] = rec.payload.kind === "cad-cached"
                ? { ...rec.payload, ...(patch.symbology ? { symbology: patch.symbology } : {}), ...(patch.labelConfig ? { labelConfig: patch.labelConfig } : {}) }
                : rec.payload.kind === "remote-attachment"
                  ? { ...rec.payload, ...(patch.symbology ? { symbology: patch.symbology } : {}), ...(patch.labelConfig ? { labelConfig: patch.labelConfig } : {}), ...(rec.payload.tabularConfig ? { tabularConfig: patchTab(rec.payload.tabularConfig) } : { itemConfigs: patchCfgs(rec.payload.itemConfigs) }) }
                  : rec.payload.tabularConfig ? { ...rec.payload, tabularConfig: patchTab(rec.payload.tabularConfig) } : { ...rec.payload, itemConfigs: patchCfgs(rec.payload.itemConfigs) };
            const updated: MyFileRecord = { ...rec, payload: nextPayload, updatedAt: new Date().toISOString() };
            void activeMyFilesProvider.saveRecord(updated);
            return updated;
        }));
    }, [updateSessionUploads]);

    const saveMyFileStyle = useCallback(async (recordId: string, savedStyle: SavedLayerStyle, subItemName?: string) => {
        const rec = recordsRef.current.find(r => r.id === recordId);
        if (!rec) return;
        const nextPayload: MyFileRecord["payload"] = rec.payload.kind === "cad-cached"
            ? { ...rec.payload, savedStyle }
            : subItemName && rec.payload.itemConfigs
              ? { ...rec.payload, itemConfigs: { ...rec.payload.itemConfigs, [subItemName]: { ...(rec.payload.itemConfigs[subItemName] || { name: subItemName }), savedStyle } } }
              : { ...rec.payload, savedStyle };
        const updatedRecord: MyFileRecord = { ...rec, payload: nextPayload, updatedAt: new Date().toISOString() };
        setRecords(prev => prev.map(r => (r.id === recordId ? updatedRecord : r)));
        await activeMyFilesProvider.saveRecord(updatedRecord);
    }, []);

    const recordsById = useMemo(() => new Map(records.map(r => [r.id, r])), [records]);
    const sessionUploadsById = useMemo(() => new Map(sessionUploads.map(s => [s.id, s])), [sessionUploads]);
    const myFilesGroups = useMemo(() => (myFilesVisible ? buildMyFilesGroups(records, currentUser, sessionUploads) : []), [myFilesVisible, records, currentUser, sessionUploads]);
    const ownedCategories = useMemo(() => Array.from(new Set([
        "Uploaded Files",
        ...records.filter(r => r.owner.trim().toLowerCase() === currentUser.trim().toLowerCase()).map(r => r.category || "Uploaded Files"),
        ...sessionUploads.map(s => s.category || "Uploaded Files"),
    ])), [records, currentUser, sessionUploads]);

    const existingFileSummaries = useMemo<ExistingFileSummary[]>(() => [
        ...sessionUploads.map(s => ({
            id: s.id, fileName: s.fileName, layerName: s.layerName, subNames: s.subNames,
            fileSizeBytes: s.fileSizeBytes, category: s.category, isUnsaved: true,
        })),
        ...records.map(r => {
            const subNames = r.payload.kind !== "cad-cached"
                ? (r.payload.selectedSubNames || Object.keys(r.payload.itemConfigs || {}))
                : undefined;
            return {
                id: r.id, fileName: r.fileName, layerName: r.layerName, subNames,
                fileSizeBytes: r.fileSizeBytes, category: r.category, isUnsaved: false,
            };
        }),
    ], [records, sessionUploads]);

    const { renameMyFileLayer, editMyFileGroup } = useMyFilesRename({ currentUser, recordsRef, setRecords, updateSessionUploads });

    return {
        myFilesVisible, myFilesCount: records.length + sessionUploads.length, myFilesGroups,
        myFilesRecordsById: recordsById, sessionUploadsById, savingSessionIds, ownedCategories, existingFileSummaries,
        toggleMyFilesVisible, showMyFiles, refreshMyFiles, addSessionUpload,
        saveSessionUpload, saveSessionUploadsBatch, handleUpdateMyFileShare, handleDeleteMyFile, updateMyFileSettings, saveMyFileStyle,
        renameMyFileLayer, editMyFileGroup,
    };
}
