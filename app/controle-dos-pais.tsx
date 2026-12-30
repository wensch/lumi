import { useState } from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';
import { Button, Card, Screen, ScreenHeader, Skeleton, TextField } from '@/components';
import {
  EMPTY_GUARDIAN_PIN,
  GuardianPinFields,
  guardianPinProblem,
  onlyDigits,
  PIN_LENGTH,
  safetyApi,
  useSafety,
  type ParentalControls,
} from '@/features/safety';
import { useTheme, type Theme } from '@/theme';
import { useTranslation } from '@/i18n';
import { goBackOrHome } from '@/lib/navigation';

const FEATURES = ['circles', 'sharing', 'challenges'] as const;

export default function ControleDosPaisScreen() {
  const theme = useTheme();
  const { t } = useTranslation();
  const { isKid, controls, status, refetch } = useSafety();

  return (
    <Screen>
      <ScreenHeader title={t('safety.controlsTitle')} onBackPress={goBackOrHome} />
      {!isKid ? (
        <Card>
          <Text style={theme.typography.body}>{t('safety.onlyKids')}</Text>
        </Card>
      ) : status === 'loading' ? (
        <Skeleton height={200} radius={theme.radius.lg} />
      ) : status === 'error' ? (
        <Card>
          <Text style={theme.typography.body}>{t('safety.loadError')}</Text>
          <Button label={t('common.retry')} variant="ghost" onPress={() => void refetch()} />
        </Card>
      ) : controls.has_pin ? (
        <ControlsForm saved={controls} onSaved={refetch} />
      ) : (
        <CreatePinForm onCreated={refetch} />
      )}
    </Screen>
  );
}

/** Conta de criança criada antes do PIN existir: o responsável cria aqui. */
function CreatePinForm({ onCreated }: { onCreated: () => Promise<void> }) {
  const theme = useTheme();
  const styles = getStyles(theme);
  const { t } = useTranslation();
  const [value, setValue] = useState(EMPTY_GUARDIAN_PIN);
  const [error, setError] = useState<string | null>(null);
  const [working, setWorking] = useState(false);

  const submit = async () => {
    const problem = guardianPinProblem(value);
    if (problem || !value.birthDate) {
      setError(t(`safety.errors.${problem ?? 'birthRequired'}`));
      return;
    }
    setWorking(true);
    const failure = await safetyApi.createPin(value.pin, value.birthDate);
    setWorking(false);
    if (failure) setError(t(`safety.errors.${failure}`));
    else await onCreated();
  };

  return (
    <Card style={styles.card}>
      <Text style={theme.typography.heading}>{t('safety.pinTitle')}</Text>
      <Text style={theme.typography.body}>{t('safety.pinBody')}</Text>
      <GuardianPinFields
        value={value}
        onChange={(next) => {
          setValue(next);
          setError(null);
        }}
      />
      <ErrorText message={error} />
      <Button label={t('safety.pinCreate')} onPress={() => void submit()} disabled={working} />
    </Card>
  );
}

function ControlsForm({
  saved,
  onSaved,
}: {
  saved: ParentalControls;
  onSaved: () => Promise<void>;
}) {
  const theme = useTheme();
  const styles = getStyles(theme);
  const { t } = useTranslation();
  const [draft, setDraft] = useState(saved);
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [working, setWorking] = useState(false);

  const save = async () => {
    setWorking(true);
    const failure = await safetyApi.updateControls(pin, draft);
    setWorking(false);
    setPin('');
    if (failure) {
      setError(t(`safety.errors.${failure}`));
      return;
    }
    setError(null);
    setDone(true);
    await onSaved();
  };

  return (
    <Card style={styles.card}>
      <Text style={theme.typography.body}>{t('safety.controlsIntro')}</Text>
      {FEATURES.map((feature) => {
        // Escrever nos círculos só faz sentido com os círculos ligados.
        const disabled = feature === 'sharing' && !draft.circles;
        return (
          <View key={feature}>
            <View style={styles.row}>
              <Text style={[theme.typography.bodyStrong, styles.rowLabel]}>
                {t(`safety.features.${feature}.label`)}
              </Text>
              <Switch
                value={draft[feature] && !disabled}
                disabled={disabled}
                onValueChange={(enabled) => {
                  setDone(false);
                  setDraft((current) => ({
                    ...current,
                    [feature]: enabled,
                    ...(feature === 'circles' && !enabled ? { sharing: false } : null),
                  }));
                }}
                accessibilityLabel={t(`safety.features.${feature}.label`)}
                trackColor={{ true: theme.colors.green, false: theme.colors.bg }}
              />
            </View>
            <Text style={styles.hint}>{t(`safety.features.${feature}.hint`)}</Text>
          </View>
        );
      })}
      <TextField
        label={t('safety.pinLabel')}
        value={pin}
        onChangeText={(text) => {
          setPin(onlyDigits(text));
          setError(null);
        }}
        keyboardType="number-pad"
        secureTextEntry
        maxLength={PIN_LENGTH}
      />
      <ErrorText message={error} />
      {done ? (
        <Text style={theme.typography.bodyStrong} accessibilityLiveRegion="polite">
          {t('safety.saved')}
        </Text>
      ) : null}
      <Button
        label={t('safety.save')}
        onPress={() => void save()}
        disabled={working || pin.length !== PIN_LENGTH}
      />
      <Text style={styles.hint}>{t('safety.forgotPin')}</Text>
    </Card>
  );
}

function ErrorText({ message }: { message: string | null }) {
  const theme = useTheme();
  if (!message) return null;
  return (
    <Text
      style={[theme.typography.caption, { color: theme.colors.danger }]}
      accessibilityLiveRegion="polite"
    >
      {message}
    </Text>
  );
}

const getStyles = (theme: Theme) =>
  StyleSheet.create({
    card: {
      gap: theme.spacing.md,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.sm,
      minHeight: 44,
    },
    rowLabel: {
      flex: 1,
    },
    hint: {
      ...theme.typography.caption,
      color: theme.colors.muted,
    },
  });
