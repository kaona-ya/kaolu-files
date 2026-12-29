import { APP_NAME, EARLIER_APP_NAMES } from '../config/brand.ts';

/** Le producteur écrit dans la copie lisible d'un PDF ouvert avec un mot de passe : il la fait reconnaître. */
const producerOf = (name: string) => `${name} Unlocked Engine`;
export const UNLOCKED_PRODUCER = producerOf(APP_NAME);

/** Vrai aussi pour une copie faite quand l'appli portait un ancien nom : les sessions gardées en contiennent. */
export const isUnlockedProducer = (producer: string | undefined): boolean =>
  [APP_NAME, ...EARLIER_APP_NAMES].some((name) => producer === producerOf(name));
