import { getRepository } from '@peek/data';
import { GIFT_CARD_EXPIRY_DAYS, GIFT_CARD_MAX, GIFT_CARD_MIN } from '@peek/data';
import { GiftCardPurchase } from '@/components/guest/gift-card-purchase';

export const metadata = { title: 'Gift cards' };

/**
 * Buying a gift card.
 *
 * Deliberately outside the booking flow. Everything about that flow assumes the
 * buyer knows what they want and when — a date, a party size, a duration. A
 * gift card is bought precisely because none of that is known, and dragging
 * somebody through a date picker to buy one is why so many operators lose the
 * sale to a plain "contact us".
 */
export default async function GiftCardsPage() {
  const repo = getRepository();
  const org = repo.data.org;

  const products = repo.data.products
    .filter((product) => product.status === 'active')
    .slice(0, 4)
    .map((product) => ({ name: product.name, headline: product.headline }));

  return (
    <GiftCardPurchase
      companyName={org.name}
      products={products}
      limits={{
        min: GIFT_CARD_MIN,
        max: GIFT_CARD_MAX,
        expiryDays: GIFT_CARD_EXPIRY_DAYS,
      }}
    />
  );
}

export const dynamic = 'force-dynamic';
