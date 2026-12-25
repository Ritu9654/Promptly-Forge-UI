import { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { api } from "@/lib/api";
import { ProjectMember, ProjectRole } from "@/lib/types";
import { useToast } from "@/hooks/use-toast";

interface ShareDialogProps {
    projectId: string;
    isOwner?: boolean;
    trigger?: React.ReactNode;
    open?: boolean;
    onOpenChange?: (open: boolean) => void;
}

const ROLE_LABELS: Record<ProjectRole, string> = {
    OWNER: "Owner",
    EDITOR: "Can edit",
    VIEWER: "Can view",
};

export function ShareDialog({ projectId, isOwner = false, trigger, open, onOpenChange }: ShareDialogProps) {
    const { toast } = useToast();
    const [members, setMembers] = useState<ProjectMember[]>([]);
    const [inviteEmail, setInviteEmail] = useState("");
    const [inviteRole, setInviteRole] = useState<ProjectRole>("EDITOR");
    const [loading, setLoading] = useState(false);
    const [updatingUserId, setUpdatingUserId] = useState<number | null>(null);
    const [internalOpen, setInternalOpen] = useState(false);

    // Use controlled open state if provided, otherwise use internal state
    const isOpen = open !== undefined ? open : internalOpen;
    const handleOpenChange = (newOpen: boolean) => {
        if (onOpenChange) {
            onOpenChange(newOpen);
        } else {
            setInternalOpen(newOpen);
        }
    };

    useEffect(() => {
        if (isOpen) {
            loadMembers();
        }
    }, [isOpen, projectId]);

    const loadMembers = async () => {
        try {
            const data = await api.getProjectMembers(projectId);
            setMembers(data);
        } catch (error) {
            console.error("Failed to load members", error);
            toast({
                title: "Failed to load members",
                description: error instanceof Error ? error.message : "Could not load project members.",
                variant: "destructive",
            });
        }
    };

    const handleInvite = async () => {
        if (!isOwner || !inviteEmail.trim()) return;
        setLoading(true);
        try {
            await api.inviteMember(projectId, inviteEmail.trim(), inviteRole);
            toast({ title: "Invite sent", description: `Invited ${inviteEmail.trim()} to the project.` });
            setInviteEmail("");
            await loadMembers();
        } catch (error) {
            console.error(error);
            toast({
                title: "Failed to invite",
                description: error instanceof Error ? error.message : "Could not send invitation.",
                variant: "destructive",
            });
        } finally {
            setLoading(false);
        }
    };

    const handleRoleChange = async (userId: number, newRole: ProjectRole) => {
        if (!isOwner) return;
        setUpdatingUserId(userId);
        try {
            await api.updateMemberRole(projectId, userId, newRole);
            setMembers((prev) => prev.map((m) => (m.userId === userId ? { ...m, role: newRole } : m)));
            toast({ title: "Role updated", description: `Updated permission to ${ROLE_LABELS[newRole]}.` });
        } catch (error) {
            toast({
                title: "Error",
                description: error instanceof Error ? error.message : "Failed to update role.",
                variant: "destructive",
            });
        } finally {
            setUpdatingUserId(null);
        }
    };

    const handleRemoveMember = async (userId: number) => {
        if (!isOwner) return;
        setUpdatingUserId(userId);
        try {
            await api.removeMember(projectId, userId);
            setMembers((prev) => prev.filter((m) => m.userId !== userId));
            toast({ title: "Member removed" });
        } catch (error) {
            toast({
                title: "Error",
                description: error instanceof Error ? error.message : "Failed to remove member.",
                variant: "destructive",
            });
        } finally {
            setUpdatingUserId(null);
        }
    };

    return (
        <Dialog open={isOpen} onOpenChange={handleOpenChange}>
            {trigger && <DialogTrigger asChild>{trigger}</DialogTrigger>}
            <DialogContent className="sm:max-w-md gap-0 p-0 overflow-hidden border-none shadow-2xl">
                <div className="p-6 pb-4">
                    <DialogHeader className="mb-4">
                        <DialogTitle className="text-xl">
                            {isOwner ? "Share project" : "Project members"}
                        </DialogTitle>
                    </DialogHeader>

                    {/* Invite Section — Owner only */}
                    {isOwner ? (
                        <div className="space-y-3 mb-6">
                            <div className="flex gap-2">
                                <Input
                                    placeholder="Email address"
                                    className="flex-1 bg-muted/50 border-input/50"
                                    value={inviteEmail}
                                    onChange={(e) => setInviteEmail(e.target.value)}
                                    onKeyDown={(e) => e.key === "Enter" && handleInvite()}
                                />
                                <Button
                                    onClick={handleInvite}
                                    disabled={!inviteEmail.trim() || loading}
                                    className="px-6"
                                >
                                    Invite
                                </Button>
                            </div>
                            <Select value={inviteRole} onValueChange={(val) => setInviteRole(val as ProjectRole)}>
                                <SelectTrigger className="w-full bg-muted/50 border-input/50">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="VIEWER">Can view</SelectItem>
                                    <SelectItem value="EDITOR">Can edit</SelectItem>
                                    <SelectItem value="OWNER">Owner</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>
                    ) : (
                        <p className="text-xs text-muted-foreground mb-4">
                            Only the project owner can invite members or change permissions.
                        </p>
                    )}

                    {/* Members List */}
                    <div className="space-y-4">
                        <h4 className="text-sm font-medium text-muted-foreground">People with access</h4>

                        <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
                            {members.map((member) => {
                                const displayEmail = member.email || member.username || "";
                                const displayName = member.name || displayEmail || "Member";
                                const initials = displayName.charAt(0).toUpperCase();
                                const canManageThisMember = isOwner && member.role !== "OWNER";

                                return (
                                    <div key={member.userId} className="flex items-center gap-3 p-2 rounded-lg hover:bg-muted/50 transition-colors">
                                        <Avatar className="h-9 w-9">
                                            <AvatarFallback className="text-xs font-medium">
                                                {initials}
                                            </AvatarFallback>
                                        </Avatar>
                                        <div className="flex-1 min-w-0 text-sm">
                                            <div className="font-medium truncate">{displayName}</div>
                                            {displayEmail && (
                                                <div className="text-xs text-muted-foreground truncate">{displayEmail}</div>
                                            )}
                                        </div>

                                        {canManageThisMember ? (
                                            <Select
                                                value={member.role}
                                                disabled={updatingUserId === member.userId}
                                                onValueChange={(val) => {
                                                    if (val === "REMOVE") handleRemoveMember(member.userId);
                                                    else handleRoleChange(member.userId, val as ProjectRole);
                                                }}
                                            >
                                                <SelectTrigger className="h-8 w-[108px] text-xs border border-border/50 bg-background hover:bg-muted focus:ring-1 shadow-none">
                                                    <SelectValue />
                                                </SelectTrigger>
                                                <SelectContent align="end">
                                                    <SelectItem value="EDITOR">Can edit</SelectItem>
                                                    <SelectItem value="VIEWER">Can view</SelectItem>
                                                    <SelectItem value="REMOVE" className="text-destructive focus:text-destructive">
                                                        Remove
                                                    </SelectItem>
                                                </SelectContent>
                                            </Select>
                                        ) : (
                                            <span className="text-xs text-muted-foreground px-2 py-1 rounded bg-muted/50 whitespace-nowrap">
                                                {ROLE_LABELS[member.role] || member.role}
                                            </span>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                </div>
            </DialogContent>
        </Dialog>
    );
}
