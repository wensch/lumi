import { useCallback, useState } from 'react';
import { Alert, StyleSheet, Text } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Button, Card, Screen, ScreenHeader, Skeleton } from '@/components';
import { safetyApi, type OpenReport } from '@/features/safety';
import { useTheme, type Theme } from '@/theme';
import { useTranslation } from '@/i18n';
import { goBackOrHome } from '@/lib/navigation';

/** Denúncias dos círculos, para quem modera. O servidor recusa qualquer outra pessoa. */
export default function DenunciasScreen() {
  const theme = useTheme();
  const styles = getStyles(theme);
  const { t, language } = useTranslation();
  const [reports, setReports] = useState<OpenReport[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const result = await safetyApi.openReports();
    setFailed(!result);
    if (result) setReports(result);
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const resolve = async (report: OpenReport, deleteRequest: boolean) => {
    setBusy(true);
    const ok = await safetyApi.resolveReport(report.id, deleteRequest);
    if (!ok) Alert.alert(t('safety.actionError'));
    await load();
    setBusy(false);
  };

  const confirmDelete = (report: OpenReport) =>
    Alert.alert(t('reports.deleteTitle'), t('reports.deleteBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('reports.delete'),
        style: 'destructive',
        onPress: () => void resolve(report, true),
      },
    ]);

  return (
    <Screen>
      <ScreenHeader title={t('reports.title')} onBackPress={goBackOrHome} />

      {failed ? (
        <Card style={styles.card}>
          <Text style={theme.typography.body}>{t('reports.loadError')}</Text>
          <Button label={t('common.retry')} variant="ghost" onPress={() => void load()} />
        </Card>
      ) : reports === null ? (
        <Skeleton height={160} radius={theme.radius.lg} />
      ) : reports.length === 0 ? (
        <Text style={theme.typography.body}>{t('reports.empty')}</Text>
      ) : (
        reports.map((report) => (
          <Card key={report.id} style={styles.card}>
            <Text style={theme.typography.bodyStrong}>
              {t(report.kind === 'person' ? 'reports.person' : 'reports.request', {
                name: report.reported_name ?? t('reports.unknownPerson'),
              })}
            </Text>
            <Text style={[theme.typography.caption, styles.muted]}>
              {new Date(report.created_at).toLocaleDateString(
                language === 'en' ? 'en-US' : 'pt-BR',
              )}
              {report.circle_name ? ` · ${report.circle_name}` : ''}
            </Text>
            {report.kind === 'request' ? (
              <Text style={theme.typography.body} selectable>
                {report.request_body ?? t('reports.requestGone')}
              </Text>
            ) : null}
            {report.request_body ? (
              <Button
                label={t('reports.delete')}
                variant="secondary"
                disabled={busy}
                onPress={() => confirmDelete(report)}
              />
            ) : null}
            <Button
              label={t('reports.markSeen')}
              variant="ghost"
              disabled={busy}
              onPress={() => void resolve(report, false)}
            />
          </Card>
        ))
      )}
    </Screen>
  );
}

const getStyles = (theme: Theme) =>
  StyleSheet.create({
    card: { gap: theme.spacing.sm },
    muted: { color: theme.colors.muted },
  });
