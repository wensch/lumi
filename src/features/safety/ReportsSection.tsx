import { useCallback, useState } from 'react';
import { router, useFocusEffect } from 'expo-router';
import { Button, Section } from '@/components';
import { useTranslation } from '@/i18n';
import { safetyApi } from './api';

/** Seção das Configurações: só aparece para quem modera as denúncias. */
export function ReportsSection() {
  const { t } = useTranslation();
  const [openCount, setOpenCount] = useState<number | null>(null);

  useFocusEffect(
    useCallback(() => {
      void safetyApi.moderation().then((result) => {
        if (result) setOpenCount(result.is_moderator ? result.open_count : null);
      });
    }, []),
  );

  if (openCount === null) return null;
  return (
    <Section label={t('reports.title')}>
      <Button
        variant="secondary"
        label={openCount === 0 ? t('reports.openNone') : t('reports.open', { count: openCount })}
        onPress={() => router.push('/denuncias')}
      />
    </Section>
  );
}
