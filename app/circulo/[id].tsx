import { useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  Button,
  Card,
  FadeIn,
  IconText,
  LumiIcon,
  ProgressBar,
  Screen,
  ScreenHeader,
  Skeleton,
  TextField,
  UiIcon,
} from '@/components';
import { useAchievementCodes } from '@/features/achievements';
import { rewardForCircleChallenge } from '@/features/lumi';
import {
  challengesApi,
  ChallengeReward,
  CustomChallengeForm,
  daysLeft,
  useCircleChallenge,
  type ChallengeErrorCode,
  type NewChallenge,
} from '@/features/challenges';
import {
  circlesApi,
  InviteShare,
  PRAYER_REQUEST_MAX_LENGTH,
  useCircle,
  type CircleMember,
  type PrayerRequest,
} from '@/features/circles';
import { SafetyGate, SafetyReminder, useBlockUser, useSafety } from '@/features/safety';
import { useTheme, type Theme } from '@/theme';
import { useTranslation } from '@/i18n';
import { goBackOrHome } from '@/lib/navigation';

export default function CirculoScreen() {
  const theme = useTheme();
  const styles = getStyles(theme);
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { detail, prayers, loading, error, refetch } = useCircle(id);
  const { state: challengeState, refetch: refetchChallenge } = useCircleChallenge(id);
  const { controls } = useSafety();
  const blockUser = useBlockUser(refetch);
  const [optionsFor, setOptionsFor] = useState<string | null>(null);
  const achievementCodes = useAchievementCodes();
  const circleReward = rewardForCircleChallenge();
  // Uma ação do círculo por vez (cheer, orar, desafio...).
  const busyRef = useRef(false);
  const [creatingChallenge, setCreatingChallenge] = useState(false);
  const [challengeWorking, setChallengeWorking] = useState(false);
  const [copied, setCopied] = useState(false);
  const [showRequestForm, setShowRequestForm] = useState(false);
  const [requestText, setRequestText] = useState('');
  const [posting, setPosting] = useState(false);
  const [requestError, setRequestError] = useState<string | null>(null);

  const isOwner = detail?.my_role === 'owner';

  /** Roda uma ação do banco e, se falhar, mostra a mensagem traduzida. */
  const run = async (action: () => Promise<{ error: string | null }>) => {
    // Trava síncrona: dois toques seguidos não disparam duas ações (nem dois avisos para o círculo).
    if (busyRef.current) return false;
    busyRef.current = true;
    try {
      const result = await action();
      if (result.error) {
        Alert.alert(t(`circles.errors.${result.error}`));
        return false;
      }
      await refetch();
      return true;
    } finally {
      busyRef.current = false;
    }
  };

  const copyCode = async () => {
    if (!detail) return;
    await Clipboard.setStringAsync(detail.invite_code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  /** Começa ou para o desafio do círculo; erro vira aviso traduzido. */
  const runChallenge = async (action: () => Promise<{ error: ChallengeErrorCode | null }>) => {
    if (busyRef.current) return;
    busyRef.current = true;
    try {
      const result = await action();
      if (result.error !== null) {
        Alert.alert(t(`challenges.errors.${result.error}`));
        return;
      }
      await refetchChallenge();
    } finally {
      busyRef.current = false;
    }
  };

  const createChallenge = async (input: NewChallenge) => {
    if (!detail || busyRef.current) return;
    busyRef.current = true;
    setChallengeWorking(true);
    const result = await challengesApi.createCustom(input, detail.id);
    setChallengeWorking(false);
    busyRef.current = false;
    if (result.error !== null) {
      Alert.alert(t(`challenges.errors.${result.error}`));
      return;
    }
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    setCreatingChallenge(false);
    await refetchChallenge();
  };

  const cheer = async (member: CircleMember) => {
    if (!detail) return;
    Haptics.selectionAsync().catch(() => {});
    await run(() => circlesApi.cheer(detail.id, member.user_id));
  };

  const postRequest = async () => {
    if (!detail) return;
    setPosting(true);
    setRequestError(null);
    const result = await circlesApi.createPrayer(detail.id, requestText);
    setPosting(false);
    if (result.error) {
      setRequestError(t(`circles.errors.${result.error}`));
      return;
    }
    setRequestText('');
    setShowRequestForm(false);
    await refetch();
  };

  const confirm = (title: string, body: string, actionLabel: string, onConfirm: () => void) =>
    Alert.alert(title, body, [
      { text: t('common.cancel'), style: 'cancel' },
      { text: actionLabel, style: 'destructive', onPress: onConfirm },
    ]);

  const confirmLeave = () => {
    if (!detail) return;
    confirm(
      t('circles.leaveConfirmTitle'),
      t('circles.leaveConfirmBody'),
      t('circles.leave'),
      async () => {
        const result = await circlesApi.leave(detail.id);
        if (result.error) {
          Alert.alert(t(`circles.errors.${result.error}`));
          return;
        }
        router.replace('/(tabs)/circulos');
      },
    );
  };

  const confirmRemove = (member: CircleMember) => {
    if (!detail) return;
    confirm(
      t('circles.removeConfirmTitle', { name: member.name }),
      t('circles.removeConfirmBody'),
      t('circles.remove'),
      () => run(() => circlesApi.removeMember(detail.id, member.user_id)),
    );
  };

  const confirmDeleteRequest = (request: PrayerRequest) =>
    confirm(
      t('circles.deleteConfirmTitle'),
      t('circles.deleteConfirmBody'),
      t('circles.deleteRequest'),
      () => run(() => circlesApi.deletePrayer(request.id)),
    );

  const confirmReport = (title: string, requestId: string | null, userId: string | null) => {
    if (!detail) return;
    Alert.alert(title, t('circles.reportConfirmBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('circles.report'),
        onPress: async () => {
          const result = await circlesApi.report(detail.id, requestId, userId, 'inappropriate');
          Alert.alert(result.error ? t(`circles.errors.${result.error}`) : t('circles.reportSent'));
        },
      },
    ]);
  };

  return (
    <Screen>
      <ScreenHeader title={detail?.name ?? t('tabs.circles')} onBackPress={goBackOrHome} />

      <SafetyGate feature="circles">
        {loading ? (
          <>
            <Skeleton height={110} radius={theme.radius.lg} />
            <Skeleton height={200} radius={theme.radius.lg} />
          </>
        ) : error || !detail ? (
          <Card style={styles.centeredCard}>
            <Text style={[theme.typography.body, styles.centeredText]}>
              {t('circles.loadError')}
            </Text>
            <Button label={t('common.retry')} variant="ghost" onPress={refetch} />
          </Card>
        ) : (
          <>
            <FadeIn>
              <Card style={styles.togetherCard}>
                <Text style={theme.typography.bodyStrong}>
                  {detail.week_moments === 1
                    ? t('circles.weekOne')
                    : t('circles.weekMany', { count: detail.week_moments })}
                </Text>
                {detail.cheers_received_today > 0 ? (
                  <Text style={theme.typography.body}>
                    {detail.cheers_received_today === 1
                      ? t('circles.cheersOne')
                      : t('circles.cheersMany', { count: detail.cheers_received_today })}
                  </Text>
                ) : null}
              </Card>
            </FadeIn>

            <FadeIn delay={60}>
              <Card style={styles.sectionCard}>
                <Text style={styles.sectionTitle}>{t('circles.membersTitle')}</Text>
                {detail.members.map((member) => (
                  <View key={member.user_id}>
                    <View style={styles.memberRow}>
                      <View style={[styles.statusDot, member.did_today && styles.statusDotOn]}>
                        {member.did_today ? <UiIcon name="check" size={14} /> : null}
                      </View>
                      <View style={styles.memberText}>
                        <Text style={theme.typography.bodyStrong} numberOfLines={1}>
                          {member.name}
                          {member.is_me ? ` (${t('circles.you')})` : ''}
                        </Text>
                        <Text style={[theme.typography.caption, styles.mutedText]}>
                          {member.did_today ? t('circles.didToday') : t('circles.notYet')}
                          {member.role === 'owner' ? ` · ${t('circles.owner')}` : ''}
                          {member.blocked_by_me ? ` · ${t('safety.blocked')}` : ''}
                        </Text>
                      </View>
                      {member.is_me ? null : (
                        <View style={styles.memberActions}>
                          {member.blocked_by_me ? null : (
                            <Pressable
                              onPress={() => cheer(member)}
                              disabled={member.cheered_by_me}
                              accessibilityRole="button"
                              accessibilityLabel={`${t('circles.cheer')} ${member.name}`}
                              style={[
                                styles.smallButton,
                                member.cheered_by_me && styles.smallButtonOn,
                              ]}
                            >
                              <IconText
                                icon={<UiIcon name="heart" size={16} />}
                                style={styles.smallButtonLabel}
                              >
                                {member.cheered_by_me ? t('circles.cheered') : t('circles.cheer')}
                              </IconText>
                            </Pressable>
                          )}
                          <Pressable
                            onPress={() =>
                              setOptionsFor((open) =>
                                open === member.user_id ? null : member.user_id,
                              )
                            }
                            accessibilityRole="button"
                            accessibilityLabel={t('safety.options', { name: member.name })}
                            accessibilityState={{ expanded: optionsFor === member.user_id }}
                            style={styles.iconButton}
                          >
                            <Ionicons
                              name="ellipsis-horizontal"
                              size={22}
                              color={theme.colors.ink}
                            />
                          </Pressable>
                        </View>
                      )}
                    </View>
                    {optionsFor === member.user_id ? (
                      <View style={styles.requestActions}>
                        {member.blocked_by_me ? null : (
                          <Pressable
                            onPress={() => blockUser(member.user_id, member.name)}
                            accessibilityRole="button"
                            style={styles.linkButton}
                          >
                            <Text style={styles.linkLabel}>{t('safety.block')}</Text>
                          </Pressable>
                        )}
                        <Pressable
                          onPress={() =>
                            confirmReport(
                              t('safety.reportPersonTitle', { name: member.name }),
                              null,
                              member.user_id,
                            )
                          }
                          accessibilityRole="button"
                          style={styles.linkButton}
                        >
                          <Text style={styles.linkLabel}>{t('circles.report')}</Text>
                        </Pressable>
                        {isOwner ? (
                          <Pressable
                            onPress={() => confirmRemove(member)}
                            accessibilityRole="button"
                            style={styles.linkButton}
                          >
                            <Text style={styles.linkLabel}>{t('circles.remove')}</Text>
                          </Pressable>
                        ) : null}
                      </View>
                    ) : null}
                  </View>
                ))}
              </Card>
            </FadeIn>

            <FadeIn delay={120}>
              <Card style={styles.sectionCard}>
                <Text style={styles.sectionTitle}>{t('circles.prayersTitle')}</Text>
                <Text style={[theme.typography.caption, styles.mutedText]}>
                  {t('circles.prayersHint')}
                </Text>

                {!controls.sharing ? null : showRequestForm ? (
                  <View style={styles.requestForm}>
                    <TextField
                      label={t('circles.newRequest')}
                      placeholder={t('circles.requestPlaceholder')}
                      value={requestText}
                      onChangeText={setRequestText}
                      multiline
                      maxLength={PRAYER_REQUEST_MAX_LENGTH}
                    />
                    <Text style={[theme.typography.caption, styles.mutedText]}>
                      {requestText.length}/{PRAYER_REQUEST_MAX_LENGTH}
                    </Text>
                    <SafetyReminder />
                    {requestError ? <Text style={styles.errorText}>{requestError}</Text> : null}
                    <Button
                      label={posting ? t('circles.working') : t('circles.post')}
                      onPress={postRequest}
                      disabled={posting || !requestText.trim()}
                    />
                    <Button
                      label={t('common.cancel')}
                      variant="tertiary"
                      onPress={() => setShowRequestForm(false)}
                    />
                  </View>
                ) : (
                  <Button
                    label={t('circles.newRequest')}
                    variant="secondary"
                    onPress={() => setShowRequestForm(true)}
                  />
                )}

                {prayers.length === 0 ? (
                  <Text style={[theme.typography.body, styles.mutedText]}>
                    {t('circles.noPrayers')}
                  </Text>
                ) : (
                  prayers.map((request) => (
                    <View key={request.id} style={styles.requestCard}>
                      <Text style={[theme.typography.caption, styles.mutedText]}>
                        {request.is_mine ? t('circles.you') : request.author_name}
                        {request.resolved ? ` · ${t('circles.resolved')}` : ''}
                      </Text>
                      <Text style={theme.typography.body} selectable>
                        {request.body}
                      </Text>
                      <Text style={[theme.typography.caption, styles.mutedText]}>
                        {request.prayed_count === 1
                          ? t('circles.prayedByOne')
                          : request.prayed_count > 1
                            ? t('circles.prayedByMany', { count: request.prayed_count })
                            : ''}
                      </Text>
                      <View style={styles.requestActions}>
                        {request.is_mine ? (
                          <>
                            {request.resolved ? null : (
                              <Pressable
                                onPress={() => run(() => circlesApi.resolvePrayer(request.id))}
                                accessibilityRole="button"
                                style={styles.smallButton}
                              >
                                <Text style={styles.smallButtonLabel}>{t('circles.resolve')}</Text>
                              </Pressable>
                            )}
                            <Pressable
                              onPress={() => confirmDeleteRequest(request)}
                              accessibilityRole="button"
                              hitSlop={8}
                            >
                              <Text style={styles.linkLabel}>{t('circles.deleteRequest')}</Text>
                            </Pressable>
                          </>
                        ) : (
                          <>
                            <Pressable
                              onPress={() => {
                                Haptics.selectionAsync().catch(() => {});
                                run(() => circlesApi.pray(request.id));
                              }}
                              disabled={request.i_prayed}
                              accessibilityRole="button"
                              style={[styles.smallButton, request.i_prayed && styles.smallButtonOn]}
                            >
                              <IconText
                                icon={<UiIcon name="pray" size={16} />}
                                style={styles.smallButtonLabel}
                              >
                                {request.i_prayed ? t('circles.prayed') : t('circles.pray')}
                              </IconText>
                            </Pressable>
                            {isOwner ? (
                              <Pressable
                                onPress={() => confirmDeleteRequest(request)}
                                accessibilityRole="button"
                                hitSlop={8}
                              >
                                <Text style={styles.linkLabel}>{t('circles.deleteRequest')}</Text>
                              </Pressable>
                            ) : null}
                            <Pressable
                              onPress={() =>
                                confirmReport(
                                  t('circles.reportConfirmTitle'),
                                  request.id,
                                  request.author_id ?? null,
                                )
                              }
                              accessibilityRole="button"
                              hitSlop={8}
                            >
                              <Text style={styles.linkLabel}>{t('circles.report')}</Text>
                            </Pressable>
                          </>
                        )}
                      </View>
                    </View>
                  ))
                )}
              </Card>
            </FadeIn>

            <FadeIn delay={150}>
              <Card style={styles.sectionCard}>
                <Text style={styles.sectionTitle}>{t('challenges.circleTitle')}</Text>
                {circleReward ? (
                  <ChallengeReward
                    outfit={circleReward}
                    earned={achievementCodes.has('challenge_circle')}
                  />
                ) : null}
                {challengeState?.active ? (
                  <>
                    <IconText
                      icon={<LumiIcon name={challengeState.active.icon} fallback="🎯" size={22} />}
                      style={theme.typography.bodyStrong}
                    >
                      {challengeState.active.title}
                    </IconText>
                    <Text style={[theme.typography.caption, styles.mutedText]}>
                      {challengeState.active.description}
                    </Text>
                    <ProgressBar
                      progress={
                        challengeState.active.target > 0
                          ? challengeState.active.progress / challengeState.active.target
                          : 0
                      }
                      accessibilityLabel={t('challenges.circleProgress', {
                        done: challengeState.active.progress,
                        total: challengeState.active.target,
                      })}
                    />
                    <Text style={[theme.typography.caption, styles.mutedText]}>
                      {t('challenges.circleProgress', {
                        done: challengeState.active.progress,
                        total: challengeState.active.target,
                      })}{' '}
                      ·{' '}
                      {daysLeft(challengeState.active.ends_at) === 0
                        ? t('challenges.endsToday')
                        : daysLeft(challengeState.active.ends_at) === 1
                          ? t('challenges.endsTomorrow')
                          : t('challenges.endsInDays', {
                              count: daysLeft(challengeState.active.ends_at),
                            })}
                    </Text>
                    {challengeState.active.can_stop ? (
                      <Button
                        label={t('challenges.circleStop')}
                        variant="tertiary"
                        onPress={() =>
                          confirm(
                            t('challenges.circleStopTitle'),
                            t('challenges.circleStopBody'),
                            t('challenges.circleStop'),
                            () => void runChallenge(() => challengesApi.stopCircle(detail.id)),
                          )
                        }
                      />
                    ) : null}
                  </>
                ) : (
                  <>
                    <Text style={[theme.typography.caption, styles.mutedText]}>
                      {challengeState?.last_status === 'completed'
                        ? t('challenges.circleLastCompleted')
                        : challengeState?.last_status === 'expired'
                          ? t('challenges.circleLastExpired')
                          : t('challenges.circleIntro')}
                    </Text>
                    {!controls.sharing ? null : creatingChallenge ? (
                      <CustomChallengeForm
                        members={challengeState?.members ?? 1}
                        working={challengeWorking}
                        onSubmit={(input) => void createChallenge(input)}
                        onCancel={() => setCreatingChallenge(false)}
                      />
                    ) : (
                      <Button
                        label={t('challenges.circleCreateOwn')}
                        variant="secondary"
                        onPress={() => setCreatingChallenge(true)}
                      />
                    )}
                    {(challengeState?.available ?? []).map((option) => (
                      <View key={option.id} style={styles.challengeOption}>
                        <IconText
                          icon={<LumiIcon name={option.icon} fallback="🎯" size={22} />}
                          style={theme.typography.bodyStrong}
                        >
                          {option.title}
                        </IconText>
                        {option.custom ? (
                          <Text style={[theme.typography.caption, styles.mutedText]}>
                            {t('challenges.customTag')}
                          </Text>
                        ) : null}
                        <Text style={[theme.typography.caption, styles.mutedText]}>
                          {t('challenges.circleOptionGoal', {
                            total: option.target,
                            days: option.window_days,
                          })}
                        </Text>
                        <Button
                          label={t('challenges.circleStart')}
                          variant="secondary"
                          onPress={() =>
                            void runChallenge(() => challengesApi.startCircle(detail.id, option.id))
                          }
                        />
                        {option.can_archive ? (
                          <Button
                            label={t('challenges.removeCustom')}
                            variant="tertiary"
                            onPress={() =>
                              Alert.alert(
                                t('challenges.removeCustomTitle'),
                                t('challenges.removeCustomBody'),
                                [
                                  { text: t('common.cancel'), style: 'cancel' },
                                  {
                                    text: t('challenges.removeCustom'),
                                    onPress: () =>
                                      void runChallenge(() =>
                                        challengesApi.archiveCustom(option.id),
                                      ),
                                  },
                                ],
                              )
                            }
                          />
                        ) : null}
                      </View>
                    ))}
                  </>
                )}
              </Card>
            </FadeIn>

            <FadeIn delay={180}>
              <Card style={styles.sectionCard}>
                <Text style={styles.sectionTitle}>{t('circles.inviteTitle')}</Text>
                <Text style={[theme.typography.caption, styles.mutedText]}>
                  {t('circles.inviteHint')}
                </Text>
                <Text style={styles.inviteCode} selectable numberOfLines={1} adjustsFontSizeToFit>
                  {detail.invite_code}
                </Text>
                <Button
                  label={copied ? t('circles.copied') : t('circles.copy')}
                  variant="secondary"
                  onPress={copyCode}
                />
                <InviteShare circleName={detail.name} code={detail.invite_code} />
              </Card>
            </FadeIn>

            <Button label={t('circles.leave')} variant="tertiary" onPress={confirmLeave} />
          </>
        )}
      </SafetyGate>
    </Screen>
  );
}

const getStyles = (theme: Theme) =>
  StyleSheet.create({
    mutedText: {
      color: theme.colors.muted,
    },
    centeredText: {
      textAlign: 'center',
    },
    centeredCard: {
      alignItems: 'center',
      gap: theme.spacing.sm,
    },
    togetherCard: {
      gap: theme.spacing.xs,
      backgroundColor: theme.colors.green,
    },
    sectionCard: {
      gap: theme.spacing.sm,
    },
    challengeOption: {
      gap: theme.spacing.xs,
      paddingTop: theme.spacing.sm,
      borderTopWidth: 1.5,
      borderTopColor: theme.colors.muted,
      borderStyle: 'dashed',
    },
    sectionTitle: {
      ...theme.typography.heading,
      color: theme.colors.ink,
    },
    // Em tela estreita (ou fonte grande) os botões descem de linha em vez de espremer o nome.
    memberRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      gap: theme.spacing.sm,
    },
    memberText: {
      flexGrow: 1,
      flexShrink: 1,
      flexBasis: 90,
    },
    memberActions: {
      marginLeft: 'auto',
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.sm,
    },
    statusDot: {
      width: 28,
      height: 28,
      borderRadius: 14,
      borderWidth: 2.5,
      borderColor: theme.colors.ink,
      alignItems: 'center',
      justifyContent: 'center',
    },
    statusDotOn: {
      backgroundColor: theme.colors.green,
    },
    smallButton: {
      borderWidth: 2,
      borderColor: theme.colors.ink,
      borderRadius: theme.radius.pill,
      minHeight: 44,
      justifyContent: 'center',
      paddingHorizontal: 12,
      backgroundColor: theme.colors.bg,
    },
    smallButtonOn: {
      backgroundColor: theme.colors.yellow,
    },
    smallButtonLabel: {
      ...theme.typography.caption,
      color: theme.colors.ink,
      fontWeight: '700',
    },
    iconButton: {
      width: 44,
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
    },
    linkButton: {
      minHeight: 44,
      justifyContent: 'center',
    },
    linkLabel: {
      ...theme.typography.caption,
      paddingVertical: 12,
      color: theme.colors.ink,
      textDecorationLine: 'underline',
    },
    requestForm: {
      gap: theme.spacing.sm,
    },
    requestCard: {
      gap: theme.spacing.xs,
      paddingTop: theme.spacing.sm,
      borderTopWidth: 2,
      borderTopColor: theme.colors.muted,
      borderStyle: 'dashed',
    },
    requestActions: {
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: theme.spacing.md,
    },
    inviteCode: {
      ...theme.typography.display,
      color: theme.colors.ink,
      textAlign: 'center',
      letterSpacing: 2,
    },
    errorText: {
      ...theme.typography.caption,
      color: theme.colors.danger,
    },
  });
