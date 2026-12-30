import type { ComponentType } from 'react';
import type { IconProps } from 'phosphor-react-native';
import { BookOpen } from 'phosphor-react-native/src/icons/BookOpen';
import { Check } from 'phosphor-react-native/src/icons/Check';
import { Fire } from 'phosphor-react-native/src/icons/Fire';
import { HandsPraying } from 'phosphor-react-native/src/icons/HandsPraying';
import { Heart } from 'phosphor-react-native/src/icons/Heart';
import { Leaf } from 'phosphor-react-native/src/icons/Leaf';
import { Lock } from 'phosphor-react-native/src/icons/Lock';
import { NotePencil } from 'phosphor-react-native/src/icons/NotePencil';
import { Star } from 'phosphor-react-native/src/icons/Star';
import { Target } from 'phosphor-react-native/src/icons/Target';
import { useTheme } from '@/theme';

const ICONS = {
  book: BookOpen,
  check: Check,
  fire: Fire,
  pray: HandsPraying,
  heart: Heart,
  leaf: Leaf,
  lock: Lock,
  note: NotePencil,
  star: Star,
  target: Target,
} satisfies Record<string, ComponentType<IconProps>>;

export type UiIconName = keyof typeof ICONS;

/**
 * Ícones da interface (a mesma família da barra de abas). Emoji fica só para o que vem do banco: ícone de
 * plano, desafio e conquista (ver LumiIcon). É decorativo: quem usa dá o texto para o leitor de tela.
 */
export function UiIcon({
  name,
  size = 18,
  color,
}: {
  name: UiIconName;
  size?: number;
  color?: string;
}) {
  const theme = useTheme();
  const Icon = ICONS[name];
  return (
    <Icon
      size={size}
      color={color ?? theme.colors.ink}
      weight={name === 'check' ? 'bold' : 'fill'}
    />
  );
}
