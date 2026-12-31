import type { ButtonProps as BaseProps } from '@hlm-ui/Button';
import { Button as BaseButton } from '@hlm-ui/Button';

export type ButtonProps = BaseProps;

/** Buyer actions default to brand green primary + 44px touch height. */
export function Button({ touchSafe = true, ...rest }: ButtonProps) {
  return <BaseButton touchSafe={touchSafe} {...rest} />;
}