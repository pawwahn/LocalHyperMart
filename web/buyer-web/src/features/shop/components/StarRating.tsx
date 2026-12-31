import { LiquidHeartRating, type LiquidHeartRatingProps } from '@hlm-rating';

type Props = LiquidHeartRatingProps;

/** Customer rating control — liquid hearts (1–5). Kept as StarRating for existing imports. */
export function StarRating(props: Props) {
  return <LiquidHeartRating {...props} />;
}