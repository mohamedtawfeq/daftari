// أدعية الرزق والبركة for the home title. Each open of the app shows the next one in a shuffled order, so every
// dua appears once before any repeats. The order is kept on this device only.
export const DUAS = [
  { t: 'رَبِّ إِنِّي لِمَا أَنزَلْتَ إِلَيَّ مِنْ خَيْرٍ فَقِيرٌ', src: 'القصص ٢٤' },
  { t: 'وَارْزُقْنَا وَأَنتَ خَيْرُ الرَّازِقِينَ', src: 'المائدة ١١٤' },
  { t: 'رَبِّ أَنزِلْنِي مُنزَلًا مُّبَارَكًا وَأَنتَ خَيْرُ الْمُنزِلِينَ', src: 'المؤمنون ٢٩' },
  { t: 'رَبِّ اشْرَحْ لِي صَدْرِي وَيَسِّرْ لِي أَمْرِي', src: 'طه ٢٥–٢٦' },
  { t: 'رَبَّنَا آتِنَا مِن لَّدُنكَ رَحْمَةً وَهَيِّئْ لَنَا مِنْ أَمْرِنَا رَشَدًا', src: 'الكهف ١٠' },
  { t: 'اللَّهُمَّ اكْفِنِي بِحَلَالِكَ عَنْ حَرَامِكَ، وَأَغْنِنِي بِفَضْلِكَ عَمَّنْ سِوَاكَ', src: 'الترمذي' },
  { t: 'اللَّهُمَّ إِنِّي أَسْأَلُكَ عِلْمًا نَافِعًا، وَرِزْقًا طَيِّبًا، وَعَمَلًا مُتَقَبَّلًا', src: 'ابن ماجه' },
  { t: 'اللَّهُمَّ اغْفِرْ لِي ذَنْبِي، وَوَسِّعْ لِي فِي دَارِي، وَبَارِكْ لِي فِي رِزْقِي', src: 'الترمذي' },
  { t: 'اللَّهُمَّ قَنِّعْنِي بِمَا رَزَقْتَنِي، وَبَارِكْ لِي فِيهِ', src: 'الحاكم' },
  { t: 'اللَّهُمَّ إِنِّي أَسْأَلُكَ مِنْ فَضْلِكَ وَرَحْمَتِكَ', src: 'الطبراني' },
  { t: 'اللَّهُمَّ إِنِّي أَسْأَلُكَ الْهُدَى وَالتُّقَى، وَالْعَفَافَ وَالْغِنَى', src: 'مسلم' },
  { t: 'اللَّهُمَّ اقْضِ عَنَّا الدَّيْنَ، وَأَغْنِنَا مِنَ الْفَقْرِ', src: 'مسلم' },
  { t: 'اللَّهُمَّ إِنِّي أَعُوذُ بِكَ مِنَ الْفَقْرِ، وَالْقِلَّةِ، وَالذِّلَّةِ', src: 'أبو داود' },
  { t: 'اللَّهُمَّ اجْعَلْ أَوْسَعَ رِزْقِكَ عَلَيَّ عِنْدَ كِبَرِ سِنِّي، وَانْقِطَاعِ عُمُرِي', src: 'الحاكم' },
  { t: 'اللَّهُمَّ ارْزُقْنِي رِزْقًا حَلَالًا طَيِّبًا مُبَارَكًا فِيهِ', src: 'دعاء' },
  { t: 'اللَّهُمَّ بَارِكْ لَنَا فِيمَا رَزَقْتَنَا، وَقِنَا عَذَابَ النَّارِ', src: 'ابن السني' },
];

const KEY = 'daftari.dua';
if (typeof window !== 'undefined') window.__daftariDuas = DUAS;
let picked = null;

function shuffled(n, avoidFirst) {
  const a = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  if (n > 1 && a[0] === avoidFirst) a.push(a.shift());
  return a;
}

/** The dua for this visit: the next one in the device's shuffled cycle (stable until the app is opened again). */
export function visitDua() {
  if (picked) return picked;
  let i = Math.floor(Math.random() * DUAS.length);
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || 'null');
    let order = saved && Array.isArray(saved.order) && saved.order.length === DUAS.length ? saved.order : null;
    let pos = order && typeof saved.pos === 'number' ? saved.pos + 1 : 0;
    if (!order) order = shuffled(DUAS.length, -1);
    else if (pos >= order.length) { order = shuffled(DUAS.length, order[order.length - 1]); pos = 0; }
    i = order[pos];
    localStorage.setItem(KEY, JSON.stringify({ order, pos }));
  } catch (e) { /* storage off: a random one each time */ }
  picked = DUAS[i] || DUAS[0];
  return picked;
}
