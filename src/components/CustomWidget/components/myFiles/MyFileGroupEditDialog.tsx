import { Button, Dialog, IconButton, SPACE, TextField } from "@geosynk/vsw-ui";
import { Stack, Typography } from "@mui/material";
import * as React from "react";

import type { MainGroupNode } from "../../../../types/addLayer";
import { CATEGORY_ICON_OPTIONS } from "../AddLayerGroupIcon";

export interface EditableMyFileGroup {
    kind: "category" | "subgroup";
    oldName: string;
    category: string;
    iconKey?: string;
}

export function findEditableMyFileGroup(catalog: MainGroupNode[], labelText: string): EditableMyFileGroup | null {
    const clean = labelText.trim();
    if (!clean) return null;
    for (const mg of catalog) {
        if (mg.webMapId !== "my-files" || !/my files/i.test(mg.title)) continue;
        for (const cat of mg.subGroups) {
            if (cat.title === clean) return { kind: "category", oldName: cat.title, category: cat.title, iconKey: cat.iconKey };
            for (const sub of cat.subGroups || []) {
                if (sub.title === clean) return { kind: "subgroup", oldName: sub.title, category: cat.title, iconKey: sub.iconKey };
            }
        }
    }
    return null;
}

interface Props {
    target: EditableMyFileGroup | null;
    onClose: () => void;
    onSave: (target: EditableMyFileGroup, nextName: string, nextIconKey?: string) => Promise<void>;
}

export function MyFileGroupEditDialog({ target, onClose, onSave }: Props): React.ReactElement | null {
    const [name, setName] = React.useState("");
    const [iconKey, setIconKey] = React.useState("upload");
    const [saving, setSaving] = React.useState(false);

    React.useEffect(() => {
        if (!target) return;
        setName(target.oldName);
        setIconKey(target.iconKey || "upload");
    }, [target]);

    if (!target) return null;
    const trimmed = name.trim();
    const canSave = Boolean(trimmed) && !saving && (trimmed !== target.oldName || (target.kind === "category" && iconKey !== (target.iconKey || "upload")));

    const handleSubmit = async () => {
        if (!canSave) return;
        setSaving(true);
        try {
            await onSave(target, trimmed, target.kind === "category" ? iconKey : undefined);
            onClose();
        } finally {
            setSaving(false);
        }
    };

    return (
        <Dialog
            open
            onClose={() => { if (!saving) onClose(); }}
            title={target.kind === "category" ? "Edit Category" : "Rename Group"}
            width="sm"
            actions={
                <>
                    <Button variant="secondary" size="sm" onClick={onClose} disabled={saving}>
                        Cancel
                    </Button>
                    <Button
                        variant="primary"
                        size="sm"
                        loading={saving}
                        disabled={!canSave}
                        onClick={() => void handleSubmit()}
                    >
                        Save
                    </Button>
                </>
            }
        >
            <Stack spacing={SPACE.md}>
                <TextField
                    size="sm"
                    label={target.kind === "category" ? "Category Name" : "Group Name"}
                    value={name}
                    onChange={setName}
                    autoFocus
                    onKeyDown={e => {
                        if (e.key === "Enter") {
                            e.preventDefault();
                            void handleSubmit();
                        }
                    }}
                />

                {target.kind === "category" && (
                    <Stack spacing={SPACE.xs}>
                        <Typography variant="caption" color="text.secondary">
                            Category Icon
                        </Typography>
                        <Stack direction="row" spacing={SPACE.xs} flexWrap="wrap" useFlexGap>
                            {CATEGORY_ICON_OPTIONS.map(opt => (
                                <IconButton
                                    key={opt.key}
                                    size="sm"
                                    variant="outlined"
                                    selected={iconKey === opt.key}
                                    icon={opt.render()}
                                    label={opt.label}
                                    onClick={() => setIconKey(opt.key)}
                                />
                            ))}
                        </Stack>
                    </Stack>
                )}
            </Stack>
        </Dialog>
    );
}
