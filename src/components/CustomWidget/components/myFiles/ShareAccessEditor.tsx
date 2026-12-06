import { Checkbox, Chip, SearchField, Select, SPACE, SPACE_ROLE } from "@geosynk/vsw-ui";
import { Stack, Typography } from "@mui/material";
import { ShieldCheck } from "lucide-react";
import * as React from "react";

import {
    fetchPrimaryGroupUsers,
    formatUserFullName,
    type PortalGroupUser,
} from "../../../../services/myFilesGroupUsersService";
import { resolveCurrentMyFilesUser } from "../../../../services/myFilesService";
import type { MyFileShareScope } from "../../../../types/myFiles";
import { ShareColleagueList } from "./ShareColleagueList";

interface Props {
    shareScope: MyFileShareScope;
    sharedWith: string[];
    onChangeScope: (scope: MyFileShareScope) => void;
    onChangeSharedWith: (users: string[]) => void;
    allowReshare?: boolean;
    allowDelete?: boolean;
    onChangeAllowReshare?: (allow: boolean) => void;
    onChangeAllowDelete?: (allow: boolean) => void;
    isOwner?: boolean;
    compact?: boolean;
}

export function ShareAccessEditor({
    shareScope,
    sharedWith,
    onChangeScope,
    onChangeSharedWith,
    allowReshare = false,
    allowDelete = false,
    onChangeAllowReshare,
    onChangeAllowDelete,
    isOwner = true,
    compact = false,
}: Props): React.ReactElement {
    const [groupUsers, setGroupUsers] = React.useState<PortalGroupUser[]>([]);
    const [loadingUsers, setLoadingUsers] = React.useState(false);
    const [query, setQuery] = React.useState("");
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

    const selectedSet = React.useMemo(
        () => new Set(sharedWith.map(u => u.toLowerCase())),
        [sharedWith]
    );

    const userNameByKey = React.useMemo(() => {
        const map = new Map<string, string>();
        for (const u of groupUsers) {
            map.set(u.username.toLowerCase(), u.fullName?.trim() || formatUserFullName(u.username));
        }
        return map;
    }, [groupUsers]);

    const filteredUsers = React.useMemo(() => {
        const q = query.trim().toLowerCase();
        const matches = groupUsers.filter(u => {
            if (!q) return true;
            const fullName = (u.fullName?.trim() || formatUserFullName(u.username)).toLowerCase();
            return fullName.includes(q) || u.username.toLowerCase().includes(q);
        });
        return matches.sort((a, b) => {
            const aSel = selectedSet.has(a.username.toLowerCase()) ? 0 : 1;
            const bSel = selectedSet.has(b.username.toLowerCase()) ? 0 : 1;
            if (aSel !== bSel) return aSel - bSel;
            const aName = a.fullName?.trim() || formatUserFullName(a.username);
            const bName = b.fullName?.trim() || formatUserFullName(b.username);
            return aName.localeCompare(bName);
        });
    }, [groupUsers, query, selectedSet]);

    const toggleUser = React.useCallback(
        (username: string) => {
            const lower = username.toLowerCase();
            if (selectedSet.has(lower)) {
                const nextUsers = sharedWith.filter(u => u.toLowerCase() !== lower);
                onChangeSharedWith(nextUsers);
                if (nextUsers.length === 0) {
                    onChangeAllowReshare?.(false);
                    onChangeAllowDelete?.(false);
                }
            } else {
                onChangeSharedWith([...sharedWith, username]);
            }
        },
        [onChangeAllowDelete, onChangeAllowReshare, onChangeSharedWith, selectedSet, sharedWith]
    );

    return (
        <Stack spacing={compact ? SPACE.sm : SPACE_ROLE.fieldGap}>
            {isOwner && (
                <Stack spacing={SPACE.xs}>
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
                            if (next === "private") {
                                onChangeSharedWith([]);
                                onChangeAllowReshare?.(false);
                                onChangeAllowDelete?.(false);
                                setQuery("");
                            }
                        }}
                    />
                    {effectiveScope === "colleagues" && (
                        <Typography variant="caption" color="text.secondary">
                            Only selected colleagues can access this file.
                        </Typography>
                    )}
                </Stack>
            )}

            {effectiveScope === "colleagues" && (
                <Stack spacing={SPACE.sm}>
                    <Stack direction="row" alignItems="center" justifyContent="space-between">
                        <Typography variant="subtitle2">Colleagues</Typography>
                        <Typography variant="caption" color="text.secondary">
                            {sharedWith.length} selected
                        </Typography>
                    </Stack>

                    {sharedWith.length > 0 && (
                        <Stack direction="row" spacing={SPACE.xs} flexWrap="wrap" useFlexGap>
                            {sharedWith.map(username => {
                                const displayName =
                                    userNameByKey.get(username.toLowerCase()) || formatUserFullName(username);
                                return (
                                    <Chip
                                        key={username}
                                        label={displayName}
                                        onRemove={() => toggleUser(username)}
                                    />
                                );
                            })}
                        </Stack>
                    )}

                    <SearchField
                        size="sm"
                        value={query}
                        onChange={setQuery}
                        placeholder="Search colleagues by name..."
                        label="Search colleagues"
                        loading={loadingUsers}
                    />

                    <ShareColleagueList
                        users={filteredUsers}
                        selectedSet={selectedSet}
                        loading={loadingUsers}
                        compact={compact}
                        onToggleUser={toggleUser}
                    />

                    {isOwner && (onChangeAllowReshare || onChangeAllowDelete) && (
                        <Stack spacing={SPACE.none}>
                            {onChangeAllowReshare && (
                                <Checkbox
                                    label="Allow recipients to re-share"
                                    checked={allowReshare}
                                    onChange={onChangeAllowReshare}
                                />
                            )}
                            {onChangeAllowDelete && (
                                <Checkbox
                                    label="Allow recipients to delete"
                                    checked={allowDelete}
                                    onChange={onChangeAllowDelete}
                                />
                            )}
                        </Stack>
                    )}

                    <Stack direction="row" spacing={SPACE.xs} alignItems="center">
                        <ShieldCheck size={14} aria-hidden />
                        <Typography variant="caption" color="text.secondary">
                            Access is limited to authorised project users.
                        </Typography>
                    </Stack>
                </Stack>
            )}
        </Stack>
    );
}
