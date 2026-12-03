/**
 * ArcGIS REST client and polling orchestrator for ETSA_GP_2026111219_ImportCad ("CAD To Markup").
 */

import { getActiveServerUrl, getPortalToken } from "./addLayerPortalService";

const GP_TASK_PATH = "CADToMarkup";

function getGpServerUrl(): string {
    return `${getActiveServerUrl()}/server/rest/services/NEL_ETSA/ETSA_GP_2026111219_ImportCad/GPServer`;
}
function getUploadUrl(): string { return `${getGpServerUrl()}/uploads/upload`; }
function getSubmitJobUrl(): string { return `${getGpServerUrl()}/${GP_TASK_PATH}/submitJob`; }
function getJobsUrl(): string { return `${getGpServerUrl()}/${GP_TASK_PATH}/jobs`; }

export interface CadFeatureGeometry {
    paths?: number[][][];
    rings?: number[][][];
    x?: number;
    y?: number;
    spatialReference?: { wkid?: number; latestWkid?: number };
}

export interface CadFeatureRecord {
    attributes: Record<string, string | number | null | undefined>;
    geometry: CadFeatureGeometry;
}

export interface CadFeatureRecordSet {
    displayFieldName?: string;
    geometryType?: string;
    spatialReference?: { wkid?: number; latestWkid?: number };
    fields?: { name: string; type?: string; alias?: string }[];
    features: CadFeatureRecord[];
}

export interface CadGpResults {
    lines: CadFeatureRecordSet;
    polygons: CadFeatureRecordSet;
    text: CadFeatureRecordSet;
    summary: Record<string, unknown> | null;
}

const delay = (ms: number): Promise<void> => new Promise(resolve => setTimeout(resolve, ms));

async function fetchJsonWithTokenRetry<T>(
    runRequest: (token: string) => Promise<Response>
): Promise<T & { error?: { code?: number; message?: string } }> {
    let token = await getPortalToken();
    let res = await runRequest(token);
    if (res.status === 498 || res.status === 499) {
        token = await getPortalToken(true);
        res = await runRequest(token);
    }
    if (!res.ok) throw new Error(`ArcGIS CAD service error (HTTP ${res.status}).`);
    let json = (await res.json()) as T & { error?: { code?: number; message?: string } };
    if (json?.error?.code === 498 || json?.error?.code === 499) {
        token = await getPortalToken(true);
        const retryRes = await runRequest(token);
        if (!retryRes.ok) throw new Error(`ArcGIS CAD service error (HTTP ${retryRes.status}).`);
        json = (await retryRes.json()) as T & { error?: { code?: number; message?: string } };
    }
    return json;
}

export async function uploadCadFileToGp(file: File | Blob, fileName: string): Promise<string> {
    const data = await fetchJsonWithTokenRetry<{ success?: boolean; item?: { itemID?: string } }>(token => {
        const formData = new FormData();
        formData.append("file", file, fileName);
        formData.append("f", "json");
        const query = token ? `?token=${encodeURIComponent(token)}` : "";
        return fetch(`${getUploadUrl()}${query}`, { method: "POST", body: formData });
    });
    if (!data.success || !data.item?.itemID) {
        throw new Error(data.error?.message || "Failed to upload CAD file to GIS server.");
    }
    return data.item.itemID;
}

export async function submitImportCadJob(itemID: string, epsg = 28355): Promise<string> {
    const data = await fetchJsonWithTokenRetry<{ jobId?: string }>(token => {
        const params = new URLSearchParams();
        params.append("f", "json");
        if (token) params.append("token", token);
        params.append("Input_Cad", JSON.stringify({ itemID }));
        params.append("Input_EPSG", String(epsg));
        return fetch(getSubmitJobUrl(), {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: params.toString(),
        });
    });
    if (!data.jobId) {
        throw new Error(data.error?.message || "Failed to submit CAD Import geoprocessing job.");
    }
    return data.jobId;
}

interface GpJobStatusPayload {
    jobStatus?: string;
    messages?: { type?: string; description?: string }[];
    progress?: { message?: string };
}

export type UploadProgressCallback = (message: string, percent?: number) => void;

export async function pollCadJobStatus(jobId: string, onProgress?: UploadProgressCallback): Promise<void> {
    const intervalMs = 5000;
    const maxElapsedMs = 10 * 60 * 1000;
    const startedAt = Date.now();
    let lastStatus = "unknown";

    while (Date.now() - startedAt < maxElapsedMs) {
        await delay(intervalMs);
        const data = await fetchJsonWithTokenRetry<GpJobStatusPayload>(token => {
            const tokenPart = token ? `&token=${encodeURIComponent(token)}` : "";
            return fetch(`${getJobsUrl()}/${encodeURIComponent(jobId)}?f=json${tokenPart}`);
        });
        if (data.error) throw new Error(`CAD job ${jobId}: ${data.error.message || "Status check failed"}`);

        lastStatus = data.jobStatus || "unknown";
        if (lastStatus === "esriJobSucceeded") return;
        if (lastStatus === "esriJobFailed" || lastStatus === "esriJobTimedOut" || lastStatus === "esriJobCancelled") {
            const errDetails = data.messages
                ?.filter(m => m.type === "esriJobMessageTypeError")
                .map(m => m.description)
                .filter(Boolean)
                .join("; ");
            throw new Error(errDetails || `CAD conversion failed (${lastStatus}).`);
        }

        const elapsed = Math.floor((Date.now() - startedAt) / 1000);
        const pollPercent = Math.min(82, 35 + Math.round(47 * (1 - Math.exp(-elapsed / 25))));
        const latestMsg = data.messages?.[data.messages.length - 1]?.description || data.progress?.message;
        onProgress?.(`${latestMsg || `Converting CAD geometry (${lastStatus})`} — ${elapsed}s`, pollPercent);
    }

    throw new Error(`CAD job ${jobId} timed out after 10 minutes (last status: ${lastStatus}).`);
}

export async function fetchCadJobResults(jobId: string): Promise<CadGpResults> {
    const fetchParam = async (paramName: string): Promise<unknown> => {
        const json = await fetchJsonWithTokenRetry<{ value?: unknown }>(token => {
            const tokenPart = token ? `&token=${encodeURIComponent(token)}` : "";
            return fetch(`${getJobsUrl()}/${encodeURIComponent(jobId)}/results/${paramName}?f=json${tokenPart}`);
        });
        if (json.error) throw new Error(`CAD job ${jobId} (${paramName}): ${json.error.message || "Result error"}`);
        return json.value;
    };

    const [linesVal, polyVal, textVal, summaryVal] = await Promise.all([
        fetchParam("Output_Lines"),
        fetchParam("Output_Polygons"),
        fetchParam("Output_Text"),
        fetchParam("Result_Summary"),
    ]);

    let summaryObj: Record<string, unknown> | null = null;
    if (typeof summaryVal === "string") {
        try { summaryObj = JSON.parse(summaryVal) as Record<string, unknown>; } catch { summaryObj = null; }
    } else if (summaryVal && typeof summaryVal === "object") {
        summaryObj = summaryVal as Record<string, unknown>;
    }

    return {
        lines: (linesVal as CadFeatureRecordSet) || { features: [] },
        polygons: (polyVal as CadFeatureRecordSet) || { features: [] },
        text: (textVal as CadFeatureRecordSet) || { features: [] },
        summary: summaryObj,
    };
}

export async function executeCadImportGp(
    file: File | Blob,
    fileName: string,
    epsg = 28355,
    onProgress?: UploadProgressCallback
): Promise<CadGpResults> {
    onProgress?.(`Uploading ${fileName} to GIS server...`, 12);
    const itemId = await uploadCadFileToGp(file, fileName);

    onProgress?.(`Submitting CAD conversion job (EPSG:${epsg})...`, 28);
    const jobId = await submitImportCadJob(itemId, epsg);

    onProgress?.("Converting CAD entities on GIS server...", 35);
    await pollCadJobStatus(jobId, onProgress);

    onProgress?.("Fetching converted lines, polygons, and annotations...", 86);
    const results = await fetchCadJobResults(jobId);
    onProgress?.("Building CAD map layers...", 93);
    return results;
}
