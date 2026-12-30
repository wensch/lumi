import { useBook, useBooks, usePassage } from '@youversion/platform-react-hooks';
import { DEFAULT_BIBLE_VERSION_ID } from './constants';

export function useBibleBooks() {
  const { books, loading, error, refetch } = useBooks(DEFAULT_BIBLE_VERSION_ID);
  return { books: books?.data ?? [], loading, error, refetch };
}

export function useBibleBook(bookId: string | null) {
  const { book, loading, error, refetch } = useBook(DEFAULT_BIBLE_VERSION_ID, bookId ?? '', {
    enabled: !!bookId,
  });
  return { book, loading, error, refetch };
}

export function useBibleChapterText(bookId: string | null, chapter: number | null) {
  const usfm = bookId && chapter ? `${bookId}.${chapter}` : '';
  const { passage, loading, error, refetch } = usePassage({
    versionId: DEFAULT_BIBLE_VERSION_ID,
    usfm,
    // HTML bruto (sem jsdom): traz os marcadores de versículo usados por parseVerses.
    format: 'html',
    transform: false,
    options: { enabled: !!usfm },
  });
  return { passage, loading, error, refetch };
}
