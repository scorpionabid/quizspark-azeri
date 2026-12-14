import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { formatDistanceToNow } from "date-fns";
import { az } from "date-fns/locale";
import { cn } from "@/lib/utils";
import { Conversation } from "@/hooks/useChat";

interface ConversationListProps {
    conversations: Conversation[];
    selectedUserId?: string;
    onSelect: (userId: string) => void;
}

const ROLE_BADGE_CONFIG: Record<string, { label: string; className: string }> = {
    admin: {
        label: "Admin",
        className: "bg-destructive/10 text-destructive border-destructive/20",
    },
    teacher: {
        label: "Müəllim",
        className: "bg-secondary/15 text-secondary border-secondary/30",
    },
    student: {
        label: "Tələbə",
        className: "bg-primary/10 text-primary border-primary/20",
    },
};

export function ConversationList({ conversations, selectedUserId, onSelect }: ConversationListProps) {
    return (
        <div className="flex flex-col h-full divide-y divide-border/50 overflow-y-auto">
            {conversations.length > 0 ? (
                conversations.map((conv) => {
                    const roleInfo = conv.role ? ROLE_BADGE_CONFIG[conv.role] : undefined;

                    return (
                        <div
                            key={conv.user_id}
                            onClick={() => onSelect(conv.user_id)}
                            className={cn(
                                "p-4 flex items-center gap-3 cursor-pointer transition-all hover:bg-muted/50",
                                selectedUserId === conv.user_id && "bg-primary/5 border-l-4 border-primary"
                            )}
                        >
                            <Avatar className="h-12 w-12 border-2 border-background shadow-sm flex-shrink-0">
                                <AvatarImage src={conv.avatar_url || ""} />
                                <AvatarFallback className="bg-primary/10 text-primary uppercase">
                                    {conv.full_name?.slice(0, 2) || "U"}
                                </AvatarFallback>
                            </Avatar>

                            <div className="flex-1 min-w-0">
                                <div className="flex justify-between items-center gap-1.5 mb-0.5">
                                    <div className="flex items-center gap-1.5 min-w-0">
                                        <h3 className={cn(
                                            "font-semibold text-sm truncate",
                                            conv.unread_count > 0 ? "text-foreground font-bold" : "text-foreground/90"
                                        )}>
                                            {conv.full_name || "İstifadəçi"}
                                        </h3>
                                        {roleInfo && (
                                            <Badge
                                                variant="outline"
                                                className={cn(
                                                    "text-[10px] px-1.5 py-0 h-4 font-medium shrink-0",
                                                    roleInfo.className
                                                )}
                                            >
                                                {roleInfo.label}
                                            </Badge>
                                        )}
                                    </div>
                                    <span className="text-[10px] text-muted-foreground whitespace-nowrap ml-1 shrink-0">
                                        {formatDistanceToNow(new Date(conv.last_message_at), { addSuffix: true, locale: az })}
                                    </span>
                                </div>
                                {conv.email && (
                                    <p className="text-[11px] text-muted-foreground truncate mb-1">
                                        {conv.email}
                                    </p>
                                )}
                                <p className={cn(
                                    "text-xs truncate",
                                    conv.unread_count > 0 ? "font-semibold text-primary" : "text-muted-foreground"
                                )}>
                                    {conv.last_message}
                                </p>
                            </div>

                            {conv.unread_count > 0 && (
                                <div className="h-5 min-w-5 px-1.5 rounded-full bg-primary flex items-center justify-center shrink-0">
                                    <span className="text-[10px] text-primary-foreground font-bold">
                                        {conv.unread_count}
                                    </span>
                                </div>
                            )}
                        </div>
                    );
                })
            ) : (
                <div className="p-8 text-center text-muted-foreground">
                    <p>Heç bir aktiv söhbət yoxdur.</p>
                </div>
            )}
        </div>
    );
}
