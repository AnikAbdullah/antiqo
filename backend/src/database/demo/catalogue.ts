import { ProductCondition } from '../../common/enums/product-condition.enum';

// Demo catalogue. The photos are public-domain (CC0) pictures of museum
// pieces from the Cleveland Museum of Art Open Access collection (see
// seed-assets/CREDITS.md); the listings, prices and sellers are made up.

export interface DemoCategory {
  name: string;
  slug: string;
  children?: { name: string; slug: string }[];
}

export const CATEGORIES: DemoCategory[] = [
  {
    name: 'Vintage Furniture',
    slug: 'vintage-furniture',
    children: [
      { name: 'Chairs & Seating', slug: 'chairs-seating' },
      { name: 'Tables & Desks', slug: 'tables-desks' },
      { name: 'Cabinets & Storage', slug: 'cabinets-storage' },
    ],
  },
  {
    name: 'Lighting',
    slug: 'lighting',
    children: [
      { name: 'Lamps', slug: 'lamps' },
      { name: 'Candlesticks', slug: 'candlesticks' },
    ],
  },
  { name: 'Clocks', slug: 'clocks' },
  {
    name: 'Ceramics',
    slug: 'ceramics',
    children: [
      { name: 'Teapots & Tableware', slug: 'teapots-tableware' },
      { name: 'Ceramic Vases', slug: 'ceramic-vases' },
    ],
  },
  {
    name: 'Glassware',
    slug: 'glassware',
    children: [
      { name: 'Glass Vases & Bowls', slug: 'glass-vases-bowls' },
      { name: 'Drinkware', slug: 'drinkware' },
    ],
  },
  { name: 'Metalware & Decor', slug: 'metalware-decor' },
  { name: 'Textiles', slug: 'textiles' },
  { name: 'Jewellery', slug: 'jewellery' },
];

export type ShopKey =
  'sophie' | 'clockworks' | 'lumiere' | 'kintsugi' | 'glassgilt' | 'oldloom';

export interface DemoSeller {
  shop: ShopKey;
  name: string;
  email: string;
  shopName: string;
  description: string;
}

// 'sophie' is the original demo seller and shop from the minimal seed.
export const SELLERS: DemoSeller[] = [
  {
    shop: 'clockworks',
    name: 'Rafiq Hasan',
    email: 'rafiq@antiqo.test',
    shopName: 'Old Dhaka Clockworks',
    description:
      'Clocks and curios restored in our Shankhari Bazar workshop since 1998. Every movement is serviced before it ships.',
  },
  {
    shop: 'lumiere',
    name: 'Ayesha Rahman',
    email: 'ayesha@antiqo.test',
    shopName: 'Lumière Lighting',
    description:
      'Leaded-glass lamps and period lighting, rewired for 220V and tested. Based in Gulshan, delivering across Bangladesh.',
  },
  {
    shop: 'kintsugi',
    name: 'Tanvir Ahmed',
    email: 'tanvir@antiqo.test',
    shopName: 'Kintsugi House',
    description:
      'Japanese and English ceramics from the Meiji era to the 1940s. Honest condition notes on every piece.',
  },
  {
    shop: 'glassgilt',
    name: 'Maliha Chowdhury',
    email: 'maliha@antiqo.test',
    shopName: 'Glass & Gilt',
    description:
      'Art Nouveau glass, period drinkware and fine jewellery, carefully packed and insured in transit.',
  },
  {
    shop: 'oldloom',
    name: 'Farhana Kabir',
    email: 'farhana@antiqo.test',
    shopName: 'Old Loom Textiles',
    description:
      'Nineteenth-century woven coverlets and textiles, cleaned by a conservator and ready to use or hang.',
  },
];

export interface DemoListing {
  // Cleveland Museum of Art object id; the photo is seed-assets/products/<photo>.jpg
  photo: number;
  shop: ShopKey;
  category: string;
  title: string;
  price: number;
  stock: number;
  condition: ProductCondition;
  era: string;
  year: number;
  materials: string[];
  dimensions: string | null;
  description: string;
  authenticity?: string;
}

const { GOOD, FAIR, LIKE_NEW, USED } = ProductCondition;

export const LISTINGS: DemoListing[] = [
  // ------------------------------------------------ Sophie Vintage: furniture
  {
    photo: 150985,
    shop: 'sophie',
    category: 'chairs-seating',
    title: 'Parisian Mahogany Side Chair',
    price: 18500,
    stock: 1,
    condition: GOOD,
    era: 'Belle Époque',
    year: 1900,
    materials: ['mahogany'],
    dimensions: '96.5 × 46 × 49.5 cm',
    description:
      'A slender side chair with a carved openwork back, made in Paris around 1900. Joints are tight and the mahogany has a warm, even patina.',
  },
  {
    photo: 151001,
    shop: 'sophie',
    category: 'chairs-seating',
    title: 'Ebonized Cherry Parlour Chair',
    price: 22000,
    stock: 1,
    condition: FAIR,
    era: 'Aesthetic Movement',
    year: 1880,
    materials: ['cherry', 'ebonized finish'],
    dimensions: '84.5 × 40.5 × 46 cm',
    description:
      'New York parlour chair from about 1880 in ebonized cherry with incised gilt lines. Some wear to the black finish on the arms, as you would expect.',
    authenticity:
      'From a Banani estate; previous owner’s purchase note included.',
  },
  {
    photo: 152861,
    shop: 'sophie',
    category: 'chairs-seating',
    title: 'Art Nouveau Pearwood Chair with Tooled Leather',
    price: 36000,
    stock: 1,
    condition: GOOD,
    era: 'Art Nouveau',
    year: 1907,
    materials: ['pearwood', 'tooled leather'],
    dimensions: '108 × 45.5 × 50.5 cm',
    description:
      'Flowing pearwood frame with its original tooled leather back and seat. The leather is supple with light crazing; a real statement chair.',
  },
  {
    photo: 151966,
    shop: 'sophie',
    category: 'tables-desks',
    title: 'Rosewood Marquetry Centre Table',
    price: 85000,
    stock: 1,
    condition: GOOD,
    era: 'Victorian',
    year: 1860,
    materials: ['rosewood', 'marquetry', 'brass inlay'],
    dimensions: '75 × 143 × 91 cm',
    description:
      'A grand oval centre table with marquetry of mixed woods, brass inlay and gilding. Seats six for tea; the top has been professionally re-polished.',
  },
  {
    photo: 153752,
    shop: 'sophie',
    category: 'tables-desks',
    title: 'Inlaid Rosewood Library Table',
    price: 64000,
    stock: 1,
    condition: FAIR,
    era: 'Victorian',
    year: 1875,
    materials: ['rosewood', 'bone inlay'],
    dimensions: '76.5 × 122 × 76 cm',
    description:
      'Rosewood library table inlaid with lighter woods and bone. Two small inlay losses on one corner, priced accordingly. Very sturdy.',
  },
  {
    photo: 151884,
    shop: 'sophie',
    category: 'cabinets-storage',
    title: 'Fin-de-Siècle Display Cabinet with Mirror',
    price: 120000,
    stock: 1,
    condition: GOOD,
    era: 'Fin de siècle',
    year: 1895,
    materials: ['wood', 'metal inlay', 'painted parchment', 'glass'],
    dimensions: '224.5 × 141 × 55 cm',
    description:
      'Tall French display cabinet with glazed doors, a mirrored back and painted parchment panels. Comes apart in three sections for delivery.',
  },
  {
    photo: 148803,
    shop: 'sophie',
    category: 'cabinets-storage',
    title: 'French Marquetry Sideboard',
    price: 78000,
    stock: 1,
    condition: GOOD,
    era: 'Art Nouveau',
    year: 1910,
    materials: ['wood marquetry', 'metal mounts'],
    dimensions: '131 × 162.5 × 58.5 cm',
    description:
      'Low sideboard with floral marquetry doors and cast metal mounts. Plenty of storage; all keys and locks work.',
  },
  {
    photo: 169895,
    shop: 'sophie',
    category: 'cabinets-storage',
    title: 'Bamboo Bookcase with Lacquer Panels',
    price: 42000,
    stock: 1,
    condition: FAIR,
    era: 'Japonisme',
    year: 1870,
    materials: ['bamboo', 'lacquer'],
    dimensions: '101 × 103.5 × 38 cm',
    description:
      'A French bookcase in the Japanese taste: bamboo frame with inset lacquer panels. Light fading to the lacquer on one side.',
  },

  // ------------------------------------------------ Old Dhaka Clockworks
  {
    photo: 156855,
    shop: 'clockworks',
    category: 'clocks',
    title: 'Victorian Mahogany Tall Case Clock',
    price: 145000,
    stock: 1,
    condition: GOOD,
    era: 'Victorian',
    year: 1880,
    materials: ['mahogany', 'teak', 'gilded metal', 'glass'],
    dimensions: '247 × 66 × 36.5 cm',
    description:
      'A towering case clock with a gilded and patinated dial. The movement was serviced in our workshop and keeps good time; we deliver and set it up within Dhaka.',
    authenticity: 'Movement serviced March 2026; service sheet included.',
  },
  {
    photo: 167839,
    shop: 'clockworks',
    category: 'clocks',
    title: 'Brass and Mahogany Mantel Clock, 1901',
    price: 26500,
    stock: 1,
    condition: LIKE_NEW,
    era: 'Edwardian',
    year: 1901,
    materials: ['brass', 'mahogany'],
    dimensions: '40 × 23 × 9 cm',
    description:
      'Compact mantel clock with an eight-day movement and a soft gong strike. Recently cleaned and oiled.',
  },
  {
    photo: 173164,
    shop: 'clockworks',
    category: 'metalware-decor',
    title: 'Art Deco Fire Screen, “Muse with Violin”',
    price: 58000,
    stock: 1,
    condition: GOOD,
    era: 'Art Deco',
    year: 1930,
    materials: ['steel', 'brass', 'silver plate', 'velveteen'],
    dimensions: '156 × 156 cm',
    description:
      'A large decorative screen with a silver- and gold-plated muse playing the violin. Works beautifully as a room divider.',
  },
  {
    photo: 93173,
    shop: 'clockworks',
    category: 'metalware-decor',
    title: 'Bronze and Glass Mosaic Poppy Inkwell',
    price: 14500,
    stock: 1,
    condition: GOOD,
    era: 'Art Nouveau',
    year: 1898,
    materials: ['bronze', 'glass mosaic'],
    dimensions: '8 × 10.5 cm',
    description:
      'Desk inkwell with a poppy design in iridescent glass mosaic set in bronze. The glass liner is present.',
  },
  {
    photo: 144917,
    shop: 'clockworks',
    category: 'metalware-decor',
    title: 'Enamel-on-Copper Covered Trinket Box',
    price: 9800,
    stock: 1,
    condition: GOOD,
    era: 'Art Nouveau',
    year: 1898,
    materials: ['glass', 'enamel', 'copper'],
    dimensions: '13 cm diameter',
    description:
      'Round trinket box with an enamelled copper lid over an iridescent glass base. Perfect for rings or cufflinks.',
  },
  {
    photo: 149015,
    shop: 'clockworks',
    category: 'metalware-decor',
    title: 'Bronze Dressing Table Mirror with Glass Mosaic',
    price: 32000,
    stock: 1,
    condition: GOOD,
    era: 'Art Nouveau',
    year: 1900,
    materials: ['bronze', 'glass mosaic', 'mirror glass'],
    dimensions: '32 × 33 × 18.5 cm',
    description:
      'Easel-backed dressing mirror framed in bronze with a band of shimmering glass mosaic. Original mirror plate with light silvering wear.',
  },

  // ------------------------------------------------ Lumière Lighting
  {
    photo: 93149,
    shop: 'lumiere',
    category: 'lamps',
    title: 'Peacock Leaded-Glass Table Lamp',
    price: 95000,
    stock: 1,
    condition: GOOD,
    era: 'Art Nouveau',
    year: 1902,
    materials: ['leaded glass', 'bronze'],
    dimensions: '48 cm shade diameter',
    description:
      'The showpiece of the shop: a broad leaded-glass shade with peacock-feather “eyes” over a bronze base. Rewired for 220V with a new switch.',
    authenticity: 'Rewired and PAT-tested in 2019; the shade is original.',
  },
  {
    photo: 300120,
    shop: 'lumiere',
    category: 'lamps',
    title: 'Small Wisteria Leaded-Glass Lamp',
    price: 72000,
    stock: 1,
    condition: GOOD,
    era: 'Art Nouveau',
    year: 1902,
    materials: ['leaded glass', 'bronze'],
    dimensions: '43 cm tall',
    description:
      'Cascading wisteria blossoms in blue and violet glass on a tree-trunk base. Casts a lovely dappled light.',
  },
  {
    photo: 93160,
    shop: 'lumiere',
    category: 'lamps',
    title: 'Basketweave Leaded-Glass Lamp',
    price: 48000,
    stock: 1,
    condition: FAIR,
    era: 'Art Nouveau',
    year: 1902,
    materials: ['leaded glass', 'gilt bronze'],
    dimensions: '31.5 cm shade diameter',
    description:
      'Amber and green glass leaded in a basketweave pattern on a gilt bronze base. Two tiny stable cracks in the shade, shown on request.',
  },
  {
    photo: 172939,
    shop: 'lumiere',
    category: 'lamps',
    title: 'Turtleback Glass Reading Lamp',
    price: 54000,
    stock: 1,
    condition: GOOD,
    era: 'Art Nouveau',
    year: 1895,
    materials: ['iridescent glass', 'bronze'],
    dimensions: '35.5 cm tall',
    description:
      'Adjustable desk lamp with chunky iridescent “turtleback” glass tiles. Ideal for a study.',
  },
  {
    photo: 93165,
    shop: 'lumiere',
    category: 'lamps',
    title: 'Spider and Web Table Lamp',
    price: 68000,
    stock: 1,
    condition: GOOD,
    era: 'Art Nouveau',
    year: 1902,
    materials: ['leaded glass', 'bronze'],
    dimensions: '38 cm shade diameter',
    description:
      'A web of bronze tracery holds the glass panels, with a little spider at the top. Quirky and very well made.',
  },
  {
    photo: 148708,
    shop: 'lumiere',
    category: 'candlesticks',
    title: 'Pressed-Glass Candlestick with Pewter Bobeche',
    price: 6500,
    stock: 2,
    condition: GOOD,
    era: 'Victorian',
    year: 1850,
    materials: ['pressed glass', 'pewter'],
    dimensions: '23 × 10 cm',
    description:
      'Clear pressed-glass candlestick with a removable pewter drip pan. Two available; buy both for a matching pair.',
  },
  {
    photo: 148707,
    shop: 'lumiere',
    category: 'candlesticks',
    title: 'Faceted Glass Candlestick',
    price: 5800,
    stock: 1,
    condition: FAIR,
    era: 'Victorian',
    year: 1850,
    materials: ['glass', 'pewter'],
    dimensions: '23 × 10 cm',
    description:
      'A faceted glass candlestick from the mid-1800s with its pewter bobeche. A small flake under the base, invisible when standing.',
  },

  // ------------------------------------------------ Kintsugi House
  {
    photo: 519488,
    shop: 'kintsugi',
    category: 'teapots-tableware',
    title: 'Meiji Porcelain Teapot with Begonias',
    price: 8500,
    stock: 1,
    condition: LIKE_NEW,
    era: 'Meiji period',
    year: 1897,
    materials: ['porcelain'],
    dimensions: '9 cm diameter',
    description:
      'A small hand-painted teapot with begonias in under- and overglaze colours. Pours cleanly; no chips or cracks.',
  },
  {
    photo: 447720,
    shop: 'kintsugi',
    category: 'teapots-tableware',
    title: 'Chrysanthemum Teapot with Gold Enamel',
    price: 9200,
    stock: 1,
    condition: GOOD,
    era: 'Meiji period',
    year: 1912,
    materials: ['porcelain', 'enamel', 'gold'],
    dimensions: '8 cm tall',
    description:
      'Delicate teapot painted with chrysanthemums and gilded details. Slight rubbing to the gold on the lid edge.',
  },
  {
    photo: 447764,
    shop: 'kintsugi',
    category: 'teapots-tableware',
    title: 'Blue-and-White Bamboo Teapot',
    price: 7400,
    stock: 2,
    condition: USED,
    era: 'Taishō period',
    year: 1914,
    materials: ['porcelain', 'metal handle'],
    dimensions: '16 cm tall with handle',
    description:
      'Moulded bamboo pattern under a cobalt glaze, with a swing metal handle. Everyday teapot that has clearly been loved.',
  },
  {
    photo: 520329,
    shop: 'kintsugi',
    category: 'ceramic-vases',
    title: 'Celadon Gu-Shaped Flower Vase',
    price: 16000,
    stock: 1,
    condition: GOOD,
    era: 'Meiji period',
    year: 1893,
    materials: ['porcelain'],
    dimensions: '31 cm tall',
    description:
      'Trumpet-mouthed vase in the archaic “gu” shape with moulded and carved decoration under a soft glaze.',
    authenticity:
      'One tiny glaze fleck at the foot rim (shown in the photo); no restoration.',
  },
  {
    photo: 300665,
    shop: 'kintsugi',
    category: 'ceramic-vases',
    title: 'English Art Pottery Vase, 1889',
    price: 11500,
    stock: 1,
    condition: GOOD,
    era: 'Arts and Crafts',
    year: 1889,
    materials: ['earthenware'],
    dimensions: '22.5 × 22.5 cm',
    description:
      'Squat earthenware vase with a rich decorated glaze, a classic of British art pottery. Dated 1889 on the base.',
  },
  {
    photo: 447759,
    shop: 'kintsugi',
    category: 'ceramic-vases',
    title: 'Plum Blossom Porcelain Vase',
    price: 13800,
    stock: 1,
    condition: LIKE_NEW,
    era: 'Taishō period',
    year: 1914,
    materials: ['porcelain'],
    dimensions: '33 × 23 cm',
    description:
      'Generous vase carved with branches of plum blossom under a pale glaze. Holds water; perfect for a big spray of flowers.',
  },
  {
    photo: 128315,
    shop: 'kintsugi',
    category: 'ceramic-vases',
    title: 'Staffordshire Jasperware Covered Vase',
    price: 17500,
    stock: 1,
    condition: GOOD,
    era: 'Victorian',
    year: 1850,
    materials: ['jasperware'],
    dimensions: '30 cm tall',
    description:
      'Classical figures in white relief on a coloured jasper ground, with its original cover. One of a pair; only this one is available.',
  },
  {
    photo: 447710,
    shop: 'kintsugi',
    category: 'ceramic-vases',
    title: 'Purple-Glazed Vase with Dragon Roundels',
    price: 12500,
    stock: 1,
    condition: GOOD,
    era: 'Meiji period',
    year: 1900,
    materials: ['porcelain'],
    dimensions: '15 cm tall',
    description:
      'Small vase in an unusual aubergine glaze, carved with coiled dragons in roundels.',
  },
  {
    photo: 172833,
    shop: 'kintsugi',
    category: 'ceramic-vases',
    title: 'White Artichoke Vase',
    price: 9900,
    stock: 1,
    condition: LIKE_NEW,
    era: 'Arts and Crafts',
    year: 1905,
    materials: ['glazed clay'],
    dimensions: '28.5 cm tall',
    description:
      'Overlapping leaves form an artichoke in creamy white glaze. Sculptural even without flowers.',
  },

  // ------------------------------------------------ Glass & Gilt
  {
    photo: 159994,
    shop: 'glassgilt',
    category: 'glass-vases-bowls',
    title: 'Iridescent Art Glass Bud Vase',
    price: 14000,
    stock: 1,
    condition: LIKE_NEW,
    era: 'Art Nouveau',
    year: 1905,
    materials: ['iridescent glass'],
    dimensions: '19 × 9.5 cm',
    description:
      'Slim vase with a gold-blue iridescent surface that changes colour as you walk past.',
  },
  {
    photo: 136303,
    shop: 'glassgilt',
    category: 'glass-vases-bowls',
    title: 'Feathered Art Glass Vase',
    price: 16500,
    stock: 1,
    condition: GOOD,
    era: 'Art Nouveau',
    year: 1900,
    materials: ['iridescent glass'],
    dimensions: '16.5 × 8.5 cm',
    description:
      'Hand-blown vase with pulled “feather” decoration in green and gold.',
  },
  {
    photo: 93161,
    shop: 'glassgilt',
    category: 'glass-vases-bowls',
    title: 'Art Glass Vase with Silver Mount',
    price: 21000,
    stock: 1,
    condition: GOOD,
    era: 'Art Nouveau',
    year: 1900,
    materials: ['iridescent glass', 'silver'],
    dimensions: '13 × 11.5 cm',
    description:
      'Iridescent glass blown into a pierced silver mount, a lovely meeting of two crafts.',
  },
  {
    photo: 160047,
    shop: 'glassgilt',
    category: 'glass-vases-bowls',
    title: 'Miniature Iridescent Glass Vase',
    price: 7800,
    stock: 1,
    condition: LIKE_NEW,
    era: 'Art Nouveau',
    year: 1905,
    materials: ['iridescent glass'],
    dimensions: '7.8 cm diameter',
    description: 'A tiny jewel of a vase for a windowsill or a single stem.',
  },
  {
    photo: 93176,
    shop: 'glassgilt',
    category: 'glass-vases-bowls',
    title: 'Large Iridescent Glass Bowl',
    price: 19500,
    stock: 1,
    condition: GOOD,
    era: 'Art Nouveau',
    year: 1896,
    materials: ['iridescent glass'],
    dimensions: '18 × 25 cm',
    description: 'Wide fruit bowl with a lustrous gold finish inside and out.',
  },
  {
    photo: 138537,
    shop: 'glassgilt',
    category: 'glass-vases-bowls',
    title: 'Nancy Glass Bowl in a Bronze Cage',
    price: 24000,
    stock: 1,
    condition: GOOD,
    era: 'Art Nouveau',
    year: 1900,
    materials: ['glass', 'bronze'],
    dimensions: '17.5 cm diameter',
    description:
      'Coloured glass blown into a wrought bronze cage so it bulges between the bars, a speciality of the glassworks of Nancy.',
  },
  {
    photo: 160005,
    shop: 'glassgilt',
    category: 'drinkware',
    title: 'Edwardian Crystal Goblet',
    price: 3500,
    stock: 3,
    condition: GOOD,
    era: 'Edwardian',
    year: 1900,
    materials: ['glass'],
    dimensions: '9 cm diameter',
    description:
      'Fine wine goblet with a tall stem. Three available; sold individually.',
  },
  {
    photo: 92928,
    shop: 'glassgilt',
    category: 'drinkware',
    title: 'Art Deco “Raptor” Glass Goblet',
    price: 18000,
    stock: 1,
    condition: LIKE_NEW,
    era: 'Art Deco',
    year: 1929,
    materials: ['cast glass', 'blown glass'],
    dimensions: '13.5 cm tall',
    description:
      'A heavy goblet with a cast bird-of-prey stem. More sculpture than glassware.',
  },
  {
    photo: 145608,
    shop: 'glassgilt',
    category: 'drinkware',
    title: 'Enamelled and Gilded Glass Pitcher',
    price: 12000,
    stock: 1,
    condition: FAIR,
    era: '19th century',
    year: 1860,
    materials: ['glass', 'enamel', 'gilding'],
    dimensions: null,
    description:
      'Austrian water pitcher painted with enamel flowers and gilded bands. The gilding is worn on the handle.',
  },
  {
    photo: 151388,
    shop: 'glassgilt',
    category: 'drinkware',
    title: 'French Pitcher with Applied Glass Decoration',
    price: 13500,
    stock: 1,
    condition: GOOD,
    era: 'Belle Époque',
    year: 1890,
    materials: ['glass', 'enamel'],
    dimensions: '15 cm diameter',
    description:
      'Pitcher with applied glass leaves and enamelled detail, made in France around 1890.',
  },
  {
    photo: 167682,
    shop: 'glassgilt',
    category: 'jewellery',
    title: 'Pink Tourmaline and Diamond Pendant Brooch',
    price: 29500,
    stock: 1,
    condition: LIKE_NEW,
    era: 'Edwardian',
    year: 1890,
    materials: ['gold', 'platinum', 'tourmaline', 'diamond'],
    dimensions: '6 × 3 × 1 cm',
    description:
      'Wear it as a brooch or on a chain: a pink tourmaline framed by small diamonds in gold and platinum.',
    authenticity: 'Stones tested by a Dhaka gemologist; report included.',
  },
  {
    photo: 141210,
    shop: 'glassgilt',
    category: 'jewellery',
    title: 'Enamel Dragonfly Brooch',
    price: 27000,
    stock: 1,
    condition: GOOD,
    era: 'Art Nouveau',
    year: 1900,
    materials: ['gold', 'plique-à-jour enamel', 'cloisonné enamel'],
    dimensions: '7.7 × 9.7 cm',
    description:
      'Dragonfly with translucent plique-à-jour wings that glow when the light passes through them.',
  },
  {
    photo: 169593,
    shop: 'glassgilt',
    category: 'jewellery',
    title: 'Enamel and Citrine Pendant Brooch',
    price: 15500,
    stock: 1,
    condition: GOOD,
    era: 'Arts and Crafts',
    year: 1905,
    materials: ['gold', 'enamel', 'citrine'],
    dimensions: '7 × 4 cm',
    description:
      'Hand-made pendant brooch with enamel leaves and two warm citrines.',
  },
  {
    photo: 167685,
    shop: 'glassgilt',
    category: 'jewellery',
    title: 'Pearl and Diamond Enamel Brooch',
    price: 24500,
    stock: 1,
    condition: GOOD,
    era: 'Edwardian',
    year: 1890,
    materials: ['gold', 'platinum', 'pearl', 'diamond', 'enamel'],
    dimensions: '5.3 × 3.7 cm',
    description:
      'Small enamelled brooch set with pearls and diamonds, with a safety catch added later.',
  },
  {
    photo: 150488,
    shop: 'glassgilt',
    category: 'jewellery',
    title: 'Lily of the Valley Hair Comb',
    price: 19000,
    stock: 1,
    condition: GOOD,
    era: 'Art Nouveau',
    year: 1900,
    materials: ['horn', 'enamel', 'gold'],
    dimensions: '15.5 × 9.5 cm',
    description:
      'Carved horn comb topped with enamelled lily of the valley sprays. Sits beautifully in an updo.',
  },

  // ------------------------------------------------ Old Loom Textiles
  {
    photo: 157032,
    shop: 'oldloom',
    category: 'textiles',
    title: 'Jacquard Double-Weave Wool Coverlet, 1852',
    price: 18500,
    stock: 1,
    condition: GOOD,
    era: '19th century',
    year: 1852,
    materials: ['wool'],
    dimensions: '214.5 × 180 cm',
    description:
      'Woven on a Jacquard loom with a dated corner block. Cleaned by a conservator; colours are still strong.',
  },
  {
    photo: 161700,
    shop: 'oldloom',
    category: 'textiles',
    title: 'Wool and Cotton Coverlet, 1853',
    price: 16500,
    stock: 1,
    condition: FAIR,
    era: '19th century',
    year: 1853,
    materials: ['wool', 'cotton'],
    dimensions: '231 × 204.5 cm',
    description:
      'Large compound-weave coverlet in red, blue and cream. A few small repairs along one edge.',
  },
  {
    photo: 170410,
    shop: 'oldloom',
    category: 'textiles',
    title: 'Blue and White Double-Weave Coverlet, 1837',
    price: 21000,
    stock: 1,
    condition: GOOD,
    era: '19th century',
    year: 1837,
    materials: ['wool', 'cotton'],
    dimensions: '235 × 207 cm',
    description:
      'Indigo wool and white cotton in a crisp geometric pattern, reversible thanks to the double weave.',
  },
  {
    photo: 129333,
    shop: 'oldloom',
    category: 'textiles',
    title: 'Double-Weave Coverlet, 1840',
    price: 19500,
    stock: 1,
    condition: GOOD,
    era: '19th century',
    year: 1840,
    materials: ['wool', 'cotton'],
    dimensions: '203 × 212.5 cm',
    description:
      'A bold coverlet that also works as a wall hanging. About 2.5 kg; we can sew on a hanging sleeve.',
  },
];

// Photos for the two products of the minimal seed (Teak Lounge Chair and
// Brass Floor Lamp), which the demo seed fills in with details.
export const ORIGINAL_PRODUCT_PHOTOS = { chair: 151834, lamp: 160037 };
