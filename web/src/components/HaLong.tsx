/*
 * Hạ Long Bay photo from the AdenZ Travel website (adenztravel.vn), served locally from
 * /img/halong.jpg so the app never loads images from another site.
 */
const SRC = '/img/halong.jpg';

/** Wide banner behind the greeting: the photo sits on the right and fades into the card. */
export function HaLongBanner() {
  return (
    <div className="care-halong" aria-hidden="true">
      <img src={SRC} alt="" decoding="async" />
    </div>
  );
}

/** Full-height panel for the sign-in page. */
export function HaLongTall() {
  return (
    <div className="care-halong-tall" aria-hidden="true">
      <img src={SRC} alt="" decoding="async" />
    </div>
  );
}
