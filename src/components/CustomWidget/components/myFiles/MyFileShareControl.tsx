import { Button, ButtonBar, IconButton, PopoverPanel } from "@geosynk/vsw-ui";
import { Users } from "lucide-react";
import * as React from "react";

import { formatUserFullName } from "../../../../services/myFilesGroupUsersService";
import type { LayerNode } from "../../../../types/addLayer";
import type { MyFileSharePermissions, MyFileShareScope } from "../../../../types/myFiles";
import { ShareAccessEditor } from "./ShareAccessEditor";

interface Props {
    node: LayerNode;
    onUpdateShare: (recordId: string, scope: MyFileShareScope, sharedWith: string[], permissions?: MyFileSharePermissions) => Promise<void>;
}

export function MyFileShareControl({ node, onUpdateShare }: Props): React.ReactElement | null {
    const [anchorEl, setAnchorEl] = React.useState<HTMLElement | null>(null);
    const [scope, setScope] = React.useState<MyFileShareScope>(node.shareScope || "private");
    const [sharedWith, setSharedWith] = React.useState<string[]>(node.sharedWith || []);
    const [allowReshare, setAllowReshare] = React.useState<boolean>(Boolean(node.allowReshare));
    const [allowDelete, setAllowDelete] = React.useState<boolean>(Boolean(node.allowDelete));
    const [saving, setSaving] = React.useState(false);

    if (!node.myFileId || !node.canShare) return null;
    const isOwner = node.isOwner !== false;
    const recordId = node.myFileSubName ? `${node.myFileId}::${node.myFileSubName}` : node.myFileId;
    const currentScope = node.shareScope || "private";
    const currentShared = node.sharedWith || [];
    const isShared = currentScope !== "private" && (currentScope === "project" || currentShared.length > 0);

    const sharedNames = currentShared.map(u => formatUserFullName(u)).filter(Boolean);
    const tooltip = isShared
        ? `Shared with ${sharedNames.join(", ") || "group users"} (click to edit)`
        : "Share with group colleagues";

    return (
        <>
            <IconButton
                size="sm"
                icon={isShared ? <Users size={16} /> : "share"}
                selected={isShared}
                label={tooltip}
                onClick={e => {
                    e.stopPropagation();
                    setScope(isShared ? currentScope : "private");
                    setSharedWith(isShared ? currentShared : []);
                    setAllowReshare(isShared ? Boolean(node.allowReshare) : false);
                    setAllowDelete(isShared ? Boolean(node.allowDelete) : false);
                    setAnchorEl(e.currentTarget);
                }}
            />

            <PopoverPanel
                open={Boolean(anchorEl)}
                anchorEl={anchorEl}
                onClose={() => setAnchorEl(null)}
                title={`Share "${node.title}"`}
                width={340}
                anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
                transformOrigin={{ vertical: "top", horizontal: "right" }}
                footer={
                    <ButtonBar>
                        <Button variant="secondary" size="sm" onClick={() => setAnchorEl(null)}>
                            Cancel
                        </Button>
                        <Button
                            variant="primary"
                            size="sm"
                            icon={scope !== "private" && sharedWith.length > 0 ? "share" : undefined}
                            loading={saving}
                            onClick={async () => {
                                setSaving(true);
                                try {
                                    const hasRecipients = sharedWith.length > 0;
                                    const nextScope: MyFileShareScope = isOwner
                                        ? scope === "private" || !hasRecipients ? "private" : scope
                                        : hasRecipients ? "colleagues" : "private";
                                    const nextShared = nextScope === "private" ? [] : sharedWith;
                                    const perms = isOwner
                                        ? nextScope === "private"
                                            ? { allowReshare: false, allowDelete: false }
                                            : { allowReshare, allowDelete }
                                        : undefined;
                                    await onUpdateShare(recordId, nextScope, nextShared, perms);
                                    if (nextScope === "private") {
                                        setScope("private");
                                        setSharedWith([]);
                                        setAllowReshare(false);
                                        setAllowDelete(false);
                                    }
                                    setAnchorEl(null);
                                } finally {
                                    setSaving(false);
                                }
                            }}
                        >
                            {(scope === "private" || sharedWith.length === 0) && isOwner
                                ? "Save private"
                                : sharedWith.length === 1
                                  ? "Share with 1 person"
                                  : sharedWith.length > 1
                                    ? `Share with ${sharedWith.length} people`
                                    : "Save sharing"}
                        </Button>
                    </ButtonBar>
                }
            >
                <ShareAccessEditor
                    compact
                    isOwner={isOwner}
                    shareScope={isOwner ? scope : "colleagues"}
                    sharedWith={sharedWith}
                    allowReshare={allowReshare}
                    allowDelete={allowDelete}
                    onChangeScope={setScope}
                    onChangeSharedWith={setSharedWith}
                    onChangeAllowReshare={setAllowReshare}
                    onChangeAllowDelete={setAllowDelete}
                />
            </PopoverPanel>
        </>
    );
}
