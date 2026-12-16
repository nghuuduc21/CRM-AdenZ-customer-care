const SCENES = ['beach', 'mountain', 'city', 'bay'] as const;
/** Photos from the AdenZ Travel website, served locally from /img/dest. */
const PHOTOS: [RegExp, string][] = [
  [/nhật/, 'nhat-ban'], [/hàn quốc|seoul|busan/, 'han-quoc'], [/đài loan/, 'dai-loan'],
  [/trung quốc|bắc kinh|thượng hải|trương gia giới/, 'trung-quoc'], [/thái lan|bangkok|pattaya|phuket/, 'thai-lan'],
  [/singapore/, 'singapore'], [/phú quốc/, 'phu-quoc'], [/đà nẵng|hội an/, 'da-nang'], [/hạ long/, 'ha-long'],
];
/** A photo of the destination when one exists, otherwise a small flat landscape picked from the name. */
export function DestinationArt({ name, className = 'care-dest-art' }: { name: string; className?: string }) {
  const n = name.toLocaleLowerCase('vi');
  const photo = PHOTOS.find(([re]) => re.test(n))?.[1];
  if (photo) return <img src={`/img/dest/${photo}.jpg`} alt="" aria-hidden className={className} decoding="async" />;
  const scene = /biển|đảo|phú quốc|nha trang|bali|phuket|maldives|quy nhơn|thái lan/.test(n) ? 'beach'
    : /sapa|núi|tây bắc|hà giang|nhật|hàn|thụy sĩ|châu âu|đà lạt/.test(n) ? 'mountain'
      : /hạ long|ninh bình|vịnh/.test(n) ? 'bay'
        : SCENES[[...n].reduce((h, c) => h + c.charCodeAt(0), 0) % SCENES.length]!;
  return (
    <svg viewBox="0 0 200 90" preserveAspectRatio="xMidYMid slice" className={className} aria-hidden>
      <rect width="200" height="90" fill={scene === 'city' ? '#f6c9a8' : '#bfe8f2'} />
      <circle cx="150" cy="26" r="12" fill="#fbe08a" />
      {scene === 'beach' && <><rect y="58" width="200" height="32" fill="#3cb7c4" /><path d="M0 70 Q60 60 120 72 T200 68 V90 H0Z" fill="#f2deb0" /><path d="M40 72 q-4 -26 6 -40 M46 32 q-14 -2 -20 8 M46 32 q12 -6 20 2 M46 32 q-2 -12 -12 -14" stroke="#2f7d4a" strokeWidth="3" fill="none" /></>}
      {scene === 'mountain' && <><path d="M0 70 L50 28 L90 62 L130 20 L200 70 V90 H0Z" fill="#5b9e6e" /><path d="M120 30 L130 20 L140 30 Z" fill="#fff" /><path d="M0 78 Q100 64 200 80 V90 H0Z" fill="#8cc45e" /></>}
      {scene === 'city' && <><rect x="20" y="40" width="22" height="50" fill="#6c7aa8" /><rect x="48" y="26" width="18" height="64" fill="#4f5d8c" /><rect x="72" y="46" width="26" height="44" fill="#7f8cb8" /><rect x="104" y="34" width="20" height="56" fill="#55639a" /><path d="M0 80 Q100 70 200 82 V90 H0Z" fill="#e8a25c" /></>}
      {scene === 'bay' && <><rect y="60" width="200" height="30" fill="#45b5a4" /><path d="M30 62 C28 40 40 30 52 32 C62 34 66 48 64 62Z M120 62 C118 30 136 22 150 28 C162 34 160 50 158 62Z" fill="#2f7f5a" /></>}
    </svg>
  );
}
