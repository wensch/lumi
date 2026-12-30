import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Button, Card, Skeleton } from '@/components';
import { useTheme, type Theme } from '@/theme';
import { useTranslation } from '@/i18n';
import { useSafety } from './SafetyProvider';

/**
 * Envolve o que põe um menor em contato com outras pessoas. Criança sem liberação vê o aviso para chamar o
 * responsável; menor de 18 anos lê as dicas de segurança antes do primeiro uso.
 */
export function SafetyGate({
  feature,
  children,
}: {
  feature: 'circles' | 'challenges';
  children: ReactNode;
}) {
  const theme = useTheme();
  const styles = getStyles(theme);
  const { t } = useTranslation();
  const { controls, status, refetch, noticePending, acknowledgeNotice } = useSafety();

  if (status === 'loading') return <Skeleton height={160} radius={theme.radius.lg} />;

  if (status === 'error') {
    return (
      <Card style={styles.card}>
        <Text style={theme.typography.body}>{t('safety.loadError')}</Text>
        <Button label={t('common.retry')} variant="ghost" onPress={() => void refetch()} />
      </Card>
    );
  }

  if (!controls[feature]) {
    return (
      <Card style={styles.card}>
        <Ionicons name="lock-closed-outline" size={32} color={theme.colors.ink} />
        <Text style={theme.typography.heading}>{t('safety.lockedTitle')}</Text>
        <Text style={theme.typography.body}>{t(`safety.lockedBody.${feature}`)}</Text>
        <Button
          label={t('safety.openControls')}
          onPress={() => router.push('/controle-dos-pais')}
        />
      </Card>
    );
  }

  if (noticePending) {
    return (
      <Card style={styles.card}>
        <Ionicons name="shield-checkmark-outline" size={32} color={theme.colors.ink} />
        <Text style={theme.typography.heading}>{t('safety.noticeTitle')}</Text>
        {(['people', 'data', 'meet', 'tell'] as const).map((tip) => (
          <View key={tip} style={styles.tip}>
            <Ionicons name="checkmark" size={20} color={theme.colors.ink} />
            <Text style={[theme.typography.body, styles.tipText]}>
              {t(`safety.noticeTips.${tip}`)}
            </Text>
          </View>
        ))}
        <Button label={t('safety.noticeAccept')} onPress={acknowledgeNotice} />
      </Card>
    );
  }

  return <>{children}</>;
}

/** Lembrete curto ao lado do campo em que um menor escreve para outras pessoas. */
export function SafetyReminder() {
  const theme = useTheme();
  const { t } = useTranslation();
  const { isMinor } = useSafety();
  if (!isMinor) return null;
  return <Text style={theme.typography.caption}>{t('safety.reminder')}</Text>;
}

const getStyles = (theme: Theme) =>
  StyleSheet.create({
    card: {
      gap: theme.spacing.sm,
    },
    tip: {
      flexDirection: 'row',
      gap: theme.spacing.sm,
    },
    tipText: {
      flex: 1,
    },
  });
