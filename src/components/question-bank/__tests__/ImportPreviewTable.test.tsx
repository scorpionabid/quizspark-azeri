import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { ImportPreviewTable } from '../ImportPreviewTable';
import { TooltipProvider } from '@/components/ui/tooltip';
import '@testing-library/jest-dom';

const mockQuestions = [
  {
    id: '1',
    question_text: 'Sual 1',
    question_type: 'multiple_choice',
    options: ['Var 1', 'Var 2'],
    correct_answer: 'Var 1',
    difficulty: 'orta' as const,
  }
];

describe('ImportPreviewTable', () => {
  it('should render questions correctly', () => {
    render(
      <TooltipProvider>
        <ImportPreviewTable questions={mockQuestions} onChange={() => {}} />
      </TooltipProvider>
    );
    expect(screen.getByTestId('question-text-0')).toHaveTextContent('Sual 1');
    expect(screen.getByText('Var 1')).toBeInTheDocument();
  });

  it('should enter edit mode when pencil is clicked', () => {
    render(
      <TooltipProvider>
        <ImportPreviewTable questions={mockQuestions} onChange={() => {}} />
      </TooltipProvider>
    );
    
    const editBtn = screen.getAllByRole('button').find(b => 
      b.innerHTML.includes('lucide-pencil') || b.getAttribute('data-state') === 'closed'
    );
    if (editBtn) fireEvent.click(editBtn);
    
    expect(screen.getByPlaceholderText('Sual mətni')).toBeInTheDocument();
  });

  it('should show warning icon when question is invalid', () => {
    const invalidQuestions = [{ ...mockQuestions[0], correct_answer: '' }];
    render(
      <TooltipProvider>
        <ImportPreviewTable questions={invalidQuestions} onChange={() => {}} />
      </TooltipProvider>
    );
    
    expect(screen.getByTestId('warning-icon-0')).toBeInTheDocument();
    expect(screen.getByTestId('error-reasons-0')).toHaveTextContent('Düzgün cavab göstərilməyib');
  });

  it('should filter to only erroneous questions and show specific reasons', async () => {
    const mixedQuestions = [
      mockQuestions[0],
      {
        question_text: 'Səhv uyğunlaşdırma sualı',
        question_type: 'matching',
        options: null,
        matching_pairs: { A: '1' },
        correct_answer: '',
        difficulty: 'orta' as const,
      },
    ];
    render(
      <TooltipProvider>
        <ImportPreviewTable questions={mixedQuestions} onChange={() => {}} />
      </TooltipProvider>
    );

    expect(screen.getByTestId('question-text-0')).toBeInTheDocument();
    expect(screen.getByTestId('question-text-1')).toBeInTheDocument();

    const invalidFilterBtn = screen.getByTestId('filter-invalid-btn');
    expect(invalidFilterBtn).toHaveTextContent('1 xətalı');
    fireEvent.click(invalidFilterBtn);

    await waitFor(() => {
      expect(screen.queryByTestId('question-text-0')).not.toBeInTheDocument();
    });
    expect(screen.getByTestId('question-text-1')).toBeInTheDocument();
    expect(screen.getByTestId('error-reasons-1')).toHaveTextContent(
      'Uyğunlaşdırma üçün ən azı 2 cütlük',
    );
  });
});
