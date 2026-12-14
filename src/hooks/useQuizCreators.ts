import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

export interface QuizCreator {
  user_id: string;
  full_name: string;
  avatar_url: string | null;
  specialty: string | null;
}

export function useQuizCreators(creatorIds: string[]) {
  const uniqueIds = useMemo(
    () => Array.from(new Set(creatorIds.filter(Boolean))).sort(),
    [creatorIds]
  );

  return useQuery<Record<string, QuizCreator>>({
    queryKey: ['quiz-creators', uniqueIds],
    queryFn: async () => {
      if (uniqueIds.length === 0) return {};

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await supabase.rpc('get_quiz_creators' as any, {
        p_user_ids: uniqueIds,
      });

      if (error) throw error;

      const map: Record<string, QuizCreator> = {};
      if (Array.isArray(data)) {
        for (const creator of data as QuizCreator[]) {
          if (creator?.user_id) {
            map[creator.user_id] = creator;
          }
        }
      }
      return map;
    },
    enabled: uniqueIds.length > 0,
    staleTime: 5 * 60 * 1000,
  });
}
