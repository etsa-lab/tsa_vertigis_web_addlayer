import { Button, ButtonBar, IconButton, PopoverPanel } from "@geosynk/vsw-ui";
import { Users } from "lucide-react";
import * as React from "react";

import { formatUserFullName } from "../../../../services/myFilesGroupUsersService";
import type { LayerNode } from "../../../../types/addLayer";
import type { MyFileShareScope } from "../../../../types/myFiles";
import { ShareAccessEditor } from "./ShareAccessEditor";

interface Props {
    node: LayerNode;
    onUpdateShare: (recordId: string, scope: MyFileShareScope, sharedWith: string[]) => Promise<void>;
}

export function MyFileShareControl({ node, onUpdateShare }: Props): React.ReactElement | null {
    const [anchorEl, setAnchorEl] = React.useState<HTMLElement | null>(null);
    const [scope, setScope] = React.useState<MyFileShareScope>(node.shareScope || "private");
    const [sharedWith, setSharedWith] = React.useState<string[]>(node.sharedWith || []);
    const [saving, setSaving] = React.useState(false);

    if (!node.myFileId || !node.canShare) return null;
    const recordId = node.myFileSubName ? `${node.myFileId}::${node.myFileSubName}` : node.myFileId;
    const currentScope = node.shareScope || "private";
    const isShared = currentScope !== "private";

    const sharedNames = (node.sharedWith || []).map(u => formatUserFullName(u)).filter(Boolean);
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
                    setScope(node.shareScope || "private");
                    setSharedWith(node.sharedWith || []);
                    setAnchorEl(e.currentTarget);
                }}
            />

            <PopoverPanel
                open={Boolean(anchorEl)}
                anchorEl={anchorEl}
                onClose={() => setAnchorEl(null)}
                title={`Share "${node.title}"`}
                width={320}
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
                            loading={saving}
                            onClick={async () => {
                                setSaving(true);
                                try {
                                    await onUpdateShare(recordId, scope, sharedWith);
                                    setAnchorEl(null);
                                } finally {
                                    setSaving(false);
                                }
                            }}
                        >
                            Save sharing
                        </Button>
                    </ButtonBar>
                }
            >
                <ShareAccessEditor
                    compact
                    shareScope={scope}
                    sharedWith={sharedWith}
                    onChangeScope={setScope}
                    onChangeSharedWith={setSharedWith}
                />
            </PopoverPanel>
        </>
    );
}
