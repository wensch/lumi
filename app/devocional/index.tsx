import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  BackHandler,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  Bob,
  Button,
  Card,
  Confetti,
  PopIn,
  Screen,
  ScreenContainer,
  TextField,
  useCountUp,
  useScrollFocusedInput,
} from '@/components';
import { ACHIEVEMENT_ICONS, isKnownAchievement } from '@/features/achievements';
import { useReadAloud } from '@/features/audio';
import { cancelTodaysReminders } from '@/features/notifications';
import { AI_QUESTIONS_ENABLED, useAskAboutDevotional, useDevotional } from '@/features/devotional';
import { useVersePassage, verseVersionId } from '@/features/bible';
import { formatPassageReference } from '@/features/plans/passageReference';
import {
  getJourney,
  JOURNEY_MILESTONES,
  LumiMascot,
  outfitsForAchievements,
  outfitsForMilestone,
} from '@/features/lumi';
import { useTheme, type Theme } from '@/theme';
import { useTranslation } from '@/i18n';
import type { Database } from '@/lib/supabase';

function isMilestone(streak: number) {
  return (JOURNEY_MILESTONES as readonly number[]).includes(streak);
}

/** Fala do Lumi na conclusão: varia pelo contexto e, nos dias comuns, pelo dia do mês (sem sorteio a cada render). */
function lumiCompletionKey(milestone: boolean, unlocked: number, isFirst: boolean) {
  if (milestone) return 'devotional.lumiSays.milestone';
  if (isFirst) return 'devotional.lumiSays.first';
  if (unlocked > 0) return 'devotional.lumiSays.achievement';
  return `devotional.lumiSays.normal${(new Date().getDate() % 3) + 1}`;
}

/** XP por conquista desbloqueada (espelha complete_devotional_session). */
const ACHIEVEMENT_XP = 20;
// O banco recusa reflexões acima disso (complete_devotional_session).
const REFLECTION_MAX_LENGTH = 5000;
/** A partir daqui mostra quantos caracteres faltam (o campo corta em silêncio no limite). */
const REFLECTION_COUNTER_FROM = 4500;

type Content = Database['public']['Tables']['content']['Row'];
type Result = {
  streak: number;
  xp: number;
  unlockedCodes: string[];
  freezeUsed: boolean;
  freezeEarned: boolean;
  /** Só a primeira conclusão do dia rende XP e festa de marco. */
  firstToday: boolean;
};

type DevotionalStep = {
  key: string;
  labelKey:
    | 'devotional.stepVerse'
    | 'devotional.stepText'
    | 'devotional.stepApplication'
    | 'devotional.stepChallenge'
    | 'devotional.stepPrayer'
    | 'devotional.stepReflect';
  bgKey: 'green' | 'white' | 'pink' | 'yellow' | 'blue' | 'bg';
  kind: 'verse' | 'text' | 'reflect';
  text?: string | null;
};

function buildSteps(content: Content): DevotionalStep[] {
  return [
    // Dia de plano acompanhado de fora (YouVersion) não tem passagem: pula o passo do versículo.
    ...(content.passage_reference
      ? [{ key: 'verse', labelKey: 'devotional.stepVerse', bgKey: 'green', kind: 'verse' }]
      : []),
    {
      key: 'text',
      labelKey: 'devotional.stepText',
      bgKey: 'white',
      kind: 'text',
      text: content.body,
    },
    {
      key: 'application',
      labelKey: 'devotional.stepApplication',
      bgKey: 'pink',
      kind: 'text',
      text: content.application_text,
    },
    {
      key: 'challenge',
      labelKey: 'devotional.stepChallenge',
      bgKey: 'yellow',
      kind: 'text',
      text: content.challenge_text,
    },
    {
      key: 'prayer',
      labelKey: 'devotional.stepPrayer',
      bgKey: 'blue',
      kind: 'text',
      text: content.prayer_text,
    },
    { key: 'reflect', labelKey: 'devotional.stepReflect', bgKey: 'bg', kind: 'reflect' },
  ].filter((step) => step.kind !== 'text' || !!step.text) as DevotionalStep[];
}

export default function DevocionalScreen() {
  const theme = useTheme();
  const styles = getStyles(theme);
  const { t, language } = useTranslation();
  const insets = useSafeAreaInsets();
  const {
    content,
    session,
    loading,
    completing,
    error,
    complete,
    retry,
    isReturningFromBreak,
    plan,
  } = useDevotional();
  const [stepIndex, setStepIndex] = useState(0);
  // Rascunho digitado; enquanto nulo, mostra a reflexão já salva na sessão de hoje (se houver).
  const [reflectionDraft, setReflectionDraft] = useState<string | null>(null);
  const reflection = reflectionDraft ?? session?.reflection_text ?? '';
  const [result, setResult] = useState<Result | null>(null);
  // XP "sobe" de 0 até o valor na tela de conclusão.
  const xpShown = useCountUp(result?.xp ?? 0);

  // Ao concluir: vibração de sucesso; marco de sequência ou conquista ganham um segundo toque.
  useEffect(() => {
    if (!result) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    if (result.unlockedCodes.length > 0 || (result.firstToday && isMilestone(result.streak))) {
      const timer = setTimeout(() => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
      }, 450);
      return () => clearTimeout(timer);
    }
  }, [result]);
  const [showAsk, setShowAsk] = useState(false);
  const { ref: stepScrollRef, onScroll: onStepScroll } = useScrollFocusedInput();
  // Texto maior que o cartão: mostra a barra e um aviso "role para ler mais" até chegar ao fim.
  // As medidas ficam em ref (mudam a cada quadro de rolagem); só o booleano vira estado e re-renderiza.
  const scrollMetrics = useRef({ content: 0, layout: 0, y: 0 });
  const [hasMoreToRead, setHasMoreToRead] = useState(false);
  const updateHasMoreToRead = () => {
    const { content, layout, y } = scrollMetrics.current;
    setHasMoreToRead(content > layout + 12 && y + layout < content - 12);
  };
  const [question, setQuestion] = useState('');
  const {
    ask,
    reset: resetAsk,
    asking,
    answer,
    error: askError,
  } = useAskAboutDevotional(session?.id ?? null);

  const {
    speaking,
    failed: listenFailed,
    toggle: toggleListen,
    stop: stopListening,
  } = useReadAloud();

  const steps = useMemo(() => (content ? buildSteps(content) : []), [content]);
  const currentStep = steps[stepIndex];
  const isLastStep = stepIndex === steps.length - 1;
  const canAsk =
    AI_QUESTIONS_ENABLED && (currentStep?.kind === 'verse' || currentStep?.kind === 'text');

  const isVerseStep = currentStep?.kind === 'verse';
  const {
    passage: versePassage,
    loading: verseLoading,
    error: verseError,
    refetch: refetchVerse,
  } = useVersePassage(
    isVerseStep ? verseVersionId(content?.youversion_version_id ?? null, language) : null,
    isVerseStep ? (content?.passage_reference ?? null) : null,
  );

  // O que a voz lê no passo atual: o versículo (com a referência) ou o texto do passo.
  const readText =
    currentStep?.kind === 'verse'
      ? versePassage
        ? `${versePassage.reference}. ${versePassage.content}`
        : null
      : currentStep?.kind === 'text'
        ? currentStep.text
        : null;

  useEffect(() => {
    if (listenFailed) Alert.alert(t('devotional.listenError'));
  }, [listenFailed, t]);

  // Fecha a tela; se foi aberta direto (sem histórico), cai na aba Hoje em vez de não fazer nada.
  const leave = () => {
    stopListening();
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)');
  };

  // Sair no meio: pergunta antes, porque o progresso do passo e a reflexão digitada se perdem. No primeiro
  // passo, sem nada escrito, não há o que perder e fecha direto.
  const hasProgress = stepIndex > 0 || reflection.trim().length > 0;
  const confirmLeave = () => {
    if (!hasProgress) {
      leave();
      return;
    }
    Alert.alert(t('devotional.leaveTitle'), t('devotional.leaveBody'), [
      { text: t('devotional.leaveStay'), style: 'cancel' },
      { text: t('devotional.leaveConfirm'), style: 'destructive', onPress: leave },
    ]);
  };

  // O botão voltar do Android passa pela mesma pergunta (só enquanto o devocional está em andamento).
  const inProgress = !result && !!content;
  useEffect(() => {
    if (!inProgress) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      confirmLeave();
      return true;
    });
    return () => subscription.remove();
  });

  const handleComplete = async () => {
    stopListening();
    const outcome = await complete(reflection.trim() || undefined);
    if (outcome) {
      const unlockedCodes = outcome.unlocked_achievement_codes ?? [];
      setResult({
        streak: outcome.current_streak,
        // Cada conquista desbloqueada rende +20 XP além dos 10 do momento do dia.
        xp: outcome.xp_awarded + ACHIEVEMENT_XP * unlockedCodes.length,
        // Reabrir o devocional de hoje e concluir de novo não vale XP: sem repetir a festa de marco.
        firstToday: outcome.xp_awarded > 0,
        unlockedCodes,
        freezeUsed: outcome.freeze_used ?? false,
        freezeEarned: outcome.freeze_earned ?? false,
      });
      // Já concluiu hoje: o lembrete alternativo de hoje não faz mais sentido.
      cancelTodaysReminders();
    }
  };

  const closeAsk = () => {
    setShowAsk(false);
    setQuestion('');
    resetAsk();
  };

  const goNext = () => {
    if (isLastStep) {
      handleComplete();
      return;
    }
    closeAsk();
    stopListening();
    stepScrollRef.current?.scrollTo({ y: 0, animated: false });
    setStepIndex((i) => i + 1);
  };

  const goBack = () => {
    closeAsk();
    stopListening();
    stepScrollRef.current?.scrollTo({ y: 0, animated: false });
    setStepIndex((i) => Math.max(0, i - 1));
  };

  if (loading) {
    return (
      <Screen centered>
        <Text style={theme.typography.body}>{t('devotional.preparing')}</Text>
      </Screen>
    );
  }

  if (!content) {
    return (
      <Screen centered contentContainerStyle={styles.centeredContent}>
        <Text style={[theme.typography.heading, styles.centeredText]}>
          {error ?? t('devotional.unavailable')}
        </Text>
        <Text style={[theme.typography.body, styles.subtitle]}>
          {error ? t('errors.offline') : t('devotional.comeBackLater')}
        </Text>
        {error ? <Button label={t('common.retry')} onPress={retry} /> : null}
        <Button label={t('common.back')} variant="tertiary" onPress={leave} />
      </Screen>
    );
  }

  if (result) {
    // Feedback do agente de teste diário (24/09): quem volta depois de
    // ficar alguns dias sem aparecer merece mais que a mensagem padrão de
    // "momento concluído" — sem soar como se a quebra nunca tivesse
    // acontecido, nem como cobrança por ter sumido (briefing §7.2, §8.3).
    const showReturnWelcome = isReturningFromBreak && result.streak === 1;
    const milestone = result.firstToday && isMilestone(result.streak);
    const journey = getJourney(result.streak, result.streak);
    const bigCelebration = milestone || result.unlockedCodes.length > 0;
    // Itens ganhos agora: os do marco de sequência (só na 1ª conclusão do dia) e os de evento, liberados
    // pela conquista que acabou de sair (terminar o plano do Advento, do Natal ou da Páscoa).
    const wonOutfits = [
      ...(result.firstToday ? outfitsForMilestone(result.streak) : []),
      ...outfitsForAchievements(result.unlockedCodes),
    ];
    const lumiLine = t(
      lumiCompletionKey(
        milestone,
        result.unlockedCodes.length,
        result.unlockedCodes.includes('first_moment'),
      ),
      { count: result.streak },
    );

    return (
      <ScreenContainer style={styles.doneScreen}>
        <ScrollView contentContainerStyle={styles.doneContent} showsVerticalScrollIndicator={false}>
          <PopIn>
            <View style={styles.doneMascotArea}>
              <View style={styles.doneMascotBackdrop} />
              <Bob>
                <LumiMascot mood="celebrating" size={290} />
              </Bob>
            </View>
          </PopIn>
          <PopIn delay={150}>
            <Text style={[theme.typography.heading, styles.centeredText]}>
              {showReturnWelcome
                ? t('devotional.returnWelcomeTitle')
                : milestone
                  ? t('devotional.milestoneTitle', { count: result.streak })
                  : t('devotional.completedTitle')}
            </Text>
          </PopIn>
          <PopIn delay={300}>
            <Text style={styles.doneChip}>
              {result.xp > 0
                ? t('devotional.xpAndStreak', {
                    xp: xpShown,
                    count: result.streak,
                    unit: t(result.streak === 1 ? 'devotional.day' : 'devotional.days'),
                  })
                : t('devotional.streakOnly', {
                    count: result.streak,
                    unit: t(result.streak === 1 ? 'devotional.day' : 'devotional.days'),
                  })}
            </Text>
          </PopIn>
          <Text style={[theme.typography.caption, styles.doneSubtitle]}>
            {showReturnWelcome ? t('devotional.returnWelcomeSubtitle') : lumiLine}
          </Text>
          {journey.next !== null ? (
            <Text style={[theme.typography.caption, styles.doneSubtitle]}>
              {t('devotional.nextMilestone', {
                title: t(`lumi.milestones.d${journey.next}.title`),
                count: journey.daysToNext,
              })}
            </Text>
          ) : null}

          {plan ? (
            <Text style={[theme.typography.bodyStrong, styles.doneSubtitle]}>
              {plan.day >= plan.days
                ? t('plans.completedLine', { title: plan.title })
                : t('plans.dayDoneLine', { day: plan.day, days: plan.days, title: plan.title })}
            </Text>
          ) : null}

          {result.unlockedCodes.map((code, index) => {
            // Código novo vindo do backend sem ícone/tradução ainda: celebra do mesmo jeito.
            const icon = ACHIEVEMENT_ICONS[code] ?? '🏅';
            return (
              <PopIn key={code} delay={500 + index * 200} style={styles.achievementWrapper}>
                <Card padding="compact" style={styles.achievementCard}>
                  <Text style={styles.achievementIcon}>{icon}</Text>
                  <Text style={theme.typography.bodyStrong}>
                    {t('devotional.achievementUnlocked', {
                      title: isKnownAchievement(code) ? t(`achievements.${code}`) : code,
                    })}
                  </Text>
                </Card>
              </PopIn>
            );
          })}

          {(
            [
              [result.freezeUsed, 'devotional.freezeUsed', 600],
              [result.freezeEarned, 'devotional.freezeEarned', 650],
            ] as const
          ).map(([show, key, delay]) =>
            show ? (
              <PopIn key={key} delay={delay} style={styles.achievementWrapper}>
                <Card padding="compact" style={styles.achievementCard}>
                  <Text style={styles.achievementIcon}>🌿</Text>
                  <Text style={[theme.typography.bodyStrong, styles.freezeText]}>{t(key)}</Text>
                </Card>
              </PopIn>
            ) : null,
          )}

          {wonOutfits.map((outfit, index) => (
            <PopIn key={outfit.id} delay={700 + index * 150} style={styles.achievementWrapper}>
              <Card padding="compact" style={styles.achievementCard}>
                <Text style={styles.achievementIcon}>{outfit.icon}</Text>
                <Text style={[theme.typography.bodyStrong, styles.freezeText]}>
                  {t('devotional.outfitWon', { item: t(`lumi.outfits.${outfit.id}`) })}
                </Text>
              </Card>
            </PopIn>
          ))}

          <Button
            label={t('devotional.backToToday')}
            variant="tertiary"
            onPress={() => router.replace('/(tabs)')}
          />
        </ScrollView>
        <Confetti count={bigCelebration ? 56 : 14} />
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer
      style={[
        styles.devScreen,
        { backgroundColor: theme.colors[currentStep.bgKey], paddingBottom: 26 + insets.bottom },
      ]}
    >
      <KeyboardAvoidingView behavior="padding" style={styles.devBody}>
        <View style={styles.devHeader}>
          <Pressable
            onPress={confirmLeave}
            accessibilityRole="button"
            accessibilityLabel={t('devotional.close')}
            hitSlop={8}
            style={styles.closeButton}
          >
            <Ionicons name="close" size={26} color={theme.colors.ink} />
          </Pressable>
          <View
            style={styles.progressRow}
            accessible
            accessibilityRole="progressbar"
            accessibilityLabel={t('devotional.stepOf', {
              current: stepIndex + 1,
              total: steps.length,
            })}
          >
            {steps.map((step, index) => (
              <View
                key={step.key}
                style={[styles.progressSegment, index <= stepIndex && styles.progressSegmentActive]}
              />
            ))}
          </View>
        </View>

        <View style={styles.stepCard}>
          <ScrollView
            ref={stepScrollRef}
            onScroll={(event) => {
              onStepScroll(event);
              scrollMetrics.current.y = event.nativeEvent.contentOffset.y;
              updateHasMoreToRead();
            }}
            onContentSizeChange={(_width, content) => {
              scrollMetrics.current.content = content;
              updateHasMoreToRead();
            }}
            onLayout={(event) => {
              scrollMetrics.current.layout = event.nativeEvent.layout.height;
              updateHasMoreToRead();
            }}
            scrollEventThrottle={16}
            style={styles.stepScroll}
            contentContainerStyle={styles.stepCardContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator
          >
            <Text style={styles.stepPill}>{t(currentStep.labelKey)}</Text>

            {currentStep.kind === 'verse' ? (
              <>
                <Text style={styles.verseReference}>
                  {versePassage?.reference ??
                    (verseLoading
                      ? ''
                      : formatPassageReference(content.passage_reference, language))}
                </Text>
                {verseLoading ? (
                  <Text style={styles.stepText}>{t('devotional.preparing')}</Text>
                ) : null}
                {verseError ? (
                  <>
                    <Text style={styles.stepText}>{t('devotional.verseUnavailable')}</Text>
                    <Button
                      label={t('common.retry')}
                      variant="secondary"
                      onPress={() => refetchVerse()}
                    />
                  </>
                ) : null}
                {versePassage ? <Text style={styles.stepText}>{versePassage.content}</Text> : null}
              </>
            ) : null}

            {currentStep.kind === 'text' ? (
              <Text style={styles.stepText}>{currentStep.text}</Text>
            ) : null}

            {currentStep.kind === 'reflect' ? (
              <>
                <Text style={theme.typography.heading}>{t('devotional.reflectQuestion')}</Text>
                <Text style={styles.reflectionPrivate}>{t('devotional.reflectPrivate')}</Text>
                <TextField
                  label={t('devotional.reflectLabel')}
                  placeholder={t('devotional.reflectPlaceholder')}
                  value={reflection}
                  onChangeText={setReflectionDraft}
                  multiline
                  maxLength={REFLECTION_MAX_LENGTH}
                  style={styles.reflectionInput}
                />
                {reflection.length >= REFLECTION_COUNTER_FROM ? (
                  <Text style={styles.reflectionCounter} accessibilityLiveRegion="polite">
                    {t(
                      reflection.length >= REFLECTION_MAX_LENGTH
                        ? 'devotional.reflectLimit'
                        : 'devotional.reflectCounter',
                      { count: reflection.length, max: REFLECTION_MAX_LENGTH },
                    )}
                  </Text>
                ) : null}
              </>
            ) : null}

            {canAsk && showAsk ? (
              <View style={styles.askBox}>
                <TextField
                  label={t('devotional.askLabel')}
                  placeholder={t('devotional.askPlaceholder')}
                  value={question}
                  onChangeText={setQuestion}
                  multiline
                  maxLength={500}
                />
                {askError ? <Text style={styles.errorText}>{askError}</Text> : null}
                {answer ? (
                  <>
                    <Text style={styles.answerText}>{answer}</Text>
                    <Text style={styles.aiDisclaimer}>{t('devotional.aiDisclaimer')}</Text>
                  </>
                ) : null}
                <View style={styles.askActions}>
                  <Button
                    label={asking ? t('devotional.asking') : t('devotional.ask')}
                    variant="secondary"
                    onPress={() => ask(question)}
                    disabled={asking || !question.trim()}
                  />
                  <Button label={t('devotional.close')} variant="tertiary" onPress={closeAsk} />
                </View>
              </View>
            ) : null}

            <View style={styles.stepBottomRow}>
              <View style={styles.stepActions}>
                {readText ? (
                  <Pressable
                    onPress={() => toggleListen(readText)}
                    accessibilityRole="button"
                    accessibilityLabel={t(
                      speaking ? 'devotional.stopListening' : 'devotional.listen',
                    )}
                    accessibilityState={{ selected: speaking }}
                    hitSlop={8}
                    style={[styles.askIconButton, speaking && styles.iconButtonActive]}
                  >
                    <Ionicons
                      name={speaking ? 'stop' : 'volume-high-outline'}
                      size={26}
                      color={theme.colors.ink}
                    />
                  </Pressable>
                ) : null}
                {canAsk && !showAsk ? (
                  <Pressable
                    onPress={() => setShowAsk(true)}
                    accessibilityRole="button"
                    accessibilityLabel={t('devotional.askAboutText')}
                    hitSlop={8}
                    style={styles.askIconButton}
                  >
                    <Ionicons
                      name="chatbubble-ellipses-outline"
                      size={26}
                      color={theme.colors.ink}
                    />
                  </Pressable>
                ) : null}
              </View>
              <LumiMascot
                mood={currentStep.kind === 'reflect' ? 'thoughtful' : 'waiting'}
                size={110}
              />
            </View>
          </ScrollView>
          {hasMoreToRead ? (
            <View style={styles.scrollHint} pointerEvents="none">
              <Text style={styles.scrollHintText}>{t('devotional.scrollHint')}</Text>
            </View>
          ) : null}
        </View>

        {error ? <Text style={styles.errorText}>{error}</Text> : null}
        {error && !session ? (
          <Button label={t('common.retry')} variant="ghost" onPress={retry} />
        ) : null}

        <View style={styles.devFooter}>
          {stepIndex > 0 ? (
            <Pressable
              onPress={goBack}
              accessibilityRole="button"
              accessibilityLabel={t('common.back')}
              style={styles.backButton}
            >
              <Ionicons name="arrow-back" size={28} color={theme.colors.ink} />
            </Pressable>
          ) : null}
          <Button
            label={isLastStep ? t('devotional.finish') : t('devotional.continueButton')}
            onPress={goNext}
            // Sem sessão só trava o "concluir": ler os passos não depende dela.
            disabled={completing || (isLastStep && !session)}
            style={styles.nextButton}
          />
        </View>
      </KeyboardAvoidingView>
    </ScreenContainer>
  );
}

const getStyles = (theme: Theme) =>
  StyleSheet.create({
    centeredContent: {
      alignItems: 'center',
      gap: theme.spacing.sm,
      paddingHorizontal: 22,
    },
    centeredText: {
      textAlign: 'center',
    },
    subtitle: {
      color: theme.colors.muted,
      textAlign: 'center',
    },
    // Tela de conclusão
    doneScreen: {
      backgroundColor: theme.colors.yellow,
    },
    achievementWrapper: {
      width: '100%',
    },
    doneContent: {
      flexGrow: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: theme.spacing.sm,
      paddingHorizontal: 22,
      paddingVertical: theme.spacing.lg,
    },
    doneMascotArea: {
      width: 270,
      height: 270,
      alignItems: 'center',
      justifyContent: 'center',
    },
    doneSubtitle: {
      color: theme.colors.ink,
      textAlign: 'center',
    },
    doneMascotBackdrop: {
      position: 'absolute',
      width: 242,
      height: 242,
      borderRadius: 999,
      // O contorno escuro do mascote some sobre fundo escuro: no tema Noite o disco é creme fixo.
      backgroundColor: theme.palette.isDark ? '#FAF6EC' : theme.colors.bg,
      borderWidth: 2.5,
      borderColor: theme.colors.ink,
    },
    doneChip: {
      ...theme.typography.button,
      color: theme.colors.ink,
      backgroundColor: theme.colors.white,
      borderWidth: 2.5,
      borderColor: theme.colors.ink,
      borderRadius: theme.radius.pill,
      paddingVertical: 6,
      paddingHorizontal: 18,
    },
    achievementCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.sm,
      width: '100%',
    },
    achievementIcon: {
      fontSize: 28,
    },
    freezeText: {
      flexShrink: 1,
    },
    // Fluxo em passos
    devScreen: {
      paddingHorizontal: 22,
      paddingTop: theme.spacing.xl,
      paddingBottom: 26,
    },
    devBody: {
      flex: 1,
      gap: theme.spacing.md,
    },
    devHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.md,
    },
    closeButton: {
      width: 46,
      height: 46,
      borderRadius: 23,
      backgroundColor: theme.colors.white,
      borderWidth: 2.5,
      borderColor: theme.colors.ink,
      alignItems: 'center',
      justifyContent: 'center',
    },
    closeButtonLabel: {
      ...theme.typography.button,
      color: theme.colors.ink,
    },
    progressRow: {
      flex: 1,
      flexDirection: 'row',
      gap: 5,
    },
    progressSegment: {
      flex: 1,
      height: 12,
      borderRadius: 99,
      borderWidth: 2,
      borderColor: theme.colors.ink,
      backgroundColor: theme.colors.white,
    },
    progressSegmentActive: {
      backgroundColor: theme.colors.ink,
    },
    stepCard: {
      flex: 1,
      backgroundColor: theme.colors.white,
      borderWidth: 2.5,
      borderColor: theme.colors.ink,
      borderRadius: 28,
      ...theme.shadow.card,
    },
    stepScroll: {
      flex: 1,
      borderRadius: 25,
    },
    scrollHint: {
      position: 'absolute',
      bottom: 10,
      alignSelf: 'center',
      backgroundColor: theme.colors.ink,
      borderRadius: theme.radius.pill,
      paddingVertical: 6,
      paddingHorizontal: 14,
    },
    scrollHintText: {
      ...theme.typography.caption,
      color: theme.colors.white,
    },
    stepCardContent: {
      flexGrow: 1,
      padding: 22,
      gap: theme.spacing.md,
    },
    stepPill: {
      ...theme.typography.label,
      alignSelf: 'flex-start',
      color: theme.colors.ink,
      backgroundColor: theme.colors.bg,
      borderWidth: 2,
      borderColor: theme.colors.ink,
      borderRadius: theme.radius.pill,
      paddingVertical: 4,
      paddingHorizontal: 14,
    },
    verseReference: {
      ...theme.typography.display,
      color: theme.colors.ink,
    },
    stepText: {
      ...theme.typography.body,
      fontSize: 20,
      lineHeight: 28,
      color: theme.colors.ink,
    },
    reflectionInput: {
      minHeight: 140,
    },
    reflectionPrivate: {
      ...theme.typography.caption,
      color: theme.colors.ink,
    },
    reflectionCounter: {
      ...theme.typography.caption,
      color: theme.colors.ink,
      textAlign: 'right',
    },
    askBox: {
      gap: theme.spacing.sm,
    },
    askActions: {
      flexDirection: 'row',
      gap: theme.spacing.sm,
    },
    answerText: {
      ...theme.typography.body,
      color: theme.colors.ink,
      backgroundColor: theme.colors.bg,
      borderWidth: 2,
      borderColor: theme.colors.ink,
      borderRadius: theme.radius.md,
      padding: theme.spacing.md,
    },
    stepBottomRow: {
      flexDirection: 'row',
      alignItems: 'flex-end',
      justifyContent: 'space-between',
      marginTop: 'auto',
    },
    stepActions: {
      flexDirection: 'row',
      gap: theme.spacing.sm,
    },
    iconButtonActive: {
      backgroundColor: theme.colors.yellow,
    },
    askIconButton: {
      width: 52,
      height: 52,
      borderRadius: 26,
      backgroundColor: theme.colors.white,
      borderWidth: 2.5,
      borderColor: theme.colors.ink,
      alignItems: 'center',
      justifyContent: 'center',
      ...theme.shadow.chip,
    },
    // O erro cai sobre o fundo colorido do passo: vai numa pílula `white` para manter o contraste.
    errorText: {
      ...theme.typography.caption,
      color: theme.colors.danger,
      backgroundColor: theme.colors.white,
      borderWidth: 2,
      borderColor: theme.colors.ink,
      borderRadius: theme.radius.md,
      paddingVertical: theme.spacing.xs,
      paddingHorizontal: theme.spacing.sm,
      overflow: 'hidden',
    },
    aiDisclaimer: {
      ...theme.typography.caption,
      color: theme.colors.muted,
    },
    devFooter: {
      flexDirection: 'row',
      gap: theme.spacing.sm,
    },
    backButton: {
      width: 56,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.white,
      borderWidth: 2.5,
      borderColor: theme.colors.ink,
      borderRadius: 18,
      ...theme.shadow.button,
    },
    backButtonLabel: {
      ...theme.typography.button,
      color: theme.colors.ink,
    },
    nextButton: {
      flex: 1,
    },
  });
