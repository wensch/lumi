import { useRef, useState } from 'react';
import { Alert, Linking, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import {
  Button,
  Card,
  FadeIn,
  IconBadge,
  ProgressBar,
  Screen,
  ScreenHeader,
  Skeleton,
  UiIcon,
} from '@/components';
import {
  formatPassageReference,
  plansApi,
  usePlan,
  usePlans,
  type PlanDay,
} from '@/features/plans';
import { useTheme, type Theme } from '@/theme';
import { useTranslation } from '@/i18n';
import { goBackOrHome } from '@/lib/navigation';

export default function PlanoScreen() {
  const theme = useTheme();
  const styles = getStyles(theme);
  const { t, language } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { plan, loading, error, refetch } = usePlan(id);
  const { plans, loading: plansLoading } = usePlans();
  const [working, setWorking] = useState(false);
  // Trava síncrona contra toque duplo (o estado `working` só vale no próximo render).
  const busyRef = useRef(false);

  /** Roda a ação no servidor e recarrega; falha mostra um aviso simples. */
  const run = async (action: () => Promise<{ error: string | null }>) => {
    if (busyRef.current) return false;
    busyRef.current = true;
    setWorking(true);
    const result = await action();
    setWorking(false);
    busyRef.current = false;
    if (result.error !== null) {
      Alert.alert(
        result.error.includes('not_available') ? t('events.notAvailable') : t('plans.errorAction'),
      );
      return false;
    }
    await refetch();
    return true;
  };

  const startPlan = async () => {
    if (!plan) return;
    const otherActive = plans.find((item) => item.status === 'active' && item.id !== plan.id);
    const go = () => run(() => plansApi.start(plan.id));
    if (otherActive) {
      Alert.alert(
        t('plans.switchTitle'),
        `${otherActive.title} → ${plan.title}\n${t('plans.switchBody')}`,
        [
          { text: t('common.cancel'), style: 'cancel' },
          { text: t('plans.switchAction'), onPress: () => void go() },
        ],
      );
      return;
    }
    await go();
  };

  const progress = plan && plan.days > 0 ? Math.min(plan.last_day_done / plan.days, 1) : 0;

  return (
    <Screen>
      <ScreenHeader title={t('plans.title')} onBackPress={goBackOrHome} />

      {loading ? (
        <>
          <Skeleton height={110} radius={theme.radius.lg} />
          <Skeleton height={64} radius={theme.radius.md} />
          <Skeleton height={64} radius={theme.radius.md} />
        </>
      ) : error || !plan ? (
        <Card style={styles.centeredCard}>
          <Text style={[theme.typography.body, styles.centeredText]}>{t('plans.errorLoad')}</Text>
          <Button label={t('common.retry')} variant="ghost" onPress={refetch} />
        </Card>
      ) : (
        <>
          <FadeIn>
            <Card style={styles.headerCard}>
              <IconBadge name={plan.icon} fallback="📖" diameter={72} />
              <Text style={[theme.typography.heading, styles.centeredText]}>{plan.title}</Text>
              <Text style={[theme.typography.body, styles.centeredText]}>{plan.description}</Text>
              {plan.status === 'active' || plan.status === 'paused' || plan.status === 'done' ? (
                <View style={styles.progressBlock}>
                  <ProgressBar
                    progress={progress}
                    accessibilityLabel={t('plans.dayProgress', {
                      done: plan.last_day_done,
                      total: plan.days,
                    })}
                  />
                  <Text style={[theme.typography.caption, styles.centeredText]}>
                    {t('plans.dayProgress', { done: plan.last_day_done, total: plan.days })}
                  </Text>
                </View>
              ) : null}
            </Card>
          </FadeIn>

          {plan.status === 'active' ? (
            plan.done_today ? (
              <Text style={[theme.typography.bodyStrong, styles.centeredText]}>
                {t('plans.comeBackTomorrow')}
              </Text>
            ) : (
              <Button
                label={t('plans.continueToday', { day: plan.last_day_done + 1 })}
                onPress={() => router.push('/devocional')}
              />
            )
          ) : plan.status === 'paused' ? (
            <>
              <Button
                label={t('plans.resume')}
                onPress={startPlan}
                disabled={working || plansLoading}
              />
              <Text style={[theme.typography.caption, styles.mutedCentered]}>
                {t('plans.pausedHint')}
              </Text>
            </>
          ) : plan.status === 'done' ? (
            <>
              <Text style={[theme.typography.bodyStrong, styles.centeredText]}>
                {t('plans.doneHint')}
              </Text>
              <Button
                label={t('plans.restart')}
                variant="secondary"
                onPress={startPlan}
                disabled={working || plansLoading}
              />
            </>
          ) : (
            <>
              <Button
                label={t('plans.start')}
                onPress={startPlan}
                disabled={working || plansLoading}
              />
              <Text style={[theme.typography.caption, styles.mutedCentered]}>
                {t('plans.onePerDay')}
              </Text>
            </>
          )}

          <View style={styles.dayList}>
            {plan.items.map((item, index) =>
              // Só os primeiros dias animam (um plano próprio pode ter 366).
              index < 12 ? (
                <FadeIn key={item.day} delay={Math.min(index, 8) * 40} rise={6}>
                  <DayRow item={item} language={language} theme={theme} revealAll={!!plan.custom} />
                </FadeIn>
              ) : (
                <DayRow
                  key={item.day}
                  item={item}
                  language={language}
                  theme={theme}
                  revealAll={!!plan.custom}
                />
              ),
            )}
          </View>

          {plan.external_url ? (
            <Button
              label={t('plans.openYouVersion')}
              variant="secondary"
              onPress={() =>
                Linking.openURL(plan.external_url as string).catch(() =>
                  Alert.alert(t('plans.errorLoad')),
                )
              }
            />
          ) : null}

          {plan.status === 'active' ? (
            <Button
              label={t('plans.pause')}
              variant="tertiary"
              onPress={() => run(() => plansApi.pause(plan.id))}
              disabled={working}
            />
          ) : null}

          {plan.custom ? (
            <Button
              label={t('plans.remove')}
              variant="tertiary"
              onPress={() =>
                Alert.alert(t('plans.removeTitle'), t('plans.removeBody'), [
                  { text: t('common.cancel'), style: 'cancel' },
                  {
                    text: t('plans.remove'),
                    style: 'destructive',
                    onPress: async () => {
                      setWorking(true);
                      const result = await plansApi.archiveCustom(plan.id);
                      setWorking(false);
                      if (result.error !== null) {
                        Alert.alert(t('plans.errorAction'));
                        return;
                      }
                      goBackOrHome();
                    },
                  },
                ])
              }
              disabled={working}
            />
          ) : null}
        </>
      )}
    </Screen>
  );
}

function DayRow({
  item,
  language,
  theme,
  revealAll,
}: {
  item: PlanDay;
  language: 'pt' | 'en';
  theme: Theme;
  /** Plano próprio: os dias de frente já aparecem (a pessoa montou o plano, não é surpresa). */
  revealAll: boolean;
}) {
  const styles = getStyles(theme);
  const { t } = useTranslation();
  const locked = item.state === 'locked' && !revealAll;
  return (
    <Card
      padding="compact"
      style={[
        styles.dayRow,
        item.state === 'next' && styles.dayRowNext,
        locked && styles.dayLocked,
      ]}
    >
      <View style={[styles.dayBadge, item.state === 'done' && styles.dayBadgeDone]}>
        {item.state === 'done' ? (
          <UiIcon name="check" />
        ) : locked ? (
          <UiIcon name="lock" size={16} />
        ) : (
          <Text style={styles.dayBadgeText}>{item.day}</Text>
        )}
      </View>
      <View style={styles.dayText}>
        <Text style={theme.typography.bodyStrong}>
          {locked
            ? t('plans.dayLabel', { day: item.day })
            : `${t('plans.dayLabel', { day: item.day })} · ${item.title}`}
        </Text>
        <Text
          style={[
            theme.typography.caption,
            item.state === 'next' ? styles.onCardMuted : styles.muted,
          ]}
        >
          {locked
            ? t('plans.lockedHint')
            : formatPassageReference(item.passage_reference, language)}
        </Text>
      </View>
    </Card>
  );
}

const getStyles = (theme: Theme) =>
  StyleSheet.create({
    muted: {
      color: theme.colors.muted,
    },
    // Texto secundário sobre cartão amarelo: `muted` não passa de 4,5:1 nesse fundo (recorte e noite).
    onCardMuted: {
      color: theme.colors.ink,
    },
    mutedCentered: {
      color: theme.colors.muted,
      textAlign: 'center',
    },
    centeredCard: {
      alignItems: 'center',
      gap: theme.spacing.md,
    },
    centeredText: {
      textAlign: 'center',
      color: theme.colors.ink,
    },
    headerCard: {
      alignItems: 'center',
      gap: theme.spacing.sm,
    },
    progressBlock: {
      alignSelf: 'stretch',
      gap: 4,
    },
    dayList: {
      gap: theme.spacing.sm,
    },
    dayRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.md,
    },
    dayRowNext: {
      backgroundColor: theme.colors.yellow,
    },
    dayLocked: {
      opacity: 0.6,
    },
    dayBadge: {
      width: 38,
      height: 38,
      borderRadius: 19,
      borderWidth: 2.5,
      borderColor: theme.colors.ink,
      backgroundColor: theme.colors.white,
      alignItems: 'center',
      justifyContent: 'center',
    },
    dayBadgeDone: {
      backgroundColor: theme.colors.green,
    },
    dayBadgeText: {
      ...theme.typography.bodyStrong,
      color: theme.colors.ink,
    },
    dayText: {
      flex: 1,
      gap: 2,
    },
  });
