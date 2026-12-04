import { SearchableSelect, Select, SPACE, SPACE_ROLE } from "@geosynk/vsw-ui";
import { Stack } from "@mui/material";
import * as React from "react";

import {
    fetchPrimaryGroupUsers,
    formatUserFullName,
    type PortalGroupUser,
} from "../../../../services/myFilesGroupUsersService";
import { resolveCurrentMyFilesUser } from "../../../../services/myFilesService";
import type { MyFileShareScope } from "../../../../types/myFiles";

interface Props {
    shareScope: MyFileShareScope;
    sharedWith: string[];
    onChangeScope: (scope: MyFileShareScope) => void;
    onChangeSharedWith: (users: string[]) => void;
    compact?: boolean;
}

export function ShareAccessEditor({
    shareScope,
    sharedWith,
    onChangeScope,
    onChangeSharedWith,
    compact = false,
}: Props): React.ReactElement {
    const [groupUsers, setGroupUsers] = React.useState<PortalGroupUser[]>([]);
    const [loadingUsers, setLoadingUsers] = React.useState(false);
    const effectiveScope: "private" | "colleagues" =
        shareScope === "private" ? "private" : "colleagues";

    React.useEffect(() => {
        if (effectiveScope !== "colleagues") return;
        let active = true;
        setLoadingUsers(true);
        const me = resolveCurrentMyFilesUser().trim().toLowerCase();
        fetchPrimaryGroupUsers()
            .then(users => {
                if (active) setGroupUsers(users.filter(u => u.username.toLowerCase() !== me));
            })
            .catch(() => {
                if (active) setGroupUsers([]);
            })
            .finally(() => {
                if (active) setLoadingUsers(false);
            });
        return () => {
            active = false;
        };
    }, [effectiveScope]);

    const userOptions = React.useMemo(
        () =>
            groupUsers.map(u => ({
                value: u.username,
                label: u.fullName?.trim() || formatUserFullName(u.username),
            })),
        [groupUsers]
    );

    return (
        <Stack spacing={compact ? SPACE.sm : SPACE_ROLE.fieldGap}>
            <Select<"private" | "colleagues">
                label="Visibility"
                size="sm"
                value={effectiveScope}
                options={[
                    { value: "private", label: "Private (Only Me)" },
                    { value: "colleagues", label: "Specific Group Users" },
                ]}
                onChange={next => {
                    onChangeScope(next);
                    if (next === "private") onChangeSharedWith([]);
                }}
            />

            {effectiveScope === "colleagues" && (
                <SearchableSelect
                    multiple
                    size="sm"
                    label="Colleagues"
                    placeholder={loadingUsers ? "Loading group members..." : "Select colleagues..."}
                    noOptionsText="No matching colleagues found"
                    loading={loadingUsers}
                    limitTags={2}
                    options={userOptions}
                    value={sharedWith}
                    onChange={next => onChangeSharedWith(next)}
                />
            )}
        </Stack>
    );
}
