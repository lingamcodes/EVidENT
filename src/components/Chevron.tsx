import { Icon } from './Icon';

type Direction = 'left' | 'right' | 'up' | 'down';

const names = {
  left: { ios: 'chevron.left', android: 'chevron_left' },
  right: { ios: 'chevron.right', android: 'chevron_right' },
  up: { ios: 'chevron.up', android: 'expand_less' },
  down: { ios: 'chevron.down', android: 'expand_more' },
} as const;

type Props = {
  direction: Direction;
  tone?: 'default' | 'muted' | 'subtle' | 'accent' | 'onAccent';
  size?: 'md' | 'sm';
};

/** The app's one arrow (as on the Planner): back buttons, "more" on rows, open / close. */
export function Chevron({ direction, tone = 'default', size = 'md' }: Props) {
  return <Icon name={names[direction]} tone={tone} size={size} />;
}
