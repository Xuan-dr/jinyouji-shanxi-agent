const { ATTRACTIONS } = require('./data/attractions');
const { CITIES } = require('./data/cities');
const { FOODS } = require('./data/foods');

const CITY_BY_KEY = new Map(CITIES.map((city) => [city.key, city]));
const ATTRACTION_BY_ID = new Map(ATTRACTIONS.map((item) => [item.id, item]));
const FOOD_BY_ID = new Map(FOODS.map((item) => [item.id, item]));

const CITY_ORDER = CITIES.slice().sort((a, b) => a.order - b.order).map((city) => city.key);
const CITY_ORDER_INDEX = new Map(CITY_ORDER.map((key, index) => [key, index]));

function compact(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/\s+/g, '');
}

const ATTRACTION_ALIASES = ATTRACTIONS.flatMap((item) =>
  (item.aliases && item.aliases.length ? item.aliases : [item.name]).map((alias) => ({
    alias,
    aliasCompact: compact(alias),
    id: item.id,
  })),
).sort((a, b) => b.aliasCompact.length - a.aliasCompact.length);

const CITY_ALIASES = CITIES.flatMap((city) =>
  (city.aliases || [city.name]).map((alias) => ({
    alias,
    aliasCompact: compact(alias),
    key: city.key,
  })),
).sort((a, b) => b.aliasCompact.length - a.aliasCompact.length);

const FOOD_ALIASES = FOODS.flatMap((item) =>
  (item.aliases && item.aliases.length ? item.aliases : [item.name]).map((alias) => ({
    alias,
    aliasCompact: compact(alias),
    id: item.id,
  })),
).sort((a, b) => b.aliasCompact.length - a.aliasCompact.length);

function dedupeBy(items, key) {
  const seen = new Set();
  return items.filter((item) => {
    if (seen.has(item[key])) return false;
    seen.add(item[key]);
    return true;
  });
}

function matchAttractions(text) {
  const haystack = compact(text);
  if (!haystack) return [];
  const found = [];
  for (const entry of ATTRACTION_ALIASES) {
    const index = haystack.indexOf(entry.aliasCompact);
    if (index === -1) continue;
    // 已由更长的别名命中同一个景点时，不重复计分。
    if (found.some((item) => item.id === entry.id)) continue;
    found.push({ id: entry.id, index, alias: entry.alias });
  }
  return dedupeBy(found, 'id').sort((a, b) => a.index - b.index);
}

function matchCities(text) {
  const haystack = compact(text);
  if (!haystack) return [];
  const found = [];
  for (const entry of CITY_ALIASES) {
    const index = haystack.indexOf(entry.aliasCompact);
    if (index === -1) continue;
    if (found.some((item) => item.key === entry.key)) continue;
    found.push({ key: entry.key, index, alias: entry.alias });
  }
  return dedupeBy(found, 'key').sort((a, b) => a.index - b.index);
}

function matchFoods(text) {
  const haystack = compact(text);
  if (!haystack) return [];
  const found = [];
  for (const entry of FOOD_ALIASES) {
    const index = haystack.indexOf(entry.aliasCompact);
    if (index === -1) continue;
    if (found.some((item) => item.id === entry.id)) continue;
    found.push({ id: entry.id, index, alias: entry.alias });
  }
  return dedupeBy(found, 'id').sort((a, b) => a.index - b.index);
}

function extractEntities(text) {
  return {
    attractions: matchAttractions(text),
    cities: matchCities(text),
    foods: matchFoods(text),
  };
}

const THEME_TERMS = [
  { tags: ['石窟'], terms: ['石窟', '佛像', '大佛', '造像'] },
  { tags: ['古建'], terms: ['古建', '木构', '建筑', '斗拱', '寺庙', '寺院', '大殿'] },
  { tags: ['晋商'], terms: ['晋商', '票号', '商人', '大院'] },
  { tags: ['古城'], terms: ['古城', '古镇', '古城墙', '县城'] },
  { tags: ['黄河'], terms: ['黄河', '瀑布', '渡口'] },
  { tags: ['自然'], terms: ['自然', '山水', '峡谷', '爬山', '山景', '草原', '冰洞', '避暑'] },
  { tags: ['山岳'], terms: ['登山', '爬山', '山岳', '名山'] },
  { tags: ['壁画'], terms: ['壁画'] },
  { tags: ['彩塑'], terms: ['彩塑', '塑像', '悬塑', '雕塑'] },
  { tags: ['长城'], terms: ['长城', '关隘', '边塞'] },
  { tags: ['明', '清'], terms: ['明代', '清代', '明清'] },
  { tags: ['唐'], terms: ['唐代', '唐构'] },
  { tags: ['辽'], terms: ['辽代', '辽金'] },
  { tags: ['石窟', '古建'], terms: ['黑神话'] },
];

function themeHits(text) {
  const haystack = compact(text);
  const tags = new Set();
  for (const group of THEME_TERMS) {
    if (group.terms.some((term) => haystack.includes(compact(term)))) {
      group.tags.forEach((tag) => tags.add(tag));
    }
  }
  return tags;
}

/**
 * 轻量检索：不依赖向量库，先匹配明确提到的景点/城市/食物，再叠加主题标签。
 * 对预览来说足够稳定，也方便后续替换成真正的向量检索。
 */
function searchKnowledge(text, options = {}) {
  const limit = options.limit || 5;
  const entities = extractEntities(text);
  const scores = new Map();

  const bump = (id, score) => {
    scores.set(id, (scores.get(id) || 0) + score);
  };

  for (const item of entities.attractions) {
    bump(item.id, 40 + (ATTRACTION_BY_ID.get(item.id)?.weight || 0));
  }
  for (const city of entities.cities) {
    const cityData = CITY_BY_KEY.get(city.key);
    const topIds = cityData?.top || [];
    topIds.slice(0, 4).forEach((id, index) => bump(id, 8 - index * 1.2));
  }
  const tags = themeHits(text);
  if (tags.size) {
    for (const attr of ATTRACTIONS) {
      const overlap = attr.tags.filter((tag) => tags.has(tag)).length;
      if (overlap) bump(attr.id, 2 + overlap * 1.5 + (attr.weight || 0) * 0.15);
    }
  }
  if (entities.foods.length) {
    for (const food of entities.foods) {
      const data = FOOD_BY_ID.get(food.id);
      for (const cityKey of data?.cities || []) {
        const topIds = CITY_BY_KEY.get(cityKey)?.top || [];
        topIds.slice(0, 2).forEach((id) => bump(id, 1));
      }
    }
  }

  // 没有命中具体实体时，用高权重景点作为全省类的兜底。
  if (scores.size === 0) {
    for (const attr of ATTRACTIONS) bump(attr.id, attr.weight || 0);
  }

  return Array.from(scores.entries())
    .map(([id, score]) => ({ attraction: ATTRACTION_BY_ID.get(id), score }))
    .filter((item) => item.attraction)
    .sort((a, b) => b.score - a.score || (b.attraction.weight || 0) - (a.attraction.weight || 0))
    .slice(0, limit)
    .map((item) => item.attraction);
}

function getAttraction(id) {
  return ATTRACTION_BY_ID.get(id) || null;
}

function getCity(key) {
  return CITY_BY_KEY.get(key) || null;
}

function getAttractionsByCity(cityKey) {
  const city = CITY_BY_KEY.get(cityKey);
  const priority = new Map((city?.top || []).map((id, index) => [id, index]));
  return ATTRACTIONS.filter((item) => item.city === cityKey).sort(
    (a, b) =>
      (priority.get(a.id) ?? 99) - (priority.get(b.id) ?? 99) ||
      (b.weight || 0) - (a.weight || 0),
  );
}

function cityName(key) {
  return CITY_BY_KEY.get(key)?.name || key;
}

function getCityFoods(cityKey) {
  return FOODS.filter((food) => (food.cities || []).includes(cityKey)).sort(
    (a, b) => (b.weight || 0) - (a.weight || 0),
  );
}

function cityOverview(key) {
  const city = CITY_BY_KEY.get(key);
  if (!city) return null;
  const attractions = getAttractionsByCity(key);
  return {
    key: city.key,
    name: city.name,
    region: city.region,
    tagline: city.tagline,
    blurb: city.blurb,
    rail: city.rail,
    airport: city.airport,
    idealDays: city.idealDays,
    foods: getCityFoods(key).map((food) => food.name),
    extraSights: city.extraSights || [],
    attractions: attractions.map(attractionSummary),
  };
}

function attractionSummary(item) {
  return {
    id: item.id,
    name: item.name,
    city: item.city,
    cityName: cityName(item.city),
    district: item.district,
    tags: item.tags,
    ticket: item.ticket,
    ticketNote: item.ticketNote || null,
    duration: item.duration,
    hours: item.hours,
    bestTime: item.bestTime,
    weight: item.weight,
    summary: item.intro.length > 74 ? `${item.intro.slice(0, 74)}…` : item.intro,
  };
}

function attractionDetail(item) {
  return {
    ...attractionSummary(item),
    intro: item.intro,
    highlights: item.highlights || [],
    tips: item.tips || [],
    cityInfo: (() => {
      const city = CITY_BY_KEY.get(item.city);
      return {
        name: city?.name,
        tagline: city?.tagline,
        rail: city?.rail,
        airport: city?.airport,
      };
    })(),
  };
}

function serializeKnowledgeBase() {
  return {
    province: '山西',
    generatedAt: new Date().toISOString(),
    cities: CITIES.slice()
      .sort((a, b) => a.order - b.order)
      .map((city) => ({
        key: city.key,
        name: city.name,
        region: city.region,
        tagline: city.tagline,
        blurb: city.blurb,
        foods: getCityFoods(city.key).map((food) => food.name),
        count: ATTRACTIONS.filter((item) => item.city === city.key).length,
      })),
    attractions: ATTRACTIONS.slice()
      .sort((a, b) => {
        const cityDelta = (CITY_ORDER_INDEX.get(a.city) ?? 99) - (CITY_ORDER_INDEX.get(b.city) ?? 99);
        return cityDelta || (b.weight || 0) - (a.weight || 0);
      })
      .map(attractionSummary),
    foods: FOODS.slice().sort((a, b) => (b.weight || 0) - (a.weight || 0)).map((food) => ({
      id: food.id,
      name: food.name,
      cities: food.cities || [],
      cityNames: (food.cities || []).map(cityName),
      kind: food.kind,
      desc: food.desc,
      tip: food.tip,
      weight: food.weight,
    })),
  };
}

function dataStats() {
  return {
    cities: CITIES.length,
    attractions: ATTRACTIONS.length,
    foods: FOODS.length,
  };
}

module.exports = {
  ATTRACTIONS,
  CITIES,
  FOODS,
  CITY_ORDER,
  CITY_ORDER_INDEX,
  CITY_BY_KEY,
  ATTRACTION_BY_ID,
  FOOD_BY_ID,
  CITY_ALIASES,
  ATTRACTION_ALIASES,
  compact,
  dedupeBy,
  matchAttractions,
  matchCities,
  matchFoods,
  extractEntities,
  searchKnowledge,
  getAttraction,
  getCity,
  getAttractionsByCity,
  getCityFoods,
  cityName,
  cityOverview,
  attractionSummary,
  attractionDetail,
  serializeKnowledgeBase,
  dataStats,
};
