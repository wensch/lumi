import type { ReactNode } from 'react';
import {
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';

type IconTextProps = {
  icon: ReactNode;
  children: ReactNode;
  /** Estilo do texto. */
  style?: StyleProp<TextStyle>;
  containerStyle?: StyleProp<ViewStyle>;
};

/** Ícone ao lado de um texto que pode quebrar linha. */
export function IconText({ icon, children, style, containerStyle }: IconTextProps) {
  return (
    <View style={[styles.row, containerStyle]}>
      {icon}
      <Text style={[styles.text, style]}>{children}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  text: { flexShrink: 1 },
});
