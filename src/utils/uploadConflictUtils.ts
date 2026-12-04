import type { ExistingFileSummary } from "../types/myFiles";
import type { ParsedUploadData, UploadOptions } from "../types/upload";

export interface OverwriteTarget {
    recordId: string;
    subName?: string;
    layerTitle: string;
    category: string;
}

export interface UploadConflictItem {
    name: string;
    existingRecordId: string;
    existingSubName?: string;
    existingCategory: string;
    existingSizeBytes: number;
    newSizeBytes: number;
    sameSize: boolean;
    isMultiLayer: boolean;
}

export function formatBytesCompact(bytes: number): string {
    if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function buildSuggestedUniqueName(baseName: string, existingNames: Set<string>): string {
    const clean = baseName.trim() || "Layer";
    const gdbMatch = clean.match(/^(.*?)(\.gdb)$/i);
    const stem = gdbMatch ? gdbMatch[1] : clean;
    const suffix = gdbMatch ? gdbMatch[2] : "";
    let n = 2;
    while (n < 100) {
        const candidate = `${stem} (${n})${suffix}`;
        if (!existingNames.has(candidate.toLowerCase())) return candidate;
        n += 1;
    }
    return `${stem} (${Date.now().toString().slice(-3)})${suffix}`;
}

export function detectUploadConflicts(
    file: File | null,
    parsedData: ParsedUploadData | null,
    options: UploadOptions,
    existingFiles: ExistingFileSummary[]
): { conflicts: UploadConflictItem[]; suggestedName: string } {
    if (!file || !parsedData || existingFiles.length === 0) {
        return { conflicts: [], suggestedName: "" };
    }
    const targetCat = (options.targetCategory || "Uploaded Files").trim().toLowerCase();
    const inCategory = existingFiles.filter(
        f => (f.category || "Uploaded Files").trim().toLowerCase() === targetCat
    );
    if (inCategory.length === 0) return { conflicts: [], suggestedName: "" };

    const isMulti =
        parsedData.type === "shapefile" &&
        (parsedData.data.items.length > 1 || file.name.toLowerCase().includes(".gdb"));

    if (isMulti && parsedData.type === "shapefile") {
        const groupName = (options.layerName || file.name.replace(/\.[^/.]+$/, "")).trim();
        const groupKey = groupName.toLowerCase();
        const selected = parsedData.data.items.filter(it => it.selected);
        const sameGroupRecords = inCategory.filter(
            r => (r.layerName || r.fileName).trim().toLowerCase() === groupKey
        );
        if (sameGroupRecords.length === 0) return { conflicts: [], suggestedName: "" };

        const conflicts: UploadConflictItem[] = [];
        const existingSubNames = new Set<string>();
        const existingGroupNames = new Set(inCategory.map(r => (r.layerName || r.fileName).trim().toLowerCase()));

        for (const rec of sameGroupRecords) {
            for (const sub of rec.subNames || []) existingSubNames.add(sub.trim().toLowerCase());
        }
        for (const item of selected) {
            const normName = item.name.trim().toLowerCase();
            const matchedRec = sameGroupRecords.find(r =>
                (r.subNames || []).some(s => s.trim().toLowerCase() === normName)
            );
            if (matchedRec) {
                const matchedSub = (matchedRec.subNames || []).find(s => s.trim().toLowerCase() === normName);
                conflicts.push({
                    name: item.name,
                    existingRecordId: matchedRec.id,
                    existingSubName: matchedSub || item.name,
                    existingCategory: matchedRec.category || "Uploaded Files",
                    existingSizeBytes: matchedRec.fileSizeBytes,
                    newSizeBytes: file.size,
                    sameSize: matchedRec.fileSizeBytes === file.size,
                    isMultiLayer: true,
                });
            }
        }
        if (conflicts.length === 0) return { conflicts: [], suggestedName: "" };
        const suggestedName =
            conflicts.length === 1
                ? buildSuggestedUniqueName(conflicts[0].name, existingSubNames)
                : buildSuggestedUniqueName(groupName, existingGroupNames);
        return { conflicts, suggestedName };
    }

    const targetName = (options.layerName || file.name.replace(/\.[^/.]+$/, "")).trim();
    const targetKey = targetName.toLowerCase();
    const existingNames = new Set<string>();
    let matched: ExistingFileSummary | null = null;
    for (const rec of inCategory) {
        const recName = (rec.layerName || rec.fileName).trim();
        existingNames.add(recName.toLowerCase());
        if (recName.toLowerCase() === targetKey && !matched) matched = rec;
    }
    if (!matched) return { conflicts: [], suggestedName: "" };
    return {
        conflicts: [
            {
                name: targetName,
                existingRecordId: matched.id,
                existingCategory: matched.category || "Uploaded Files",
                existingSizeBytes: matched.fileSizeBytes,
                newSizeBytes: file.size,
                sameSize: matched.fileSizeBytes === file.size,
                isMultiLayer: false,
            },
        ],
        suggestedName: buildSuggestedUniqueName(targetName, existingNames),
    };
}
