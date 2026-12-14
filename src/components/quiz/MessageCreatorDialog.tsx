import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Send, Loader2, BookOpen } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Quiz } from "@/hooks/useQuizzes";
import { QuizCreator } from "@/hooks/useQuizCreators";

interface MessageCreatorDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  quiz: Quiz | null;
  creator?: QuizCreator | null;
}

export function MessageCreatorDialog({
  open,
  onOpenChange,
  quiz,
  creator,
}: MessageCreatorDialogProps) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const [message, setMessage] = useState("");
  const [isSending, setIsSending] = useState(false);

  useEffect(() => {
    if (!open) {
      setMessage("");
      setIsSending(false);
    }
  }, [open]);

  if (!quiz) return null;

  const creatorName = creator?.full_name || "Müəllim";
  const initials =
    creatorName
      .split(" ")
      .filter(Boolean)
      .map((part) => part[0])
      .join("")
      .slice(0, 2)
      .toUpperCase() || "M";

  const handleSend = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = message.trim();
    if (!trimmed || !user || !quiz.creator_id || isSending) return;

    setIsSending(true);
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { error } = await supabase.from("support_messages" as any).insert({
        sender_id: user.id,
        receiver_id: quiz.creator_id,
        content: trimmed,
        quiz_id: quiz.id,
      });

      if (error) throw error;

      queryClient.invalidateQueries({ queryKey: ["user-conversations"] });
      queryClient.invalidateQueries({ queryKey: ["direct-messages"] });

      const targetUrl = `/chat?to=${quiz.creator_id}&quiz=${quiz.id}`;
      onOpenChange(false);

      toast.success("Mesajınız müəllimə göndərildi", {
        action: {
          label: "Söhbəti aç",
          onClick: () => navigate(targetUrl),
        },
      });
    } catch {
      toast.error("Mesaj göndərilərkən xəta baş verdi. Zəhmət olmasa yenidən cəhd edin.");
    } finally {
      setIsSending(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Müəllimə mesaj yaz</DialogTitle>
          <DialogDescription>
            Quizlə bağlı sualınızı birbaşa müəllimə göndərin.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSend} className="space-y-4">
          <div className="flex items-center gap-3 rounded-xl border border-border/60 bg-muted/40 p-3">
            <Avatar className="h-10 w-10 shrink-0">
              {creator?.avatar_url && (
                <AvatarImage src={creator.avatar_url} alt={creatorName} />
              )}
              <AvatarFallback className="bg-primary/15 text-primary font-semibold text-sm">
                {initials}
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-foreground">
                {creatorName}
              </p>
              {creator?.specialty && (
                <p className="truncate text-xs text-muted-foreground">
                  {creator.specialty}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Badge
              variant="secondary"
              className="flex max-w-full items-center gap-1.5 px-2.5 py-1 text-xs font-medium"
            >
              <BookOpen className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{quiz.title}</span>
            </Badge>
          </div>

          <div className="space-y-2">
            <Textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Salam, bu quizlə bağlı sualım var..."
              rows={4}
              maxLength={2000}
              disabled={isSending}
              className="resize-none"
            />
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={isSending}
            >
              Ləğv et
            </Button>
            <Button
              type="submit"
              disabled={!message.trim() || isSending || !user}
              className="gap-2"
            >
              {isSending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
              <span>Göndər</span>
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
