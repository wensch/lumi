import { useState } from 'react';
import { Platform, Text } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { Button, TextField } from '@/components';
import { useTheme } from '@/theme';
import { useTranslation } from '@/i18n';

export const PIN_LENGTH = 6;

export type GuardianPin = { birthDate: Date | null; pin: string; repeat: string };
export const EMPTY_GUARDIAN_PIN: GuardianPin = { birthDate: null, pin: '', repeat: '' };

export const onlyDigits = (value: string) => value.replace(/\D/g, '').slice(0, PIN_LENGTH);

function isAdult(birthDate: Date): boolean {
  const limit = new Date();
  limit.setFullYear(limit.getFullYear() - 18);
  return birthDate <= limit;
}

/** O que falta para criar o PIN, ou nulo. O servidor confere tudo de novo. */
export function guardianPinProblem(value: GuardianPin) {
  if (!value.birthDate) return 'birthRequired' as const;
  if (value.pin.length !== PIN_LENGTH) return 'pinLength' as const;
  if (value.pin !== value.repeat) return 'pinMismatch' as const;
  // Mensagem neutra: não diz que o problema é a idade, para não ensinar a criança a mentir.
  if (!isAdult(value.birthDate)) return 'not_allowed' as const;
  return null;
}

/** Data de nascimento do responsável (só confere, não guarda) e o PIN, digitado duas vezes. */
export function GuardianPinFields({
  value,
  onChange,
}: {
  value: GuardianPin;
  onChange: (next: GuardianPin) => void;
}) {
  const theme = useTheme();
  const { t, language } = useTranslation();
  const [showPicker, setShowPicker] = useState(false);
  const [today] = useState(() => new Date());

  return (
    <>
      <Text style={theme.typography.label}>{t('safety.birthLabel')}</Text>
      <Button
        variant="ghost"
        label={
          value.birthDate
            ? value.birthDate.toLocaleDateString(language === 'en' ? 'en-US' : 'pt-BR')
            : t('safety.birthPick')
        }
        accessibilityLabel={t('safety.birthLabel')}
        onPress={() => setShowPicker(true)}
      />
      {showPicker ? (
        <DateTimePicker
          value={value.birthDate ?? today}
          mode="date"
          display="spinner"
          maximumDate={today}
          onChange={(event, selected) => {
            if (Platform.OS === 'android') setShowPicker(false);
            if (event.type === 'set' && selected) onChange({ ...value, birthDate: selected });
          }}
        />
      ) : null}
      <TextField
        label={t('safety.pinNew')}
        value={value.pin}
        onChangeText={(text) => onChange({ ...value, pin: onlyDigits(text) })}
        keyboardType="number-pad"
        secureTextEntry
        maxLength={PIN_LENGTH}
      />
      <TextField
        label={t('safety.pinRepeat')}
        value={value.repeat}
        onChangeText={(text) => onChange({ ...value, repeat: onlyDigits(text) })}
        keyboardType="number-pad"
        secureTextEntry
        maxLength={PIN_LENGTH}
      />
    </>
  );
}
