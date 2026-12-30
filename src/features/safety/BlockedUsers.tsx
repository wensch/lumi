import { useCallback, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Button, Section } from '@/components';
import { useTheme, type Theme } from '@/theme';
import { useTranslation } from '@/i18n';
import { safetyApi, type BlockedUser } from './api';

/** Pergunta antes de bloquear e chama `onBlocked` quando deu certo. */
export function useBlockUser(onBlocked: () => void | Promise<void>) {
  const { t } = useTranslation();
  return (userId: string, name: string) =>
    Alert.alert(t('safety.blockTitle', { name }), t('safety.blockBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('safety.block'),
        style: 'destructive',
        onPress: async () => {
          if (await safetyApi.block(userId)) await onBlocked();
          else Alert.alert(t('safety.actionError'));
        },
      },
    ]);
}

/** Seção das Configurações: só aparece para quem bloqueou alguém. */
export function BlockedUsersSection() {
  const theme = useTheme();
  const styles = getStyles(theme);
  const { t } = useTranslation();
  const [users, setUsers] = useState<BlockedUser[]>([]);

  const load = useCallback(async () => {
    const result = await safetyApi.blockedUsers();
    if (result) setUsers(result);
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const unblock = async (user: BlockedUser) => {
    if (await safetyApi.unblock(user.user_id)) await load();
    else Alert.alert(t('safety.actionError'));
  };

  if (users.length === 0) return null;
  return (
    <Section label={t('safety.blockedTitle')}>
      {users.map((user) => (
        <View key={user.user_id} style={styles.row}>
          <Text style={[theme.typography.bodyStrong, styles.name]} numberOfLines={1}>
            {user.name}
          </Text>
          <Button
            variant="ghost"
            label={t('safety.unblock')}
            accessibilityLabel={`${t('safety.unblock')} ${user.name}`}
            onPress={() => void unblock(user)}
          />
        </View>
      ))}
    </Section>
  );
}

const getStyles = (theme: Theme) =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.sm,
      marginBottom: theme.spacing.sm,
    },
    name: {
      flex: 1,
    },
  });
