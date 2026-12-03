/**
 * Resolves and configures Portal, ArcGIS Server, Primary Group, and My Files endpoints
 * from widget props and model config.
 */

import * as React from "react";

import type { CustomWidgetModel } from "../components/CustomWidget/CustomWidgetModel";
import { configurePortalEndpoints, extractWebMapId, normalizePortalUrl, normalizeServerUrl } from "../services/addLayerPortalService";
import { configureMyFilesService } from "../services/myFilesFeatureServiceProvider";
import { configurePrimaryGroup, extractGroupId, fetchPrimaryGroupUsers } from "../services/myFilesGroupUsersService";

export interface CustomWidgetEndpointProps {
    webMapId?: string; "web-map-id"?: string;
    primaryGroupId?: string; primary_group_id?: string; "primary-group-id"?: string; "primary-group"?: string;
    serverUrl?: string; server_url?: string; "server-url"?: string;
    portalUrl?: string; portal_url?: string; "portal-url"?: string;
    myFilesServiceUrl?: string; my_files_service_url?: string; "my-files-service-url"?: string;
    myFilesItemId?: string; my_files_item_id?: string; "my-files-item-id"?: string;
    symbologyLayoutId?: string; symbology_layout_id?: string; "symbology-layout-id"?: string;
}

export function useCustomWidgetEndpoints(props: CustomWidgetEndpointProps, model: CustomWidgetModel, refreshMyFiles: () => Promise<void>) {
    const effectiveWebMapId = extractWebMapId(props.webMapId ?? props["web-map-id"] ?? model.webMapId);
    const effectivePrimaryGroupId = extractGroupId(
        props.primary_group_id ?? props.primaryGroupId ?? props["primary-group-id"] ?? props["primary-group"] ?? model.primary_group_id ?? model.primaryGroupId
    );
    const rawServerUrl = props.serverUrl ?? props.server_url ?? props["server-url"] ?? model.server_url ?? model.serverUrl;
    const rawPortalUrl = props.portalUrl ?? props.portal_url ?? props["portal-url"] ?? model.portal_url ?? model.portalUrl;
    const effectiveServerUrl = normalizeServerUrl(rawServerUrl || rawPortalUrl);
    const effectivePortalUrl = normalizePortalUrl(rawPortalUrl, effectiveServerUrl);
    const effectiveMyFilesServiceUrl = (
        props.myFilesServiceUrl ?? props.my_files_service_url ?? props["my-files-service-url"] ?? model.my_files_service_url ?? model.myFilesServiceUrl ?? ""
    ).trim();
    const effectiveMyFilesItemId = (
        props.myFilesItemId ?? props.my_files_item_id ?? props["my-files-item-id"] ?? model.my_files_item_id ?? model.myFilesItemId ?? ""
    ).trim();

    configurePortalEndpoints({ serverUrl: effectiveServerUrl, portalUrl: effectivePortalUrl, tokenUrl: model.getTokenUrl });
    const myFilesEndpointChanged = configureMyFilesService({ serviceUrl: effectiveMyFilesServiceUrl, itemId: effectiveMyFilesItemId });

    React.useEffect(() => {
        configurePrimaryGroup(effectivePrimaryGroupId, effectivePortalUrl, model.getTokenUrl);
        void fetchPrimaryGroupUsers(false, effectivePrimaryGroupId, effectivePortalUrl, model.getTokenUrl).catch(() => {});
    }, [effectivePrimaryGroupId, effectivePortalUrl, model.getTokenUrl]);

    React.useEffect(() => {
        if (myFilesEndpointChanged) void refreshMyFiles();
    }, [refreshMyFiles, myFilesEndpointChanged, effectiveMyFilesServiceUrl, effectiveMyFilesItemId, effectiveServerUrl, effectivePortalUrl]);

    return { effectiveWebMapId, effectivePortalUrl };
}
