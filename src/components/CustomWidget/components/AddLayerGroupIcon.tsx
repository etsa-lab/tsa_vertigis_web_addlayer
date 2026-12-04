import {
    Bolt,
    Building2,
    Compass,
    DraftingCompass,
    Droplets,
    Folder,
    Globe,
    Hammer,
    Home,
    Landmark,
    Layers,
    Map as MapIcon,
    MapPin,
    Navigation,
    Ruler,
    Shield,
    Trees,
    UploadCloud,
    User,
    Users,
    Waves,
    Wrench,
} from "lucide-react";
import * as React from "react";
import type { PanelIconSource } from "@geosynk/vsw-ui";

import { renderCompactFileFormatIcon } from "./upload/FileTypeIcon";

export interface CategoryIconOption {
    key: string;
    label: string;
    render: () => React.ReactElement;
}

export const CATEGORY_ICON_OPTIONS: CategoryIconOption[] = [
    { key: "upload", label: "Uploaded Files", render: () => <UploadCloud size={16} /> },
    { key: "personal", label: "Personal / My Files", render: () => <User size={16} /> },
    { key: "shared", label: "Shared With Me", render: () => <Users size={16} /> },
    { key: "folder", label: "Folder", render: () => <Folder size={16} /> },
    { key: "layers", label: "Spatial Layers", render: () => <Layers size={16} /> },
    { key: "map", label: "Map", render: () => <MapIcon size={16} /> },
    { key: "location", label: "Locations", render: () => <MapPin size={16} /> },
    { key: "route", label: "Corridors / Routes", render: () => <Navigation size={16} /> },
    { key: "bolt", label: "Utilities / Power", render: () => <Bolt size={16} /> },
    { key: "water", label: "Water / Drainage", render: () => <Droplets size={16} /> },
    { key: "park", label: "Environment / Trees", render: () => <Trees size={16} /> },
    { key: "engineering", label: "Engineering", render: () => <Wrench size={16} /> },
    { key: "business", label: "Assets / Sites", render: () => <Building2 size={16} /> },
    { key: "public", label: "Geographic Data", render: () => <Globe size={16} /> },
];

export function resolveGroupIcon(title: string, depth: number, iconKey?: string): PanelIconSource {
    if (iconKey?.startsWith("file:")) {
        const fileIcon = renderCompactFileFormatIcon(iconKey);
        if (fileIcon) return fileIcon;
    }
    if (iconKey) {
        const matched = CATEGORY_ICON_OPTIONS.find(o => o.key === iconKey);
        if (matched) return matched.render();
    }
    if (depth > 0) {
        const inferredFileIcon = renderCompactFileFormatIcon(title);
        if (inferredFileIcon) return inferredFileIcon;
    }

    const t = title.toLowerCase();
    if (depth === 0) {
        if (/shared/.test(t)) return <Users size={16} />;
        if (/my files|personal/.test(t)) return <User size={16} />;
        if (/upload/.test(t)) return <UploadCloud size={16} />;
        if (/geotech|soil|borehole/.test(t)) return <Compass size={16} />;
        if (/boundar|zone|corridor/.test(t)) return <Shield size={16} />;
        if (/as-built|asbuilt/.test(t)) return <Hammer size={16} />;
        if (/utilit|service|drainage|power|water/.test(t)) return <Bolt size={16} />;
        if (/design|pavement|imagery/.test(t)) return <DraftingCompass size={16} />;
        if (/cultur|environment|ecolog|tree|fenc/.test(t)) return <Trees size={16} />;
        if (/property|planning|parcel/.test(t)) return <Home size={16} />;
        if (/survey|cctv/.test(t)) return <Ruler size={16} />;
        if (/flood|hydro|water/.test(t)) return <Waves size={16} />;
        if (/asset|council|authority/.test(t)) return <Building2 size={16} />;
        return "layers";
    }

    if (/shared/.test(t)) return <Users size={16} />;
    if (/drain|flow|water|pit/.test(t)) return <Droplets size={16} />;
    if (/fence|fencing|tpz/.test(t)) return <Shield size={16} />;
    if (/tree|vegetation|arborist|ecolog|weed|fauna/.test(t)) return <Trees size={16} />;
    if (/property|parcel/.test(t)) return <Home size={16} />;
    if (/road|pavement|route|path/.test(t)) return <Navigation size={16} />;
    if (/utilit|pipe|power|sewer/.test(t)) return <Bolt size={16} />;
    if (/flood|scenario|event/.test(t)) return <Waves size={16} />;
    if (/council|mcc|wcc|authority/.test(t)) return <Landmark size={16} />;
    if (/survey|feature/.test(t)) return <Ruler size={16} />;
    if (/urban|landscape/.test(t)) return <Wrench size={16} />;
    return <Folder size={16} />;
}
