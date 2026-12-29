// A name search hands whatever was typed to outside services. A private key
// pasted there by mistake must never make the trip.

/** Is there a private key in this text, plain or password-protected? */
export function holdsSecret(text) {
  return /n(sec|cryptsec)1/i.test(String(text ?? ''));
}

export const SECRET_WARNING =
  "That's a private key! It wasn't sent anywhere, and you should never share it. Paste the public one, which starts with npub.";
