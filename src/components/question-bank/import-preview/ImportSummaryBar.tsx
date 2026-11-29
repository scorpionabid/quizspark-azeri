import { Button } from '@/components/ui/button';
import {
  AlertTriangle,
  CheckCircle2,
  BarChart2,
  ChevronDown,
  ChevronUp,
  Loader2,
  Sparkles,
  Trash2,
} from 'lucide-react';

export type ImportStatusFilter = 'all' | 'valid' | 'invalid';

interface ImportSummaryBarProps {
  validCount: number;
  invalidCount: number;
  totalCount: number;
  statusFilter?: ImportStatusFilter;
  onStatusFilterChange?: (filter: ImportStatusFilter) => void;
  showStats: boolean;
  onToggleStats: () => void;
  onBulkEnhance?: () => void;
  isBulkEnhancing?: boolean;
  onCheckDuplicates?: () => void;
  isCheckingDuplicates?: boolean;
  onClearInvalid?: () => void;
}

export function ImportSummaryBar({
  validCount,
  invalidCount,
  totalCount,
  statusFilter = 'all',
  onStatusFilterChange,
  showStats,
  onToggleStats,
  onBulkEnhance,
  isBulkEnhancing,
  onCheckDuplicates,
  isCheckingDuplicates,
  onClearInvalid,
}: ImportSummaryBarProps) {
  return (
    <div className="flex items-center justify-between text-sm flex-wrap gap-2">
      <div className="flex items-center gap-1.5 flex-wrap">
        <button
          type="button"
          onClick={() => onStatusFilterChange?.('all')}
          className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium border transition-colors ${
            statusFilter === 'all'
              ? 'border-primary bg-primary/10 text-primary'
              : 'border-border/60 text-muted-foreground hover:text-foreground'
          }`}
        >
          Hamısı ({totalCount})
        </button>
        <button
          type="button"
          onClick={() => onStatusFilterChange?.(statusFilter === 'valid' ? 'all' : 'valid')}
          className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium border transition-colors ${
            statusFilter === 'valid'
              ? 'border-emerald-500 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
              : 'border-border/60 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/5'
          }`}
        >
          <CheckCircle2 className="h-3.5 w-3.5" />
          {validCount} hazır
        </button>
        {invalidCount > 0 && (
          <button
            type="button"
            data-testid="filter-invalid-btn"
            onClick={() => onStatusFilterChange?.(statusFilter === 'invalid' ? 'all' : 'invalid')}
            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold border transition-colors ${
              statusFilter === 'invalid'
                ? 'border-rose-500 bg-rose-500/15 text-rose-600 dark:text-rose-400 ring-1 ring-rose-500/30'
                : 'border-rose-500/30 bg-rose-500/5 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10'
            }`}
          >
            <AlertTriangle className="h-3.5 w-3.5" />
            {invalidCount} xətalı
          </button>
        )}
      </div>
      <div className="flex items-center gap-2">
        {invalidCount > 0 && onClearInvalid && (
          <Button
            variant="outline"
            size="sm"
            onClick={onClearInvalid}
            className="h-7 px-2 text-[10px] gap-1.5 bg-rose-500/5 text-rose-600 border-rose-500/20 hover:bg-rose-500/10 transition-all font-bold"
          >
            <Trash2 className="h-3 w-3" />
            Xətalıları sil
          </Button>
        )}
        {onBulkEnhance && (
          <Button
            variant="outline"
            size="sm"
            onClick={onBulkEnhance}
            disabled={isBulkEnhancing || totalCount === 0}
            className="h-7 px-2 text-[10px] gap-1.5 bg-amber-500/5 text-amber-600 border-amber-500/20 hover:bg-amber-500/10 transition-all font-bold"
          >
            {isBulkEnhancing ? <Loader2 className="h-3 w-3 animate-spin" /> : <Sparkles className="h-3 w-3" />}
            Toplu Təkmilləşdir
          </Button>
        )}
        {onCheckDuplicates && (
          <Button
            variant="outline"
            size="sm"
            onClick={onCheckDuplicates}
            disabled={isCheckingDuplicates || totalCount === 0}
            className="h-7 px-2 text-[10px] gap-1.5 bg-rose-500/5 text-rose-600 border-rose-500/20 hover:bg-rose-500/10 transition-all font-bold"
          >
            {isCheckingDuplicates ? <Loader2 className="h-3 w-3 animate-spin" /> : <AlertTriangle className="h-3 w-3" />}
            Dublikatları Yoxla
          </Button>
        )}
        <span className="text-muted-foreground">{totalCount} sual</span>
        <Button
          variant="ghost"
          size="sm"
          className="h-6 px-2 text-xs gap-1 text-muted-foreground"
          onClick={onToggleStats}
        >
          <BarChart2 className="h-3.5 w-3.5" />
          Statistika
          {showStats ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
        </Button>
      </div>
    </div>
  );
}
