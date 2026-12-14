import { useEffect, useMemo, useRef, useState } from "react";
import { Navigate, Link, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import {
    ArrowLeft,
    BookOpen,
    Loader2,
    MessageSquare,
    Search,
    ShieldCheck,
    Headset,
} from "lucide-react";

import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import {
    Conversation,
    useDirectMessages,
    useMarkAsRead,
    useSendMessage,
    useSupportAdminId,
    useUserConversations,
} from "@/hooks/useChat";
import { ChatBubble } from "@/components/chat/ChatBubble";
import { ChatInput } from "@/components/chat/ChatInput";
import { ConversationList } from "@/components/chat/ConversationList";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { formatDistanceToNow } from "date-fns";
import { az } from "date-fns/locale";

interface CreatorInfo {
    user_id: string;
    full_name: string;
    avatar_url: string | null;
    specialty: string | null;
}

export default function SupportChatPage() {
    const { user, role } = useAuth();
    const [searchParams, setSearchParams] = useSearchParams();
    const toParam = searchParams.get("to") || undefined;
    const quizParam = searchParams.get("quiz") || undefined;

    const { data: supportAdminId } = useSupportAdminId();
    const { data: conversations = [], isLoading: convsLoading } = useUserConversations();
    const { mutateAsync: sendMessage, isPending: isSending } = useSendMessage();
    const { mutate: markAsRead } = useMarkAsRead();

    const [selectedUserId, setSelectedUserId] = useState<string | undefined>(() =>
        toParam && toParam !== user?.id ? toParam : undefined
    );
    const [mobileShowThread, setMobileShowThread] = useState<boolean>(() =>
        Boolean(toParam && toParam !== user?.id)
    );
    const [searchQuery, setSearchQuery] = useState("");
    const scrollRef = useRef<HTMLDivElement>(null);

    // Sync URL ?to= param when navigating from QuizCard / notifications
    useEffect(() => {
        if (toParam && toParam !== user?.id) {
            setSelectedUserId(toParam);
            setMobileShowThread(true);
        } else if (toParam && toParam === user?.id) {
            setSelectedUserId(undefined);
            setMobileShowThread(false);
        }
    }, [toParam, user?.id]);

    // Auto-select first conversation or Admin Dəstək on desktop when nothing is selected
    useEffect(() => {
        if (convsLoading || selectedUserId || (toParam && toParam !== user?.id)) return;
        if (conversations.length > 0) {
            setSelectedUserId(conversations[0].user_id);
        } else if (supportAdminId) {
            setSelectedUserId(supportAdminId);
        }
    }, [convsLoading, conversations, supportAdminId, selectedUserId, toParam, user?.id]);

    const isSelectedInConvs = useMemo(
        () => Boolean(selectedUserId && conversations.some((c) => c.user_id === selectedUserId)),
        [conversations, selectedUserId]
    );

    // Fetch target user display info via get_quiz_creators RPC if not in conversations yet
    const { data: targetCreator } = useQuery({
        queryKey: ["chat-target-creator", selectedUserId],
        queryFn: async () => {
            if (!selectedUserId) return null;
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const { data, error } = await (supabase.rpc as any)("get_quiz_creators", {
                p_user_ids: [selectedUserId],
            });
            if (error || !data || data.length === 0) return null;
            return data[0] as CreatorInfo;
        },
        enabled: Boolean(
            selectedUserId &&
            !isSelectedInConvs &&
            selectedUserId !== supportAdminId
        ),
        staleTime: 5 * 60 * 1000,
    });

    const { messages, isLoading: messagesLoading } = useDirectMessages(selectedUserId);

    // Mark incoming unread messages as read when viewing thread
    useEffect(() => {
        if (user && selectedUserId && messages && messages.length > 0) {
            const hasUnread = messages.some(
                (m) => m.sender_id === selectedUserId && m.receiver_id === user.id && !m.is_read
            );
            if (hasUnread) {
                markAsRead(selectedUserId);
            }
        }
    }, [user, selectedUserId, messages, markAsRead]);

    // Auto-scroll to bottom on new messages
    useEffect(() => {
        if (scrollRef.current) {
            scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
        }
    }, [messages]);

    // Resolve active quiz context (from URL ?quiz= when chatting with ?to=, or latest message quiz_id)
    const activeQuizId = useMemo(() => {
        if (quizParam && (!toParam || selectedUserId === toParam)) {
            return quizParam;
        }
        if (messages && messages.length > 0) {
            for (let i = messages.length - 1; i >= 0; i--) {
                if (messages[i].quiz_id) return messages[i].quiz_id || undefined;
            }
        }
        const conv = conversations.find((c) => c.user_id === selectedUserId);
        return conv?.last_quiz_id || undefined;
    }, [quizParam, toParam, selectedUserId, messages, conversations]);

    const { data: activeQuiz } = useQuery({
        queryKey: ["chat-quiz-context", activeQuizId],
        queryFn: async () => {
            if (!activeQuizId) return null;
            const { data, error } = await supabase
                .from("quizzes")
                .select("id, title")
                .eq("id", activeQuizId)
                .maybeSingle();
            if (error) return null;
            return data as { id: string; title: string } | null;
        },
        enabled: Boolean(activeQuizId),
        staleTime: 5 * 60 * 1000,
    });

    const adminConv = useMemo(
        () => (supportAdminId ? conversations.find((c) => c.user_id === supportAdminId) : undefined),
        [conversations, supportAdminId]
    );

    const directConversations = useMemo(() => {
        const list = conversations.filter((c) => c.user_id !== supportAdminId);
        if (toParam && toParam !== supportAdminId && !list.some((c) => c.user_id === toParam) && targetCreator) {
            const synthetic: Conversation = {
                user_id: toParam,
                full_name: targetCreator.full_name,
                avatar_url: targetCreator.avatar_url,
                role: "teacher",
                last_message: "Yeni söhbət",
                last_message_at: new Date().toISOString(),
                unread_count: 0,
                last_quiz_id: quizParam || null,
            };
            return [synthetic, ...list];
        }
        return list;
    }, [conversations, supportAdminId, toParam, targetCreator, quizParam]);

    const filteredConversations = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        if (!q) return directConversations;
        return directConversations.filter((c) =>
            (c.full_name || "İstifadəçi").toLowerCase().includes(q)
        );
    }, [directConversations, searchQuery]);

    // Admins have their own multi-conversation dashboard at /admin/chat
    if (role === "admin") {
        const adminTarget = toParam
            ? `/admin/chat?to=${encodeURIComponent(toParam)}`
            : "/admin/chat";
        return <Navigate to={adminTarget} replace />;
    }

    const handleSelectConversation = (userId: string) => {
        setSelectedUserId(userId);
        setMobileShowThread(true);
        if (toParam && userId !== toParam) {
            setSearchParams({}, { replace: true });
        }
    };

    const handleBackToList = () => {
        setMobileShowThread(false);
        if (toParam || quizParam) {
            setSearchParams({}, { replace: true });
        }
    };

    const handleSend = async (content: string) => {
        if (!selectedUserId) return;
        await sendMessage({
            content,
            receiverId: selectedUserId,
            quizId: quizParam && selectedUserId === toParam ? quizParam : undefined,
        });
    };

    const isAdminThread = Boolean(supportAdminId && selectedUserId === supportAdminId);
    const selectedConv = conversations.find((c) => c.user_id === selectedUserId);
    const activeHeaderName = isAdminThread
        ? "Admin Dəstək"
        : selectedConv?.full_name || targetCreator?.full_name || "İstifadəçi";
    const activeHeaderAvatar = isAdminThread
        ? null
        : selectedConv?.avatar_url || targetCreator?.avatar_url || null;
    const activeHeaderRole = isAdminThread
        ? "admin"
        : selectedConv?.role || (targetCreator ? "teacher" : undefined);

    if (convsLoading) {
        return (
            <div className="h-[60vh] flex items-center justify-center">
                <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
        );
    }

    return (
        <div className="container mx-auto py-4 md:py-6 px-3 md:px-4 max-w-6xl h-[calc(100vh-96px)] flex flex-col">
            <motion.div
                initial={{ opacity: 0, y: -12 }}
                animate={{ opacity: 1, y: 0 }}
                className="mb-4 flex items-center justify-between shrink-0"
            >
                <div className="flex items-center gap-3">
                    <div className="h-10 w-10 rounded-xl bg-primary/10 flex items-center justify-center text-primary">
                        <MessageSquare className="h-5 w-5" />
                    </div>
                    <div>
                        <h1 className="text-xl md:text-2xl font-bold tracking-tight">Mesajlar</h1>
                        <p className="text-xs md:text-sm text-muted-foreground font-medium">
                            Müəllimlər, tələbələr və admin dəstək ilə birbaşa yazışın
                        </p>
                    </div>
                </div>

                <div className="hidden md:flex items-center gap-2 bg-success/10 text-success text-[10px] px-3 py-1 rounded-full border border-success/20 font-bold uppercase tracking-wider">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Təhlükəsiz Yazışma
                </div>
            </motion.div>

            <div className="flex-1 flex gap-4 md:gap-6 min-h-0">
                {/* Left Panel: Conversations List */}
                <Card
                    className={cn(
                        "w-full md:w-80 lg:w-88 flex-col bg-card/60 backdrop-blur-sm border-border/50 rounded-3xl overflow-hidden shadow-xl min-h-0 shrink-0",
                        mobileShowThread ? "hidden md:flex" : "flex"
                    )}
                >
                    <div className="p-4 border-b border-border/50 bg-muted/20 space-y-3">
                        <div className="relative">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                            <input
                                type="text"
                                placeholder="Söhbətlərdə axtar..."
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                className="w-full pl-9 pr-4 py-2 bg-background/60 border border-border/50 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 transition-all"
                            />
                        </div>

                        {/* Pinned Admin Support Entry */}
                        {supportAdminId && (
                            <button
                                type="button"
                                onClick={() => handleSelectConversation(supportAdminId)}
                                className={cn(
                                    "w-full text-left p-3 rounded-2xl border transition-all flex items-center gap-3",
                                    isAdminThread
                                        ? "bg-primary/10 border-primary/40 shadow-sm"
                                        : "bg-background/60 border-border/50 hover:bg-muted/50"
                                )}
                            >
                                <div className="h-11 w-11 rounded-full bg-primary/15 text-primary flex items-center justify-center shrink-0">
                                    <Headset className="h-5 w-5" />
                                </div>
                                <div className="flex-1 min-w-0">
                                    <div className="flex items-center justify-between gap-1.5">
                                        <span className="font-bold text-sm truncate">Admin Dəstək</span>
                                        <Badge
                                            variant="outline"
                                            className="text-[10px] px-1.5 py-0 h-4 bg-destructive/10 text-destructive border-destructive/20 shrink-0"
                                        >
                                            Dəstək
                                        </Badge>
                                    </div>
                                    <div className="flex items-center justify-between gap-2 mt-0.5">
                                        <p className="text-xs text-muted-foreground truncate">
                                            {adminConv?.last_message || "Suallarınızı adminə ünvanlayın"}
                                        </p>
                                        {adminConv?.last_message_at && (
                                            <span className="text-[10px] text-muted-foreground shrink-0">
                                                {formatDistanceToNow(new Date(adminConv.last_message_at), {
                                                    addSuffix: false,
                                                    locale: az,
                                                })}
                                            </span>
                                        )}
                                    </div>
                                </div>
                                {Boolean(adminConv?.unread_count && adminConv.unread_count > 0) && (
                                    <div className="h-5 min-w-5 px-1.5 rounded-full bg-primary flex items-center justify-center shrink-0">
                                        <span className="text-[10px] text-primary-foreground font-bold">
                                            {adminConv?.unread_count}
                                        </span>
                                    </div>
                                )}
                            </button>
                        )}
                    </div>

                    <div className="flex-1 min-h-0 overflow-hidden">
                        <ConversationList
                            conversations={filteredConversations}
                            selectedUserId={selectedUserId}
                            onSelect={handleSelectConversation}
                        />
                    </div>
                </Card>

                {/* Right Panel: Active Chat Thread */}
                <div
                    className={cn(
                        "flex-1 flex-col bg-card/60 backdrop-blur-sm border border-border/50 rounded-3xl overflow-hidden shadow-xl min-h-0",
                        mobileShowThread ? "flex" : "hidden md:flex"
                    )}
                >
                    {selectedUserId ? (
                        <>
                            {/* Chat Header */}
                            <div className="p-3.5 md:p-4 border-b border-border/50 flex items-center justify-between gap-3 bg-muted/15 shrink-0">
                                <div className="flex items-center gap-3 min-w-0">
                                    <Button
                                        variant="ghost"
                                        size="icon"
                                        onClick={handleBackToList}
                                        className="md:hidden h-9 w-9 rounded-xl shrink-0"
                                        aria-label="Geri"
                                    >
                                        <ArrowLeft className="h-5 w-5" />
                                    </Button>

                                    {isAdminThread ? (
                                        <div className="h-10 w-10 rounded-full bg-primary/15 text-primary flex items-center justify-center shrink-0">
                                            <Headset className="h-5 w-5" />
                                        </div>
                                    ) : (
                                        <Avatar className="h-10 w-10 border border-border/50 shrink-0">
                                            <AvatarImage src={activeHeaderAvatar || ""} />
                                            <AvatarFallback className="bg-primary/10 text-primary uppercase text-xs font-bold">
                                                {activeHeaderName.slice(0, 2)}
                                            </AvatarFallback>
                                        </Avatar>
                                    )}

                                    <div className="min-w-0">
                                        <div className="flex items-center gap-2">
                                            <h2 className="font-bold text-sm md:text-base truncate">
                                                {activeHeaderName}
                                            </h2>
                                            {activeHeaderRole && (
                                                <Badge
                                                    variant="outline"
                                                    className={cn(
                                                        "text-[10px] px-1.5 py-0 h-4 shrink-0",
                                                        activeHeaderRole === "admin" &&
                                                            "bg-destructive/10 text-destructive border-destructive/20",
                                                        activeHeaderRole === "teacher" &&
                                                            "bg-secondary/15 text-secondary border-secondary/30",
                                                        activeHeaderRole === "student" &&
                                                            "bg-primary/10 text-primary border-primary/20"
                                                    )}
                                                >
                                                    {activeHeaderRole === "admin"
                                                        ? "Admin"
                                                        : activeHeaderRole === "teacher"
                                                            ? "Müəllim"
                                                            : "Tələbə"}
                                                </Badge>
                                            )}
                                        </div>
                                        {targetCreator?.specialty && !isAdminThread && (
                                            <p className="text-xs text-muted-foreground truncate">
                                                {targetCreator.specialty}
                                            </p>
                                        )}
                                    </div>
                                </div>

                                {activeQuiz && (
                                    <Link
                                        to={`/quiz/${activeQuiz.id}`}
                                        className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-primary/10 text-primary hover:bg-primary/15 transition-colors text-xs font-medium max-w-[220px]"
                                        title={activeQuiz.title}
                                    >
                                        <BookOpen className="h-3.5 w-3.5 shrink-0" />
                                        <span className="truncate">{activeQuiz.title}</span>
                                    </Link>
                                )}
                            </div>

                            {/* Mobile Quiz Context Banner */}
                            {activeQuiz && (
                                <div className="sm:hidden px-4 py-2 border-b border-border/40 bg-primary/5 flex items-center justify-between gap-2">
                                    <Link
                                        to={`/quiz/${activeQuiz.id}`}
                                        className="inline-flex items-center gap-1.5 text-xs font-medium text-primary truncate"
                                    >
                                        <BookOpen className="h-3.5 w-3.5 shrink-0" />
                                        <span className="truncate">Quiz: {activeQuiz.title}</span>
                                    </Link>
                                </div>
                            )}

                            {/* Messages List */}
                            <div
                                ref={scrollRef}
                                className="flex-1 overflow-y-auto p-4 md:p-6 scroll-smooth min-h-0"
                            >
                                {messagesLoading ? (
                                    <div className="h-full flex items-center justify-center">
                                        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground opacity-40" />
                                    </div>
                                ) : messages && messages.length > 0 ? (
                                    messages.map((m) => (
                                        <ChatBubble
                                            key={m.id}
                                            content={m.content}
                                            isOwn={m.sender_id === user?.id}
                                            timestamp={m.created_at}
                                            isRead={m.is_read}
                                        />
                                    ))
                                ) : (
                                    <div className="h-full flex flex-col items-center justify-center text-center p-8 space-y-4">
                                        <div className="h-16 w-16 rounded-3xl bg-muted/30 flex items-center justify-center">
                                            <MessageSquare className="h-8 w-8 text-muted-foreground opacity-30" />
                                        </div>
                                        <div className="max-w-xs space-y-2">
                                            <p className="font-bold text-foreground">Söhbətə başlayın</p>
                                            <p className="text-sm text-muted-foreground leading-relaxed">
                                                {isAdminThread
                                                    ? "Hər hansı bir probleminiz və ya sualınız var? Bizə yazın, qısa müddətdə cavablandıracağıq."
                                                    : "İlk mesajınızı yazaraq söhbəti başladın."}
                                            </p>
                                        </div>
                                    </div>
                                )}
                            </div>

                            <ChatInput onSend={handleSend} isSending={isSending} />
                        </>
                    ) : (
                        <div className="flex-1 flex flex-col items-center justify-center text-center p-8 space-y-4">
                            <div className="h-16 w-16 rounded-3xl bg-muted/30 flex items-center justify-center">
                                <MessageSquare className="h-8 w-8 text-muted-foreground opacity-30" />
                            </div>
                            <div className="max-w-xs space-y-2">
                                <p className="font-bold text-foreground">Söhbət seçilməyib</p>
                                <p className="text-sm text-muted-foreground leading-relaxed">
                                    Yazışmaya başlamaq üçün sol tərəfdən bir söhbət və ya Admin Dəstək seçin.
                                </p>
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
